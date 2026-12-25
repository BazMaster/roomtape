import type { Room } from '../core/model';
import { FILE_FORMAT, FILE_VERSION, readRoomData, type ReadProblem } from '../core/roomFile';

/**
 * Rooms are kept in IndexedDB, one record per room. The record holds the same
 * data as the JSON file, and it goes through the same strict reader when loaded.
 */

export interface RoomRecord {
    id: string;
    name: string;
    updatedAt: number;
    /** Grows by one with every save, so that two open tabs notice each other. */
    revision: number;
    file: unknown;
}

export type RoomSummary = Pick<RoomRecord, 'id' | 'name' | 'updatedAt'>;

export type LoadResult =
    | { ok: true; room: Room; revision: number }
    | { ok: false; problem: ReadProblem | 'not-found' };

export interface RoomStorage {
    readonly kind: 'device' | 'memory';
    list(): Promise<RoomSummary[]>;
    load(id: string): Promise<LoadResult>;
    /** `revision` is the one the room was loaded with, 0 for a new room. Returns the new one. */
    save(room: Room, revision: number): Promise<number>;
    /** Returns the record so that it can be put back. */
    remove(id: string): Promise<RoomRecord | null>;
    putBack(record: RoomRecord): Promise<void>;
}

/** Another tab has saved this room since we loaded it. */
export class ConflictError extends Error {}

function toRecord(room: Room, revision: number): RoomRecord {
    return {
        id: room.id,
        name: room.name,
        updatedAt: Date.now(),
        revision,
        file: { format: FILE_FORMAT, version: FILE_VERSION, room },
    };
}

function fromRecord(record: RoomRecord | undefined): LoadResult {
    if (!record) return { ok: false, problem: 'not-found' };
    const result = readRoomData(record.file);
    return result.ok ? { ...result, revision: record.revision } : { ok: false, problem: result.problem };
}

const newestFirst = (a: RoomSummary, b: RoomSummary): number => b.updatedAt - a.updatedAt;

const STORE = 'rooms';

function result<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
}

/** Resolves when the data is really written, not only accepted. */
function finished(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction was cancelled'));
    });
}

class DeviceStorage implements RoomStorage {
    readonly kind = 'device';

    constructor(private readonly db: IDBDatabase) {}

    private store(mode: IDBTransactionMode): IDBObjectStore {
        return this.db.transaction(STORE, mode).objectStore(STORE);
    }

    async list(): Promise<RoomSummary[]> {
        const records = (await result(this.store('readonly').getAll())) as RoomRecord[];
        return records.map(({ id, name, updatedAt }) => ({ id, name, updatedAt })).sort(newestFirst);
    }

    async load(id: string): Promise<LoadResult> {
        return fromRecord((await result(this.store('readonly').get(id))) as RoomRecord | undefined);
    }

    async save(room: Room, revision: number): Promise<number> {
        const store = this.store('readwrite');
        const done = finished(store.transaction);
        // Reading and writing in one transaction: no other tab can write in between.
        const current = (await result(store.get(room.id))) as RoomRecord | undefined;
        if ((current?.revision ?? 0) !== revision) {
            await done;
            throw new ConflictError();
        }
        store.put(toRecord(room, revision + 1));
        await done;
        return revision + 1;
    }

    async remove(id: string): Promise<RoomRecord | null> {
        const store = this.store('readwrite');
        const done = finished(store.transaction);
        const record = (await result(store.get(id))) as RoomRecord | undefined;
        store.delete(id);
        await done;
        return record ?? null;
    }

    async putBack(record: RoomRecord): Promise<void> {
        const store = this.store('readwrite');
        const done = finished(store.transaction);
        store.put(record);
        await done;
    }
}

/** Used when the browser gives no storage, for example in some private windows. */
export class MemoryStorage implements RoomStorage {
    readonly kind = 'memory';
    private readonly records = new Map<string, RoomRecord>();

    async list(): Promise<RoomSummary[]> {
        return [...this.records.values()].sort(newestFirst);
    }

    async load(id: string): Promise<LoadResult> {
        return fromRecord(this.records.get(id));
    }

    async save(room: Room, revision: number): Promise<number> {
        this.records.set(room.id, toRecord(room, revision + 1));
        return revision + 1;
    }

    async remove(id: string): Promise<RoomRecord | null> {
        const record = this.records.get(id) ?? null;
        this.records.delete(id);
        return record;
    }

    async putBack(record: RoomRecord): Promise<void> {
        this.records.set(record.id, record);
    }
}

export async function openStorage(name = 'roomtape'): Promise<RoomStorage> {
    try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
        const db = await result(request);
        // Let a newer version of the app in another tab change the database.
        db.onversionchange = () => db.close();
        return new DeviceStorage(db);
    } catch {
        return new MemoryStorage();
    }
}
