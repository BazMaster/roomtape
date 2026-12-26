import type { ObjectKind, Room, Wall, WallObject } from './model';
import type { Outline } from './outline';

/** A rectangle on a wall. `left` is counted from the left end, seen from inside the room. */
export interface Rectangle {
    left: number;
    right: number;
    bottom: number;
    top: number;
}

export type ObjectProblem =
    | { problem: 'outside'; wall: string; object: string; edge: 'left' | 'right' | 'bottom' | 'top'; by: number }
    | { problem: 'overlap'; wall: string; object: string; other: string };

/** Uses the drawn wall length, so an offset from the right corner follows the real corner. */
export function placeObject(object: WallObject, wallLength: number): Rectangle {
    const left =
        object.from === 'left' ? object.offset.mm : wallLength - object.offset.mm - object.width.mm;
    return {
        left,
        right: left + object.width.mm,
        bottom: object.bottom.mm,
        top: object.bottom.mm + object.height.mm,
    };
}

/** Touching edges are fine. Half a millimetre hides rounding: distances are whole, the drawn wall is not. */
const SLACK = 0.51;

export function overlap(a: Rectangle, b: Rectangle): boolean {
    return (
        a.left < b.right - SLACK && b.left < a.right - SLACK && a.bottom < b.top - SLACK && b.bottom < a.top - SLACK
    );
}

/** The things that stand in the way of this one. Things that may overlap do not. */
export function obstacles(object: Pick<WallObject, 'overlaps'>, others: readonly WallObject[], wallLength: number): Rectangle[] {
    if (object.overlaps) return [];
    return others.filter((other) => !other.overlaps).map((other) => placeObject(other, wallLength));
}

/**
 * The free place for a new thing that is nearest to the middle of the wall. Beside another
 * thing it touches it. First at the usual height, then higher and lower if `anyHeight` allows it.
 */
export function freePlace(
    size: { width: number; height: number; bottom: number },
    solid: readonly Rectangle[],
    wallLength: number,
    ceiling: number,
    anyHeight: boolean,
): { left: number; bottom: number } | null {
    const middle = (wallLength - size.width) / 2;
    const near = (goal: number, places: number[], max: number): number[] =>
        places.filter((at) => at >= 0 && at <= max).sort((a, b) => Math.abs(a - goal) - Math.abs(b - goal));
    const beside = near(middle, [middle, ...solid.flatMap((box) => [box.left - size.width, box.right])], wallLength - size.width);
    const levels = anyHeight ? solid.flatMap((box) => [box.top, box.bottom - size.height]) : [];
    for (const bottom of near(size.bottom, [size.bottom, ...levels], ceiling - size.height)) {
        for (const left of beside) {
            const box = { left, right: left + size.width, bottom, top: bottom + size.height };
            if (!solid.some((other) => overlap(box, other))) return { left, bottom };
        }
    }
    return null;
}

function checkWall(wall: Wall, length: number, ceiling: number): ObjectProblem[] {
    const problems: ObjectProblem[] = [];
    const placed = wall.objects.map((object) => ({ object, box: placeObject(object, length) }));
    placed.forEach(({ object, box }, i) => {
        const over = {
            left: -box.left,
            right: box.right - length,
            bottom: -box.bottom,
            top: box.top - ceiling,
        };
        for (const edge of ['left', 'right', 'bottom', 'top'] as const) {
            if (over[edge] > 0.5) {
                problems.push({ problem: 'outside', wall: wall.id, object: object.id, edge, by: Math.round(over[edge]) });
            }
        }
        for (const other of placed.slice(i + 1)) {
            if (!object.overlaps && !other.object.overlaps && overlap(box, other.box)) {
                problems.push({ problem: 'overlap', wall: wall.id, object: object.id, other: other.object.id });
            }
        }
    });
    return problems;
}

export function checkObjects(room: Room, outline: Outline): ObjectProblem[] {
    return room.walls.flatMap((wall, i) => checkWall(wall, outline.lengths[i]!, room.ceiling.mm));
}

interface Size {
    bottom: number;
    width: number;
    height: number;
    depth: number | null;
}

/** Usual sizes to start from. They are added as "assumed" until somebody measures them. */
export const USUAL_SIZE: Record<ObjectKind, Size> = {
    door: { bottom: 0, width: 800, height: 2050, depth: null },
    window: { bottom: 900, width: 1200, height: 1400, depth: null },
    socket: { bottom: 300, width: 80, height: 80, depth: null },
    water: { bottom: 500, width: 150, height: 80, depth: null },
    gas: { bottom: 700, width: 60, height: 60, depth: null },
    vent: { bottom: 2200, width: 150, height: 150, depth: null },
    pipebox: { bottom: 0, width: 200, height: 2500, depth: 150 },
    // A furniture board, the usual start for an own object.
    custom: { bottom: 0, width: 800, height: 800, depth: 18 },
};

/** Only doors and windows are holes in the wall. */
export function isOpening(kind: ObjectKind): boolean {
    return kind === 'door' || kind === 'window';
}
