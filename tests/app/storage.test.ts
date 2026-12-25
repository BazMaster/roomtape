import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictError, MemoryStorage, openStorage, type RoomRecord } from '../../src/app/storage';
import { exampleRoom } from '../../src/core/example';

const room = exampleRoom('one', 'Example');
let database = 0;
const fresh = () => openStorage(`test-${(database += 1)}`);

afterEach(() => vi.unstubAllGlobals());

describe.each([
    ['device', fresh],
    ['memory', async () => new MemoryStorage()],
])('%s storage', (_, open) => {
    it('gives back what was saved', async () => {
        const storage = await open();
        expect(await storage.save(room, 0)).toBe(1);
        expect(await storage.load('one')).toEqual({ ok: true, room, revision: 1 });
        expect(await storage.list()).toMatchObject([{ id: 'one', name: 'Example' }]);
        expect(await storage.load('two')).toEqual({ ok: false, problem: 'not-found' });
    });

    it('can put a removed room back', async () => {
        const storage = await open();
        await storage.save(room, 0);
        const record = await storage.remove('one');
        expect(await storage.list()).toEqual([]);
        await storage.putBack(record!);
        expect(await storage.load('one')).toEqual({ ok: true, room, revision: 1 });
    });
});

describe('device storage', () => {
    it('refuses to overwrite a room that was changed in another tab', async () => {
        const storage = await fresh();
        await storage.save(room, 0);
        await storage.save({ ...room, name: 'Theirs' }, 1);
        await expect(storage.save({ ...room, name: 'Mine' }, 1)).rejects.toBeInstanceOf(ConflictError);
        expect(await storage.load('one')).toMatchObject({ ok: true, room: { name: 'Theirs' } });
    });

    it('reports a damaged record instead of opening it', async () => {
        const storage = await fresh();
        const record: RoomRecord = { id: 'bad', name: 'Bad', updatedAt: 1, revision: 1, file: { format: 'roomtape' } };
        await storage.putBack(record);
        expect(await storage.load('bad')).toEqual({ ok: false, problem: 'not-roomtape' });
        expect(await storage.list()).toHaveLength(1);
    });

    it('falls back to memory when the browser refuses', async () => {
        vi.stubGlobal('indexedDB', {
            open() {
                throw new DOMException('Denied', 'SecurityError');
            },
        });
        expect((await openStorage('denied')).kind).toBe('memory');
    });
});
