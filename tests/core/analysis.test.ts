import { describe, expect, it } from 'vitest';
import { analyse, shownValue, type Finding } from '../../src/core/analysis';
import { createRoom } from '../../src/core/edit';
import { distance } from '../../src/core/geometry';
import type { Room } from '../../src/core/model';
import { measure, randomCorners, randomFrom, SEEDS } from '../support/random';

/** A rectangle with ids a, b, c, d and nothing measured unless listed. */
function rectangle(lengths: Partial<Record<'a' | 'b' | 'c' | 'd', number>>): Room {
    let next = 0;
    const room = createRoom('rectangle', 'Test', () => ['room', 'a', 'b', 'c', 'd'][next++]!);
    for (const wall of room.walls) {
        const mm = lengths[wall.id as 'a'];
        if (mm !== undefined) wall.length = { mm, measured: true };
    }
    return room;
}

function find<C extends Finding['code']>(room: Room, code: C): Extract<Finding, { code: C }> | undefined {
    return analyse(room).findings.find((f): f is Extract<Finding, { code: C }> => f.code === code);
}

const WALLS = { a: 4000, b: 3000, c: 4000, d: 3000 };

describe('assumed numbers give way to measured ones', () => {
    it('stretches the opposite wall when one wall of a rectangle is measured', () => {
        const { numbers, findings } = analyse(rectangle({ a: 3500 }));
        expect(shownValue(numbers.get('length:a')!)).toBe(3500);
        expect(shownValue(numbers.get('length:c')!)).toBe(3500);
        expect(numbers.get('length:c')!.status).toBe('assumed');
        expect(numbers.get('angle:a')!.drawn).toBeCloseTo(900, 0);
        expect(findings).toEqual([]);
    });

    it('never changes what was typed', () => {
        const room = rectangle({ ...WALLS, c: 4100 });
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 4700 });
        const before = structuredClone(room);
        analyse(room);
        expect(room).toEqual(before);
    });

    it('turns corners into derived values once a diagonal fixes the shape', () => {
        const room = rectangle(WALLS);
        expect(analyse(room).numbers.get('angle:a')!.status).toBe('assumed');
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 5000 });
        const { numbers, unmeasured } = analyse(room);
        expect(numbers.get('angle:a')!.status).toBe('derived');
        expect(unmeasured).toEqual([{ what: 'ceiling' }]);
    });
});

describe('closure', () => {
    it('waits until every wall is measured', () => {
        expect(analyse(rectangle({ a: 4000, b: 3000 })).closure).toEqual({ state: 'waiting', missing: ['c', 'd'] });
    });

    it('closes for a true rectangle', () => {
        expect(analyse(rectangle(WALLS)).closure).toMatchObject({ state: 'closes' });
    });

    it('shows the gap and the walls that run along it', () => {
        const closure = find(rectangle({ ...WALLS, c: 4060 }), 'closure-open')!.closure;
        expect(closure.gap).toBeCloseTo(60, 6);
        expect(closure.along).toEqual(['a', 'c']);
        expect(closure.corners).toBe('assumed');
    });

    it('says when one wall is longer than all the others together', () => {
        expect(find(rectangle({ ...WALLS, a: 40_000 }), 'closure-impossible')).toMatchObject({
            wall: 'a',
            tooLongBy: 30_000,
        });
    });

    it('explains the gap by the corners when a diagonal proves that they are not square', () => {
        const room = rectangle(WALLS);
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 4900 });
        const { findings } = analyse(room);
        expect(findings).toEqual([{ code: 'corners-not-as-assumed', corners: ['a', 'b', 'c', 'd'] }]);
    });
});

describe('contradictions', () => {
    it('does not accuse anyone when one diagonal too many disagrees', () => {
        const room = rectangle(WALLS);
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 5000 }, { id: 'y', from: 'b', to: 'd', mm: 5080 });
        const found = find(room, 'contradiction')!;
        expect(found.suspect).toBeNull();
        expect(found.candidates.length).toBeGreaterThan(1);
        expect(analyse(room).numbers.get('diagonal:y')!.difference).toBeGreaterThan(60);
    });

    it('names the diagonal once every wall was read twice', () => {
        const room = rectangle(WALLS);
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 5000 }, { id: 'y', from: 'b', to: 'd', mm: 5080 });
        room.walls.forEach((wall) => wall.repeats.push({ id: 'r', mm: wall.length.mm + 2, atHeight: 1500 }));
        room.walls[0]!.corner = { tenths: 900, measured: true };
        expect(find(room, 'contradiction')).toMatchObject({ suspect: 'diagonal:y' });
    });

    it('notices a diagonal that is longer than the two walls beside it', () => {
        const room = rectangle(WALLS);
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 7200 });
        expect(find(room, 'contradiction')).toBeDefined();
    });

    it('respects the tolerance', () => {
        const room = rectangle(WALLS);
        room.diagonals.push({ id: 'x', from: 'a', to: 'c', mm: 5000 }, { id: 'y', from: 'b', to: 'd', mm: 5010 });
        // Six readings that may each be off by 5 mm explain 10 mm together. Six that are off by 1 mm do not.
        expect(find(room, 'contradiction')).toBeUndefined();
        room.tolerance = { mm: 1, tenths: 5 };
        expect(find(room, 'contradiction')).toBeDefined();
    });

    it('reports a repeated reading that differs', () => {
        const room = rectangle(WALLS);
        room.walls[1]!.repeats.push({ id: 'r', mm: 3014, atHeight: 2000 });
        expect(find(room, 'repeat-differs')).toEqual({
            code: 'repeat-differs',
            wall: 'b',
            repeat: 'r',
            atHeight: 2000,
            difference: 14,
        });
    });
});

describe('random rooms', () => {
    it('finds the true corners from walls and diagonals, starting from wrong angles', () => {
        for (const seed of SEEDS) {
            const corners = randomCorners(randomFrom(seed));
            const room = measure(corners, { angles: false, diagonals: 'all' });
            const { outline, findings } = analyse(room);
            corners.forEach((p, i) => expect(distance(p, outline.corners[i]!), `seed ${seed}`).toBeLessThan(3));
            expect(findings, `seed ${seed}`).toEqual([]);
        }
    });

    it('closes and stays quiet when walls and angles are honest', () => {
        for (const seed of SEEDS) {
            const room = measure(randomCorners(randomFrom(seed)), { angles: true, diagonals: 'none' });
            // Angles are read to 0.1°, which moves the end of a long wall by several millimetres.
            room.tolerance = { mm: 30, tenths: 10 };
            expect(analyse(room).findings, `seed ${seed}`).toEqual([]);
        }
    });

    it('never accuses an innocent number, and usually finds the wrong one', () => {
        let named = 0;
        let rooms = 0;
        for (const seed of SEEDS) {
            const random = randomFrom(seed);
            const room = measure(randomCorners(random), { angles: false, diagonals: 'all' });
            if (room.walls.length < 5) continue;
            rooms += 1;
            const wrong = room.walls[Math.floor(random() * room.walls.length)]!;
            wrong.length.mm += (random() < 0.5 ? -1 : 1) * (60 + Math.floor(random() * 400));
            const found = find(room, 'contradiction');
            expect(found, `seed ${seed}`).toBeDefined();
            expect([null, `length:${wrong.id}`], `seed ${seed}`).toContain(found!.suspect);
            if (found!.suspect) named += 1;
        }
        expect(named / rooms).toBeGreaterThan(0.9);
    });

    it('stays careful when there are only a few controls', () => {
        let undecided = 0;
        for (const seed of SEEDS) {
            const random = randomFrom(seed);
            const room = measure(randomCorners(random), { angles: false, diagonals: 'all' });
            // Enough to fix the shape and to check it once: a mistake is seen, but often not who made it.
            const enough = room.walls.length - 2;
            while (room.diagonals.length > enough) {
                room.diagonals.splice(Math.floor(random() * room.diagonals.length), 1);
            }
            const wrong = room.walls[Math.floor(random() * room.walls.length)]!;
            wrong.length.mm += 150;
            const found = find(room, 'contradiction');
            if (!found) continue;
            expect([null, `length:${wrong.id}`], `seed ${seed}`).toContain(found.suspect);
            if (!found.suspect) {
                undecided += 1;
                expect(found.candidates.map(({ key }) => key), `seed ${seed}`).toContain(`length:${wrong.id}`);
            }
        }
        expect(undecided).toBeGreaterThan(10);
    });
});
