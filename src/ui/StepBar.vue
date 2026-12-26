<script setup lang="ts">
import { computed } from 'vue';
import type { Selection } from '../app/editor';
import { t } from '../app/i18n';
import type { Analysis } from '../core/analysis';
import { nextStep } from '../core/guide';
import type { Room } from '../core/model';
import { placeOf, type NumberPlace } from '../core/numbers';
import AppIcon from './AppIcon.vue';
import { diagonalName, findingText, numberName, objectName, placeName } from './describe';

/**
 * One line under the drawing on a phone. With nothing selected it says what to do next.
 * With something selected it offers what can be done with it.
 */
const props = defineProps<{ room: Room; analysis: Analysis; selection: Selection | null; view: 'plan' | 'wall' | 'space' }>();
const emit = defineEmits<{
    edit: [place: NumberPlace, guided: boolean];
    open: [tab: 'check' | 'files' | 'walls'];
    /** Pull the panel up. */
    panel: [];
    properties: [id: string];
}>();

interface Action {
    label: string;
    act: () => void;
}

const bar = computed<{ text: string; hint?: string; actions: Action[] }>(() => {
    const { room, analysis, selection } = props;
    const enter = (key: Parameters<typeof placeOf>[1], label: string): Action => ({
        label,
        act: () => emit('edit', placeOf(room, key), false),
    });
    const front: Action = { label: t('wallFront'), act: () => emit('open', 'walls') };

    if (selection?.what === 'object') {
        const { object } = selection;
        const problem = analysis.findings.find(
            (finding) =>
                finding.code === 'object' &&
                (finding.object === object || (finding.problem === 'overlap' && finding.other === object)),
        );
        const hint = problem ? findingText(room, analysis, problem).title : props.view === 'wall' ? t('thingHint') : null;
        return {
            text: objectName(room, selection.wall, object),
            ...(hint ? { hint } : {}),
            actions: [{ label: t('properties'), act: () => emit('properties', object) }, ...(props.view === 'plan' ? [front] : [])],
        };
    }
    if (props.view === 'wall') return { text: t('wallThings'), actions: [{ label: t('addThing'), act: () => emit('panel') }] };
    if (selection?.what === 'wall') {
        const key = `length:${selection.wall}` as const;
        return { text: numberName(room, key), actions: [enter(key, t('wallLength')), front] };
    }
    if (selection?.what === 'corner') {
        const key = `angle:${selection.wall}` as const;
        return { text: numberName(room, key), actions: [enter(key, t('toleranceAngle'))] };
    }
    if (selection?.what === 'diagonal') {
        return { text: diagonalName(room, selection.diagonal), actions: [enter(`diagonal:${selection.diagonal}`, t('wallLength'))] };
    }

    const step = nextStep(room, analysis);
    switch (step.do) {
        case 'look':
            return {
                text: findingText(room, analysis, step.finding).title,
                actions: [{ label: t('stepLook'), act: () => emit('open', 'check') }],
            };
        case 'measure':
            return {
                text: t('stepNext', { name: placeName(room, step.place) }),
                ...(analysis.progress.known === 0 ? { hint: t('stepHint') } : {}),
                actions: [{ label: t('stepEnter'), act: () => emit('edit', step.place, true) }],
            };
        default:
            return { text: t('stepDone'), actions: [{ label: t('stepFiles'), act: () => emit('open', 'files') }] };
    }
});
</script>

<template>
    <div class="bar">
        <p>
            <strong>{{ bar.text }}</strong>
            <span v-if="bar.hint" class="soft small">{{ bar.hint }}</span>
        </p>
        <button
            v-for="(action, i) in bar.actions"
            :key="action.label"
            type="button"
            class="button"
            :class="{ main: i === 0 }"
            @click="action.act"
        >
            {{ action.label }}
        </button>
        <button type="button" class="button icon" :aria-label="t('openPanel')" :title="t('openPanel')" @click="emit('panel')">
            <AppIcon name="up" />
        </button>
    </div>
</template>

<style scoped>
.bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    min-height: 3.5rem;
    padding: 0.375rem 0.25rem;
}

p {
    display: grid;
    flex: 1 1 7rem;
    line-height: 1.25;
}

.button:not(.icon) {
    padding-inline: 0.75rem;
}
</style>
