import { computed, ref, shallowRef } from 'vue';
import { analyse } from '../core/analysis';
import type { Room } from '../core/model';
import { ConflictError, type RoomStorage } from './storage';

/** What is highlighted in every view at once. A corner is named by the wall that starts there. */
export type Selection =
    | { what: 'wall'; wall: string }
    | { what: 'corner'; wall: string }
    | { what: 'object'; wall: string; object: string }
    | { what: 'diagonal'; diagonal: string };

export type SaveState = 'saved' | 'saving' | 'failed' | 'conflict';

const HISTORY_LIMIT = 200;

/** One open room: its state, undo history, selection and automatic saving. */
export function createEditor(storage: RoomStorage, opened: Room, openedRevision: number) {
    const room = shallowRef(opened);
    const past = shallowRef<Room[]>([]);
    const future = shallowRef<Room[]>([]);
    const analysis = computed(() => analyse(room.value));

    const selection = ref<Selection | null>(null);
    const lastWall = ref(opened.walls[0]!.id);
    /** The wall shown from the front. It survives when something else is selected or a wall is removed. */
    const currentWall = computed(() => {
        const wanted = selection.value && 'wall' in selection.value ? selection.value.wall : lastWall.value;
        return room.value.walls.find((wall) => wall.id === wanted) ?? room.value.walls[0]!;
    });

    function select(next: Selection | null): void {
        selection.value = next;
        if (next && 'wall' in next) lastWall.value = next.wall;
    }

    function dropLostSelection(): void {
        const now = selection.value;
        if (!now) return;
        const exists =
            now.what === 'diagonal'
                ? room.value.diagonals.some(({ id }) => id === now.diagonal)
                : room.value.walls.some(
                      (wall) =>
                          wall.id === now.wall &&
                          (now.what !== 'object' || wall.objects.some(({ id }) => id === now.object)),
                  );
        if (!exists) selection.value = null;
    }

    // --- saving -----------------------------------------------------------

    const saveState = ref<SaveState>('saved');
    let revision = openedRevision;
    let savedRoom: Room | null = openedRevision === 0 ? null : opened;
    let running: Promise<void> | null = null;

    async function saveUntilCurrent(): Promise<void> {
        saveState.value = 'saving';
        try {
            // The room may change while it is being written, so go on until the newest version is stored.
            while (savedRoom !== room.value) {
                const writing = room.value;
                revision = await storage.save(writing, revision);
                savedRoom = writing;
            }
            saveState.value = 'saved';
        } catch (error) {
            saveState.value = error instanceof ConflictError ? 'conflict' : 'failed';
        }
    }

    /** Resolves when everything is stored or storing has failed; look at `saveState` then. */
    function save(): Promise<void> {
        running ??= saveUntilCurrent().finally(() => (running = null));
        return running;
    }

    async function flush(): Promise<boolean> {
        while (saveState.value !== 'conflict' && savedRoom !== room.value) {
            await save();
            if (saveState.value === 'failed') return false;
        }
        return saveState.value === 'saved';
    }

    // --- changes ----------------------------------------------------------

    function show(next: Room): void {
        room.value = next;
        dropLostSelection();
        if (saveState.value !== 'conflict') void save();
    }

    function change(edit: (room: Room) => Room): boolean {
        const next = edit(room.value);
        if (next === room.value) return false;
        past.value = [...past.value.slice(1 - HISTORY_LIMIT), room.value];
        future.value = [];
        show(next);
        return true;
    }

    function undo(): void {
        const previous = past.value.at(-1);
        if (!previous) return;
        past.value = past.value.slice(0, -1);
        future.value = [...future.value, room.value];
        show(previous);
    }

    function redo(): void {
        const next = future.value.at(-1);
        if (!next) return;
        future.value = future.value.slice(0, -1);
        past.value = [...past.value, room.value];
        show(next);
    }

    if (openedRevision === 0) void save();

    return {
        room,
        analysis,
        selection,
        currentWall,
        select,
        change,
        undo,
        redo,
        canUndo: computed(() => past.value.length > 0),
        canRedo: computed(() => future.value.length > 0),
        saveState,
        save,
        flush,
        isStored: () => savedRoom === room.value && saveState.value === 'saved',
    };
}

export type Editor = ReturnType<typeof createEditor>;
