<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Editor } from '../app/editor';
import { formatMm, t } from '../app/i18n';
import { newId } from '../app/newId';
import type { NumberState } from '../core/analysis';
import { canAddDiagonal, freeDiagonal } from '../core/edit';
import { distance } from '../core/geometry';
import { LIMITS, type Diagonal } from '../core/model';
import AppIcon from './AppIcon.vue';
import { cornerNumber, differenceText, findingText, unmeasuredText, wallName } from './describe';
import MeasureField from './MeasureField.vue';

const props = defineProps<{ editor: Editor }>();
const { room, analysis, select, change } = props.editor;

const findings = computed(() => analysis.value.findings.map((f) => findingText(room.value, analysis.value, f)));
const missing = computed(() => analysis.value.unmeasured.map((item) => unmeasuredText(room.value, item)));

const contradiction = computed(() => analysis.value.findings.some((f) => f.code === 'contradiction'));

const closureText = computed(() => {
    const { closure } = analysis.value;
    const mm = (value: number): string => `${formatMm(value)} ${t('mm')}`;
    switch (closure.state) {
        case 'waiting':
            return t('closureWaiting', { walls: closure.missing.map((id) => wallName(room.value, id)).join(', ') });
        case 'closes':
            return t('closureCloses', { gap: mm(Math.ceil(closure.gap)) });
        case 'open':
            // Every corner was measured and nothing contradicts: the gap is only the sum of reading errors.
            if (closure.corners === 'measured' && !contradiction.value) {
                return t('closureCloses', { gap: mm(Math.ceil(closure.gap)) });
            }
            // Diagonals explain a gap only while they agree with the walls themselves.
            return t(closure.corners === 'derived' && !contradiction.value ? 'closureDerived' : 'closureOpen', {
                gap: mm(closure.gap),
            });
        case 'impossible':
            return t('closureImpossible');
    }
    return '';
});

const stateOf = (diagonal: Diagonal): NumberState => analysis.value.numbers.get(`diagonal:${diagonal.id}`)!;

function verdict(diagonal: Diagonal): string {
    const state = stateOf(diagonal);
    if (state.difference === null) return t('controlSets');
    return t(state.withinTolerance ? 'controlAgrees' : 'controlDiffers', { difference: differenceText(state) });
}

/** The pair chosen for the next diagonal. It falls back to the first free pair. */
const chosen = ref<{ from: string; to: string } | null>(null);
const next = computed(() => {
    const { value } = chosen;
    return value && canAddDiagonal(room.value, value.from, value.to) ? value : freeDiagonal(room.value);
});

function choose(from: string, to: string): void {
    if (canAddDiagonal(room.value, from, to)) chosen.value = { from, to };
    // This pair is a wall or already used: keep the corner that was just picked and look for a partner.
    else {
        const picked = from === next.value?.from ? to : from;
        const partner = room.value.walls.find((wall) => canAddDiagonal(room.value, picked, wall.id));
        if (partner) chosen.value = { from: picked, to: partner.id };
    }
}

function onChoose(end: 'from' | 'to', event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!next.value) return;
    choose(end === 'from' ? value : next.value.from, end === 'to' ? value : next.value.to);
}

/** How long the diagonal is on the drawing now: a hint for the person with the tape. */
const nextLength = computed(() => {
    if (!next.value) return 1;
    const { corners } = analysis.value.outline;
    const place = (id: string) => corners[room.value.walls.findIndex((wall) => wall.id === id)]!;
    return Math.max(1, Math.round(distance(place(next.value.from), place(next.value.to))));
});

function addDiagonal(mm: number): void {
    const pair = next.value;
    if (!pair) return;
    const diagonal = { id: newId(), ...pair, mm };
    change((old) => ({ ...old, diagonals: [...old.diagonals, diagonal] }));
    select({ what: 'diagonal', diagonal: diagonal.id });
    chosen.value = null;
}

function setDiagonal(id: string, mm: number): void {
    change((old) => ({ ...old, diagonals: old.diagonals.map((d) => (d.id === id ? { ...d, mm } : d)) }));
}

function removeDiagonal(id: string): void {
    change((old) => ({ ...old, diagonals: old.diagonals.filter((d) => d.id !== id) }));
}

function setTolerance(field: 'mm' | 'tenths', value: number): void {
    change((old) => ({ ...old, tolerance: { ...old.tolerance, [field]: value } }));
}
</script>

<template>
    <div class="panel">
        <section aria-live="polite">
            <div v-if="findings.length === 0" class="finding good">
                <h2>{{ t('findingsNone') }}</h2>
                <p class="soft small">{{ t('findingsNoneText') }}</p>
            </div>
            <article v-for="(finding, i) in findings" :key="i" class="finding" :class="finding.level">
                <h2>{{ finding.title }}</h2>
                <p class="small">{{ finding.text }}</p>
                <div v-if="finding.links.length > 0" class="links">
                    <button
                        v-for="link in finding.links"
                        :key="link.label"
                        type="button"
                        class="button num"
                        @click="select(link.selection)"
                    >
                        {{ link.label }}
                    </button>
                </div>
            </article>
        </section>

        <section>
            <h2>{{ t('closure') }}</h2>
            <p>{{ closureText }}</p>
        </section>

        <section>
            <h2>{{ t('controls') }}</h2>
            <p class="soft small">{{ t('controlsHelp') }}</p>
            <ul class="diagonals">
                <li v-for="diagonal in room.diagonals" :key="diagonal.id">
                    <MeasureField
                        :label="
                            t('controlLength', {
                                a: cornerNumber(room, diagonal.from),
                                b: cornerNumber(room, diagonal.to),
                            })
                        "
                        :value="diagonal.mm"
                        :min="LIMITS.lengthMin"
                        :max="LIMITS.lengthMax"
                        :wrong="!stateOf(diagonal).withinTolerance"
                        :note="verdict(diagonal)"
                        flow="diagonals"
                        @focus="select({ what: 'diagonal', diagonal: diagonal.id })"
                        @change="(value) => setDiagonal(diagonal.id, value)"
                    />
                    <button
                        type="button"
                        class="button icon plain"
                        :aria-label="
                            t('controlRemove', {
                                a: cornerNumber(room, diagonal.from),
                                b: cornerNumber(room, diagonal.to),
                            })
                        "
                        @click="removeDiagonal(diagonal.id)"
                    >
                        <AppIcon name="close" />
                    </button>
                </li>
            </ul>
            <fieldset v-if="next" class="new">
                <legend>{{ t('controlAdd') }}</legend>
                <label>
                    <span class="small soft">{{ t('controlFrom') }}</span>
                    <select class="input num" :value="next.from" @change="onChoose('from', $event)">
                        <option v-for="(wall, i) in room.walls" :key="wall.id" :value="wall.id">{{ i + 1 }}</option>
                    </select>
                </label>
                <label>
                    <span class="small soft">{{ t('controlTo') }}</span>
                    <select class="input num" :value="next.to" @change="onChoose('to', $event)">
                        <option v-for="(wall, i) in room.walls" :key="wall.id" :value="wall.id">{{ i + 1 }}</option>
                    </select>
                </label>
                <MeasureField
                    :key="`${next.from}-${next.to}`"
                    :label="t('wallLength')"
                    :value="null"
                    :note="t('controlNow', { value: `${formatMm(nextLength)} ${t('mm')}` })"
                    :min="LIMITS.lengthMin"
                    :max="LIMITS.lengthMax"
                    flow="new-diagonal"
                    @change="addDiagonal"
                />
            </fieldset>
            <p v-else class="soft small">{{ t('controlFull') }}</p>
        </section>

        <section>
            <h2>{{ t('tolerance') }}</h2>
            <p class="soft small">{{ t('toleranceHelp') }}</p>
            <div class="pair">
                <MeasureField
                    :label="t('toleranceMm')"
                    :value="room.tolerance.mm"
                    :min="0"
                    :max="LIMITS.toleranceMmMax"
                    flow="tolerance"
                    @change="(value) => setTolerance('mm', value)"
                />
                <MeasureField
                    :label="t('toleranceAngle')"
                    unit="deg"
                    :value="room.tolerance.tenths"
                    :min="0"
                    :max="LIMITS.toleranceTenthsMax"
                    flow="tolerance"
                    @change="(value) => setTolerance('tenths', value)"
                />
            </div>
        </section>

        <section>
            <h2>{{ t('missing') }}</h2>
            <p v-if="missing.length === 0">{{ t('missingNone') }}</p>
            <ul v-else class="missing">
                <li v-for="item in missing" :key="item.label">
                    <button v-if="item.selection" type="button" @click="select(item.selection)">{{ item.label }}</button>
                    <span v-else>{{ item.label }}</span>
                </li>
            </ul>
        </section>
    </div>
</template>

<style scoped>
.panel,
section {
    display: grid;
    gap: 0.625rem;
}

.panel {
    gap: 1.75rem;
}

.finding {
    display: grid;
    gap: 0.375rem;
    padding: 0.75rem 0.875rem;
    border-left: 5px solid var(--line-strong);
    background: var(--film);
}

.finding.wrong {
    border-color: var(--wrong);
    background: var(--wrong-back);
}

.finding.warning {
    border-color: var(--tape);
    background: var(--warn-back);
}

.finding.good {
    border-color: var(--good);
}

.links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
}

.diagonals {
    display: grid;
    gap: 0.625rem;
}

.diagonals li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: start;
}

.diagonals li > .button {
    margin-top: 1.5rem;
}

.new {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem 0.75rem;
    padding: 0.75rem;
    border: 1px dashed var(--line-strong);
    border-radius: 4px;
}

.new legend {
    padding: 0 0.375rem;
    font-weight: 650;
}

.new label {
    display: grid;
    gap: 0.25rem;
}

.pair {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
}

.missing button,
.missing span {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 2.75rem;
    padding: 0.25rem 0;
    border: 0;
    border-bottom: 1px dashed var(--assumed);
    background: none;
    text-align: left;
}

.missing button {
    cursor: pointer;
}

.missing button:hover {
    background: var(--film);
}
</style>
