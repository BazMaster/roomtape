import { DEGREE, distance, insideAngle, type Point } from './geometry';
import type { Room } from './model';
import { settle, type Rule } from './solver';

/** Names one number of the room: a wall length, a corner angle or a diagonal. */
export type NumberKey = `length:${string}` | `angle:${string}` | `diagonal:${string}`;

export interface NamedRule {
    key: NumberKey;
    measured: boolean;
    rule: Rule;
}

export interface Outline {
    /** Corner i is the left end of wall i. Corner 0 is the origin, wall 0 lies on the x axis. */
    corners: Point[];
    /** Drawn wall lengths in millimetres, not rounded. */
    lengths: number[];
    /** Drawn inside angles in tenths of a degree, not rounded. */
    angles: number[];
    /** How much the numbers disagree in total. 0 when all of them fit. */
    tension: number;
    settled: boolean;
}

/**
 * The size of an ordinary reading error, from the tolerance in the settings.
 * Half a unit is added because typed numbers are rounded.
 */
export function readingError(room: Room): { mm: number; tenths: number } {
    return { mm: room.tolerance.mm + 0.5, tenths: room.tolerance.tenths + 0.5 };
}

/*
 * Spring strengths. A corner that is off by its tolerance pulls as hard as a length
 * that is off by its own. Assumed corners are 100 times weaker than measured numbers,
 * and assumed lengths are weaker still, so an unmeasured wall stretches before a corner bends.
 */
const MEASURED_LENGTH = 1;

function measuredAngle(room: Room): number {
    const { mm, tenths } = readingError(room);
    // The bounds keep the equations solvable with extreme settings, like 0° and 100 mm.
    return Math.min(Math.max(mm / ((tenths / 10) * DEGREE), 100), 5000);
}
/** Divided by the length itself: a long guess is a looser guess. */
const ASSUMED_LENGTH = 0.03;

/** With `without`, that number loses its "measured" status: what would the rest say? */
export function rulesOf(room: Room, without?: NumberKey): NamedRule[] {
    const rules: NamedRule[] = [];
    const count = room.walls.length;
    const angleWeight = measuredAngle(room);
    room.walls.forEach((wall, i) => {
        const lengthKey: NumberKey = `length:${wall.id}`;
        const lengthMeasured = wall.length.measured && lengthKey !== without;
        rules.push({
            key: lengthKey,
            measured: lengthMeasured,
            rule: {
                kind: 'distance',
                from: i,
                to: (i + 1) % count,
                target: wall.length.mm,
                weight: lengthMeasured ? MEASURED_LENGTH : ASSUMED_LENGTH / wall.length.mm,
            },
        });
        const angleKey: NumberKey = `angle:${wall.id}`;
        const angleMeasured = wall.corner.measured && angleKey !== without;
        rules.push({
            key: angleKey,
            measured: angleMeasured,
            rule: {
                kind: 'angle',
                at: i,
                target: (wall.corner.tenths / 10) * DEGREE,
                weight: angleMeasured ? angleWeight : angleWeight / 100,
            },
        });
    });
    for (const diagonal of room.diagonals) {
        const key: NumberKey = `diagonal:${diagonal.id}`;
        if (key === without) continue;
        rules.push({
            key,
            measured: true,
            rule: {
                kind: 'distance',
                from: room.walls.findIndex((wall) => wall.id === diagonal.from),
                to: room.walls.findIndex((wall) => wall.id === diagonal.to),
                target: diagonal.mm,
                weight: MEASURED_LENGTH,
            },
        });
    }
    return rules;
}

/**
 * Inside angles must add up to (n - 2) · 180°. What is missing goes to the
 * assumed corners. If every corner was measured, it is shared by all of them.
 */
function anglesThatAddUp(room: Room): number[] {
    const angles = room.walls.map((wall) => (wall.corner.tenths / 10) * DEGREE);
    const missing = (angles.length - 2) * Math.PI - angles.reduce((sum, angle) => sum + angle, 0);
    const assumed = room.walls.filter((wall) => !wall.corner.measured).length;
    return angles.map((angle, i) => {
        if (assumed === 0) return angle + missing / angles.length;
        return room.walls[i]!.corner.measured ? angle : angle + missing / assumed;
    });
}

/**
 * Walks along the walls using the typed numbers. Returns one point more than
 * there are corners: in a perfect room the last point is the first one again.
 */
export function walk(room: Room): Point[] {
    const angles = anglesThatAddUp(room);
    const points: Point[] = [{ x: 0, y: 0 }];
    let heading = 0;
    room.walls.forEach((wall, i) => {
        if (i > 0) heading -= Math.PI - angles[i]!;
        const last = points[i]!;
        points.push({
            x: last.x + wall.length.mm * Math.cos(heading),
            y: last.y + wall.length.mm * Math.sin(heading),
        });
    });
    return points;
}

/** A first guess for the solver: the walk, with its gap shared out along the way. */
function firstGuess(room: Room): Point[] {
    const path = walk(room);
    const end = path.pop()!;
    const total = room.walls.reduce((sum, wall) => sum + wall.length.mm, 0);
    let walked = 0;
    const closed = path.map((point, i) => {
        if (i > 0) walked += room.walls[i - 1]!.length.mm;
        const share = walked / total;
        return { x: point.x - end.x * share, y: point.y - end.y * share };
    });
    // Turn the guess so that wall 0 lies on the x axis again.
    const turn = -Math.atan2(closed[1]!.y, closed[1]!.x);
    return closed.map(({ x, y }, i) => ({
        x: x * Math.cos(turn) - y * Math.sin(turn),
        y: i < 2 ? 0 : x * Math.sin(turn) + y * Math.cos(turn),
    }));
}

export function drawOutline(room: Room, without?: NumberKey): Outline {
    const rules = rulesOf(room, without).map((named) => named.rule);
    const { points, tension, settled } = settle(rules, firstGuess(room));
    const n = points.length;
    return {
        corners: points,
        lengths: points.map((p, i) => distance(p, points[(i + 1) % n]!)),
        angles: points.map((p, i) => (insideAngle(points[(i + n - 1) % n]!, p, points[(i + 1) % n]!) / DEGREE) * 10),
        tension,
        settled,
    };
}
