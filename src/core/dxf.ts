import type { Analysis } from './analysis';
import { shownValue } from './analysis';
import { centre, type Point } from './geometry';
import { wallLetter, type Room } from './model';
import { isOpening, placeObject } from './objects';

/**
 * The floor plan as DXF R12, the oldest widely read text version of DXF.
 * One drawing unit is one millimetre. R12 has no field for units, so a comment says so.
 *
 * A length that nobody measured is written with "~" and on its own layer: the
 * drawing must not look more certain than the survey was. A length that disagrees
 * with the others is written with "?" and with the length that was drawn instead.
 */

const LAYERS = [
    { name: 'WALLS', colour: 7 },
    { name: 'OPENINGS', colour: 5 },
    { name: 'SERVICES', colour: 1 },
    { name: 'OBJECTS', colour: 8 },
    { name: 'CONTROL', colour: 3 },
    { name: 'DIM_MEASURED', colour: 7 },
    { name: 'DIM_ASSUMED', colour: 30 },
    { name: 'DIM_CONFLICT', colour: 1 },
] as const;

type LayerName = (typeof LAYERS)[number]['name'];

/** DXF is a list of pairs: a number that says what follows, then the value. */
type Pair = [code: number, value: string | number];

const round = (value: number): number => Math.round(value * 10) / 10 + 0;

function line(layer: LayerName, a: Point, b: Point): Pair[] {
    return [
        [0, 'LINE'],
        [8, layer],
        [10, round(a.x)],
        [20, round(a.y)],
        [30, 0],
        [11, round(b.x)],
        [21, round(b.y)],
        [31, 0],
    ];
}

function text(layer: LayerName, at: Point, value: string, angle: number): Pair[] {
    return [
        [0, 'TEXT'],
        [8, layer],
        [10, round(at.x)],
        [20, round(at.y)],
        [30, 0],
        [40, 100],
        [1, value],
        [50, round(angle)],
        // Centred: 72 and 73 say how, 11/21/31 say where.
        [72, 1],
        [11, round(at.x)],
        [21, round(at.y)],
        [31, 0],
        [73, 2],
    ];
}

/** Text must not stand on its head. */
function readableAngle(a: Point, b: Point): number {
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return angle > 90.05 ? angle - 180 : angle <= -89.95 ? angle + 180 : angle;
}

export function toDxf(room: Room, analysis: Analysis): string {
    const { corners, lengths } = analysis.outline;
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const pairs: Pair[] = [
        [999, 'RoomTape floor plan. Units: millimetres'],
        [0, 'SECTION'],
        [2, 'HEADER'],
        [9, '$ACADVER'],
        [1, 'AC1009'],
        [9, '$EXTMIN'],
        [10, round(Math.min(...xs))],
        [20, round(Math.min(...ys))],
        [30, 0],
        [9, '$EXTMAX'],
        [10, round(Math.max(...xs))],
        [20, round(Math.max(...ys))],
        [30, 0],
        [0, 'ENDSEC'],
        [0, 'SECTION'],
        [2, 'TABLES'],
        [0, 'TABLE'],
        [2, 'LTYPE'],
        [70, 1],
        [0, 'LTYPE'],
        [2, 'CONTINUOUS'],
        [70, 0],
        [3, 'Solid line'],
        [72, 65],
        [73, 0],
        [40, 0],
        [0, 'ENDTAB'],
        [0, 'TABLE'],
        [2, 'LAYER'],
        [70, LAYERS.length],
        ...LAYERS.flatMap(({ name, colour }): Pair[] => [
            [0, 'LAYER'],
            [2, name],
            [70, 0],
            [62, colour],
            [6, 'CONTINUOUS'],
        ]),
        [0, 'ENDTAB'],
        [0, 'ENDSEC'],
        [0, 'SECTION'],
        [2, 'ENTITIES'],
    ];

    room.walls.forEach((wall, i) => {
        const a = corners[i]!;
        const b = corners[(i + 1) % corners.length]!;
        const length = lengths[i]!;
        const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
        /** A point `along` the wall and `out` of the room (negative is inside). */
        const at = (along: number, out: number): Point => ({
            x: a.x + ux * along - uy * out,
            y: a.y + uy * along + ux * out,
        });
        pairs.push(...line('WALLS', a, b));

        const state = analysis.numbers.get(`length:${wall.id}`)!;
        const known = state.status !== 'assumed';
        const label = state.withinTolerance
            ? `${wallLetter(i)} ${known ? '' : '~'}${shownValue(state)}`
            : `${wallLetter(i)} ?${state.typed} (${Math.round(length)})`;
        const layer = !state.withinTolerance ? 'DIM_CONFLICT' : known ? 'DIM_MEASURED' : 'DIM_ASSUMED';
        pairs.push(...text(layer, at(length / 2, 200), label, readableAngle(a, b)));

        for (const object of wall.objects) {
            const box = placeObject(object, length);
            const layer = isOpening(object.kind) ? 'OPENINGS' : object.kind === 'custom' ? 'OBJECTS' : 'SERVICES';
            // Openings are drawn outwards, everything else into the room.
            const out = isOpening(object.kind) ? 100 : -(object.depth?.mm ?? 40);
            const outline = [at(box.left, 0), at(box.left, out), at(box.right, out), at(box.right, 0)];
            for (let k = 0; k < 3; k += 1) pairs.push(...line(layer, outline[k]!, outline[k + 1]!));
        }
    });

    for (const diagonal of room.diagonals) {
        const from = corners[room.walls.findIndex((wall) => wall.id === diagonal.from)]!;
        const to = corners[room.walls.findIndex((wall) => wall.id === diagonal.to)]!;
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        pairs.push(...line('CONTROL', from, to), ...text('CONTROL', middle, String(diagonal.mm), readableAngle(from, to)));
    }

    const middle = centre(corners);
    const height = `H ${room.ceiling.measured ? '' : '~'}${room.ceiling.mm}`;
    pairs.push(...text(room.ceiling.measured ? 'DIM_MEASURED' : 'DIM_ASSUMED', middle, height, 0));
    pairs.push([0, 'ENDSEC'], [0, 'EOF']);
    return `${pairs.map(([code, value]) => `${String(code).padStart(3)}\r\n${value}`).join('\r\n')}\r\n`;
}
