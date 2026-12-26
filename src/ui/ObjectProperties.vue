<script setup lang="ts">
import { computed } from 'vue';
import type { Editor } from '../app/editor';
import { t } from '../app/i18n';
import type { ObjectField } from '../core/analysis';
import { changeObject, changeWall, measureFrom } from '../core/edit';
import { LIMITS, wallIndex, type Wall, type WallObject } from '../core/model';
import AppIcon from './AppIcon.vue';
import { findingText, kindName, objectName } from './describe';
import MeasureField from './MeasureField.vue';

/** Everything about one thing on a wall: name, size, place. Used in the panel and in the window. */
const props = defineProps<{ editor: Editor; wall: Wall; object: WallObject; flow: string }>();
const { room, analysis, change } = props.editor;

const SIZE: ObjectField[] = ['width', 'height', 'depth'];
const PLACE: ObjectField[] = ['offset', 'bottom'];
/** Only positions may be zero. A door of zero width is a typing mistake. */
const smallest = (field: ObjectField): number => (PLACE.includes(field) ? 0 : LIMITS.lengthMin);

const problems = computed(() =>
    analysis.value.findings.flatMap((finding) => {
        if (finding.code !== 'object') return [];
        const { object } = props;
        if (finding.object !== object.id && !(finding.problem === 'overlap' && finding.other === object.id)) return [];
        const { title, text } = findingText(room.value, analysis.value, finding);
        return finding.problem === 'overlap' ? title : `${title}. ${text}`;
    }),
);

function edit(changed: (object: WallObject) => WallObject): void {
    change((old) => changeObject(old, props.wall.id, props.object.id, changed));
}

function rename(event: Event): void {
    const name = (event.target as HTMLInputElement).value.trim() || null;
    (event.target as HTMLInputElement).value = name ?? '';
    if (name !== props.object.name) edit((item) => ({ ...item, name }));
}

function setFrom(from: 'left' | 'right'): void {
    if (props.object.from === from) return;
    const length = analysis.value.outline.lengths[wallIndex(room.value, props.wall.id)]!;
    edit((item) => measureFrom(item, from, length));
}

function remove(): void {
    change((old) =>
        changeWall(old, props.wall.id, (wall) => ({
            ...wall,
            objects: wall.objects.filter((item) => item.id !== props.object.id),
        })),
    );
}
</script>

<template>
    <div class="properties">
        <p v-for="problem in problems" :key="problem" class="problem small">{{ problem }}</p>
        <label class="name">
            <span class="small soft">{{ t('objectNameLabel') }}</span>
            <input
                class="input"
                :value="object.name ?? ''"
                :placeholder="kindName(object.kind)"
                :maxlength="LIMITS.objectNameMax"
                autocomplete="off"
                data-draft="true"
                @change="rename"
                @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
            />
        </label>
        <div v-for="group in [SIZE, PLACE]" :key="group[0]" class="group">
            <fieldset v-if="group === PLACE" class="from">
                <legend class="small soft">{{ t('measuredFrom') }}</legend>
                <button
                    v-for="side in ['left', 'right'] as const"
                    :key="side"
                    type="button"
                    class="button"
                    :aria-pressed="object.from === side"
                    @click="setFrom(side)"
                >
                    {{ t(side === 'left' ? 'fromLeft' : 'fromRight') }}
                </button>
            </fieldset>
            <template v-for="field in group" :key="field">
                <MeasureField
                    v-if="object[field]"
                    :label="t(`field_${field}`)"
                    :value="object[field].mm"
                    :status="object[field].measured ? 'measured' : 'assumed'"
                    :min="smallest(field)"
                    :max="LIMITS.lengthMax"
                    short
                    :flow="flow"
                    @change="(mm, measured) => edit((item) => ({ ...item, [field]: { mm, measured } }))"
                />
            </template>
        </div>
        <label class="overlaps">
            <input
                type="checkbox"
                :checked="object.overlaps"
                @change="edit((item) => ({ ...item, overlaps: !item.overlaps }))"
            />
            {{ t('objectOverlaps') }}
        </label>
        <button type="button" class="button remove" @click="remove">
            <AppIcon name="close" />{{ t('objectRemove', { name: objectName(room, wall.id, object.id) }) }}
        </button>
    </div>
</template>

<style scoped>
.properties {
    display: grid;
    gap: 0.75rem;
}

.problem {
    color: var(--wrong);
}

.name {
    display: grid;
    gap: 0.25rem;
}

.name input {
    width: 100%;
}

/* Two numbers side by side, so that the window fits on a phone without scrolling. */
.group {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 0.625rem 0.75rem;
}

.from {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
}

[aria-pressed='true'] {
    border-color: var(--ink);
    background: var(--tape);
    color: var(--tape-ink);
}

.overlaps {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.75rem;
}

.overlaps input {
    width: 1.375rem;
    height: 1.375rem;
    flex: none;
    accent-color: var(--ink);
}

.remove {
    justify-self: start;
    max-width: 100%;
    overflow-wrap: anywhere;
}
</style>
