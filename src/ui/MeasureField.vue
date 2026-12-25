<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue';
import type { NumberStatus } from '../core/analysis';
import { formatAngle, formatMm, t } from '../app/i18n';
import { statusName } from './describe';
import { parseAngle, parseMm } from './parseNumber';

/**
 * One number with its status. Typing a number means "I measured it". The status
 * button confirms the shown value without typing, or turns it back into a guess.
 */
const props = withDefaults(
    defineProps<{
        label: string;
        /** Millimetres, or tenths of a degree. Null is an empty field that waits for a new number. */
        value: number | null;
        unit?: 'mm' | 'deg';
        /** Without a status there is no status button: control numbers are always measured. */
        status?: NumberStatus | undefined;
        min: number;
        max: number;
        /** Enter goes to the next field of the same flow. */
        flow?: string;
        wrong?: boolean;
        hideLabel?: boolean;
        note?: string | undefined;
    }>(),
    { unit: 'mm', status: undefined, flow: 'main', wrong: false, hideLabel: false, note: undefined },
);

const emit = defineEmits<{ change: [value: number, measured: boolean]; focus: [] }>();

const id = useId();
/** What is being typed. Null means the field shows the stored value. */
const draft = ref<string | null>(null);
const error = ref('');

const format = computed(() => (props.unit === 'mm' ? formatMm : formatAngle));
const text = computed(() => draft.value ?? (props.value === null ? '' : format.value(props.value)));
const unitName = computed(() => (props.unit === 'mm' ? t('mm') : '°'));

/** Returns false when the typed text is not a valid number. It stays in the field to be corrected. */
function commit(): boolean {
    if (draft.value === null) return true;
    const value = props.unit === 'mm' ? parseMm(draft.value) : parseAngle(draft.value);
    if (value === null) {
        error.value = props.unit === 'mm' ? t('errorWhole') : t('errorAngle');
        return false;
    }
    if (value < props.min || value > props.max) {
        error.value = t('errorRange', { min: format.value(props.min), max: format.value(props.max) });
        return false;
    }
    draft.value = null;
    error.value = '';
    emit('change', value, true);
    return true;
}

function onInput(event: Event): void {
    draft.value = (event.target as HTMLInputElement).value;
    error.value = '';
}

function onEnter(event: KeyboardEvent): void {
    if (!commit()) return;
    const input = event.target as HTMLInputElement;
    const fields = [...document.querySelectorAll<HTMLInputElement>(`input[data-flow="${props.flow}"]`)];
    const next = fields[fields.indexOf(input) + 1];
    if (next) next.focus();
    else input.blur();
}

function cancel(): void {
    draft.value = null;
    error.value = '';
}

function onFocus(event: FocusEvent): void {
    const input = event.target as HTMLInputElement;
    input.select();
    // Leaving the previous field may have changed this value too. Vue then writes the new
    // text and the selection is lost, so the next digits would be added to the old number.
    void nextTick(() => {
        if (document.activeElement === input && draft.value === null) input.select();
    });
    emit('focus');
}

function toggle(): void {
    if (!commit() || props.value === null) return;
    emit('change', props.value, props.status !== 'measured');
}
</script>

<template>
    <div class="field" :class="{ wrong: wrong || error }">
        <label :for="id" :class="{ 'visually-hidden': hideLabel }">{{ label }}</label>
        <div class="row">
            <span class="box" :class="status">
                <input
                    :id="id"
                    class="num"
                    type="text"
                    :inputmode="unit === 'mm' ? 'numeric' : 'decimal'"
                    enterkeyhint="next"
                    autocomplete="off"
                    :value="text"
                    :data-flow="flow"
                    :data-draft="draft !== null"
                    :aria-invalid="error !== ''"
                    :aria-describedby="error || note ? `${id}-note` : undefined"
                    @input="onInput"
                    @blur="commit"
                    @keydown.enter.prevent="onEnter"
                    @keydown.esc="cancel"
                    @focus="onFocus"
                />
                <span class="unit" aria-hidden="true">{{ unitName }}</span>
            </span>
            <button
                v-if="status"
                type="button"
                class="status"
                :class="status"
                :aria-label="t(status === 'measured' ? 'markAssumed' : 'markMeasured', { name: label })"
                :title="t(status === 'measured' ? 'markAssumed' : 'markMeasured', { name: label })"
                @click="toggle"
            >
                <span class="mark" aria-hidden="true"></span>{{ statusName(status) }}
            </button>
        </div>
        <p v-if="error || note" :id="`${id}-note`" class="note small" :role="error ? 'alert' : undefined">
            {{ error || note }}
        </p>
    </div>
</template>

<style scoped>
.field {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
}

label {
    font-size: 0.875rem;
    color: var(--ink-soft);
}

.row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
}

.box {
    display: flex;
    align-items: baseline;
    flex: 0 1 8.5rem;
    min-width: 5.5rem;
    border: 1px solid var(--line-strong);
    border-radius: 4px;
    background: var(--field);
}

.box.assumed {
    border-style: dashed;
}

.box.derived {
    border-style: dotted;
}

.box:focus-within {
    outline: 3px solid var(--tape);
    outline-offset: 0;
    border-color: var(--ink);
    border-style: solid;
}

input {
    width: 100%;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0 0 0 0.625rem;
    border: 0;
    outline: 0;
    box-shadow: none;
    background: none;
    font-size: 1.25rem;
}

.box.assumed input {
    color: var(--assumed);
}

.box.derived input {
    color: var(--derived);
}

.unit {
    padding: 0 0.5rem 0 0.25rem;
    color: var(--ink-soft);
    font-size: 0.875rem;
}

.status {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2.75rem;
    padding: 0 0.5rem;
    border: 0;
    border-radius: 4px;
    background: none;
    font-size: 0.875rem;
    white-space: nowrap;
    cursor: pointer;
}

.status:hover {
    background: var(--film);
}

.status.assumed {
    color: var(--assumed);
}

.status.derived {
    color: var(--derived);
}

/* The same three line styles as in the drawings. */
.mark {
    width: 1.25rem;
    border-top: 3px solid currentcolor;
}

.assumed .mark {
    border-top-style: dashed;
}

.derived .mark {
    border-top-style: dotted;
}

.wrong .box {
    border-color: var(--wrong);
    box-shadow: inset 3px 0 0 var(--wrong);
}

.wrong .note {
    color: var(--wrong);
}
</style>
