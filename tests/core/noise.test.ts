import { describe, expect, it, vi } from 'vitest';
import { analyse } from '../../src/core/analysis';
import { addNoise, measure, randomCorners, randomFrom } from '../support/random';

/**
 * Real readings are never exact. These tests repeat a survey of many random rooms with
 * ordinary reading errors and count how often the app is right. The limits are the promise
 * in the README. ROOMS=1000 npm test -- noise gives a more exact picture.
 */
const ROOMS = Number(process.env.ROOMS ?? 100);
vi.setConfig({ testTimeout: 60_000 + ROOMS * 100 });

interface Survey {
    /** Standard deviation: this many mm for a length and tenths of a degree for a corner. */
    noise: number;
    /** In mm, 5 when not given. */
    tolerance?: number;
    /** "all" diagonals, only a "few" (one less than walls), or "angles": every corner and two diagonals. */
    controls: 'all' | 'few' | 'angles';
    /** Added to one wall. 0 means that nobody made a mistake. */
    mistake: number;
}

interface Score {
    right: number;
    wrong: number;
    unnamed: number;
    unnamedButListed: number;
    silent: number;
}

function survey({ noise, controls, mistake, tolerance = 5 }: Survey): Score {
    const score: Score = { right: 0, wrong: 0, unnamed: 0, unnamedButListed: 0, silent: 0 };
    let rooms = 0;
    for (let seed = 5000; rooms < ROOMS; seed += 1) {
        const random = randomFrom(seed);
        const corners = randomCorners(random);
        if (corners.length < 5) continue;
        rooms += 1;
        const room = measure(corners, { angles: controls === 'angles', diagonals: 'all' });
        room.tolerance.mm = tolerance;
        const keep = { all: Infinity, few: corners.length - 1, angles: 2 }[controls];
        while (room.diagonals.length > keep) {
            room.diagonals.splice(Math.floor(random() * room.diagonals.length), 1);
        }
        addNoise(room, random, noise, noise);
        const wall = room.walls[Math.floor(random() * room.walls.length)]!;
        wall.length.mm += (random() < 0.5 ? -1 : 1) * mistake;

        const found = analyse(room).findings.find((finding) => finding.code === 'contradiction');
        if (found?.code !== 'contradiction') score.silent += 1;
        else if (found.suspect === null) {
            expect(found.candidates.length, 'the person must see where to look').toBeGreaterThan(0);
            score.unnamed += 1;
            if (found.candidates.some(({ key }) => key === `length:${wall.id}`)) score.unnamedButListed += 1;
        } else if (mistake > 0 && found.suspect === `length:${wall.id}`) score.right += 1;
        else score.wrong += 1;
    }
    if (process.env.ROOMS) console.log(JSON.stringify({ noise, tolerance, controls, mistake, ...score }));
    return score;
}

describe('readings with ordinary errors of 2 mm and 0.2°', () => {
    it.each(['all', 'few', 'angles'] as const)('stays quiet in an honest room, controls: %s', (controls) => {
        const { wrong, unnamed } = survey({ noise: 2, controls, mistake: 0 });
        expect(wrong / ROOMS).toBeLessThanOrEqual(0.01);
        expect((wrong + unnamed) / ROOMS).toBeLessThanOrEqual(0.05);
    });

    it.each([100, 300])('names a wall that is wrong by %i mm when there are enough controls', (mistake) => {
        const { right, wrong } = survey({ noise: 2, controls: 'all', mistake });
        expect(right / ROOMS).toBeGreaterThanOrEqual(0.9);
        expect(wrong / ROOMS).toBeLessThanOrEqual(0.01);
    });

    it.each([
        ['few', 30],
        ['few', 100],
        ['few', 300],
        ['angles', 30],
        ['angles', 100],
        ['angles', 300],
    ] as const)('is careful with fewer controls: %s, %i mm', (controls, mistake) => {
        const { wrong, unnamed, unnamedButListed } = survey({ noise: 2, controls, mistake });
        expect(wrong / ROOMS).toBeLessThanOrEqual(0.02);
        expect(unnamedButListed).toBeGreaterThanOrEqual(0.95 * unnamed);
    });
});

describe('readings that are rougher than the tolerance allows (3 mm)', () => {
    // This is not a promise. In 1000 honest rooms with every diagonal 257 got a warning and in
    // 51 more an innocent number was blamed. The cure is a larger tolerance, see the next test.
    it('gives false alarms, and sometimes blames an innocent number', () => {
        const { wrong } = survey({ noise: 3, controls: 'all', mistake: 0 });
        expect(wrong / ROOMS).toBeLessThanOrEqual(0.1);
    });

    it('is quiet again when the tolerance fits the readings', () => {
        const { wrong, unnamed } = survey({ noise: 3, controls: 'all', mistake: 0, tolerance: 8 });
        expect(wrong / ROOMS).toBeLessThanOrEqual(0.01);
        expect((wrong + unnamed) / ROOMS).toBeLessThanOrEqual(0.05);
    });

    it('seldom blames an innocent number when there is a real mistake', () => {
        for (const controls of ['all', 'few', 'angles'] as const) {
            expect(survey({ noise: 3, controls, mistake: 100 }).wrong / ROOMS, controls).toBeLessThanOrEqual(0.05);
        }
    });
});
