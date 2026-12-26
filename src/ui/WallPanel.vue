<script setup lang="ts">
import { computed } from 'vue';
import type { Editor } from '../app/editor';
import { formatMm, t } from '../app/i18n';
import { newId } from '../app/newId';
import { shownValue } from '../core/analysis';
import { addObject, changeWall } from '../core/edit';
import { LIMITS, OBJECT_KINDS, wallIndex, wallLetter, type ObjectKind, type WallObject } from '../core/model';
import { USUAL_SIZE } from '../core/objects';
import AppIcon from './AppIcon.vue';
import { kindName, objectName, wallName } from './describe';
import MeasureField from './MeasureField.vue';
import ObjectProperties from './ObjectProperties.vue';

/** One wall: its length and everything on it. */
const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ added: [] }>();
const { room, analysis, selection, currentWall, select, change } = props.editor;

const READY = OBJECT_KINDS.filter((kind) => kind !== 'custom');
const own = USUAL_SIZE.custom;
const ownSize = `${own.width} × ${own.height} × ${own.depth}`;

const length = computed(() => analysis.value.numbers.get(`length:${currentWall.value.id}`)!);
const full = computed(() => currentWall.value.objects.length >= LIMITS.objectsMax);

const isOpen = (object: WallObject): boolean =>
    selection.value?.what === 'object' && selection.value.object === object.id;

function isWrong(object: WallObject): boolean {
    return analysis.value.findings.some(
        (finding) =>
            finding.code === 'object' &&
            (finding.object === object.id || (finding.problem === 'overlap' && finding.other === object.id)),
    );
}

/** A second click closes the row again. */
function toggle(object: WallObject): void {
    const wall = currentWall.value.id;
    select(isOpen(object) ? { what: 'wall', wall } : { what: 'object', wall, object: object.id });
}

function add(kind: ObjectKind): void {
    const wall = currentWall.value.id;
    const drawnLength = analysis.value.outline.lengths[wallIndex(room.value, wall)]!;
    let id = '';
    const added = change((old) => addObject(old, wall, kind, drawnLength, () => (id = newId())));
    if (!added) return;
    select({ what: 'object', wall, object: id });
    emit('added');
}
</script>

<template>
    <div class="panel">
        <fieldset class="choice">
            <legend class="small soft">{{ t('wallChoice') }}</legend>
            <button
                v-for="(wall, i) in room.walls"
                :key="wall.id"
                type="button"
                class="letter"
                :aria-label="wallName(room, wall.id)"
                :aria-pressed="wall.id === currentWall.id"
                @click="select({ what: 'wall', wall: wall.id })"
            >
                {{ wallLetter(i) }}<span v-if="wall.objects.length > 0" class="count num">{{ wall.objects.length }}</span>
            </button>
        </fieldset>

        <section>
            <h2>{{ t('addObject', { wall: wallName(room, currentWall.id) }) }}</h2>
            <button type="button" class="button main own" :disabled="full" @click="add('custom')">
                <AppIcon name="plus" />{{ t('addOwn') }}<span class="num">{{ ownSize }}</span>
            </button>
            <div class="kinds">
                <button v-for="kind in READY" :key="kind" type="button" class="button" :disabled="full" @click="add(kind)">
                    {{ kindName(kind) }}
                </button>
            </div>
            <p class="soft small">{{ t('objectsHelp') }}</p>
        </section>

        <section>
            <h2>{{ wallName(room, currentWall.id) }}</h2>
            <MeasureField
                :key="currentWall.id"
                :label="t('wallLength')"
                :value="shownValue(length)"
                :status="length.status"
                :wrong="!length.withinTolerance"
                :min="LIMITS.lengthMin"
                :max="LIMITS.lengthMax"
                flow="wall"
                @change="(mm, measured) => change((old) => changeWall(old, currentWall.id, (wall) => ({ ...wall, length: { mm, measured } })))"
            />
            <ul v-if="currentWall.objects.length > 0" class="objects">
                <li
                    v-for="object in currentWall.objects"
                    :key="object.id"
                    :class="{ selected: isOpen(object), wrong: isWrong(object) }"
                >
                    <button type="button" class="head" :aria-expanded="isOpen(object)" @click="toggle(object)">
                        <span class="title">{{ objectName(room, currentWall.id, object.id) }}</span>
                        <span v-if="!isOpen(object)" class="num soft">
                            {{ formatMm(object.width.mm) }} × {{ formatMm(object.height.mm) }}
                        </span>
                    </button>
                    <ObjectProperties v-if="isOpen(object)" :editor="editor" :wall="currentWall" :object="object" flow="object" />
                </li>
            </ul>
            <p v-else class="soft">{{ t('objectsNone') }}</p>
        </section>
    </div>
</template>

<style scoped>
.panel,
section {
    display: grid;
    gap: 0.75rem;
}

.panel {
    gap: 1.25rem;
}

.choice {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
}

.letter {
    position: relative;
    min-width: 2.75rem;
    min-height: 2.75rem;
    border: 1px solid var(--line-strong);
    border-radius: 4px;
    background: var(--sheet);
    font-weight: 650;
    cursor: pointer;
}

[aria-pressed='true'] {
    border-color: var(--ink);
    background: var(--tape);
    color: var(--tape-ink);
}

.count {
    position: absolute;
    top: 0.125rem;
    right: 0.25rem;
    font-size: 0.75rem;
    font-weight: 400;
}

.objects li {
    border-bottom: 1px solid var(--line);
}

.objects li.selected {
    padding: 0 0.75rem 0.75rem;
    border: 0;
    background: var(--film);
    box-shadow: inset 6px 0 0 var(--tape);
}

.head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    width: 100%;
    min-height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 650;
    text-align: left;
    cursor: pointer;
}

.head .num {
    flex: none;
    font-weight: 400;
}

.wrong .title {
    color: var(--wrong);
}

.title {
    overflow-wrap: anywhere;
}

.own .num {
    font-weight: 400;
    opacity: 0.8;
}

.kinds {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
    gap: 0.5rem;
}
</style>
