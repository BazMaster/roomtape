import type { Analysis, ObjectField } from './analysis';
import { crossingWalls, DEGREE, distance, insideAngle, type Point } from './geometry';
import { LIMITS, type Length, type Room, type WallObject } from './model';
import { obstacles, overlap, placeObject, type Rectangle } from './objects';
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

/** What is around the thing under the finger, in millimetres. */
export interface Surroundings {
    length: number;
    ceiling: number;
    others: readonly WallObject[];
    /** Edges closer than this jump together. */
    reach: number;
}

/** The nearest of the values that is close enough, or null. */
function magnet(value: number, targets: readonly number[], reach: number): number | null {
    const near = targets.filter((target) => Math.abs(target - value) <= reach);
    return near.length === 0 ? null : near.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a));
}

/**
 * Moves a thing. `by` is positive to the right and up. It sticks to the edges of other things,
 * the corners, the floor and the ceiling. It never stops on top of another thing: pushed against
 * it, it waits at the edge and appears on the other side when the finger is far enough.
 */
export function moveObject(object: WallObject, by: Point, around: Surroundings): ObjectDrag {
    const { length, ceiling, others, reach } = around;
    const [width, height] = [object.width.mm, object.height.mm];
    const box = placeObject(object, length);
    const all = others.map((other) => placeObject(other, length));
    const solid = obstacles(object, others, length);
    const sideways = object.kind === 'door' || Math.abs(by.x) >= Math.abs(by.y);
    const held = { x: object.offset.measured, y: object.bottom.measured || object.kind === 'door' };
    const most = { x: Math.max(0, length - width), y: Math.max(0, ceiling - height) };

    /** Where the finger wants it. A finger that moves sideways also shakes a little up and down: that is ignored. */
    const wantLeft = (): number => {
        if (held.x || (!sideways && Math.abs(by.x) <= reach)) return box.left;
        const left = box.left + by.x;
        const edges = all.flatMap((other) => [other.left, other.right, other.left - width, other.right - width]);
        const step = object.from === 'left' ? toStep(left) : length - width - toStep(length - width - left);
        return between(magnet(left, [0, most.x, ...edges], reach) ?? step, 0, most.x);
    };
    const wantBottom = (): number => {
        if (held.y || (sideways && Math.abs(by.y) <= reach)) return box.bottom;
        const bottom = box.bottom + by.y;
        const edges = all.flatMap((other) => [other.bottom, other.top, other.bottom - height, other.top - height]);
        return between(magnet(bottom, [0, most.y, ...edges], reach) ?? toStep(bottom), 0, most.y);
    };
    const wanted = { x: wantLeft(), y: wantBottom() };

    const inside = (max: number) => (at: number) => at >= 0 && at <= max;
    const lefts = held.x ? [] : solid.flatMap((other) => [other.left - width, other.right]).filter(inside(most.x));
    const bottoms = held.y ? [] : solid.flatMap((other) => [other.bottom - height, other.top]).filter(inside(most.y));
    let best: Point | null = null;
    let far = Infinity;
    for (const x of [wanted.x, ...lefts]) {
        for (const y of [wanted.y, ...bottoms]) {
            const away = Math.hypot(x - wanted.x, y - wanted.y);
            if (away >= far) continue;
            const there = { left: x, right: x + width, bottom: y, top: y + height };
            if (solid.some((other) => overlap(there, other))) continue;
            [best, far] = [{ x, y }, away];
        }
    }
    // No free place at all: it stays where it is.
    const to = best ?? { x: box.left, y: box.bottom };
    const still = Math.abs(to.x - box.left) < 0.5 && Math.abs(to.y - box.bottom) < 0.5;
    if (still && sideways && object.offset.measured) return { object: null, lock: 'offset' };
    if (still && !sideways && object.bottom.measured) return { object: null, lock: 'bottom' };
    if (still) return { object, lock: null };
    const offset = Math.round(object.from === 'left' ? to.x : length - width - to.x);
    return change(object, {
        offset: held.x ? object.offset.mm : Math.max(0, offset),
        bottom: held.y ? object.bottom.mm : Math.round(to.y),
    });
}

/** Moves one edge, the opposite edge stays. `by` is positive to the right and up. The edge stops at the next thing. */
export function dragEdge(object: WallObject, edge: Edge, by: number, around: Surroundings): ObjectDrag {
    const box = placeObject(object, around.length);
    const flat = edge === 'left' || edge === 'right';
    /** The two ends of a rectangle in the direction of the drag. */
    const ends = (item: Rectangle): [low: number, high: number] => (flat ? [item.left, item.right] : [item.bottom, item.top]);
    const [low, high] = ends(box);
    const size = flat ? object.width.mm : object.height.mm;
    const wallEnd = flat ? around.length : around.ceiling;
    const forward = edge === 'right' || edge === 'top';
    const [fixed, sign] = forward ? [low, 1] : [high, -1];

    // Only things that the growing side would really meet: beyond the edge and at the same height.
    const beyond = flat ? { left: -Infinity, right: Infinity } : { bottom: -Infinity, top: Infinity };
    const inTheWay = obstacles(object, around.others, around.length)
        .filter((other) => overlap({ ...box, ...beyond }, other) && !overlap(box, other))
        .map(ends)
        .filter(([from, to]) => (forward ? from > low : to < high));
    const limit = forward
        ? Math.min(wallEnd, ...inTheWay.map(([from]) => from))
        : Math.max(0, ...inTheWay.map(([, to]) => to));

    const lines = [0, wallEnd, ...around.others.flatMap((other) => ends(placeObject(other, around.length)))];
    const line = magnet(fixed + sign * size + by, lines, around.reach);
    const wanted = line === null ? toStep(size + sign * by) : Math.round((line - fixed) * sign);
    // Half a millimetre is only rounding of the drawn wall.
    const space = Math.floor((limit - fixed) * sign + 0.5);
    const next = between(wanted, OBJECT_MIN, Math.max(space, OBJECT_MIN));
    if (flat) {
        // The distance changes only when the edge next to the corner moves.
        return change(object, { width: next, offset: object.offset.mm + (edge === object.from ? size - next : 0) });
    }
    return change(object, { height: next, bottom: object.bottom.mm + (edge === 'bottom' ? size - next : 0) });
}
