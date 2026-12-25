<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { formatAngle, formatCentimetres, formatMm, t } from '../app/i18n';
import type { Analysis } from '../core/analysis';
import type { Room } from '../core/model';
import { numberAt, type NumberPlace } from '../core/numbers';
import AppIcon from './AppIcon.vue';
import { cornerNumber, placeName, statusName } from './describe';
import PlaceSketch from './PlaceSketch.vue';
import { parseMm, readTyped } from './parseNumber';

/**
 * One number and nothing else. It stands at the top of a phone, because the keyboard
 * covers the bottom. `guided` goes on to the next number instead of closing.
 */
const props = defineProps<{ room: Room; analysis: Analysis; place: NumberPlace; guided: boolean }>();
const emit = defineEmits<{ save: [value: number, measured: boolean]; skip: []; close: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const draft = ref<string | null>(null);
const error = ref('');

const unit = computed(() => (props.place.what === 'angle' ? 'deg' : 'mm'));
const format = computed(() => (unit.value === 'mm' ? formatMm : formatAngle));
const unitName = computed(() => (unit.value === 'mm' ? t('mm') : '°'));
const number = computed(() => numberAt(props.room, props.analysis, props.place));
const measured = computed(() => number.value?.status === 'measured');
/** Only a measured number stands in the field. A guess is shown behind it, so nobody confirms it by accident. */
const text = computed(() => draft.value ?? (measured.value ? format.value(number.value!.value) : ''));
const placeholder = computed(() => (number.value && !measured.value ? `~${format.value(number.value.value)}` : ''));

/** Most tapes show centimetres. This line makes a forgotten zero visible before it is saved. */
const centimetres = computed(() => {
    const mm = unit.value === 'mm' ? parseMm(text.value) : null;
    return mm === null ? '' : t('inCentimetres', { value: formatCentimetres(mm) });
});
const help = computed(() =>
    props.place.what === 'diagonal'
        ? t('diagonalHelp', { a: cornerNumber(props.room, props.place.from), b: cornerNumber(props.room, props.place.to) })
        : t('numberHelp'),
);

async function restart(): Promise<void> {
    draft.value = null;
    error.value = '';
    await nextTick();
    input.value?.focus();
    input.value?.select();
}
onMounted(() => {
    dialog.value!.showModal();
    void restart();
});
watch(() => props.place, restart);
// The number may disappear while the sheet is open, for example after an undo.
watch(number, (now) => now ?? emit('close'));

function submit(): void {
    if (!number.value) return;
    if (draft.value === null || draft.value.trim() === '') {
        if (props.guided) error.value = t('numberHelp');
        else emit('close');
        return;
    }
    const typed = readTyped(draft.value, unit.value, number.value.min, number.value.max);
    if ('error' in typed) error.value = typed.error;
    else emit('save', typed.value, true);
}

/** The keyboard must not jump away when a button is touched, so the field keeps the focus. */
function skip(): void {
    input.value?.focus();
    emit('skip');
}

function toggle(): void {
    if (number.value) emit('save', number.value.value, !measured.value);
}

function onInput(event: Event): void {
    draft.value = (event.target as HTMLInputElement).value;
    error.value = '';
}
</script>

<template>
    <dialog
        ref="dialog"
        aria-labelledby="number-title"
        @cancel.prevent="emit('close')"
        @click.self="emit('close')"
    >
        <form v-if="number" novalidate @submit.prevent="submit">
            <div class="head">
                <PlaceSketch :room="room" :analysis="analysis" :place="place" />
                <div>
                    <h2 id="number-title">{{ placeName(room, place) }}</h2>
                    <p class="small" :class="number.status">{{ statusName(number.status) }}</p>
                </div>
                <button type="button" class="button icon plain" :aria-label="t('close')" @click="emit('close')">
                    <AppIcon name="close" />
                </button>
            </div>
            <div class="row">
                <span class="box" :class="{ wrong: error }">
                    <input
                        ref="input"
                        class="num"
                        type="text"
                        :inputmode="unit === 'mm' ? 'numeric' : 'decimal'"
                        :enterkeyhint="guided ? 'next' : 'done'"
                        autocomplete="off"
                        aria-labelledby="number-title"
                        aria-describedby="number-note"
                        :aria-invalid="error !== ''"
                        :value="text"
                        :placeholder="placeholder"
                        :data-draft="draft !== null"
                        @input="onInput"
                    />
                    <span aria-hidden="true">{{ unitName }}</span>
                </span>
                <button class="button main">{{ t(guided ? 'numberNext' : 'numberDone') }}</button>
            </div>
            <p id="number-note" class="small" :class="error ? 'error' : 'soft'" :role="error ? 'alert' : undefined">
                {{ error || centimetres || help }}
            </p>
            <button v-if="guided" type="button" class="button plain" @click="skip">{{ t('numberSkip') }}</button>
            <button v-else-if="place.what !== 'diagonal' && draft === null" type="button" class="button plain" @click="toggle">
                {{ measured ? t('numberUnmark') : t('numberConfirm', { value: `${format(number.value)} ${unitName}` }) }}
            </button>
        </form>
    </dialog>
</template>

<style scoped>
dialog {
    width: min(26rem, 100vw);
    max-width: none;
    margin: 18vh auto auto;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: var(--sheet);
    color: var(--ink);
}

dialog::backdrop {
    background: rgb(10 25 24 / 35%);
}

form {
    display: grid;
    gap: 0.625rem;
    padding: 0.75rem 1rem;
}

.head {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.75rem;
}

.assumed {
    color: var(--assumed);
}

.derived {
    color: var(--derived);
}

.row {
    display: flex;
    gap: 0.5rem;
}

.box {
    display: flex;
    align-items: baseline;
    flex: 1;
    min-width: 0;
    padding-right: 0.75rem;
    border: 2px solid var(--ink);
    border-radius: 4px;
    background: var(--field);
}

.box:focus-within {
    outline: 3px solid var(--tape);
}

.box.wrong {
    border-color: var(--wrong);
}

input {
    flex: 1;
    width: 100%;
    min-width: 0;
    min-height: 3.25rem;
    padding: 0 0.75rem;
    border: 0;
    outline: 0;
    box-shadow: none;
    background: none;
    font-size: 1.75rem;
}

input::placeholder {
    color: var(--assumed);
    opacity: 0.75;
}

.error {
    color: var(--wrong);
}

form > .plain {
    justify-self: start;
    padding: 0.375rem 0;
    text-decoration: underline;
    text-underline-offset: 3px;
}

@media (max-width: 56rem) {
    dialog {
        margin-top: 0;
        border-radius: 0 0 6px 6px;
    }
}
</style>
