<script setup lang="ts">
import type { Editor } from '../app/editor';
import { t } from '../app/i18n';
import { newId } from '../app/newId';
import { shownValue, type NumberState } from '../core/analysis';
import { distance } from '../core/geometry';
import { addStep, changeWall, removeCorner, splitWall } from '../core/edit';
import { LIMITS, type Wall } from '../core/model';
import AppIcon from './AppIcon.vue';
import { cornerName, wallName, withUnit } from './describe';
import MeasureField from './MeasureField.vue';

const props = defineProps<{ editor: Editor }>();
const { room, analysis, selection, select, change } = props.editor;

const lengthOf = (wall: Wall): NumberState => analysis.value.numbers.get(`length:${wall.id}`)!;
const angleOf = (wall: Wall): NumberState => analysis.value.numbers.get(`angle:${wall.id}`)!;
const drawnLength = (index: number): number => analysis.value.outline.lengths[index]!;

const isOpen = (wall: Wall): boolean => selection.value?.what === 'wall' && selection.value.wall === wall.id;

/** The typed number is never replaced. If the drawing had to differ, we say so. */
function drawnNote(state: NumberState): string | undefined {
    if (state.status !== 'measured') return undefined;
    const slack = state.key.startsWith('angle:') ? 1 : 2;
    if (state.withinTolerance || Math.abs(state.drawn - state.typed) < slack) return undefined;
    return t('drawnAs', { value: withUnit(state.key, state.drawn) });
}

function setCeiling(mm: number, measured: boolean): void {
    change((old) => ({ ...old, ceiling: { mm, measured } }));
}

function setLength(wall: Wall, mm: number, measured: boolean): void {
    change((old) => changeWall(old, wall.id, (item) => ({ ...item, length: { mm, measured } })));
}

function setAngle(wall: Wall, tenths: number, measured: boolean): void {
    change((old) => changeWall(old, wall.id, (item) => ({ ...item, corner: { tenths, measured } })));
}

function addRepeat(wall: Wall, mm: number): void {
    const repeat = { id: newId(), mm, atHeight: 1500 };
    change((old) => changeWall(old, wall.id, (item) => ({ ...item, repeats: [...item.repeats, repeat] })));
}

function setRepeat(wall: Wall, id: string, field: 'mm' | 'atHeight', value: number): void {
    change((old) =>
        changeWall(old, wall.id, (item) => ({
            ...item,
            repeats: item.repeats.map((repeat) => (repeat.id === id ? { ...repeat, [field]: value } : repeat)),
        })),
    );
}

function removeRepeat(wall: Wall, id: string): void {
    change((old) =>
        changeWall(old, wall.id, (item) => ({ ...item, repeats: item.repeats.filter((r) => r.id !== id) })),
    );
}

/** After the corner is gone, the joined wall runs straight between the two corners that are left. */
function joinedLength(index: number): number {
    const { corners } = analysis.value.outline;
    const n = corners.length;
    return distance(corners[(index + n - 1) % n]!, corners[(index + 1) % n]!);
}

const STEP_DEPTH = 300;
</script>

<template>
    <div class="panel">
        <MeasureField
            :label="t('ceiling')"
            :value="room.ceiling.mm"
            :status="room.ceiling.measured ? 'measured' : 'assumed'"
            :min="LIMITS.ceilingMin"
            :max="LIMITS.ceilingMax"
            @change="setCeiling"
        />
        <p class="soft small">{{ t('clockwise') }}</p>

        <ol class="walls">
            <li v-for="(wall, i) in room.walls" :key="wall.id">
                <div class="corner" :class="{ selected: selection?.what === 'corner' && selection.wall === wall.id }">
                    <span class="disc num" aria-hidden="true">{{ i + 1 }}</span>
                    <MeasureField
                        :label="cornerName(room, wall.id)"
                        hide-label
                        unit="deg"
                        flow="corners"
                        :value="shownValue(angleOf(wall))"
                        :status="angleOf(wall).status"
                        :wrong="!angleOf(wall).withinTolerance"
                        :note="drawnNote(angleOf(wall))"
                        :min="LIMITS.angleMin"
                        :max="LIMITS.angleMax"
                        @focus="select({ what: 'corner', wall: wall.id })"
                        @change="(value, measured) => setAngle(wall, value, measured)"
                    />
                </div>
                <div class="wall" :class="{ selected: isOpen(wall) }">
                    <span class="letter" aria-hidden="true">{{ wallName(room, wall.id) }}</span>
                    <MeasureField
                        :label="wallName(room, wall.id)"
                        hide-label
                        :value="shownValue(lengthOf(wall))"
                        :status="lengthOf(wall).status"
                        :wrong="!lengthOf(wall).withinTolerance"
                        :note="drawnNote(lengthOf(wall))"
                        :min="LIMITS.lengthMin"
                        :max="LIMITS.lengthMax"
                        @focus="select({ what: 'wall', wall: wall.id })"
                        @change="(value, measured) => setLength(wall, value, measured)"
                    />
                </div>
                <div v-if="isOpen(wall)" class="more">
                    <h3>{{ t('repeats') }}</h3>
                    <p class="soft small">{{ wall.length.measured ? t('repeatsHelp') : t('repeatNeedsMeasure') }}</p>
                    <div v-for="(repeat, k) in wall.repeats" :key="repeat.id" class="repeat">
                        <MeasureField
                            :label="t('repeatValue', { n: k + 1 })"
                            :value="repeat.mm"
                            :min="LIMITS.lengthMin"
                            :max="LIMITS.lengthMax"
                            :wrong="Math.abs(repeat.mm - wall.length.mm) > room.tolerance.mm"
                            flow="repeats"
                            @change="(value) => setRepeat(wall, repeat.id, 'mm', value)"
                        />
                        <MeasureField
                            :label="t('repeatHeight')"
                            :value="repeat.atHeight"
                            :min="0"
                            :max="LIMITS.ceilingMax"
                            flow="repeats"
                            @change="(value) => setRepeat(wall, repeat.id, 'atHeight', value)"
                        />
                        <button
                            type="button"
                            class="button icon plain"
                            :aria-label="t('repeatRemove', { n: k + 1 })"
                            @click="removeRepeat(wall, repeat.id)"
                        >
                            <AppIcon name="close" />
                        </button>
                    </div>
                    <!-- Empty on purpose: a copy of the first number would "confirm" it without measuring. -->
                    <MeasureField
                        v-if="wall.length.measured && wall.repeats.length < LIMITS.repeatsMax"
                        :key="wall.repeats.length"
                        :label="t('repeatAdd')"
                        :value="null"
                        :min="LIMITS.lengthMin"
                        :max="LIMITS.lengthMax"
                        flow="new-repeat"
                        @change="(value) => addRepeat(wall, value)"
                    />

                    <h3>{{ t('wallTools') }}</h3>
                    <div class="tools">
                        <button
                            type="button"
                            class="button"
                            :disabled="room.walls.length + 1 > LIMITS.wallsMax"
                            @click="change((old) => splitWall(old, wall.id, drawnLength(i), newId))"
                        >
                            {{ t('addCorner') }}
                        </button>
                        <button
                            type="button"
                            class="button"
                            :disabled="room.walls.length + 2 > LIMITS.wallsMax"
                            @click="change((old) => addStep(old, wall.id, drawnLength(i), STEP_DEPTH, newId))"
                        >
                            {{ t('addStep') }}
                        </button>
                        <button
                            type="button"
                            class="button"
                            :disabled="room.walls.length <= LIMITS.wallsMin"
                            @click="change((old) => removeCorner(old, wall.id, joinedLength(i)))"
                        >
                            {{ t('removeCorner', { n: i + 1 }) }}
                        </button>
                    </div>
                </div>
            </li>
        </ol>

        <dl class="legend small">
            <template v-for="status in ['measured', 'derived', 'assumed'] as const" :key="status">
                <dt :class="status">{{ t(`status_${status}`) }}</dt>
                <dd class="soft">
                    {{ t(status === 'measured' ? 'legendMeasured' : status === 'derived' ? 'legendDerived' : 'legendAssumed') }}
                </dd>
            </template>
        </dl>
    </div>
</template>

<style scoped>
.panel {
    display: grid;
    gap: 1rem;
}

/* The list follows the walls: corner, wall, corner, wall, joined by one line like the room itself. */
.walls {
    border-left: 3px solid var(--ink);
    margin-left: 0.75rem;
}

.corner,
.wall {
    display: grid;
    grid-template-columns: 4.5rem 1fr;
    align-items: center;
    padding: 0.25rem 0.5rem 0.25rem 1.25rem;
}

.corner {
    position: relative;
}

.selected {
    background: linear-gradient(90deg, var(--tape) 0 6px, var(--film) 6px);
}

.disc {
    position: absolute;
    left: -0.875rem;
    display: grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border: 1.5px solid var(--ink);
    border-radius: 50%;
    background: var(--sheet);
    font-size: 0.875rem;
}

.corner > :deep(.field) {
    grid-column: 2;
}

.corner :deep(input) {
    font-size: 1rem;
}

.letter {
    font-weight: 650;
}

.more {
    display: grid;
    gap: 0.5rem;
    padding: 0.5rem 0.5rem 1rem 1.25rem;
    background: linear-gradient(90deg, var(--tape) 0 6px, var(--film) 6px);
}

.repeat {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    align-items: end;
    gap: 0.5rem;
}

.tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.legend {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.25rem 0.75rem;
    margin: 0;
}

.legend dd {
    margin: 0;
}

.legend .assumed {
    color: var(--assumed);
}

.legend .derived {
    color: var(--derived);
}
</style>
