import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/core/analysis';
import { applyCorners, dragEdge, dragWalls, moveObject, outward, type Surroundings } from '../../src/core/drag';
import { addObject, changeObject, createRoom, measureFrom, splitWall, type Shape } from '../../src/core/edit';
import { insideAngle } from '../../src/core/geometry';
import type { Room, WallObject } from '../../src/core/model';
import { setNumber, type NumberPlace } from '../../src/core/numbers';
import { overlap, placeObject } from '../../src/core/objects';
import { randomFrom } from '../support/random';

let ids = 0;
const newId = () => `n${(ids += 1)}`;
const room = (shape: Shape = 'rectangle') => createRoom(shape, 'Room', newId);
const lengths = (of: Room) => analyse(of).outline.lengths.map(Math.round);
const measure = (of: Room, wall: number, mm: number) =>
    setNumber(of, { what: 'length', wall: of.walls[wall]!.id }, mm, true, newId);

/** Moves walls out by so many millimetres and lets go. */
function drag(of: Room, walls: number[], by: { x: number; y: number }) {
    const analysis = analyse(of);
    const result = dragWalls(of, analysis, walls, by);
    return { ...result, room: result.corners ? applyCorners(of, analysis, result.corners) : of };
}

describe('dragging walls', () => {
    it('makes the neighbours longer and nothing else', () => {
        // Corner 1 is at the top left, so wall B is on the right.
        const { room: after } = drag(room(), [1], { x: 503, y: 40 });
        expect(lengths(after)).toEqual([4500, 3000, 4500, 3000]);
        expect(after.walls.every((wall) => !wall.length.measured && wall.corner.tenths === 900)).toBe(true);
    });

    it('moves both walls of a corner', () => {
        expect(lengths(drag(room(), [1, 2], { x: -300, y: -200 }).room)).toEqual([3700, 3200, 3700, 3200]);
    });

    it('rests exactly where it was let go, also in random L-shapes', () => {
        const random = randomFrom(7);
        for (let i = 0; i < 200; i += 1) {
            const start = room('l-shape');
            const wall = Math.floor(random() * 6);
            const analysis = analyse(start);
            const out = outward(analysis.outline.corners, wall);
            const by = (random() - 0.5) * 1600;
            const { corners } = dragWalls(start, analysis, [wall], { x: out.x * by, y: out.y * by });
            if (!corners) continue;
            const { outline } = analyse(applyCorners(start, analysis, corners));
            corners.forEach((at, k) => {
                const [previous, next] = [corners[(k + 5) % 6]!, corners[(k + 1) % 6]!];
                expect(Math.abs(Math.hypot(next.x - at.x, next.y - at.y) - outline.lengths[k]!)).toBeLessThan(1);
                expect(Math.abs((insideAngle(previous, at, next) * 1800) / Math.PI - outline.angles[k]!)).toBeLessThan(1);
            });
        }
    });

    it('never changes a measured number and says which one holds the wall', () => {
        const start = measure(room(), 0, 4100);
        const held = drag(start, [1], { x: 500, y: 0 });
        expect(held.corners).toBeNull();
        expect(held.lock).toBe(`length:${start.walls[0]!.id}`);
        // The corner can still move in the direction that is free.
        expect(lengths(drag(start, [1, 2], { x: 500, y: -500 }).room)).toEqual([4100, 3500, 4100, 3500]);
    });

    it('does not push a wall through the opposite one', () => {
        expect(drag(room(), [1], { x: -3990, y: 0 })).toMatchObject({ corners: null, lock: null });
    });

    it('pulls half of a straight wall out into a slope', () => {
        const start = room();
        const split = splitWall(start, start.walls[0]!.id, 4000, newId);
        const { room: after, corners } = drag(split, [0], { x: 0, y: 300 });
        expect(corners).not.toBeNull();
        expect(after.walls[1]!.corner.tenths).not.toBe(1800);
    });
});

describe('dragging things on a wall', () => {
    const [WALL, CEILING] = [4000, 2600];
    const window = (from: 'left' | 'right' = 'left', measured: Partial<Record<string, boolean>> = {}): WallObject => {
        const start = room();
        const made = addObject(start, start.walls[0]!.id, 'window', WALL, newId).walls[0]!.objects[0]!;
        const mark = (field: 'offset' | 'bottom' | 'width' | 'height') => ({ ...made[field], measured: measured[field] ?? false });
        return { ...made, from, offset: mark('offset'), bottom: mark('bottom'), width: mark('width'), height: mark('height') };
    };
    /** offset, bottom, width, height. The window starts as 1400, 900, 1200, 1400. */
    const sizes = (object: WallObject | null) => object && [object.offset.mm, object.bottom.mm, object.width.mm, object.height.mm];

    const alone: Surroundings = { length: WALL, ceiling: CEILING, others: [], reach: 0 };

    it('moves it inside the wall only', () => {
        expect(sizes(moveObject(window(), { x: 304, y: 0 }, alone).object)).toEqual([1700, 900, 1200, 1400]);
        expect(sizes(moveObject(window('right'), { x: 304, y: 0 }, alone).object)).toEqual([1100, 900, 1200, 1400]);
        expect(sizes(moveObject(window(), { x: 9000, y: 0 }, alone).object)).toEqual([2800, 900, 1200, 1400]);
        expect(sizes(moveObject(window(), { x: 0, y: 9000 }, alone).object)).toEqual([1400, 1200, 1200, 1400]);
        expect(sizes(moveObject(window(), { x: 0, y: -9000 }, alone).object)).toEqual([1400, 0, 1200, 1400]);
        expect(sizes(moveObject(window(), { x: -200, y: 100 }, alone).object)).toEqual([1200, 1000, 1200, 1400]);
    });

    it('ignores the small shake across the direction of the finger', () => {
        expect(sizes(moveObject(window(), { x: 300, y: 40 }, { ...alone, reach: 50 }).object)).toEqual([1700, 900, 1200, 1400]);
    });

    it.each([
        ['left', 'left', -100, [1300, 900, 1300, 1400]],
        ['left', 'right', 100, [1400, 900, 1300, 1400]],
        ['right', 'left', -100, [1400, 900, 1300, 1400]],
        ['right', 'right', 100, [1300, 900, 1300, 1400]],
        ['left', 'top', 100, [1400, 900, 1200, 1500]],
        ['left', 'bottom', 100, [1400, 1000, 1200, 1300]],
        ['left', 'right', 9000, [1400, 900, 2600, 1400]],
        ['left', 'left', 9000, [2580, 900, 20, 1400]],
    ] as const)('measured from the %s, its %s edge moves by %i', (from, edge, by, expected) => {
        expect(sizes(dragEdge(window(from), edge, by, alone).object)).toEqual(expected);
    });

    it('never changes a measured number', () => {
        expect(moveObject(window('left', { offset: true }), { x: 100, y: 0 }, alone)).toEqual({ object: null, lock: 'offset' });
        expect(dragEdge(window('left', { width: true }), 'left', 100, alone).lock).toBe('width');
        // The right edge does not touch the distance from the left corner.
        expect(dragEdge(window('left', { offset: true }), 'right', 100, alone).lock).toBeNull();
    });

    describe('beside others', () => {
        const board = (offset: number, bottom: number, more: Partial<WallObject> = {}): WallObject => {
            const start = room();
            const made = addObject(start, start.walls[0]!.id, 'custom', WALL, newId).walls[0]!.objects[0]!;
            return { ...made, offset: { mm: offset, measured: false }, bottom: { mm: bottom, measured: false }, ...more };
        };
        const beside = (...others: WallObject[]): Surroundings => ({ ...alone, others, reach: 100 });
        const place = (object: WallObject | null) => object && [object.offset.mm, object.bottom.mm];
        const move = (object: WallObject, x: number, y: number, around: Surroundings) => place(moveObject(object, { x, y }, around).object);

        it('sticks to edges, corners and the floor', () => {
            expect(move(board(0, 0), 1130, 0, beside(board(2000, 0)))).toEqual([1200, 0]);
            expect(move(board(0, 0), 1050, 0, beside(board(2000, 0)))).toEqual([1050, 0]);
            expect(move(board(300, 500), -230, 0, beside())).toEqual([0, 500]);
            expect(move(board(300, 500), 0, -430, beside())).toEqual([300, 0]);
            // On top of the other one, left edges in one line.
            expect(move(board(0, 0), 1950, 850, beside(board(2000, 0)))).toEqual([2000, 800]);
        });

        it('waits at the edge of another thing and passes it when the finger is far enough', () => {
            const around = beside(board(1500, 0, { height: { mm: 2600, measured: true } }));
            expect(move(board(0, 0), 1000, 0, around)).toEqual([700, 0]);
            expect(move(board(0, 0), 2000, 0, around)).toEqual([2300, 0]);
        });

        it('lies over another thing only when one of them may', () => {
            const free = { overlaps: true };
            expect(move(board(0, 0, free), 1550, 0, beside(board(1400, 0, { width: { mm: 700, measured: false } })))).toEqual([1550, 0]);
            expect(move(board(0, 0), 1550, 0, beside(board(1400, 0, { ...free, width: { mm: 480, measured: false } })))).toEqual([1550, 0]);
        });

        it('an edge sticks to the next thing and stops there', () => {
            const around = beside(board(2000, 0));
            expect(dragEdge(board(0, 0), 'right', 1130, around).object!.width.mm).toBe(2000);
            expect(dragEdge(board(0, 0), 'right', 3000, around).object!.width.mm).toBe(2000);
            // The other one hangs higher, so it is not in the way.
            expect(dragEdge(board(0, 0), 'right', 3300, beside(board(2000, 900))).object!.width.mm).toBe(4000);
        });

        it('never ends on top of another thing, wherever it is dragged', () => {
            const random = randomFrom(7);
            // The drawn wall is hardly ever a whole number of millimetres.
            const long = 4000.4;
            const at = (max: number) => Math.round(random() * max);
            for (let i = 0; i < 300; i += 1) {
                const start = room();
                const wall = start.walls[0]!.id;
                let full = start;
                for (const kind of ['window', 'custom', 'pipebox', 'custom', 'socket'] as const) full = addObject(full, wall, kind, long, newId);
                full = changeObject(full, wall, full.walls[0]!.objects[1]!.id, (object) => measureFrom(object, 'right', long));
                for (let k = 0; k < 4; k += 1) {
                    const { objects } = full.walls[0]!;
                    const object = objects[at(4)]!;
                    const around = { ...beside(...objects.filter((other) => other !== object)), length: long };
                    const moved =
                        k % 2 === 0
                            ? moveObject(object, { x: at(6000) - 3000, y: at(4000) - 2000 }, around).object!
                            : dragEdge(object, (['left', 'right', 'top', 'bottom'] as const)[at(3)]!, at(4000) - 2000, around).object!;
                    full = changeObject(full, wall, object.id, () => moved);
                }
                const boxes = full.walls[0]!.objects.map((object) => placeObject(object, long));
                const crossing = boxes.flatMap((a, n) => boxes.slice(n + 1).filter((b) => overlap(a, b)));
                expect(crossing, `round ${i}`).toEqual([]);
            }
        });
    });
});

describe('one number', () => {
    it('is written to its place, and a diagonal is found by its corners in any order', () => {
        const start = room();
        const [a, , c] = start.walls.map(({ id }) => id) as [string, string, string];
        const place: NumberPlace = { what: 'diagonal', from: a, to: c };
        const once = setNumber(start, place, 5000, true, newId);
        const twice = setNumber(once, { ...place, from: c, to: a }, 5010, true, newId);
        expect(twice.diagonals).toEqual([{ id: once.diagonals[0]!.id, from: a, to: c, mm: 5010 }]);
        expect(setNumber(start, { what: 'angle', wall: a }, 895, true, newId).walls[0]!.corner).toEqual({ tenths: 895, measured: true });
        expect(setNumber(start, { what: 'ceiling' }, 2700, true, newId).ceiling).toEqual({ mm: 2700, measured: true });
    });
});
