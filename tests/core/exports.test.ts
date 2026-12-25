import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/core/analysis';
import { toDxf } from '../../src/core/dxf';
import { exampleRoom } from '../../src/core/example';
import { area, distance } from '../../src/core/geometry';
import { buildParts, wallPieces } from '../../src/core/mesh';
import { toObj } from '../../src/core/obj';
import { measure, randomCorners, randomFrom, SEEDS } from '../support/random';
import { readDxf } from '../support/readDxf';
import { readObj, type ObjModel } from '../support/readObj';

const example = exampleRoom('example', 'Кухня «Пример»');

/** Area and direction of a flat face in 3D (Newell's method). */
function normalOf(model: ObjModel, face: number[]): [number, number, number] {
    const sum: [number, number, number] = [0, 0, 0];
    face.forEach((index, i) => {
        const a = model.vertices[index]!;
        const b = model.vertices[face[(i + 1) % face.length]!]!;
        sum[0] += (a[1] - b[1]) * (a[2] + b[2]);
        sum[1] += (a[2] - b[2]) * (a[0] + b[0]);
        sum[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    return [sum[0] / 2, sum[1] / 2, sum[2] / 2];
}

describe('DXF', () => {
    const file = readDxf(toDxf(example, analyse(example)));

    it('is R12 and plain ASCII, whatever the room is called', () => {
        expect(file.header.get('$ACADVER')).toEqual(['AC1009']);
        expect(toDxf(example, analyse(example))).toMatch(/^[\x20-\x7e\r\n]*$/);
    });

    it('declares every layer it uses', () => {
        for (const entity of file.entities) expect(file.layers).toContain(entity.layer);
    });

    it('draws the walls as a closed line in millimetres', () => {
        const walls = file.entities.filter((e) => e.layer === 'WALLS');
        const point = (e: (typeof walls)[number], x: number) => ({
            x: Number(e.values.get(x)),
            y: Number(e.values.get(x + 10)),
        });
        expect(walls).toHaveLength(6);
        const { lengths } = analyse(example).outline;
        walls.forEach((wall, i) => {
            expect(wall.type).toBe('LINE');
            expect(point(wall, 11)).toEqual(point(walls[(i + 1) % 6]!, 10));
            expect(distance(point(wall, 10), point(wall, 11))).toBeCloseTo(lengths[i]!, 0);
        });
    });

    it('marks a length that nobody measured', () => {
        const room = structuredClone(example);
        room.diagonals = [];
        room.walls[0]!.length.measured = false;
        const texts = readDxf(toDxf(room, analyse(room))).entities.filter((e) => e.type === 'TEXT');
        const label = texts.find((e) => e.values.get(1)!.startsWith('A '))!;
        expect(label.values.get(1)).toMatch(/^A ~\d+$/);
        expect(label.layer).toBe('DIM_ASSUMED');
        expect(texts.find((e) => e.values.get(1) === 'B 2010')!.layer).toBe('DIM_MEASURED');
    });
});

describe('DXF of a survey with a mistake', () => {
    it('shows both the typed and the drawn length', () => {
        const label = readDxf(toDxf(example, analyse(example))).entities.find((e) => e.layer === 'DIM_CONFLICT')!;
        expect(label.values.get(1)).toMatch(/^F \?3905 \(380\d\)$/);
    });
});

describe('OBJ', () => {
    it('is understood by the OBJ loader of Three.js', () => {
        const { outline } = analyse(example);
        const text = toObj(buildParts(example, outline));
        const loaded = new OBJLoader().parse(text);
        expect(loaded.children.map((child) => child.name)).toEqual(readObj(text).objects.map((o) => o.name));
    });

    it('has the floor, every wall and every object', () => {
        const names = readObj(toObj(buildParts(example, analyse(example).outline))).objects.map((o) => o.name);
        expect(names).toEqual([
            'floor',
            ...['wall_a', 'window_a1', 'water_a2', 'socket_a3'],
            ...['wall_b', 'gas_b1', 'wall_c', 'wall_d', 'wall_e', 'door_e1'],
            ...['wall_f', 'pipebox_f1', 'vent_f2'],
        ]);
    });

    it('keeps area, height and facing for random rooms', () => {
        for (const seed of SEEDS) {
            const room = measure(randomCorners(randomFrom(seed)), { angles: false, diagonals: 'all' });
            const { outline } = analyse(room);
            const model = readObj(toObj(buildParts(room, outline)));
            const [floor, ...walls] = model.objects;
            // Y is up: the floor faces up and covers exactly the plan.
            const floorArea = floor!.faces.reduce((sum, face) => sum + normalOf(model, face)[1], 0);
            expect(floorArea / area(outline.corners), `seed ${seed}`).toBeCloseTo(1, 3);
            expect(Math.max(...model.vertices.map((v) => v[1]))).toBe(room.ceiling.mm);
            // The walls of a closed room face inwards on all sides, so their directions cancel out.
            const sum = walls.flatMap((w) => w.faces).map((face) => normalOf(model, face));
            for (const axis of [0, 1, 2] as const) {
                expect(Math.abs(sum.reduce((s, n) => s + n[axis], 0)) / 1e6, `seed ${seed}`).toBeLessThan(0.01);
            }
            const first = normalOf(model, walls[0]!.faces[0]!);
            expect(first[2], 'wall A lies on the top edge of the plan and faces the room').toBeGreaterThan(0);
        }
    });

    it('cuts holes for doors and windows', () => {
        const hole = { left: 500, right: 1300, bottom: 0, top: 2000 };
        const size = (r: typeof hole) => (r.right - r.left) * (r.top - r.bottom);
        const pieces = wallPieces(3000, 2500, [hole]);
        expect(pieces.reduce((sum, piece) => sum + size(piece), 0)).toBe(3000 * 2500 - size(hole));
        // A hole that is partly outside must not make the wall bigger.
        const outside = wallPieces(3000, 2500, [{ left: -400, right: 400, bottom: 0, top: 2000 }]);
        expect(outside.reduce((sum, piece) => sum + size(piece), 0)).toBe(3000 * 2500 - 400 * 2000);
    });
});
