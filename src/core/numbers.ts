import type { Analysis, NumberStatus, ObjectField } from './analysis';
import { shownValue } from './analysis';
import { changeObject, changeWall, type NewId } from './edit';
import { distance } from './geometry';
import { LIMITS, wallIndex, type Room } from './model';
import type { NumberKey } from './outline';

/** The place of one number in the room. A diagonal is named by its corners, so it may also be a new one. */
export type NumberPlace =
    | { what: 'ceiling' }
    | { what: 'length'; wall: string }
    | { what: 'angle'; wall: string }
    | { what: 'diagonal'; from: string; to: string }
    | { what: 'object'; wall: string; object: string; field: ObjectField };

export interface PlacedNumber {
    /** What to show now. For a new diagonal it is the length on the drawing. */
    value: number;
    status: NumberStatus;
    min: number;
    max: number;
}

export function placeOf(room: Room, key: NumberKey): NumberPlace {
    const at = key.indexOf(':');
    const id = key.slice(at + 1);
    const kind = key.slice(0, at);
    if (kind === 'diagonal') {
        const { from, to } = room.diagonals.find((diagonal) => diagonal.id === id)!;
        return { what: 'diagonal', from, to };
    }
    return { what: kind === 'length' ? 'length' : 'angle', wall: id };
}

function findDiagonal(room: Room, from: string, to: string) {
    return room.diagonals.find((d) => (d.from === from && d.to === to) || (d.from === to && d.to === from));
}

/** Null when the place is gone, for example after an undo. */
export function numberAt(room: Room, analysis: Analysis, place: NumberPlace): PlacedNumber | null {
    const length = { min: LIMITS.lengthMin, max: LIMITS.lengthMax } as const;
    switch (place.what) {
        case 'ceiling':
            return {
                value: room.ceiling.mm,
                status: room.ceiling.measured ? 'measured' : 'assumed',
                min: LIMITS.ceilingMin,
                max: LIMITS.ceilingMax,
            };
        case 'length':
        case 'angle': {
            const state = analysis.numbers.get(`${place.what}:${place.wall}`);
            if (!state) return null;
            const limits = place.what === 'length' ? length : { min: LIMITS.angleMin, max: LIMITS.angleMax };
            return { value: shownValue(state), status: state.status, ...limits };
        }
        case 'diagonal': {
            const [from, to] = [wallIndex(room, place.from), wallIndex(room, place.to)];
            if (from === -1 || to === -1) return null;
            const known = findDiagonal(room, place.from, place.to);
            if (known) return { value: known.mm, status: 'measured', ...length };
            const { corners } = analysis.outline;
            return { value: Math.max(1, Math.round(distance(corners[from]!, corners[to]!))), status: 'assumed', ...length };
        }
        case 'object': {
            const wall = room.walls.find(({ id }) => id === place.wall);
            const number = wall?.objects.find(({ id }) => id === place.object)?.[place.field];
            if (!number) return null;
            return {
                value: number.mm,
                status: number.measured ? 'measured' : 'assumed',
                // Only positions may be zero. A door of zero width is a typing mistake.
                min: place.field === 'offset' || place.field === 'bottom' ? 0 : LIMITS.lengthMin,
                max: LIMITS.lengthMax,
            };
        }
    }
}

export function setNumber(room: Room, place: NumberPlace, value: number, measured: boolean, newId: NewId): Room {
    switch (place.what) {
        case 'ceiling':
            return { ...room, ceiling: { mm: value, measured } };
        case 'length':
            return changeWall(room, place.wall, (wall) => ({ ...wall, length: { mm: value, measured } }));
        case 'angle':
            return changeWall(room, place.wall, (wall) => ({ ...wall, corner: { tenths: value, measured } }));
        case 'diagonal': {
            const known = findDiagonal(room, place.from, place.to);
            const diagonals = known
                ? room.diagonals.map((item) => (item === known ? { ...item, mm: value } : item))
                : [...room.diagonals, { id: newId(), from: place.from, to: place.to, mm: value }];
            return { ...room, diagonals };
        }
        case 'object':
            return changeObject(room, place.wall, place.object, (object) => ({
                ...object,
                [place.field]: { mm: value, measured },
            }));
    }
}
