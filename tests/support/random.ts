import { distance, insideAngle, crossingWalls, DEGREE, type Point } from '../../src/core/geometry';
import type { Room, Wall } from '../../src/core/model';

/** A small seeded generator (mulberry32), so a failing room can be made again from its seed. */
export function randomFrom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A real room with exact corners: corner 0 at the origin, corner 1 on the x axis, clockwise. */
export function randomCorners(random: () => number): Point[] {
    for (;;) {
        const count = 4 + Math.floor(random() * 5);
        const raw = Array.from({ length: count }, (_, i) => {
            // Walking clockwise around the middle at a random distance gives a shape that never crosses itself.
            const angle = (-(i + 0.6 * random()) / count) * 2 * Math.PI;
            const radius = 1500 + random() * 2500;
            return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
        });
        const turn = -Math.atan2(raw[1]!.y - raw[0]!.y, raw[1]!.x - raw[0]!.x);
        const corners = raw.map((p) => {
            const x = p.x - raw[0]!.x;
            const y = p.y - raw[0]!.y;
            return { x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) };
        });
        const good = corners.every((p, i) => {
            const next = corners[(i + 1) % count]!;
            const angle = insideAngle(corners[(i + count - 1) % count]!, p, next) / DEGREE;
            return distance(p, next) > 600 && angle > 30 && angle < 330;
        });
        if (good && crossingWalls(corners).length === 0) return corners;
    }
}

/** What an honest person writes down for this room: every wall, and the wanted controls. */
export function measure(corners: readonly Point[], options: { angles: boolean; diagonals: 'all' | 'none' }): Room {
    const n = corners.length;
    const walls: Wall[] = corners.map((p, i) => ({
        id: `w${i}`,
        corner: {
            tenths: Math.round((insideAngle(corners[(i + n - 1) % n]!, p, corners[(i + 1) % n]!) / DEGREE) * 10),
            measured: options.angles,
        },
        length: { mm: Math.round(distance(p, corners[(i + 1) % n]!)), measured: true },
        repeats: [],
        objects: [],
    }));
    const diagonals: Room['diagonals'] = [];
    if (options.diagonals === 'all') {
        for (let a = 0; a < n; a += 1) {
            for (let b = a + 2; b < n; b += 1) {
                if (a === 0 && b === n - 1) continue;
                diagonals.push({
                    id: `d${a}-${b}`,
                    from: `w${a}`,
                    to: `w${b}`,
                    mm: Math.round(distance(corners[a]!, corners[b]!)),
                });
            }
        }
    }
    return {
        id: 'random',
        name: 'Random room',
        ceiling: { mm: 2600, measured: true },
        tolerance: { mm: 5, tenths: 5 },
        walls,
        diagonals,
    };
}

export const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

/** Ordinary reading errors: normally distributed, `mm` and `tenths` are standard deviations. */
export function addNoise(room: Room, random: () => number, mm: number, tenths: number): void {
    const normal = (): number => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    for (const wall of room.walls) {
        wall.length.mm += Math.round(mm * normal());
        if (wall.corner.measured) wall.corner.tenths += Math.round(tenths * normal());
    }
    for (const diagonal of room.diagonals) diagonal.mm += Math.round(mm * normal());
}
