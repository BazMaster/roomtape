<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { download, fileName } from '../app/download';
import { createEditor, type Editor } from '../app/editor';
import { t } from '../app/i18n';
import { newId } from '../app/newId';
import { applyUpdate, updateReady } from '../app/pwa';
import { exampleOffered } from '../app/settings';
import type { RoomRecord, RoomStorage, RoomSummary } from '../app/storage';
import { createRoom, type Shape } from '../core/edit';
import { exampleRoom } from '../core/example';
import { LIMITS, type Room } from '../core/model';
import { readRoomFile, writeRoomFile } from '../core/roomFile';
import RoomEditor from './RoomEditor.vue';
import RoomList from './RoomList.vue';
import SurveySheet from './SurveySheet.vue';

const props = defineProps<{ storage: RoomStorage }>();

const rooms = ref<RoomSummary[]>([]);
const editor = shallowRef<Editor | null>(null);
const page = ref<'list' | 'room' | 'sheet'>('list');
const ready = ref(false);
const message = ref('');
const deleted = shallowRef<RoomRecord | null>(null);

// --- pages: "#/", "#/room/<id>" and "#/room/<id>/sheet" ---------------------

async function refreshList(): Promise<void> {
    try {
        rooms.value = await props.storage.list();
    } catch {
        message.value = t('listFailed');
    }
}

async function showList(): Promise<void> {
    page.value = 'list';
    // A room that could not be saved stays open in memory: its warning is shown on the list too.
    if (editor.value && (await editor.value.flush())) editor.value = null;
    await refreshList();
}

async function followAddress(): Promise<void> {
    const [, id, sheet] = /^#\/room\/([\w-]+)(\/sheet)?$/.exec(location.hash) ?? [];
    if (!id) {
        await showList();
        return;
    }
    if (editor.value?.room.value.id !== id) {
        if (editor.value && !(await editor.value.flush())) {
            // Never drop unsaved work because of a changed address.
            location.hash = `#/room/${editor.value.room.value.id}`;
            return;
        }
        const loaded = await props.storage.load(id).catch(() => null);
        if (!loaded?.ok) {
            message.value = t(loaded && loaded.problem !== 'not-found' ? 'damaged' : 'notFound');
            location.hash = '#/';
            return;
        }
        editor.value = createEditor(props.storage, loaded.room, loaded.revision);
    }
    page.value = sheet ? 'sheet' : 'room';
    window.scrollTo(0, 0);
}

function openNew(room: Room): void {
    editor.value = createEditor(props.storage, room, 0);
    location.hash = `#/room/${room.id}`;
}

// --- the list ----------------------------------------------------------------

/** An unsaved room must be dealt with before another one is opened. */
async function leaveRoom(): Promise<boolean> {
    return !editor.value || (await editor.value.flush());
}

async function create(shape: Shape): Promise<void> {
    if (!(await leaveRoom())) return;
    openNew(createRoom(shape, t('defaultName', { n: rooms.value.length + 1 }), newId));
}

async function openExample(): Promise<void> {
    if (!(await leaveRoom())) return;
    exampleOffered.value = false;
    openNew(exampleRoom(newId(), t('exampleName')));
}

async function importFile(file: File): Promise<void> {
    message.value = '';
    const result =
        file.size > LIMITS.fileBytes
            ? ({ ok: false, problem: 'too-big', path: '' } as const)
            : readRoomFile(await file.text());
    if (!result.ok) {
        message.value = `${t('importFailed')} ${t(`read_${result.problem}`, { path: result.path })}`;
        return;
    }
    if (!(await leaveRoom())) return;
    // Always a new room: a file never replaces something that is already here.
    openNew({ ...result.room, id: newId() });
    message.value = t('importedAs', { name: result.room.name });
}

async function rename(id: string, name: string): Promise<void> {
    const loaded = await props.storage.load(id).catch(() => null);
    if (!loaded?.ok) {
        message.value = t('damaged');
        return;
    }
    await props.storage.save({ ...loaded.room, name }, loaded.revision).catch(() => (message.value = t('failedTitle')));
    await refreshList();
}

async function remove(id: string): Promise<void> {
    message.value = '';
    try {
        deleted.value = await props.storage.remove(id);
    } catch {
        message.value = t('failedTitle');
    }
    await refreshList();
}

async function putBack(): Promise<void> {
    if (!deleted.value) return;
    await props.storage.putBack(deleted.value).catch(() => (message.value = t('failedTitle')));
    deleted.value = null;
    await refreshList();
}

// --- when saving goes wrong ----------------------------------------------------

function saveAsFile(): void {
    const room = editor.value?.room.value;
    if (room) download(fileName(room.name, 'json'), 'application/json', writeRoomFile(room));
}

async function openOther(): Promise<void> {
    editor.value = null;
    await followAddress();
}

function keepAsCopy(): void {
    const mine = editor.value!.room.value;
    openNew({ ...mine, id: newId(), name: t('copyName', { name: mine.name }).slice(0, LIMITS.nameMax) });
}

const updateBlocked = ref(false);

async function update(): Promise<void> {
    // Rooms in memory would be lost by the reload, so there the person has to save files first.
    const safe = props.storage.kind === 'device' ? await leaveRoom() : rooms.value.length === 0 && !editor.value;
    updateBlocked.value = !safe;
    if (safe) applyUpdate();
}

function warnBeforeLeaving(event: BeforeUnloadEvent): void {
    const unsaved = editor.value !== null && !editor.value.isStored();
    const onlyInMemory = props.storage.kind === 'memory' && (editor.value !== null || rooms.value.length > 0);
    if (unsaved || onlyInMemory) event.preventDefault();
}

onMounted(async () => {
    window.addEventListener('hashchange', followAddress);
    window.addEventListener('beforeunload', warnBeforeLeaving);
    await followAddress();
    ready.value = true;
});

onBeforeUnmount(() => {
    window.removeEventListener('hashchange', followAddress);
    window.removeEventListener('beforeunload', warnBeforeLeaving);
});
</script>

<template>
    <div class="messages">
        <div v-if="storage.kind === 'memory'" class="notice wrong" role="status">
            <p>
                <strong>{{ t('memoryTitle') }}</strong> {{ t('memoryText') }}
            </p>
        </div>
        <div v-if="editor?.saveState.value === 'failed'" class="notice wrong" role="alert">
            <p>
                <strong>{{ t('failedTitle') }}</strong> {{ t('failedText') }}
            </p>
            <button type="button" class="button" @click="saveAsFile">{{ t('saveFile') }}</button>
            <button type="button" class="button main" @click="editor.save()">{{ t('tryAgain') }}</button>
        </div>
        <div v-if="editor?.saveState.value === 'conflict'" class="notice wrong" role="alert">
            <p>
                <strong>{{ t('conflictTitle') }}</strong> {{ t('conflictText') }}
            </p>
            <button type="button" class="button" @click="openOther">{{ t('conflictOther') }}</button>
            <button type="button" class="button main" @click="keepAsCopy">{{ t('conflictCopy') }}</button>
        </div>
        <div v-if="updateReady" class="notice" role="status">
            <p>{{ updateBlocked ? t('updateBlocked') : t('updateText') }}</p>
            <button type="button" class="button main" @click="update">{{ t('updateNow') }}</button>
        </div>
        <div v-if="deleted" class="notice" role="status">
            <p>{{ t('deleted', { name: deleted.name }) }}</p>
            <button type="button" class="button main" @click="putBack">{{ t('undo') }}</button>
            <button type="button" class="button" @click="deleted = null">{{ t('close') }}</button>
        </div>
        <div v-if="message" class="notice" role="alert">
            <p>{{ message }}</p>
            <button type="button" class="button" @click="message = ''">{{ t('close') }}</button>
        </div>
    </div>

    <RoomList
        v-if="page === 'list'"
        :rooms="rooms"
        :ready="ready"
        @create="create"
        @example="openExample"
        @import="importFile"
        @rename="rename"
        @remove="remove"
    />
    <SurveySheet v-else-if="page === 'sheet' && editor" :key="editor.room.value.id" :editor="editor" />
    <RoomEditor v-else-if="editor" :key="editor.room.value.id" :editor="editor" :stored="storage.kind === 'device'" />
</template>

<style scoped>
.messages {
    display: grid;
    gap: 1px;
}

@media print {
    .messages {
        display: none;
    }
}
</style>
