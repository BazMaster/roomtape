import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/core/analysis';
import {
    addObject,
    addStep,
    canAddDiagonal,
    changeObject,
    createRoom,
    freeDiagonal,
    measureFrom,
    removeCorner,
    splitWall,
} from '../../src/core/edit';
import { exampleRoom } from '../../src/core/example';
import { area } from '../../src/core/geometry';
import { LIMITS, type Room } from '../../src/core/model';
import { placeObject } from '../../src/core/objects';

function ids(): () => string {
    let next = 0;
    return () => `id${(next += 1)}`;
}

const newId = ids();
const example = exampleRoom('example', 'Example');
const objectFindings = (room: Room) => analyse(room).findings.filter((f) => f.code === 'object');

describe('shapes', () => {
    it.each(['rectangle', 'l-shape'] as const)('%s closes and has square corners', (shape) => {
        const { outline, findings } = analyse(createRoom(shape, 'Room', newId));
        expect(findings).toEqual([]);
        for (const angle of outline.angles) expect(Math.min(Math.abs(angle - 900), Math.abs(angle - 2700))).toBeLessThan(0.1);
    });

    it('adds a step into the room', () => {
        const room = createRoom('rectangle', 'Room', newId);
        const stepped = addStep(room, room.walls[0]!.id, 4000, 300, newId);
        expect(stepped.walls).toHaveLength(6);
        // The old opposite wall and side walls are guesses, so they adapt and nothing is reported.
        expect(analyse(stepped).findings).toEqual([]);
        expect(area(analyse(stepped).outline.corners)).toBeCloseTo(4000 * 3000 - 2000 * 300, -2);
    });

    it('splits a wall with a straight corner and keeps the shape', () => {
        const room = createRoom('rectangle', 'Room', newId);
        const split = splitWall(room, room.walls[1]!.id, 3000, newId);
        expect(split.walls[2]!.corner.tenths).toBe(1800);
        expect(area(analyse(split).outline.corners)).toBeCloseTo(12_000_000, -2);
    });

    it('keeps objects in place when a wall is split', () => {
        const wall = example.walls[0]!;
        const before = wall.objects.map((object) => placeObject(object, 4480).left);
        const split = splitWall(example, wall.id, 4480, newId);
        const after = [
            ...split.walls[0]!.objects.map((object) => placeObject(object, 2240).left),
            ...split.walls[1]!.objects.map((object) => placeObject(object, 2240).left + 2240),
        ];
        expect(after).toEqual(before);
    });

    it('removes a corner together with its diagonals', () => {
        const smaller = removeCorner(example, 'wall-d', 3000);
        expect(smaller.walls.map((wall) => wall.id)).toEqual(['wall-a', 'wall-b', 'wall-c', 'wall-e', 'wall-f']);
        expect(smaller.walls[2]!.length).toEqual({ mm: 3000, measured: false });
        expect(smaller.diagonals.map((d) => d.id)).toEqual(['control-1', 'control-3', 'control-4']);
    });

    it('stops at the limits', () => {
        let room = createRoom('rectangle', 'Room', newId);
        for (let i = 0; i < 40; i += 1) room = splitWall(room, room.walls[0]!.id, 4000, newId);
        expect(room.walls).toHaveLength(LIMITS.wallsMax);
        for (let i = 0; i < 40; i += 1) room = removeCorner(room, room.walls[0]!.id, 1000);
        expect(room.walls).toHaveLength(LIMITS.wallsMin);
    });
});

describe('diagonals', () => {
    it('offers only pairs that are not walls and not used yet', () => {
        const room = createRoom('rectangle', 'Room', newId);
        const first = freeDiagonal(room)!;
        expect(first).toEqual({ from: room.walls[0]!.id, to: room.walls[2]!.id });
        const { from, to } = first;
        room.diagonals.push({ id: 'one', from, to, mm: 5000 });
        expect(canAddDiagonal(room, to, from)).toBe(false);
        expect(canAddDiagonal(room, from, room.walls[1]!.id)).toBe(false);
        const second = freeDiagonal(room)!;
        room.diagonals.push({ id: 'two', ...second, mm: 5000 });
        expect(freeDiagonal(room)).toBeNull();
    });
});

describe('objects on walls', () => {
    it('are placed from the chosen corner', () => {
        const socket = example.walls[0]!.objects.find((object) => object.id === 'socket-1')!;
        expect(placeObject(socket, 4480)).toEqual({ left: 3780, right: 3860, bottom: 1100, top: 1180 });
    });

    it('stay where they are when the corner is switched, but the offset is a guess again', () => {
        const socket = example.walls[0]!.objects.find((object) => object.id === 'socket-1')!;
        const switched = measureFrom(socket, 'left', 4480);
        expect(placeObject(switched, 4480)).toEqual(placeObject(socket, 4480));
        expect(switched.offset.measured).toBe(false);
    });

    it('start inside the wall as guesses', () => {
        const room = addObject(createRoom('rectangle', 'Room', newId), 'none', 'door', 4000, newId);
        expect(room.walls.flatMap((wall) => wall.objects)).toEqual([]);
        for (const kind of ['door', 'window', 'pipebox', 'vent'] as const) {
            const added = addObject(room, room.walls[1]!.id, kind, 300, newId);
            expect(objectFindings(added), kind).toEqual([]);
            expect(added.walls[1]!.objects[0]!.offset.measured).toBe(false);
        }
    });

    it('are added beside each other, and on top of each other when the wall is full', () => {
        const empty = createRoom('rectangle', 'Room', newId);
        const wall = empty.walls[0]!.id;
        let room = empty;
        for (let i = 0; i < 6; i += 1) room = addObject(room, wall, 'custom', 4000, newId);
        const boxes = room.walls[0]!.objects.map((object) => placeObject(object, 4000));
        expect(boxes.map(({ left, bottom }) => [left, bottom])).toEqual([[1600, 0], [800, 0], [2400, 0], [0, 0], [3200, 0], [1600, 800]]);
        expect(room.walls[0]!.objects[0]).toMatchObject({ width: { mm: 800 }, height: { mm: 800 }, depth: { mm: 18 } });
        expect(objectFindings(room)).toEqual([]);

        // A door needs the floor, and there is no floor left.
        const crowded = addObject(room, wall, 'door', 4000, newId);
        expect(objectFindings(crowded).length).toBeGreaterThan(0);
    });

    it('may overlap when one of them is allowed to', () => {
        const over = changeObject(example, 'wall-a', 'socket-1', (o) => ({ ...o, from: 'left', offset: { mm: 2000, measured: true } }));
        expect(objectFindings(over)).toHaveLength(1);
        expect(objectFindings(changeObject(over, 'wall-a', 'window', (o) => ({ ...o, overlaps: true })))).toEqual([]);
    });

    it('are reported when they overlap, and touching is fine', () => {
        const move = (mm: number) =>
            changeObject(example, 'wall-a', 'socket-1', (o) => ({ ...o, from: 'left', offset: { mm, measured: true } }));
        expect(objectFindings(move(2950))).toEqual([]);
        expect(objectFindings(move(2949))).toEqual([
            { code: 'object', problem: 'overlap', wall: 'wall-a', object: 'window', other: 'socket-1' },
        ]);
    });

    it('are reported when they leave the wall', () => {
        const room = changeObject(example, 'wall-e', 'door', (door) => ({
            ...door,
            offset: { mm: 1700, measured: true },
            height: { mm: 2700, measured: true },
        }));
        expect(objectFindings(room)).toMatchObject([
            { problem: 'outside', edge: 'left' },
            { problem: 'outside', edge: 'top', by: 80 },
        ]);
    });
});

describe('example room', () => {
    it('contains one mistake that the controls can pin down', () => {
        const { findings, unmeasured, numbers, outline } = analyse(example);
        expect(findings).toMatchObject([{ code: 'contradiction', suspect: 'length:wall-f' }]);
        const [found] = findings;
        if (found?.code !== 'contradiction') throw new Error('No contradiction');
        expect(Math.abs(found.candidates[0]!.expected - 3805)).toBeLessThan(5);

        // The wrong number does not bend the drawing, is still there, and nobody else is blamed.
        expect(Math.abs(outline.lengths[5]! - 3805)).toBeLessThan(5);
        const wrong = [...numbers.values()].filter((state) => !state.withinTolerance);
        expect(wrong.map((state) => [state.key, state.typed])).toEqual([['length:wall-f', 3905]]);
        expect(unmeasured).toHaveLength(2);
    });

    it('would not be enough to name wall F without the measured corner', () => {
        const room = structuredClone(example);
        room.walls[5]!.corner.measured = false;
        const [found] = analyse(room).findings;
        if (found?.code !== 'contradiction') throw new Error('No contradiction');
        expect(found.suspect).toBeNull();
        expect(found.candidates.length).toBeGreaterThan(1);
        expect(found.candidates[0]!.key).toBe('length:wall-f');
    });
});
