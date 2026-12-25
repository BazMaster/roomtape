import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/core/analysis';
import { addObject, createRoom, type Shape } from '../../src/core/edit';
import { distance } from '../../src/core/geometry';
import { nextStep, placeId } from '../../src/core/guide';
import { type Room, wallIndex, wallLetter } from '../../src/core/model';
import { numberAt, setNumber, type NumberPlace } from '../../src/core/numbers';

let ids = 0;
const newId = () => `g${(ids += 1)}`;

function name(room: Room, place: NumberPlace): string {
    if (place.what === 'length') return wallLetter(wallIndex(room, place.wall));
    if (place.what === 'diagonal') return `${wallIndex(room, place.from) + 1}-${wallIndex(room, place.to) + 1}`;
    return place.what === 'object' ? place.field : place.what;
}

/** Does what the guide says, with a tape that always shows the true size. */
function follow(start: Room, limit = 40): { asked: string[]; room: Room; end: string } {
    const asked: string[] = [];
    let room = start;
    const truth = analyse(start).outline.corners;
    while (asked.length < limit) {
        const step = nextStep(room, analyse(room));
        if (step.do !== 'measure') return { asked, room, end: step.do };
        asked.push(name(room, step.place));
        const { place } = step;
        const real =
            place.what === 'diagonal'
                ? Math.round(distance(truth[wallIndex(room, place.from)]!, truth[wallIndex(room, place.to)]!))
                : numberAt(room, analyse(room), place)!.value;
        room = setNumber(room, place, real, true, newId);
    }
    return { asked, room, end: 'too many questions' };
}

const room = (shape: Shape) => createRoom(shape, 'Room', newId);

describe('the next step', () => {
    it('asks for walls, the ceiling and two diagonals, never for an angle', () => {
        const { asked, room: done, end } = follow(room('rectangle'));
        expect(asked).toEqual(['A', 'B', 'C', 'D', 'ceiling', '1-3', '2-4']);
        expect(end).toBe('done');
        expect(analyse(done).unmeasured).toEqual([]);
    });

    it('asks only for diagonals that stay inside the room', () => {
        const start = room('l-shape');
        const { asked, room: done, end } = follow(start);
        expect(end).toBe('done');
        expect(analyse(done).unmeasured).toEqual([]);
        // Corner 4 points into the room and hides corners 3 and 5 from each other.
        expect(asked).not.toContain('3-5');
        expect(asked).not.toContain('2-5');
        expect(asked).not.toContain('3-6');
    });

    it('goes on to the things on walls', () => {
        const start = room('rectangle');
        const { asked } = follow(addObject(start, start.walls[1]!.id, 'door', 3000, newId));
        expect(asked.slice(-4)).toEqual(['offset', 'bottom', 'width', 'height']);
    });

    it('sends to the problem before asking for more', () => {
        let now = room('rectangle');
        for (const [i, mm] of [9000, 1000, 1000, 1000].entries()) {
            now = setNumber(now, { what: 'length', wall: now.walls[i]!.id }, mm, true, newId);
        }
        expect(nextStep(now, analyse(now)).do).toBe('look');
    });

    it('leaves out what was skipped', () => {
        const start = room('rectangle');
        const first = nextStep(start, analyse(start));
        const next = nextStep(start, analyse(start), new Set(first.do === 'measure' ? [placeId(first.place)] : []));
        expect(next).toEqual({ do: 'measure', place: { what: 'length', wall: start.walls[1]!.id } });
    });
});
