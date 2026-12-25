<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { count, formatDate, t } from '../app/i18n';
import { exampleOffered } from '../app/settings';
import type { RoomSummary } from '../app/storage';
import type { Shape } from '../core/edit';
import { LIMITS } from '../core/model';
import SettingsMenu from './SettingsMenu.vue';

defineProps<{ rooms: RoomSummary[]; ready: boolean }>();
const emit = defineEmits<{
    create: [shape: Shape];
    example: [];
    import: [file: File];
    rename: [id: string, name: string];
    remove: [id: string];
}>();

const SHAPES: { shape: Shape; path: string }[] = [
    { shape: 'rectangle', path: 'M8 14h64v44H8z' },
    { shape: 'l-shape', path: 'M8 14h64v24H44v20H8z' },
];

const renaming = ref<{ id: string; name: string } | null>(null);
const nameInput = ref<HTMLInputElement[]>([]);

async function startRename(room: RoomSummary): Promise<void> {
    renaming.value = { id: room.id, name: room.name };
    await nextTick();
    nameInput.value[0]?.select();
}

function finishRename(): void {
    const { value } = renaming;
    if (!value || value.name.trim() === '') return;
    emit('rename', value.id, value.name.trim());
    renaming.value = null;
}

function onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Empty the field, so that choosing the same file again is noticed.
    input.value = '';
    if (file) emit('import', file);
}
</script>

<template>
    <div class="page">
        <header>
            <p class="brand">RoomTape</p>
            <SettingsMenu />
        </header>
        <main>
            <div class="hello">
                <h1>{{ t('tagline') }}</h1>
                <p class="soft">{{ t('intro') }}</p>
            </div>

            <section v-if="exampleOffered" class="example">
                <!-- Two numbers that cannot both be true: the whole idea in one picture -->
                <svg viewBox="0 0 190 110" aria-hidden="true">
                    <path d="M12 14h166v48H96v36H12z" class="shape" />
                    <path d="M12 14v84" class="bad" />
                    <path d="M12 14 178 62M12 14 96 62M12 14l84 84M12 98 96 62" class="control" />
                </svg>
                <div>
                    <h2>{{ t('exampleTitle') }}</h2>
                    <p>{{ t('exampleText') }}</p>
                    <div class="actions">
                        <button type="button" class="button main" @click="emit('example')">{{ t('exampleOpen') }}</button>
                        <button type="button" class="button plain" @click="exampleOffered = false">
                            {{ t('exampleClose') }}
                        </button>
                    </div>
                </div>
            </section>

            <section>
                <h2>{{ t('newRoom') }}</h2>
                <div class="actions">
                    <button
                        v-for="{ shape, path } in SHAPES"
                        :key="shape"
                        type="button"
                        class="shape-button"
                        @click="emit('create', shape)"
                    >
                        <svg viewBox="0 0 80 72" aria-hidden="true"><path :d="path" /></svg>
                        {{ t(`shape_${shape}`) }}
                    </button>
                    <label class="shape-button file">
                        <svg viewBox="0 0 80 72" aria-hidden="true">
                            <path d="M22 8h24l14 14v42H22zM46 8v14h14M41 32v20M33 44l8 8 8-8" />
                        </svg>
                        {{ t('importFile') }}
                        <input type="file" accept=".json,application/json" class="visually-hidden" @change="onFile" />
                    </label>
                </div>
            </section>

            <section v-if="ready">
                <h2>
                    {{ t('myRooms') }}
                    <span v-if="rooms.length > 0" class="soft small">{{ count('rooms', rooms.length) }}</span>
                </h2>
                <p v-if="rooms.length === 0" class="soft">{{ t('noRooms') }}</p>
                <ul v-else>
                    <li v-for="room in rooms" :key="room.id">
                        <form v-if="renaming?.id === room.id" @submit.prevent="finishRename">
                            <input
                                ref="nameInput"
                                v-model="renaming.name"
                                class="input"
                                :aria-label="t('renameLabel', { name: room.name })"
                                :maxlength="LIMITS.nameMax"
                                @keydown.esc="renaming = null"
                            />
                            <button class="button main">{{ t('save') }}</button>
                            <button type="button" class="button" @click="renaming = null">{{ t('cancel') }}</button>
                        </form>
                        <template v-else>
                            <a :href="`#/room/${room.id}`">
                                <strong>{{ room.name }}</strong>
                                <span class="soft small">{{ t('changed', { date: formatDate(room.updatedAt) }) }}</span>
                            </a>
                            <button
                                type="button"
                                class="button plain"
                                :aria-label="`${t('rename')}: ${room.name}`"
                                @click="startRename(room)"
                            >
                                {{ t('rename') }}
                            </button>
                            <button
                                type="button"
                                class="button plain"
                                :aria-label="`${t('delete')}: ${room.name}`"
                                @click="emit('remove', room.id)"
                            >
                                {{ t('delete') }}
                            </button>
                        </template>
                    </li>
                </ul>
            </section>
            <p class="soft small">{{ t('privacy') }}</p>
        </main>
    </div>
</template>

<style scoped>
.page {
    max-width: 52rem;
    margin: 0 auto;
    padding: 0 1rem 3rem;
}

header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.75rem 0;
}

.brand {
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: -0.01em;
}

main {
    display: grid;
    gap: 2.25rem;
}

.hello {
    display: grid;
    gap: 0.75rem;
    padding-top: 1.5rem;
}

h1 {
    max-width: 18ch;
    font-size: clamp(1.875rem, 6vw, 2.75rem);
    font-weight: 700;
    line-height: 1.12;
    letter-spacing: -0.02em;
    text-wrap: balance;
}

.hello p {
    max-width: 58ch;
}

section {
    display: grid;
    gap: 0.75rem;
}

.example {
    grid-template-columns: minmax(8rem, 12rem) 1fr;
    align-items: center;
    gap: 1.25rem;
    padding: 1.25rem;
    border-left: 6px solid var(--tape);
    background: var(--sheet);
}

.example > div {
    display: grid;
    gap: 0.5rem;
}

.example svg path {
    fill: none;
    stroke: var(--ink);
    stroke-width: 3;
}

.example svg .shape {
    fill: var(--floor);
}

.example svg .control {
    stroke-width: 1;
}

.example svg .bad {
    stroke: var(--wrong);
    stroke-width: 6;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
}

.shape-button {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 0.25rem;
    flex: 1 1 8rem;
    max-width: 12rem;
    padding: 0.75rem;
    border: 1px solid var(--line-strong);
    border-radius: 4px;
    background: var(--sheet);
    text-align: center;
    cursor: pointer;
}

.shape-button:hover {
    border-color: var(--ink);
}

.shape-button:focus-within {
    outline: 3px solid var(--tape);
}

.shape-button svg {
    width: 5rem;
}

.shape-button path {
    fill: var(--floor);
    stroke: var(--ink);
    stroke-width: 3;
    stroke-linejoin: round;
}

.file path {
    fill: none;
    stroke-width: 2;
}

ul {
    border-top: 1px solid var(--line-strong);
}

li,
form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    min-height: 3.75rem;
}

li {
    border-bottom: 1px solid var(--line);
}

li a {
    display: grid;
    flex: 1 1 12rem;
    align-content: center;
    min-height: 3.5rem;
    color: inherit;
    text-decoration: none;
    overflow-wrap: anywhere;
}

li a:hover strong {
    text-decoration: underline;
    text-decoration-color: var(--tape);
    text-decoration-thickness: 3px;
}

form .input {
    flex: 1 1 12rem;
}

@media (max-width: 30rem) {
    .example {
        grid-template-columns: 1fr;
    }

    .example svg {
        max-width: 11rem;
    }
}
</style>
