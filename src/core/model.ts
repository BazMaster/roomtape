/**
 * The room as the person measured it.
 *
 * Precision: a typed length is a whole number of millimetres, a typed angle is a
 * whole number of tenths of a degree. Calculated corner positions are ordinary
 * floating point millimetres and are rounded only when shown or exported.
 */

/** A length and whether somebody really measured it or it is still a guess. */
export interface Length {
    mm: number;
    measured: boolean;
}

export interface Angle {
    /** Inside angle of the corner in tenths of a degree: 900 is a right angle. */
    tenths: number;
    measured: boolean;
}

/** A second reading of the same wall, taken at another height. */
export interface Repeat {
    id: string;
    mm: number;
    atHeight: number;
}

export const OBJECT_KINDS = ['door', 'window', 'socket', 'water', 'gas', 'vent', 'pipebox', 'custom'] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export interface WallObject {
    id: string;
    kind: ObjectKind;
    /** Null: it is called by its kind. */
    name: string | null;
    /** It may lie over other things on purpose, for example a board in front of a socket. */
    overlaps: boolean;
    /** The corner the offset is measured from, as seen from inside the room. */
    from: 'left' | 'right';
    offset: Length;
    bottom: Length;
    width: Length;
    height: Length;
    /** How far a boxed pipe or an own object comes into the room. Null for flat things. */
    depth: Length | null;
}

/** A wall and the corner where it starts (its left end, seen from inside). */
export interface Wall {
    id: string;
    corner: Angle;
    length: Length;
    repeats: Repeat[];
    objects: WallObject[];
}

/** A control measurement between two corners. A corner is named by the wall that starts there. */
export interface Diagonal {
    id: string;
    from: string;
    to: string;
    mm: number;
}

export interface Tolerance {
    mm: number;
    tenths: number;
}

export interface Room {
    id: string;
    name: string;
    ceiling: Length;
    tolerance: Tolerance;
    /** In order, clockwise as seen from above. The last wall ends at the first corner. */
    walls: Wall[];
    diagonals: Diagonal[];
}

/** One place for every limit. The editor, the importer and the tests all use it. */
export const LIMITS = {
    lengthMin: 1,
    lengthMax: 50_000,
    angleMin: 50,
    angleMax: 3_550,
    ceilingMin: 500,
    ceilingMax: 10_000,
    wallsMin: 3,
    wallsMax: 16,
    diagonalsMax: 30,
    repeatsMax: 5,
    objectsMax: 30,
    nameMax: 80,
    objectNameMax: 40,
    toleranceMmMax: 100,
    toleranceTenthsMax: 100,
    fileBytes: 1_000_000,
} as const;

/** Only these come into the room so far that their depth is asked for. */
export function hasDepth(kind: ObjectKind): boolean {
    return kind === 'pipebox' || kind === 'custom';
}

export function isLength(value: number, min: number = LIMITS.lengthMin, max: number = LIMITS.lengthMax): boolean {
    return Number.isInteger(value) && value >= min && value <= max;
}

export function wallIndex(room: Room, wallId: string): number {
    return room.walls.findIndex((wall) => wall.id === wallId);
}

/** Wall 0 is "A", wall 1 is "B". The limit of walls fits into one letter. */
export function wallLetter(index: number): string {
    return String.fromCharCode(65 + index);
}

/** Corners next to each other are joined by a wall, so there is no diagonal between them. */
export function areNeighbours(count: number, a: number, b: number): boolean {
    const step = Math.abs(a - b);
    return step <= 1 || step === count - 1;
}
