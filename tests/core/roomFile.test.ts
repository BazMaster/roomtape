import { describe, expect, it } from 'vitest';
import { exampleRoom } from '../../src/core/example';
import { LIMITS } from '../../src/core/model';
import { readRoomFile, writeRoomFile, type ReadProblem } from '../../src/core/roomFile';
import { measure, randomCorners, randomFrom, SEEDS } from '../support/random';

const example = exampleRoom('example', 'Example');

/** Writes the example, changes the raw data and reads it back. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the point is to break the types
function readChanged(change: (file: any) => void) {
    const file = JSON.parse(writeRoomFile(example));
    change(file);
    return readRoomFile(JSON.stringify(file));
}

describe('room file', () => {
    it('reads back exactly what was written', () => {
        expect(readRoomFile(writeRoomFile(example))).toEqual({ ok: true, room: example });
        for (const seed of SEEDS) {
            const room = measure(randomCorners(randomFrom(seed)), { angles: seed % 2 === 0, diagonals: 'all' });
            expect(readRoomFile(writeRoomFile(room)), `seed ${seed}`).toEqual({ ok: true, room });
        }
    });

    it('reads files of version 1, where things had no own name', () => {
        const old = readChanged((file) => {
            file.version = 1;
            for (const wall of file.room.walls) {
                for (const object of wall.objects) {
                    delete object.name;
                    delete object.overlaps;
                }
            }
        });
        expect(old).toEqual({ ok: true, room: example });
    });

    it('keeps an own object with its name', () => {
        const [first, ...rest] = example.walls;
        const own = { ...first!.objects[0]!, id: 'own', kind: 'custom', name: 'Полка', overlaps: true, depth: { mm: 18, measured: false } } as const;
        const room = { ...example, walls: [{ ...first!, objects: [own] }, ...rest] };
        expect(readRoomFile(writeRoomFile(room))).toEqual({ ok: true, room });
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bad: [name: string, change: (file: any) => void, problem: ReadProblem, path: string][] = [
        ['another format', (f) => (f.format = 'other'), 'not-roomtape', ''],
        ['a newer version', (f) => (f.version = 3), 'newer-version', 'version'],
        ['no version', (f) => delete f.version, 'not-roomtape', 'version'],
        ['text instead of a number', (f) => (f.room.walls[2].length.mm = '1985'), 'wrong-type', 'room.walls[2].length.mm'],
        ['half a millimetre', (f) => (f.room.walls[0].length.mm = 10.5), 'wrong-type', 'room.walls[0].length.mm'],
        ['a wall of zero', (f) => (f.room.walls[0].length.mm = 0), 'out-of-range', 'room.walls[0].length.mm'],
        ['a wall that is too long', (f) => (f.room.walls[0].length.mm = 50_001), 'out-of-range', 'room.walls[0].length.mm'],
        ['a number without its status', (f) => delete f.room.ceiling.measured, 'missing-field', 'room.ceiling.measured'],
        ['an unknown field', (f) => (f.room.walls[1].colour = 'red'), 'unknown-field', 'room.walls[1].colour'],
        ['two walls', (f) => (f.room.walls.length = 2), 'out-of-range', 'room.walls'],
        ['an unknown object', (f) => (f.room.walls[0].objects[0].kind = 'lamp'), 'wrong-type', 'room.walls[0].objects[0].kind'],
        ['a window with a depth', (f) => (f.room.walls[0].objects[0].depth = { mm: 5, measured: true }), 'wrong-type', 'room.walls[0].objects[0].depth'],
        ['an object without a name field', (f) => delete f.room.walls[0].objects[0].name, 'missing-field', 'room.walls[0].objects[0].name'],
        ['an object with an empty name', (f) => (f.room.walls[0].objects[0].name = ' '), 'out-of-range', 'room.walls[0].objects[0].name'],
        ['a new field in an old file', (f) => (f.version = 1), 'unknown-field', 'room.walls[0].objects[0].name'],
        ['the same wall twice', (f) => (f.room.walls[1].id = f.room.walls[0].id), 'duplicate', 'room.walls'],
        ['a diagonal to nowhere', (f) => (f.room.diagonals[0].to = 'nowhere'), 'broken-link', 'room.diagonals[0]'],
        ['a diagonal along a wall', (f) => (f.room.diagonals[0].to = 'wall-b'), 'broken-link', 'room.diagonals[0]'],
        ['the same diagonal twice', (f) => Object.assign(f.room.diagonals[1], { from: 'wall-c', to: 'wall-a' }), 'duplicate', 'room.diagonals'],
        ['an empty name', (f) => (f.room.name = '  '), 'out-of-range', 'room.name'],
        ['markup in an id', (f) => (f.room.id = '<b>'), 'wrong-type', 'room.id'],
    ];

    it.each(bad)('rejects %s', (_, change, problem, path) => {
        expect(readChanged(change)).toEqual({ ok: false, problem, path });
    });

    it('rejects text that is not JSON, other JSON and huge files', () => {
        expect(readRoomFile('not json')).toMatchObject({ problem: 'not-json' });
        for (const text of ['null', '[]', '1', '{}']) expect(readRoomFile(text)).toMatchObject({ problem: 'not-roomtape' });
        expect(readRoomFile(' '.repeat(LIMITS.fileBytes + 1))).toMatchObject({ problem: 'too-big' });
    });
});
