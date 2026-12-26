<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { Selection } from '../app/editor';
import { t, type MessageKey } from '../app/i18n';
import { activeTheme } from '../app/settings';
import type { Analysis } from '../core/analysis';
import { buildParts } from '../core/mesh';
import type { Room } from '../core/model';
import AppIcon, { type IconName } from './AppIcon.vue';
import type { RoomScene } from './scene';
import { useSize } from './useSize';

const props = defineProps<{ room: Room; analysis: Analysis; selection: Selection | null }>();
const emit = defineEmits<{ select: [selection: Selection | null]; open: [id: string] }>();

const box = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const size = useSize(box, { width: 0, height: 0 });
const state = ref<'loading' | 'ready' | 'none'>('loading');
const scene = shallowRef<RoomScene | null>(null);

/** Asks first, because Three.js reports a missing WebGL as an error in the console. */
function hasWebGl(): boolean {
    try {
        const context = document.createElement('canvas').getContext('webgl2');
        context?.getExtension('WEBGL_lose_context')?.loseContext();
        return context !== null;
    } catch {
        return false;
    }
}

/** The last click on the room: a second one on the same thing opens it. */
let last: { id: string | null; time: number } = { id: null, time: 0 };

function onPick(picked: { wall: string; object: string | null } | null): void {
    const id = picked?.object ?? null;
    const again = id !== null && last.id === id && performance.now() - last.time < 450;
    last = { id: again ? null : id, time: performance.now() };
    if (again) emit('open', id);
    else if (!picked) emit('select', null);
    else if (picked.object) emit('select', { what: 'object', wall: picked.wall, object: picked.object });
    else emit('select', { what: 'wall', wall: picked.wall });
}

function show(): void {
    const { selection } = props;
    scene.value?.show({
        parts: buildParts(props.room, props.analysis.outline),
        outline: props.analysis.outline,
        height: props.room.ceiling.mm,
        selected:
            selection?.what === 'object'
                ? { wall: selection.wall, object: selection.object }
                : selection?.what === 'wall'
                  ? { wall: selection.wall, object: null }
                  : null,
    });
}

let closed = false;

onMounted(async () => {
    if (!hasWebGl()) {
        state.value = 'none';
        return;
    }
    try {
        const module = await import('./scene');
        if (closed || !canvas.value) return;
        scene.value = new module.RoomScene(canvas.value, onPick);
        scene.value.resize(size.value.width, size.value.height);
        show();
        state.value = 'ready';
    } catch {
        state.value = 'none';
    }
});

onBeforeUnmount(() => {
    closed = true;
    scene.value?.destroy();
});

watch(size, ({ width, height }) => scene.value?.resize(width, height));
watch([() => props.room, () => props.selection, activeTheme], show, { flush: 'post' });

const STEP = Math.PI / 12;
const buttons: { icon: IconName; label: MessageKey; press: () => void }[] = [
    { icon: 'turn-left', label: 'turnLeft', press: () => scene.value?.turn(STEP, 0) },
    { icon: 'turn-right', label: 'turnRight', press: () => scene.value?.turn(-STEP, 0) },
    { icon: 'up', label: 'tiltUp', press: () => scene.value?.turn(0, STEP) },
    { icon: 'down', label: 'tiltDown', press: () => scene.value?.turn(0, -STEP) },
    { icon: 'plus', label: 'zoomIn', press: () => scene.value?.turn(0, 0, 0.8) },
    { icon: 'minus', label: 'zoomOut', press: () => scene.value?.turn(0, 0, 1.25) },
];
</script>

<template>
    <div ref="box" class="space" :data-state="state">
        <canvas v-show="state === 'ready'" ref="canvas" role="img" :aria-label="t('spaceLabel')"></canvas>
        <p v-if="state === 'loading'" class="message" role="status">{{ t('spaceLoading') }}</p>
        <div v-if="state === 'none'" class="message" role="status">
            <p>
                <strong>{{ t('spaceNone') }}</strong>
            </p>
            <p class="soft">{{ t('spaceNoneText') }}</p>
        </div>
        <div v-if="state === 'ready'" class="tools">
            <button
                v-for="button in buttons"
                :key="button.icon"
                type="button"
                class="button icon"
                :aria-label="t(button.label)"
                :title="t(button.label)"
                @click="button.press"
            >
                <AppIcon :name="button.icon" />
            </button>
        </div>
    </div>
</template>

<style scoped>
.space {
    position: relative;
    height: 100%;
    overflow: hidden;
}

canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    touch-action: none;
}

.message {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 0.25rem;
    height: 100%;
    max-width: 30rem;
    margin: 0 auto;
    padding: 1rem;
    text-align: center;
}

.tools {
    position: absolute;
    right: 0.5rem;
    bottom: 0.5rem;
    left: 0.5rem;
    display: flex;
    justify-content: center;
    gap: 0.25rem;
    pointer-events: none;
}

.tools > * {
    pointer-events: auto;
}
</style>
