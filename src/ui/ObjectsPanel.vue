<script setup lang="ts">
import { computed } from 'vue';
import type { Editor } from '../app/editor';
import { formatMm, t } from '../app/i18n';
import { newId } from '../app/newId';
import type { ObjectField } from '../core/analysis';
import { addObject, changeObject, changeWall, measureFrom } from '../core/edit';
import { LIMITS, OBJECT_KINDS, wallLetter, type ObjectKind, type WallObject } from '../core/model';
import AppIcon from './AppIcon.vue';
import { findingText, kindName, objectName, wallName } from './describe';
import MeasureField from './MeasureField.vue';

const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ added: [] }>();
const { room, analysis, selection, currentWall, select, change } = props.editor;

const drawnLength = computed(() => analysis.value.outline.lengths[room.value.walls.indexOf(currentWall.value)]!);

const FIELDS: ObjectField[] = ['offset', 'bottom', 'width', 'height', 'depth'];
/** Only positions may be zero. A door of zero width is a typing mistake. */
const smallest = (field: ObjectField): number => (field === 'offset' || field === 'bottom' ? 0 : LIMITS.lengthMin);

const isOpen = (object: WallObject): boolean =>
    selection.value?.what === 'object' && selection.value.object === object.id;

function problemsOf(object: WallObject): string[] {
    return analysis.value.findings.flatMap((finding) => {
        if (finding.code !== 'object') return [];
        if (finding.object !== object.id && !(finding.problem === 'overlap' && finding.other === object.id)) return [];
        const { title, text } = findingText(room.value, analysis.value, finding);
        return finding.problem === 'overlap' ? title : `${title}. ${text}`;
    });
}

function pick(object: WallObject): void {
    select({ what: 'object', wall: currentWall.value.id, object: object.id });
}

function add(kind: ObjectKind): void {
    const wall = currentWall.value.id;
    let id = '';
    const added = change((old) => addObject(old, wall, kind, drawnLength.value, () => (id = newId())));
    if (!added) return;
    select({ what: 'object', wall, object: id });
    emit('added');
}

function setField(object: WallObject, field: ObjectField, mm: number, measured: boolean): void {
    change((old) =>
        changeObject(old, currentWall.value.id, object.id, (item) => ({ ...item, [field]: { mm, measured } })),
    );
}

function setFrom(object: WallObject, from: 'left' | 'right'): void {
    if (object.from === from) return;
    change((old) =>
        changeObject(old, currentWall.value.id, object.id, (item) => measureFrom(item, from, drawnLength.value)),
    );
}

function remove(object: WallObject): void {
    change((old) =>
        changeWall(old, currentWall.value.id, (wall) => ({
            ...wall,
            objects: wall.objects.filter((item) => item.id !== object.id),
        })),
    );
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

        <ul class="objects">
            <li
                v-for="object in currentWall.objects"
                :key="object.id"
                :class="{ open: isOpen(object), wrong: problemsOf(object).length > 0 }"
            >
                <button type="button" class="head" :aria-expanded="isOpen(object)" @click="pick(object)">
                    {{ objectName(room, currentWall.id, object.id) }}
                    <span v-if="!isOpen(object)" class="num soft">
                        {{ formatMm(object.width.mm) }} × {{ formatMm(object.height.mm) }}
                    </span>
                </button>
                <p v-for="problem in problemsOf(object)" :key="problem" class="problem small">{{ problem }}</p>
                <div v-if="isOpen(object)" class="fields">
                    <fieldset class="from">
                        <legend class="small soft">{{ t('measuredFrom') }}</legend>
                        <button
                            v-for="side in ['left', 'right'] as const"
                            :key="side"
                            type="button"
                            class="button"
                            :aria-pressed="object.from === side"
                            @click="setFrom(object, side)"
                        >
                            {{ t(side === 'left' ? 'fromLeft' : 'fromRight') }}
                        </button>
                    </fieldset>
                    <template v-for="field in FIELDS" :key="field">
                        <MeasureField
                            v-if="object[field]"
                            :label="t(`field_${field}`)"
                            :value="object[field].mm"
                            :status="object[field].measured ? 'measured' : 'assumed'"
                            :min="smallest(field)"
                            :max="LIMITS.lengthMax"
                            flow="object"
                            @change="(value, measured) => setField(object, field, value, measured)"
                        />
                    </template>
                    <button type="button" class="button" @click="remove(object)">
                        <AppIcon name="close" />{{
                            t('objectRemove', { name: objectName(room, currentWall.id, object.id) })
                        }}
                    </button>
                </div>
            </li>
        </ul>
        <p v-if="currentWall.objects.length === 0" class="soft">{{ t('objectsNone') }}</p>

        <section>
            <h2>{{ t('addObject', { wall: wallName(room, currentWall.id) }) }}</h2>
            <div class="kinds">
                <button
                    v-for="kind in OBJECT_KINDS"
                    :key="kind"
                    type="button"
                    class="button"
                    :disabled="currentWall.objects.length >= LIMITS.objectsMax"
                    @click="add(kind)"
                >
                    <AppIcon name="plus" />{{ kindName(kind) }}
                </button>
            </div>
            <p class="soft small">{{ t('objectsHelp') }}</p>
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

.objects li.open {
    padding: 0 0.75rem 0.75rem;
    border: 0;
    background: var(--film);
    box-shadow: inset 6px 0 0 var(--tape);
}

.head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 650;
    text-align: left;
    cursor: pointer;
}

.open .head {
    padding-left: 0.5rem;
}

.head .num {
    font-weight: 400;
}

.problem {
    padding: 0.25rem 0.5rem;
    color: var(--wrong);
}

.fields {
    display: grid;
    gap: 0.75rem;
    padding-left: 0.5rem;
}

.fields > .button {
    justify-self: start;
}

.from {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
}

.kinds {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: 0.5rem;
}

.kinds .button {
    justify-content: flex-start;
}
</style>
