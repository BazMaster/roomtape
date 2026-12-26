import { areNeighbours, LIMITS, type Diagonal, type ObjectKind, type Room, type Wall, type WallObject } from './model';
import { freePlace, obstacles, placeObject, USUAL_SIZE } from './objects';

/**
 * Every change of the room is a function from the old room to a new one. The old
 * one is never touched, which is what makes undo simple. An impossible change
 * returns the same object, so the caller can see that nothing happened.
 */

export type NewId = () => string;

const guess = (mm: number) => ({ mm, measured: false });

function makeWall(id: string, mm: number, tenths: number): Wall {
    return { id, corner: { tenths, measured: false }, length: guess(mm), repeats: [], objects: [] };
}

export type Shape = 'rectangle' | 'l-shape';

export function createRoom(shape: Shape, name: string, newId: NewId): Room {
    const sides: [mm: number, tenths: number][] =
        shape === 'rectangle'
            ? [
                  [4000, 900],
                  [3000, 900],
                  [4000, 900],
                  [3000, 900],
              ]
            : [
                  [4500, 900],
                  [2000, 900],
                  [2000, 900],
                  [1800, 2700],
                  [2500, 900],
                  [3800, 900],
              ];
    return {
        id: newId(),
        name,
        ceiling: guess(2600),
        tolerance: { mm: 5, tenths: 5 },
        walls: sides.map(([mm, tenths]) => makeWall(newId(), mm, tenths)),
        diagonals: [],
    };
}

export function changeWall(room: Room, wallId: string, change: (wall: Wall) => Wall): Room {
    return { ...room, walls: room.walls.map((wall) => (wall.id === wallId ? change(wall) : wall)) };
}

export function changeObject(
    room: Room,
    wallId: string,
    objectId: string,
    change: (object: WallObject) => WallObject,
): Room {
    return changeWall(room, wallId, (wall) => ({
        ...wall,
        objects: wall.objects.map((object) => (object.id === objectId ? change(object) : object)),
    }));
}

/** Objects stay where they are on the wall, each on the part that holds its middle. */
function shareObjects(wall: Wall, drawnLength: number, cut: number): { left: WallObject[]; right: WallObject[] } {
    const onLeft = (object: WallObject): boolean => {
        const box = placeObject(object, drawnLength);
        return (box.left + box.right) / 2 <= cut;
    };
    return {
        left: wall.objects.filter(onLeft).map((object) => measureFrom(object, 'left', drawnLength)),
        right: wall.objects
            .filter((object) => !onLeft(object))
            .map((object) => measureFrom(object, 'right', drawnLength)),
    };
}

/**
 * Splits a wall in two with a straight corner in between. The two parts are
 * guesses again: the measured length belonged to the whole wall.
 */
export function splitWall(room: Room, wallId: string, drawnLength: number, newId: NewId): Room {
    if (room.walls.length + 1 > LIMITS.wallsMax || drawnLength < 2) return room;
    const first = Math.floor(drawnLength / 2);
    return replaceWall(room, wallId, (wall) => {
        const objects = shareObjects(wall, drawnLength, first);
        return [
            { ...wall, length: guess(first), repeats: [], objects: objects.left },
            { ...makeWall(newId(), Math.round(drawnLength) - first, 1800), objects: objects.right },
        ];
    });
}

/** Adds a step into the room: the second half of the wall stands `depth` closer to you. */
export function addStep(room: Room, wallId: string, drawnLength: number, depth: number, newId: NewId): Room {
    if (room.walls.length + 2 > LIMITS.wallsMax || drawnLength < 2) return room;
    const first = Math.floor(drawnLength / 2);
    // The step takes its depth from the next wall. A measured wall is left alone.
    const next = room.walls[(room.walls.findIndex(({ id }) => id === wallId) + 1) % room.walls.length]!;
    const shorter = changeWall(room, next.id, (wall) =>
        wall.length.measured || wall.length.mm <= depth ? wall : { ...wall, length: guess(wall.length.mm - depth) },
    );
    return replaceWall(shorter, wallId, (wall) => {
        const objects = shareObjects(wall, drawnLength, first);
        return [
            { ...wall, length: guess(first), repeats: [], objects: objects.left },
            makeWall(newId(), depth, 900),
            { ...makeWall(newId(), Math.round(drawnLength) - first, 2700), objects: objects.right },
        ];
    });
}

function replaceWall(room: Room, wallId: string, parts: (wall: Wall) => Wall[]): Room {
    return { ...room, walls: room.walls.flatMap((wall) => (wall.id === wallId ? parts(wall) : [wall])) };
}

/**
 * Removes the corner where the wall starts and joins the wall with the one before.
 * Objects of the removed wall go too, and so do diagonals that ended in this corner.
 */
export function removeCorner(room: Room, wallId: string, joinedLength: number): Room {
    const index = room.walls.findIndex((wall) => wall.id === wallId);
    if (index === -1 || room.walls.length <= LIMITS.wallsMin) return room;
    const previous = room.walls[(index + room.walls.length - 1) % room.walls.length]!;
    const walls = room.walls
        .filter((wall) => wall.id !== wallId)
        .map((wall) =>
            wall.id === previous.id
                ? { ...wall, length: guess(Math.max(1, Math.round(joinedLength))), repeats: [] }
                : wall,
        );
    const place = (id: string): number => walls.findIndex((wall) => wall.id === id);
    const diagonals = room.diagonals.filter(
        ({ from, to }) => from !== wallId && to !== wallId && !areNeighbours(walls.length, place(from), place(to)),
    );
    return { ...room, walls, diagonals };
}

/** The first pair of corners without a control measurement, or null when all are used. */
export function freeDiagonal(room: Room): Pick<Diagonal, 'from' | 'to'> | null {
    if (room.diagonals.length >= LIMITS.diagonalsMax) return null;
    for (let a = 0; a < room.walls.length; a += 1) {
        for (let b = a + 2; b < room.walls.length; b += 1) {
            const pair = { from: room.walls[a]!.id, to: room.walls[b]!.id };
            if (canAddDiagonal(room, pair.from, pair.to)) return pair;
        }
    }
    return null;
}

export function canAddDiagonal(room: Room, from: string, to: string): boolean {
    const a = room.walls.findIndex((wall) => wall.id === from);
    const b = room.walls.findIndex((wall) => wall.id === to);
    if (a === -1 || b === -1 || areNeighbours(room.walls.length, a, b)) return false;
    return !room.diagonals.some((d) => (d.from === from && d.to === to) || (d.from === to && d.to === from));
}

/** Puts a new thing where nothing else is. On a full wall it lies over the others, and the check says so. */
export function addObject(room: Room, wallId: string, kind: ObjectKind, drawnLength: number, newId: NewId): Room {
    const wall = room.walls.find(({ id }) => id === wallId);
    if (!wall || wall.objects.length >= LIMITS.objectsMax) return room;
    const size = USUAL_SIZE[kind];
    const width = Math.min(size.width, Math.max(1, Math.floor(drawnLength)));
    const bottom = Math.min(size.bottom, room.ceiling.mm - 1);
    const height = Math.min(size.height, room.ceiling.mm - bottom);
    const solid = obstacles({ overlaps: false }, wall.objects, drawnLength);
    // A door stands on the floor.
    const place = freePlace({ width, height, bottom }, solid, drawnLength, room.ceiling.mm, kind !== 'door') ?? {
        left: (drawnLength - width) / 2,
        bottom,
    };
    const object: WallObject = {
        id: newId(),
        kind,
        name: null,
        overlaps: false,
        from: 'left',
        offset: guess(Math.max(0, Math.round(place.left))),
        bottom: guess(place.bottom),
        width: guess(width),
        height: guess(height),
        depth: size.depth === null ? null : guess(size.depth),
    };
    return changeWall(room, wallId, (old) => ({ ...old, objects: [...old.objects, object] }));
}

/** Changes the corner an object is measured from without moving it. The new offset was not measured. */
export function measureFrom(object: WallObject, from: 'left' | 'right', drawnLength: number): WallObject {
    if (object.from === from) return object;
    const offset = Math.round(drawnLength - object.offset.mm - object.width.mm);
    return { ...object, from, offset: guess(Math.max(0, offset)) };
}
