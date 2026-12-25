import { describe, expect, it } from 'vitest';
import { createEditor } from '../../src/app/editor';
import { ConflictError, MemoryStorage } from '../../src/app/storage';
import { exampleRoom } from '../../src/core/example';
import type { Room } from '../../src/core/model';

const example = exampleRoom('one', 'Example');
const rename = (name: string) => (room: Room) => ({ ...room, name });

/** A storage whose writing can be stopped, slowed down or refused. */
class TestStorage extends MemoryStorage {
    writes: string[] = [];
    problem: Error | null = null;
    gate: Promise<void> = Promise.resolve();

    override async save(room: Room, revision: number): Promise<number> {
        await this.gate;
        if (this.problem) throw this.problem;
        this.writes.push(room.name);
        return super.save(room, revision);
    }
}

describe('editor', () => {
    it('undoes and redoes, and a new change ends the redo', () => {
        const editor = createEditor(new TestStorage(), example, 1);
        editor.change(rename('B'));
        editor.change(rename('C'));
        editor.undo();
        expect(editor.room.value.name).toBe('B');
        editor.redo();
        expect(editor.room.value.name).toBe('C');
        editor.undo();
        editor.undo();
        expect(editor.room.value).toBe(example);
        expect(editor.canUndo.value).toBe(false);
        editor.change(rename('D'));
        expect(editor.canRedo.value).toBe(false);
    });

    it('ignores an edit that changes nothing', () => {
        const editor = createEditor(new TestStorage(), example, 1);
        expect(editor.change((room) => room)).toBe(false);
        expect(editor.canUndo.value).toBe(false);
    });

    it('saves the newest version when changes come faster than writing', async () => {
        const storage = new TestStorage();
        let open = () => {};
        storage.gate = new Promise((resolve) => (open = resolve));
        const editor = createEditor(storage, example, 1);
        for (const name of ['B', 'C', 'D']) editor.change(rename(name));
        open();
        // Nobody calls flush here: automatic saving alone must reach the last change.
        await expect.poll(() => editor.saveState.value).toBe('saved');
        expect(storage.writes).toEqual(['B', 'D']);
        expect(editor.isStored()).toBe(true);
    });

    it('keeps the room after a failed save and stores it on the next try', async () => {
        const storage = new TestStorage();
        storage.problem = new Error('Disk full');
        const editor = createEditor(storage, example, 1);
        editor.change(rename('B'));
        expect(await editor.flush()).toBe(false);
        expect(editor.saveState.value).toBe('failed');
        expect(editor.room.value.name).toBe('B');
        expect(editor.isStored()).toBe(false);
        storage.problem = null;
        expect(await editor.flush()).toBe(true);
        expect(storage.writes).toEqual(['B']);
    });

    it('stops saving after a conflict, so nothing is overwritten', async () => {
        const storage = new TestStorage();
        storage.problem = new ConflictError();
        const editor = createEditor(storage, example, 1);
        editor.change(rename('B'));
        expect(await editor.flush()).toBe(false);
        storage.problem = null;
        editor.change(rename('C'));
        expect(await editor.flush()).toBe(false);
        expect(editor.saveState.value).toBe('conflict');
        expect(storage.writes).toEqual([]);
    });

    it('forgets a selection that no longer exists', () => {
        const editor = createEditor(new TestStorage(), example, 1);
        editor.select({ what: 'object', wall: 'wall-e', object: 'door' });
        expect(editor.currentWall.value.id).toBe('wall-e');
        editor.change((room) => ({
            ...room,
            walls: room.walls.map((wall) => ({ ...wall, objects: [] })),
        }));
        expect(editor.selection.value).toBeNull();
        expect(editor.currentWall.value.id).toBe('wall-e');
    });
});
