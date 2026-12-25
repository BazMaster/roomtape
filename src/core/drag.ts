import type { Analysis, ObjectField } from './analysis';
import { crossingWalls, DEGREE, distance, insideAngle, type Point } from './geometry';
import { LIMITS, type Length, type Room, type WallObject } from './model';
import { placeObject } from './objects';
import type { NumberKey } from './outline';

/**
 * What a finger may change. One rule holds everywhere: dragging changes guesses only.
 * If a number that somebody measured would have to change, nothing moves and the
 * caller learns which number holds it.
 */

/** Dragging goes in steps of a centimetre: a finger is not more exact than that. */
const STEP = 10;
const WALL_MIN = 100;
const OBJECT_MIN = 20;
/** Below this sine a neighbour runs almost along the wall, so it cannot be stretched to follow. */
const ALMOST_STRAIGHT = 0.2;

const toStep = (mm: number): number => Math.round(mm / STEP) * STEP;
const between = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const guess = (mm: number): Length => ({ mm, measured: false });

// --- walls ----------------------------------------------------------------------------------

function direction(a: Point, b: Point): Point {
    const length = Math.max(distance(a, b), 1e-9);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
}

/** Points out of the room, away from the wall. */
export function outward(corners: readonly Point[], wall: number): Point {
    const along = direction(corners[wall]!, corners[(wall + 1) % corners.length]!);
    return { x: -along.y, y: along.x };
}

/**
 * Moves a wall parallel to itself. The neighbours get longer or shorter and keep their
 * directions, so the corners keep their angles. A neighbour that runs straight on has to turn.
 */
function shiftWall(corners: readonly Point[], wall: number, by: number): Point[] {
    const n = corners.length;
    const [start, end] = [wall, (wall + 1) % n];
    const out = outward(corners, wall);
    const neighbour = (corner: number, beyond: number) => {
        const along = direction(corners[beyond]!, corners[corner]!);
        // How far the wall moves out when this neighbour gets longer by 1.
        const speed = along.x * out.x + along.y * out.y;
        return { along, speed, length: distance(corners[beyond]!, corners[corner]!), bends: Math.abs(speed) < ALMOST_STRAIGHT };
    };
    const before = neighbour(start, (wall + n - 1) % n);
    const after = neighbour(end, (wall + 2) % n);
    // Choose the shift so that a neighbour gets a round length.
    const guide = [before, after].find(({ bends }) => !bends);
    const shift = guide ? (toStep(guide.length + by / guide.speed) - guide.length) * guide.speed : toStep(by);
    const follow = (corner: number, { along, speed, bends }: typeof before): Point => {
        const step = bends ? out : { x: along.x / speed, y: along.y / speed };
        return { x: corners[corner]!.x + step.x * shift, y: corners[corner]!.y + step.y * shift };
    };
    return corners.map((point, i) => (i === start ? follow(i, before) : i === end ? follow(i, after) : point));
}

function anglesOf(corners: readonly Point[]): number[] {
    const n = corners.length;
    return corners.map((at, i) => (insideAngle(corners[(i + n - 1) % n]!, at, corners[(i + 1) % n]!) / DEGREE) * 10);
}

function lengthsOf(corners: readonly Point[]): number[] {
    return corners.map((point, i) => distance(point, corners[(i + 1) % corners.length]!));
}

/** The first number that is not a free guess and would have to change. */
function lockOf(room: Room, analysis: Analysis, moved: readonly Point[]): NumberKey | null {
    const { lengths, angles } = analysis.outline;
    const [newLengths, newAngles] = [lengthsOf(moved), anglesOf(moved)];
    for (const [i, wall] of room.walls.entries()) {
        const keys: [NumberKey, boolean][] = [
            [`length:${wall.id}`, Math.abs(newLengths[i]! - lengths[i]!) > 0.5],
            [`angle:${wall.id}`, Math.abs(newAngles[i]! - angles[i]!) > 0.5],
        ];
        for (const [key, changes] of keys) {
            if (changes && analysis.numbers.get(key)!.status !== 'assumed') return key;
        }
    }
    return null;
}

function isRoom(before: readonly Point[], after: readonly Point[]): boolean {
    const lengths = lengthsOf(before);
    const fits = lengthsOf(after).every((length, i) => {
        const [a, b] = [direction(before[i]!, before[(i + 1) % before.length]!), direction(after[i]!, after[(i + 1) % after.length]!)];
        // A wall that turned around was pushed through its own end.
        return a.x * b.x + a.y * b.y > 0 && length >= Math.min(WALL_MIN, lengths[i]!) - 0.5 && length <= LIMITS.lengthMax;
    });
    return fits && crossingWalls(after).length <= crossingWalls(before).length;
}

export type WallDrag = { corners: Point[]; lock: null } | { corners: null; lock: NumberKey | null };

/**
 * `move` is how far the finger went in the room, in millimetres. With one wall it moves that
 * wall; with two neighbours it moves the corner between them. `lock` names the number that
 * holds the walls. Without corners and without a lock the walls simply cannot go there.
 */
export function dragWalls(room: Room, analysis: Analysis, walls: readonly number[], move: Point): WallDrag {
    const start = analysis.outline.corners;
    let corners: Point[] = start;
    let lock: NumberKey | null = null;
    let free = false;
    for (const wall of walls) {
        const held = lockOf(room, analysis, shiftWall(start, wall, 5 * STEP));
        if (held) {
            lock ??= held;
            continue;
        }
        free = true;
        const out = outward(start, wall);
        corners = shiftWall(corners, wall, move.x * out.x + move.y * out.y);
    }
    if (!free) return { corners: null, lock };
    return isRoom(start, corners) ? { corners, lock: null } : { corners: null, lock: null };
}

/** Writes the dragged outline into the guesses. Measured numbers stay as they are. */
export function applyCorners(room: Room, analysis: Analysis, corners: readonly Point[]): Room {
    const [lengths, angles] = [lengthsOf(corners), anglesOf(corners)];
    return {
        ...room,
        walls: room.walls.map((wall, i) => ({
            ...wall,
            length: wall.length.measured ? wall.length : guess(Math.round(lengths[i]!)),
            corner:
                wall.corner.measured || Math.abs(angles[i]! - analysis.outline.angles[i]!) < 0.5
                    ? wall.corner
                    : { tenths: Math.round(angles[i]!), measured: false },
        })),
    };
}

// --- things on walls ------------------------------------------------------------------------

export type Edge = 'left' | 'right' | 'top' | 'bottom';

/** The dragged thing, or the measured field that holds it. */
export type ObjectDrag = { object: WallObject; lock: null } | { object: null; lock: ObjectField };

function change(object: WallObject, values: Partial<Record<ObjectField, number>>): ObjectDrag {
    const next = { ...object };
    for (const [field, mm] of Object.entries(values) as [ObjectField, number][]) {
        const old = object[field]!;
        if (old.mm === mm) continue;
        if (old.measured) return { object: null, lock: field };
        next[field] = guess(mm);
    }
    return { object: next, lock: null };
}

/** Moves along the wall. `by` is positive to the right. */
export function slideObject(object: WallObject, by: number, wallLength: number): ObjectDrag {
    const most = Math.max(0, Math.floor(wallLength - object.width.mm));
    const wanted = object.offset.mm + (object.from === 'left' ? by : -by);
    return change(object, { offset: between(toStep(wanted), 0, most) });
}

/** Moves up and down. */
export function liftObject(object: WallObject, by: number, ceiling: number): ObjectDrag {
    const most = Math.max(0, ceiling - object.height.mm);
    return change(object, { bottom: between(toStep(object.bottom.mm + by), 0, most) });
}

/** Moves one edge, the opposite edge stays. `by` is positive to the right and up. */
export function dragEdge(object: WallObject, edge: Edge, by: number, wallLength: number, ceiling: number): ObjectDrag {
    const [width, height] = [object.width.mm, object.height.mm];
    const box = placeObject(object, wallLength);
    if (edge === 'left' || edge === 'right') {
        const space = Math.floor(edge === 'left' ? box.right : wallLength - box.left);
        const next = between(toStep(width + (edge === 'right' ? by : -by)), OBJECT_MIN, Math.max(space, OBJECT_MIN));
        // The distance changes only when the edge next to the corner moves.
        return change(object, { width: next, offset: object.offset.mm + (edge === object.from ? width - next : 0) });
    }
    const space = edge === 'top' ? ceiling - box.bottom : box.top;
    const next = between(toStep(height + (edge === 'top' ? by : -by)), OBJECT_MIN, Math.max(space, OBJECT_MIN));
    return change(object, { height: next, bottom: object.bottom.mm + (edge === 'bottom' ? height - next : 0) });
}
