<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Selection } from '../app/editor';
import { formatMm, t } from '../app/i18n';
import { shownValue, type Analysis } from '../core/analysis';
import type { Room, Wall } from '../core/model';
import { isOpening, placeObject, type Rectangle } from '../core/objects';
import { cornerNumber, objectName, wallName } from './describe';
import { useSize } from './useSize';

const props = withDefaults(
    defineProps<{ room: Room; analysis: Analysis; wall: Wall; selection?: Selection | null; still?: boolean }>(),
    { selection: null, still: false },
);
const emit = defineEmits<{
    select: [selection: Selection | null];
    move: [object: string, offset: number];
}>();

const svg = ref<SVGSVGElement | null>(null);
const size = useSize(svg, { width: 640, height: 400 });

const MARGIN = { x: 62, top: 34, bottom: 56 };

const index = computed(() => props.room.walls.indexOf(props.wall));
const length = computed(() => props.analysis.outline.lengths[index.value]!);
const height = computed(() => props.room.ceiling.mm);
const scale = computed(() =>
    Math.min(
        Math.max(size.value.width - 2 * MARGIN.x, 40) / length.value,
        Math.max(size.value.height - MARGIN.top - MARGIN.bottom, 40) / height.value,
    ),
);
const left = computed(() => (size.value.width - length.value * scale.value) / 2);
const floor = computed(
    () => MARGIN.top + (size.value.height - MARGIN.top - MARGIN.bottom + height.value * scale.value) / 2,
);
const x = (mm: number): number => left.value + mm * scale.value;
const y = (mm: number): number => floor.value - mm * scale.value;

const state = computed(() => props.analysis.numbers.get(`length:${props.wall.id}`)!);
const sign = (measured: boolean): string => (measured ? '' : '~');

const problems = computed(() => {
    const ids = props.analysis.findings.flatMap((finding) => {
        if (finding.code !== 'object') return [];
        return finding.problem === 'overlap' ? [finding.object, finding.other] : [finding.object];
    });
    return new Set(ids);
});

const drag = ref<{ object: string; startX: number; moved: number } | null>(null);

const items = computed(() =>
    props.wall.objects.map((object) => {
        const placed = placeObject(object, length.value);
        const shift = drag.value?.object === object.id ? drag.value.moved : 0;
        const box: Rectangle = { ...placed, left: placed.left + shift, right: placed.right + shift };
        const offset = object.offset.mm + (object.from === 'left' ? shift : -shift);
        return {
            object,
            box,
            name: objectName(props.room, props.wall.id, object.id),
            wrong: problems.value.has(object.id),
            selected: props.selection?.what === 'object' && props.selection.object === object.id,
            /** From the chosen corner to the near edge of the object. */
            offsetLine: object.from === 'left' ? [0, box.left] : [box.right, length.value],
            // On paper the name of a small thing stands away from the corner, because its distance is written there.
            ...(props.still && !isOpening(object.kind)
                ? object.from === 'left'
                    ? { nameX: x(box.left), nameAnchor: 'start' as const }
                    : { nameX: x(box.right), nameAnchor: 'end' as const }
                : { nameX: x((box.left + box.right) / 2), nameAnchor: 'middle' as const }),
            /** Under an opening things are often drawn, so its height goes to the side away from the corner. */
            bottomLine: !isOpening(object.kind)
                ? (box.left + box.right) / 2
                : object.from === 'left'
                  ? box.right - 40
                  : box.left + 40,
            offsetText: `${sign(object.offset.measured && shift === 0)}${formatMm(offset)}`,
            bottomText: `${sign(object.bottom.measured)}${formatMm(object.bottom.mm)}`,
            sizeText: `${sign(object.width.measured)}${formatMm(object.width.mm)} × ${sign(object.height.measured)}${formatMm(object.height.mm)}`,
        };
    }),
);

/** On screen only the selected object has dimensions; on paper there is nothing to click, so all have. */
const dimensioned = computed(() => items.value.filter((item) => props.still || item.selected));

function pick(object: string): void {
    emit('select', { what: 'object', wall: props.wall.id, object });
}

function onDown(event: PointerEvent, object: string): void {
    if (props.still || event.button !== 0) return;
    pick(object);
    drag.value = { object, startX: event.clientX, moved: 0 };
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
}

function onMove(event: PointerEvent): void {
    if (!drag.value) return;
    const pixels = event.clientX - drag.value.startX;
    // A few pixels are a shaky finger, not a move. Dragging goes in steps of 10 mm.
    if (drag.value.moved === 0 && Math.abs(pixels) < 6) return;
    drag.value.moved = Math.round(pixels / scale.value / 10) * 10;
}

function onUp(): void {
    const done = drag.value;
    drag.value = null;
    const object = props.wall.objects.find((item) => item.id === done?.object);
    if (!done || !object || done.moved === 0) return;
    const wanted = object.offset.mm + (object.from === 'left' ? done.moved : -done.moved);
    const most = Math.max(0, Math.floor(length.value - object.width.mm));
    emit('move', object.id, Math.min(Math.max(0, wanted), most));
}
</script>

<template>
    <svg
        ref="svg"
        class="drawing"
        :viewBox="`0 0 ${size.width} ${size.height}`"
        :role="still ? 'img' : 'group'"
        :aria-label="t('wallViewLabel', { wall: wallName(room, wall.id) })"
        @click.self="emit('select', { what: 'wall', wall: wall.id })"
    >
        <rect
            class="face"
            :x="x(0)"
            :y="y(height)"
            :width="length * scale"
            :height="height * scale"
            @click="emit('select', { what: 'wall', wall: wall.id })"
        />

        <!-- Second readings, each at its own height -->
        <g v-for="repeat in wall.repeats" :key="repeat.id">
            <line class="line reading" :x1="x(0)" :x2="x(length)" :y1="y(repeat.atHeight)" :y2="y(repeat.atHeight)" />
            <text class="halo reading-text" :x="x(length) - 6" :y="y(repeat.atHeight) - 8" font-size="12" text-anchor="end">
                {{ formatMm(repeat.mm) }}
            </text>
        </g>

        <g
            v-for="item in items"
            :key="item.object.id"
            class="item"
            :class="[item.object.kind, { selected: item.selected, wrong: item.wrong, opening: isOpening(item.object.kind) }]"
            :role="still ? undefined : 'button'"
            :tabindex="still ? undefined : 0"
            :aria-label="still ? undefined : item.name"
            :aria-pressed="still ? undefined : item.selected"
            @pointerdown="onDown($event, item.object.id)"
            @pointermove="onMove"
            @pointerup="onUp"
            @pointercancel="drag = null"
            @keydown.enter.prevent="pick(item.object.id)"
            @keydown.space.prevent="pick(item.object.id)"
        >
            <rect
                class="touch"
                :x="x(item.box.left) - 8"
                :y="y(item.box.top) - 8"
                :width="(item.box.right - item.box.left) * scale + 16"
                :height="(item.box.top - item.box.bottom) * scale + 16"
            />
            <rect
                class="shape"
                :x="x(item.box.left)"
                :y="y(item.box.top)"
                :width="(item.box.right - item.box.left) * scale"
                :height="(item.box.top - item.box.bottom) * scale"
            />
            <path
                v-if="item.object.kind === 'window'"
                class="detail"
                :d="`M${x((item.box.left + item.box.right) / 2)} ${y(item.box.top)}V${y(item.box.bottom)}`"
            />
            <path
                v-if="item.object.kind === 'pipebox'"
                class="detail"
                :d="`M${x(item.box.left)} ${y(item.box.bottom)}L${x(item.box.right)} ${y(item.box.top)}`"
            />
            <text
                class="halo name"
                :x="item.nameX"
                :y="isOpening(item.object.kind) ? (y(item.box.top) + y(item.box.bottom)) / 2 : y(item.box.top) - 9"
                font-size="12"
                :text-anchor="item.nameAnchor"
            >
                {{ item.name }}
            </text>
        </g>

        <g v-for="item in dimensioned" :key="`d-${item.object.id}`" class="dimensions">
            <line
                v-if="item.object.offset.mm > 0"
                class="line thin"
                :x1="x(item.offsetLine[0]!)"
                :x2="x(item.offsetLine[1]!)"
                :y1="y((item.box.bottom + item.box.top) / 2)"
                :y2="y((item.box.bottom + item.box.top) / 2)"
            />
            <text
                v-if="item.object.offset.mm > 0"
                class="halo"
                :x="(x(item.offsetLine[0]!) + x(item.offsetLine[1]!)) / 2"
                :y="y((item.box.bottom + item.box.top) / 2) - 7"
                font-size="13"
                text-anchor="middle"
            >
                {{ item.offsetText }}
            </text>
            <template v-if="item.object.bottom.mm > 0">
                <line
                    class="line thin"
                    :x1="x(item.bottomLine)"
                    :x2="x(item.bottomLine)"
                    :y1="y(item.box.bottom)"
                    :y2="y(0)"
                />
                <text
                    class="halo"
                    :x="x(item.bottomLine) + 6"
                    :y="(y(item.box.bottom) + y(0)) / 2"
                    font-size="13"
                    dominant-baseline="central"
                >
                    {{ item.bottomText }}
                </text>
            </template>
            <text
                v-if="!still"
                class="halo"
                :x="(x(item.box.left) + x(item.box.right)) / 2"
                :y="y(item.box.top) - (isOpening(item.object.kind) ? 9 : 25)"
                font-size="13"
                text-anchor="middle"
            >
                {{ item.sizeText }}
            </text>
        </g>

        <line class="line ground" :x1="x(0) - 24" :x2="x(length) + 24" :y1="y(0)" :y2="y(0)" />

        <!-- Length below, height on the left, corner numbers at both ends -->
        <line class="line" :class="[state.status, { wrong: !state.withinTolerance }]" :x1="x(0)" :x2="x(length)" :y1="y(0) + 20" :y2="y(0) + 20" />
        <text :class="[state.status, { wrong: !state.withinTolerance }]" :x="x(length / 2)" :y="y(0) + 38" font-size="15" text-anchor="middle">
            {{ sign(state.status !== 'assumed') }}{{ formatMm(shownValue(state)) }}
        </text>
        <text :x="x(0) - 14" :y="y(height / 2)" font-size="15" text-anchor="end" dominant-baseline="central" :class="{ assumed: !room.ceiling.measured }">
            {{ sign(room.ceiling.measured) }}{{ formatMm(height) }}
        </text>
        <g v-for="end in [0, 1]" :key="end">
            <circle class="corner" :cx="x(end * length)" :cy="y(0) + 20" r="10" />
            <text :x="x(end * length)" :y="y(0) + 20" font-size="12" text-anchor="middle" dominant-baseline="central">
                {{ cornerNumber(room, room.walls[(index + end) % room.walls.length]!.id) }}
            </text>
        </g>
    </svg>
</template>

<style scoped>
.face {
    fill: var(--floor);
    stroke: var(--ink);
    stroke-width: 1.5;
}

.ground {
    stroke-width: 4;
}

.reading {
    stroke-width: 1;
    stroke-dasharray: 14 4 2 4;
}

.halo {
    --halo: var(--floor);

    stroke-width: 5;
}

.item {
    cursor: grab;
    outline: none;
    /* The page must not scroll while an object is dragged sideways. */
    touch-action: pan-y;
}

.touch {
    fill: transparent;
}

.shape {
    fill: var(--line);
    stroke: var(--ink);
    stroke-width: 1.5;
}

.opening .shape {
    fill: var(--sheet);
}

.opening .halo {
    --halo: var(--sheet);
}

.detail {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1;
}

.item.wrong .shape {
    stroke: var(--wrong);
    stroke-width: 2.5;
}

.item text {
    stroke-width: 5;
}

.item.wrong text {
    fill: var(--wrong);
}

.selected .shape,
.item:focus-visible .shape {
    stroke: var(--ink);
    stroke-width: 2.5;
    fill: var(--tape);
}

.selected.opening .halo,
.item.opening:focus-visible .halo {
    --halo: var(--tape);
}

.selected.opening text,
.item.opening:focus-visible text {
    fill: var(--tape-ink);
}

.thin {
    stroke-width: 1.25;
}

.corner {
    fill: var(--sheet);
    stroke: var(--ink);
    stroke-width: 1.5;
}
</style>
