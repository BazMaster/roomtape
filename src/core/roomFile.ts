import {
    areNeighbours,
    hasDepth,
    LIMITS,
    OBJECT_KINDS,
    type Angle,
    type Diagonal,
    type Length,
    type Repeat,
    type Room,
    type Wall,
    type WallObject,
} from './model';

/**
 * The JSON file of a room. Reading is strict: an unknown field, a wrong type or a
 * number outside the limits rejects the whole file. A survey that is read "almost
 * right" is worse than one that is not read at all.
 */

export const FILE_FORMAT = 'roomtape';
/** Version 2 added `name` and `overlaps` to things on walls. Version 1 is still read. */
export const FILE_VERSION = 2;
type Version = 1 | 2;

export type ReadProblem =
    | 'too-big'
    | 'not-json'
    | 'not-roomtape'
    | 'newer-version'
    | 'wrong-type'
    | 'unknown-field'
    | 'missing-field'
    | 'out-of-range'
    | 'duplicate'
    | 'broken-link';

export type ReadResult = { ok: true; room: Room } | { ok: false; problem: ReadProblem; path: string };

class FileError extends Error {
    constructor(
        readonly problem: ReadProblem,
        readonly path: string,
    ) {
        super(`${problem} at ${path}`);
    }
}

export function writeRoomFile(room: Room): string {
    return `${JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, room }, null, 2)}\n`;
}

export function readRoomFile(text: string): ReadResult {
    if (text.length > LIMITS.fileBytes) return { ok: false, problem: 'too-big', path: '' };
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return { ok: false, problem: 'not-json', path: '' };
    }
    return readRoomData(data);
}

/** Also used for rooms from the browser storage: old or damaged data must not break the app. */
export function readRoomData(data: unknown): ReadResult {
    try {
        if (!isRecord(data) || data.format !== FILE_FORMAT) throw new FileError('not-roomtape', '');
        if (typeof data.version === 'number' && data.version > FILE_VERSION) {
            throw new FileError('newer-version', 'version');
        }
        const version = data.version;
        if (version !== 1 && version !== FILE_VERSION) throw new FileError('not-roomtape', 'version');
        const file = fields(data, '', ['format', 'version', 'room']);
        return { ok: true, room: readRoom(file.room, 'room', version) };
    } catch (error) {
        if (error instanceof FileError) return { ok: false, problem: error.problem, path: error.path };
        throw error;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Checks that the object has exactly these fields. */
function fields<K extends string>(value: unknown, path: string, names: readonly K[]): Record<K, unknown> {
    if (!isRecord(value)) throw new FileError('wrong-type', path);
    const at = (name: string): string => (path === '' ? name : `${path}.${name}`);
    for (const name of names) if (!Object.hasOwn(value, name)) throw new FileError('missing-field', at(name));
    for (const name of Object.keys(value)) {
        if (!(names as readonly string[]).includes(name)) throw new FileError('unknown-field', at(name.slice(0, 40)));
    }
    return value as Record<K, unknown>;
}

function whole(value: unknown, path: string, min: number, max: number): number {
    if (typeof value !== 'number' || !Number.isInteger(value)) throw new FileError('wrong-type', path);
    if (value < min || value > max) throw new FileError('out-of-range', path);
    return value;
}

function yesNo(value: unknown, path: string): boolean {
    if (typeof value !== 'boolean') throw new FileError('wrong-type', path);
    return value;
}

function oneOf<T extends string>(value: unknown, path: string, allowed: readonly T[]): T {
    const found = allowed.find((item) => item === value);
    if (found === undefined) throw new FileError('wrong-type', path);
    return found;
}

function list<T>(value: unknown, path: string, min: number, max: number, read: (item: unknown, path: string) => T): T[] {
    if (!Array.isArray(value)) throw new FileError('wrong-type', path);
    if (value.length < min || value.length > max) throw new FileError('out-of-range', path);
    return value.map((item, i) => read(item, `${path}[${i}]`));
}

function readId(value: unknown, path: string): string {
    if (typeof value !== 'string' || !/^[\w-]{1,40}$/.test(value)) throw new FileError('wrong-type', path);
    return value;
}

function readLength(value: unknown, path: string, min: number = LIMITS.lengthMin, max: number = LIMITS.lengthMax): Length {
    const raw = fields(value, path, ['mm', 'measured']);
    return { mm: whole(raw.mm, `${path}.mm`, min, max), measured: yesNo(raw.measured, `${path}.measured`) };
}

function readAngle(value: unknown, path: string): Angle {
    const raw = fields(value, path, ['tenths', 'measured']);
    return {
        tenths: whole(raw.tenths, `${path}.tenths`, LIMITS.angleMin, LIMITS.angleMax),
        measured: yesNo(raw.measured, `${path}.measured`),
    };
}

function readRepeat(value: unknown, path: string): Repeat {
    const raw = fields(value, path, ['id', 'mm', 'atHeight']);
    return {
        id: readId(raw.id, `${path}.id`),
        mm: whole(raw.mm, `${path}.mm`, LIMITS.lengthMin, LIMITS.lengthMax),
        atHeight: whole(raw.atHeight, `${path}.atHeight`, 0, LIMITS.ceilingMax),
    };
}

const OBJECT_FIELDS = ['id', 'kind', 'from', 'offset', 'bottom', 'width', 'height', 'depth'] as const;

function readObject(value: unknown, path: string, version: Version): WallObject {
    const raw =
        version === 1
            ? { ...fields(value, path, OBJECT_FIELDS), name: null, overlaps: false }
            : fields(value, path, [...OBJECT_FIELDS, 'name', 'overlaps']);
    const kind = oneOf(raw.kind, `${path}.kind`, OBJECT_KINDS);
    if (hasDepth(kind) !== (raw.depth !== null)) throw new FileError('wrong-type', `${path}.depth`);
    return {
        id: readId(raw.id, `${path}.id`),
        kind,
        name: raw.name === null ? null : readName(raw.name, `${path}.name`, LIMITS.objectNameMax),
        overlaps: yesNo(raw.overlaps, `${path}.overlaps`),
        from: oneOf(raw.from, `${path}.from`, ['left', 'right']),
        offset: readLength(raw.offset, `${path}.offset`, 0),
        bottom: readLength(raw.bottom, `${path}.bottom`, 0),
        width: readLength(raw.width, `${path}.width`),
        height: readLength(raw.height, `${path}.height`),
        depth: raw.depth === null ? null : readLength(raw.depth, `${path}.depth`),
    };
}

function readWall(value: unknown, path: string, version: Version): Wall {
    const raw = fields(value, path, ['id', 'corner', 'length', 'repeats', 'objects']);
    return {
        id: readId(raw.id, `${path}.id`),
        corner: readAngle(raw.corner, `${path}.corner`),
        length: readLength(raw.length, `${path}.length`),
        repeats: list(raw.repeats, `${path}.repeats`, 0, LIMITS.repeatsMax, readRepeat),
        objects: list(raw.objects, `${path}.objects`, 0, LIMITS.objectsMax, (item, at) => readObject(item, at, version)),
    };
}

function readDiagonal(value: unknown, path: string): Diagonal {
    const raw = fields(value, path, ['id', 'from', 'to', 'mm']);
    return {
        id: readId(raw.id, `${path}.id`),
        from: readId(raw.from, `${path}.from`),
        to: readId(raw.to, `${path}.to`),
        mm: whole(raw.mm, `${path}.mm`, LIMITS.lengthMin, LIMITS.lengthMax),
    };
}

function readName(value: unknown, path: string, max: number): string {
    if (typeof value !== 'string') throw new FileError('wrong-type', path);
    if (value.trim() === '' || value.length > max) throw new FileError('out-of-range', path);
    return value;
}

function checkUnique(ids: { id: string }[], path: string): void {
    if (new Set(ids.map(({ id }) => id)).size !== ids.length) throw new FileError('duplicate', path);
}

function readRoom(value: unknown, path: string, version: Version): Room {
    const raw = fields(value, path, ['id', 'name', 'ceiling', 'tolerance', 'walls', 'diagonals']);
    const tolerance = fields(raw.tolerance, `${path}.tolerance`, ['mm', 'tenths']);
    const walls = list(raw.walls, `${path}.walls`, LIMITS.wallsMin, LIMITS.wallsMax, (item, at) => readWall(item, at, version));
    const diagonals = list(raw.diagonals, `${path}.diagonals`, 0, LIMITS.diagonalsMax, readDiagonal);

    checkUnique(walls, `${path}.walls`);
    walls.forEach((wall, i) => checkUnique(wall.repeats, `${path}.walls[${i}].repeats`));
    checkUnique(
        walls.flatMap((wall) => wall.objects),
        `${path}.walls`,
    );
    checkUnique(diagonals, `${path}.diagonals`);
    const pairs = diagonals.map((diagonal, i) => {
        const from = walls.findIndex((wall) => wall.id === diagonal.from);
        const to = walls.findIndex((wall) => wall.id === diagonal.to);
        if (from === -1 || to === -1 || areNeighbours(walls.length, from, to)) {
            throw new FileError('broken-link', `${path}.diagonals[${i}]`);
        }
        return { id: `${Math.min(from, to)}-${Math.max(from, to)}` };
    });
    checkUnique(pairs, `${path}.diagonals`);

    return {
        id: readId(raw.id, `${path}.id`),
        name: readName(raw.name, `${path}.name`, LIMITS.nameMax),
        ceiling: readLength(raw.ceiling, `${path}.ceiling`, LIMITS.ceilingMin, LIMITS.ceilingMax),
        tolerance: {
            mm: whole(tolerance.mm, `${path}.tolerance.mm`, 0, LIMITS.toleranceMmMax),
            tenths: whole(tolerance.tenths, `${path}.tolerance.tenths`, 0, LIMITS.toleranceTenthsMax),
        },
        walls,
        diagonals,
    };
}
