<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Editor } from '../app/editor';
import { t, type MessageKey } from '../app/i18n';
import { newId } from '../app/newId';
import { changeObject } from '../core/edit';
import { nextStep, placeId } from '../core/guide';
import { LIMITS, type WallObject } from '../core/model';
import { numberAt, setNumber, type NumberPlace } from '../core/numbers';
import AppIcon from './AppIcon.vue';
import CheckPanel from './CheckPanel.vue';
import { objectName, placeName, wallName } from './describe';
import FilesPanel from './FilesPanel.vue';
import MeasurePanel from './MeasurePanel.vue';
import NumberSheet from './NumberSheet.vue';
import ObjectProperties from './ObjectProperties.vue';
import ObjectSheet from './ObjectSheet.vue';
import PlanView from './PlanView.vue';
import SettingsMenu from './SettingsMenu.vue';
import SpaceView from './SpaceView.vue';
import StepBar from './StepBar.vue';
import TabBar from './TabBar.vue';
import TapeProgress from './TapeProgress.vue';
import WallPanel from './WallPanel.vue';
import WallView from './WallView.vue';

const props = defineProps<{ editor: Editor; stored: boolean }>();
const { room, analysis, selection, currentWall, select, change, undo, redo, canUndo, canRedo, saveState } = props.editor;

/** One row of tabs. Each shows a drawing and the numbers that belong to it, so nothing has to be chosen twice. */
const TABS = {
    plan: { view: 'plan', title: 'roomSizes' },
    walls: { view: 'wall', title: 'view_walls' },
    space: { view: 'space', title: 'view_walls' },
    check: { view: 'plan', title: 'view_check' },
    files: { view: 'plan', title: 'view_files' },
} as const;
type Tab = keyof typeof TABS;

const tab = ref<Tab>('plan');
const view = computed(() => TABS[tab.value].view);
/** On a phone the numbers are a drawer that is closed at first, so that the drawing has the screen. Wide screens show both. */
const drawer = ref(false);
const tabs = computed(() =>
    (Object.keys(TABS) as Tab[]).map((id) => ({
        id,
        label: t(`view_${id}`),
        ...(id === 'check' ? { badge: analysis.value.findings.length } : {}),
    })),
);

/** "Check" and "Files" are nothing without their panel, so it opens with them. */
function onTab(): void {
    drawer.value = tab.value === 'check' || tab.value === 'files';
}

function openTab(id: Tab): void {
    tab.value = id;
    onTab();
}

/** The thing whose properties are open in a window. */
const opened = ref<string | null>(null);

/** After a double click. A wall opens from the front, a thing shows its properties. */
function open(id: string): void {
    const wall = room.value.walls.find((item) => item.id === id);
    if (wall) {
        select({ what: 'wall', wall: id });
        openTab('walls');
    } else opened.value = id;
}

const selectedObject = computed(() => {
    const { value } = selection;
    if (value?.what !== 'object') return null;
    const wall = room.value.walls.find(({ id }) => id === value.wall);
    const object = wall?.objects.find(({ id }) => id === value.object);
    return wall && object ? { wall, object } : null;
});

/** Beside the plan the panel follows what is selected on it. */
watch(selection, (now) => {
    if (!now) return;
    if (view.value === 'plan') tab.value = now.what === 'diagonal' ? 'check' : 'plan';
    void nextTick(() => {
        const selected = document.querySelector('#panel-panel .selected');
        // Only when it is out of sight: a list that jumps under the finger is worse.
        selected?.scrollIntoView({ block: 'nearest' });
    });
});

/** Every panel starts at its top. */
const content = ref<HTMLElement | null>(null);
watch(tab, () => content.value?.scrollTo(0, 0), { flush: 'post' });

function step(by: 1 | -1): void {
    const { walls } = room.value;
    const next = walls[(walls.indexOf(currentWall.value) + by + walls.length) % walls.length]!;
    select({ what: 'wall', wall: next.id });
}

function replaceObject(object: WallObject): void {
    change((old) => changeObject(old, currentWall.value.id, object.id, () => object));
}

// --- one number at a time ---------------------------------------------------------------

/** The number in the sheet. `guided` goes on to the next one after each answer. */
const sheet = ref<{ place: NumberPlace; guided: boolean } | null>(null);
/** Skipped places are asked again the next time. */
const skipped = new Set<string>();
/** The number that held what the person tried to drag. */
const locked = ref<NumberPlace | null>(null);
// At once, not later: a drag may select a thing and report its lock in the same moment.
watch([room, selection, view], () => (locked.value = null), { flush: 'sync' });

const lockedText = computed(() => {
    const place = locked.value;
    const number = place && numberAt(room.value, analysis.value, place);
    if (!number) return '';
    return t(number.status === 'derived' ? 'lockedDerived' : 'lockedText', { name: placeName(room.value, place) });
});

function editNumber(place: NumberPlace, guided = false): void {
    locked.value = null;
    sheet.value = { place, guided };
}

function closeSheet(): void {
    sheet.value = null;
    skipped.clear();
}

function goOn(): void {
    const step = nextStep(room.value, analysis.value, skipped);
    if (sheet.value?.guided && step.do === 'measure') sheet.value = { place: step.place, guided: true };
    else closeSheet();
}

function saveNumber(value: number, measured: boolean): void {
    const { place } = sheet.value!;
    change((old) => setNumber(old, place, value, measured, newId));
    goOn();
}

function skipNumber(): void {
    skipped.add(placeId(sheet.value!.place));
    goOn();
}

function rename(event: Event): void {
    const input = event.target as HTMLInputElement;
    const name = input.value.trim();
    if (name === '' || name === room.value.name) input.value = room.value.name;
    else change((old) => ({ ...old, name }));
}

const saveText = computed(() => t((props.stored ? `save_${saveState.value}` : 'save_memory') satisfies MessageKey));

/** Ctrl+Z belongs to the field while something is being typed there. */
function onKey(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.dataset?.draft === 'true' || target.id === 'room-name') return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) redo();
    else undo();
}

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
    <div class="editor">
        <header>
            <a class="button icon plain" href="#/" :aria-label="t('backToRooms')" :title="t('backToRooms')">
                <AppIcon name="back" />
            </a>
            <h1 class="visually-hidden">{{ room.name }}</h1>
            <input
                id="room-name"
                class="name"
                :value="room.name"
                :aria-label="t('roomName')"
                :maxlength="LIMITS.nameMax"
                autocomplete="off"
                @change="rename"
                @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
            <p class="save small soft" role="status" :data-save="saveState">{{ saveText }}</p>
            <button type="button" class="button icon plain" :disabled="!canUndo" :aria-label="t('undo')" :title="t('undo')" @click="undo">
                <AppIcon name="undo" />
            </button>
            <button type="button" class="button icon plain" :disabled="!canRedo" :aria-label="t('redo')" :title="t('redo')" @click="redo">
                <AppIcon name="redo" />
            </button>
        </header>

        <TabBar v-model="tab" class="tabs" name="view" :label="t('views')" :tabs="tabs" @pick="onTab" />

        <main id="view-panel" role="tabpanel" :aria-labelledby="`view-${tab}`">
            <section class="drawings">
                <div class="canvas">
                    <PlanView
                        v-if="view === 'plan'"
                        :room="room"
                        :analysis="analysis"
                        :selection="selection"
                        @select="select"
                        @edit="editNumber"
                        @open="open"
                        @reshape="(next) => change(() => next)"
                        @locked="locked = $event"
                    />
                    <template v-else-if="view === 'wall'">
                        <WallView
                            :room="room"
                            :analysis="analysis"
                            :wall="currentWall"
                            :selection="selection"
                            @select="select"
                            @change="replaceObject"
                            @edit="editNumber"
                            @open="open"
                            @locked="locked = $event"
                        />
                        <div class="steps">
                            <button type="button" class="button icon plain" :aria-label="t('previousWall')" @click="step(-1)">
                                <AppIcon name="back" />
                            </button>
                            <strong>{{ wallName(room, currentWall.id) }}</strong>
                            <button type="button" class="button icon plain" :aria-label="t('nextWall')" @click="step(1)">
                                <AppIcon name="forward" />
                            </button>
                            <span v-if="currentWall.objects.length > 0" class="hint soft small">{{ t('dragHint') }}</span>
                        </div>
                    </template>
                    <SpaceView v-else :room="room" :analysis="analysis" :selection="selection" @select="select" @open="open" />
                    <div v-if="locked" class="locked notice" role="status">
                        <p>{{ lockedText }}</p>
                        <button type="button" class="button" @click="editNumber(locked)">{{ t('lockedChange') }}</button>
                        <button type="button" class="button icon plain" :aria-label="t('close')" @click="locked = null">
                            <AppIcon name="close" />
                        </button>
                    </div>
                </div>
                <TapeProgress :known="analysis.progress.known" :total="analysis.progress.total" />
                <StepBar
                    class="step-bar"
                    :room="room"
                    :analysis="analysis"
                    :selection="selection"
                    :view="view"
                    @edit="editNumber"
                    @open="openTab"
                    @panel="drawer = true"
                    @properties="opened = $event"
                />
            </section>

            <section class="side" :class="{ closed: !drawer }" :aria-label="t('panels')">
                <div class="side-head">
                    <strong>{{ t(TABS[tab].title) }}</strong>
                    <button type="button" class="button icon plain" :aria-label="t('closePanel')" @click="drawer = false">
                        <AppIcon name="down" />
                    </button>
                </div>
                <div id="panel-panel" ref="content" class="content">
                    <template v-if="tab === 'plan'">
                        <section v-if="selectedObject" class="picked selected">
                            <h2>{{ objectName(room, selectedObject.wall.id, selectedObject.object.id) }}</h2>
                            <ObjectProperties :editor="editor" v-bind="selectedObject" flow="object" />
                        </section>
                        <MeasurePanel :editor="editor" />
                    </template>
                    <CheckPanel v-else-if="tab === 'check'" :editor="editor" />
                    <FilesPanel v-else-if="tab === 'files'" :editor="editor" :sheet-link="`#/room/${room.id}/sheet`" />
                    <!-- On a phone the new thing is under the drawer: show it. -->
                    <WallPanel v-else :editor="editor" @added="drawer = false" />
                    <footer><SettingsMenu /></footer>
                </div>
            </section>
        </main>
        <ObjectSheet v-if="opened" :id="opened" :key="opened" :editor="editor" @close="opened = null" />
        <NumberSheet
            v-if="sheet"
            :room="room"
            :analysis="analysis"
            :place="sheet.place"
            :guided="sheet.guided"
            @save="saveNumber"
            @skip="skipNumber"
            @close="closeSheet"
        />
    </div>
</template>

<style scoped>
.editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    height: 100svh;
    height: 100dvh;
}

header {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.25rem 0.5rem;
    background: var(--film);
}

.name {
    flex: 1 1 6rem;
    min-width: 0;
    max-width: 26rem;
    min-height: 2.75rem;
    padding: 0 0.5rem;
    border: 1px solid transparent;
    border-radius: 4px;
    background: none;
    font-size: 1.125rem;
    font-weight: 650;
    text-overflow: ellipsis;
}

.name:hover,
.name:focus {
    border-color: var(--line-strong);
    background: var(--field);
}

.save {
    margin-left: auto;
    text-align: right;
}

.save[data-save='failed'],
.save[data-save='conflict'] {
    color: var(--wrong);
    font-weight: 650;
}

.tabs {
    background: var(--film);
}

main {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 27rem;
    min-height: 0;
}

.drawings {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto auto;
    min-width: 0;
    min-height: 0;
    padding: 0 1rem 0.75rem;
}

.canvas {
    position: relative;
    min-height: 0;
    background: var(--sheet);
}

.steps {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    pointer-events: none;
}

.steps button {
    pointer-events: auto;
}

.locked {
    position: absolute;
    inset: auto 0 0;
}

/* Only a phone needs these: a wide screen shows all numbers beside the drawing. */
.step-bar,
.side-head {
    display: none;
}

.hint {
    margin-left: auto;
    padding-right: 0.75rem;
}

.side {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    background: var(--sheet);
}

.side-head {
    align-items: center;
    justify-content: space-between;
    padding-left: 1rem;
    border-bottom: 1px solid var(--line);
}

.picked {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 1.25rem;
    padding: 0.75rem;
    background: var(--film);
    box-shadow: inset 6px 0 0 var(--tape);
}

.content {
    overflow-y: auto;
    padding: 1rem;
    scroll-padding: 1rem;
}

footer {
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
}

@media (min-width: 56.01rem) {
    .tabs {
        padding: 0 1rem;
    }

    .tabs :deep(button) {
        flex: 0 0 auto;
        padding: 0 1.25rem;
    }
}

@media (max-width: 56rem) {
    /* On a phone the drawing has the whole screen. The numbers are a drawer above it. */
    main {
        grid-template-columns: minmax(0, 1fr);
    }

    .side {
        position: absolute;
        inset: auto 0 0;
        grid-template-rows: auto minmax(0, 1fr);
        max-height: 70%;
        border-top: 2px solid var(--ink);
        border-radius: 10px 10px 0 0;
        box-shadow: 0 -6px 24px rgb(10 25 24 / 25%);
    }

    .side.closed {
        display: none;
    }

    .step-bar,
    .side-head {
        display: flex;
    }

    .drawings {
        padding: 0;
    }

    .drawings > :not(.canvas) {
        margin: 0 0.5rem;
    }

    .hint {
        display: none;
    }
}

@media (max-width: 56rem) and (prefers-reduced-motion: no-preference) {
    .side {
        animation: rise 0.18s ease-out;
    }
}

@keyframes rise {
    from {
        transform: translateY(40%);
    }
}
</style>
