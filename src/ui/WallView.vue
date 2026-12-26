<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { Selection } from '../app/editor';
import { formatMm, t } from '../app/i18n';
import { shownValue, type Analysis, type ObjectField } from '../core/analysis';
import { dragEdge, moveObject, type Edge, type ObjectDrag, type Surroundings } from '../core/drag';
import type { Room, Wall, WallObject } from '../core/model';
import type { NumberPlace } from '../core/numbers';
import { isOpening, placeObject } from '../core/objects';
import { placeId } from '../core/guide';
import { cornerNumber, objectName, shortName, wallName } from './describe';
import { useDoubleTap } from './useDoubleTap';
import { useDrag } from './useDrag';
import { useSize } from './useSize';

const props = withDefaults(
    defineProps<{ room: Room; analysis: Analysis; wall: Wall; selection?: Selection | null; still?: boolean }>(),
    { selection: null, still: false },
);
const emit = defineEmits<{
    select: [selection: Selection | null];
    /** A thing was dragged. */
    change: [object: WallObject];
    /** A number was touched. */
    edit: [place: NumberPlace];
    /** This number holds what the person tried to drag. */
    locked: [place: NumberPlace];
    /** A double click or touch: show everything about this thing. */
    open: [id: string];
}>();

const svg = ref<SVGSVGElement | null>(null);
const size = useSize(svg, { width: 640, height: 400 });

/** On a phone the height of the ceiling is written along the wall, so that the drawing can be bigger. */
const compact = computed(() => size.value.width < 460);
const MARGIN = { top: 34, bottom: 56 };
const sides = computed(() => (compact.value ? { left: 34, right: 22 } : { left: 62, right: 62 }));

const index = computed(() => props.room.walls.indexOf(props.wall));
const length = computed(() => props.analysis.outline.lengths[index.value]!);
const height = computed(() => props.room.ceiling.mm);
const scale = computed(() =>
    Math.min(
        Math.max(size.value.width - sides.value.left - sides.value.right, 40) / length.value,
        Math.max(size.value.height - MARGIN.top - MARGIN.bottom, 40) / height.value,
    ),
);
const left = computed(
    () => (size.value.width + sides.value.left - sides.value.right - length.value * scale.value) / 2,
);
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

/** The thing under the finger, as it would be if it were let go now. Shallow: the storage refuses Vue proxies. */
const dragged = shallowRef<WallObject | null>(null);

const items = computed(() =>
    props.wall.objects.map((stored) => {
        const object = dragged.value?.id === stored.id ? dragged.value : stored;
        const box = placeObject(object, length.value);
        return {
            object,
            box,
            inside: nameInside(object),
            name: objectName(props.room, props.wall.id, object.id),
            wrong: problems.value.has(object.id),
            selected: props.selection?.what === 'object' && props.selection.object === object.id,
            /** From the chosen corner to the near edge of the object. */
            offsetLine: object.from === 'left' ? [0, box.left] : [box.right, length.value],
            // On paper the name of a small thing stands away from the corner, because its distance is written there.
            ...(props.still && !nameInside(object)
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
            offsetText: `${sign(object.offset.measured)}${formatMm(object.offset.mm)}`,
            bottomText: `${sign(object.bottom.measured)}${formatMm(object.bottom.mm)}`,
            widthText: `${sign(object.width.measured)}${formatMm(object.width.mm)}`,
            heightText: `${sign(object.height.measured)}${formatMm(object.height.mm)}`,
            sizeY: sizeY(object, y(box.top)),
        };
    }),
);

/** The name stands in the middle of doors, windows and big own objects, and above everything small. */
function nameInside(object: WallObject): boolean {
    return isOpening(object.kind) || (object.kind === 'custom' && object.height.mm * scale.value > 28);
}

/** Width and height stand above the thing, never on the line of the ceiling, and inside when the drawing ends there. */
function sizeY(object: WallObject, top: number): number {
    const ceiling = y(height.value);
    let above = top - (nameInside(object) ? 20 : 30);
    if (Math.abs(above - ceiling) < 14) above = ceiling - 10;
    return above > 14 ? above : top + 32;
}

/** On screen only the selected object has dimensions; on paper there is nothing to click, so all have. */
const dimensioned = computed(() => items.value.filter((item) => props.still || item.selected));

function pick(object: string): void {
    emit('select', { what: 'object', wall: props.wall.id, object });
}

type Target = { object: string } | { place: NumberPlace };
/** What was really touched. Phones move a click to the nearest thing that can be clicked, the first contact is exact. */
let touched: Target | null = null;

function tap(clicked: Target): void {
    if (props.still) return;
    const target = touched ?? clicked;
    if ('place' in target) emit('edit', target.place);
    else pick(target.object);
}

const startDrag = useDrag();

/** `change` answers where the thing goes when the finger has moved so far, in millimetres, y up. */
function follow(event: PointerEvent, object: WallObject, change: (dx: number, dy: number) => ObjectDrag): void {
    if (props.still) return;
    let lock: ObjectField | null = null;
    startDrag(event, {
        move(dx, dy) {
            const result = change(dx / scale.value, -dy / scale.value);
            lock = result.lock;
            dragged.value = result.object;
        },
        end() {
            const { value } = dragged;
            dragged.value = null;
            pick(object.id);
            if (value) emit('change', value);
            else if (lock) emit('locked', { what: 'object', wall: props.wall.id, object: object.id, field: lock });
        },
        cancel: () => (dragged.value = null),
    });
}

/** Edges jump together from this many pixels, but never over more than 10 cm of the real wall. */
const REACH = { pixels: 8, mm: 100 };

const around = (object: WallObject): Surroundings => ({
    length: length.value,
    ceiling: height.value,
    others: props.wall.objects.filter(({ id }) => id !== object.id),
    reach: Math.min(REACH.pixels / scale.value, REACH.mm),
});

const doubleTap = useDoubleTap((id) => emit('open', id));

function onPress(event: PointerEvent): void {
    touched = null;
    doubleTap.press(event);
}

/** Enter selects a thing, and opens it when it is selected already. */
function onEnter(object: string, selected: boolean): void {
    if (selected) emit('open', object);
    else pick(object);
}

function onBody(event: PointerEvent, object: WallObject): void {
    touched = { object: object.id };
    follow(event, object, (x, y) => moveObject(object, { x, y }, around(object)));
}

function onEdge(event: PointerEvent, object: WallObject, edge: Edge): void {
    follow(event, object, (dx, dy) =>
        dragEdge(object, edge, edge === 'left' || edge === 'right' ? dx : dy, around(object)),
    );
}

/** Below this size in pixels a finger cannot tell the edges apart; the numbers can still be touched. */
const EDGE_MIN = 24;

/** A handle on every edge of the selected thing. */
const handles = computed(() => {
    const item = items.value.find(({ selected }) => selected);
    if (!item || props.still) return [];
    const { object, box } = item;
    const [left, right, top, bottom] = [x(box.left), x(box.right), y(box.top), y(box.bottom)];
    // On a small thing the handles stand outside, so that its middle can still be grabbed.
    const away = (size: number): number => (size < 64 ? 12 : 0);
    const [ax, ay] = [away(right - left), away(bottom - top)];
    const list: { edge: Edge; x: number; y: number; fields: ObjectField[] }[] = [];
    if (right - left >= EDGE_MIN) {
        const middle = (top + bottom) / 2;
        list.push({ edge: 'left', x: left - ax, y: middle, fields: object.from === 'left' ? ['offset', 'width'] : ['width'] });
        list.push({ edge: 'right', x: right + ax, y: middle, fields: object.from === 'right' ? ['offset', 'width'] : ['width'] });
    }
    if (bottom - top >= EDGE_MIN) {
        const middle = (left + right) / 2;
        list.push({ edge: 'top', x: middle, y: top - ay, fields: ['height'] });
        if (object.kind !== 'door') list.push({ edge: 'bottom', x: middle, y: bottom + ay, fields: ['bottom', 'height'] });
    }
    return list.map((handle) => ({ ...handle, object, held: handle.fields.some((field) => object[field]!.measured) }));
});

/** Everything in this view that opens when its number is touched. */
const numbers = computed(() => {
    if (props.still) return [];
    const list: { place: NumberPlace; x: number; y: number }[] = [
        { place: { what: 'length', wall: props.wall.id }, x: x(length.value / 2), y: y(0) + 34 },
        { place: { what: 'ceiling' }, x: x(0) - (compact.value ? 18 : 34), y: y(height.value / 2) },
    ];
    for (const item of dimensioned.value) {
        const { object, box } = item;
        const place = (field: ObjectField): NumberPlace => ({ what: 'object', wall: props.wall.id, object: object.id, field });
        const middle = (x(box.left) + x(box.right)) / 2;
        if (object.bottom.mm > 0) list.push({ place: place('bottom'), x: x(item.bottomLine) + 24, y: (y(box.bottom) + y(0)) / 2 });
        if (object.offset.mm > 0) {
            list.push({ place: place('offset'), x: (x(item.offsetLine[0]!) + x(item.offsetLine[1]!)) / 2, y: y((box.bottom + box.top) / 2) - 11 });
        }
        list.push({ place: place('width'), x: middle - 30, y: item.sizeY - 4 }, { place: place('height'), x: middle + 30, y: item.sizeY - 4 });
    }
    return list;
});
</script>

<template>
    <svg
        ref="svg"
        class="drawing"
        :viewBox="`0 0 ${size.width} ${size.height}`"
        :role="still ? 'img' : 'group'"
        :aria-label="t('wallViewLabel', { wall: wallName(room, wall.id) })"
        @pointerdown.capture="onPress"
        @click.capture="doubleTap.click"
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
            v-for="(item, i) in items"
            :key="item.object.id"
            class="item"
            :class="[item.object.kind, { selected: item.selected, wrong: item.wrong, opening: isOpening(item.object.kind), inside: item.inside }]"
            :data-open="still ? undefined : item.object.id"
            :role="still ? undefined : 'button'"
            :tabindex="still ? undefined : 0"
            :aria-label="still ? undefined : item.name"
            :aria-pressed="still ? undefined : item.selected"
            @pointerdown="onBody($event, wall.objects[i]!)"
            @click="tap({ object: item.object.id })"
            @keydown.enter.prevent="onEnter(item.object.id, item.selected)"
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
                :y="item.inside ? (y(item.box.top) + y(item.box.bottom)) / 2 : y(item.box.top) - 9"
                font-size="12"
                :text-anchor="item.nameAnchor"
            >
                {{ shortName(item.name) }}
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
                :class="{ inside: item.sizeY > y(item.box.top) }"
                :x="(x(item.box.left) + x(item.box.right)) / 2"
                :y="item.sizeY"
                font-size="13"
                text-anchor="middle"
            >
                <tspan :x="(x(item.box.left) + x(item.box.right)) / 2 - 9" text-anchor="end">{{ item.widthText }}</tspan>
                <tspan :x="(x(item.box.left) + x(item.box.right)) / 2" text-anchor="middle">×</tspan>
                <tspan :x="(x(item.box.left) + x(item.box.right)) / 2 + 9" text-anchor="start">{{ item.heightText }}</tspan>
            </text>
        </g>

        <line class="line ground" :x1="x(0) - 24" :x2="x(length) + 24" :y1="y(0)" :y2="y(0)" />

        <!-- Length below, height on the left, corner numbers at both ends -->
        <line class="line" :class="[state.status, { wrong: !state.withinTolerance }]" :x1="x(0)" :x2="x(length)" :y1="y(0) + 20" :y2="y(0) + 20" />
        <text :class="[state.status, { wrong: !state.withinTolerance }]" :x="x(length / 2)" :y="y(0) + 38" font-size="15" text-anchor="middle">
            {{ sign(state.status !== 'assumed') }}{{ formatMm(shownValue(state)) }}
        </text>
        <text
            :transform="`translate(${x(0) - 14} ${y(height / 2)})${compact ? ' rotate(-90)' : ''}`"
            font-size="15"
            :text-anchor="compact ? 'middle' : 'end'"
            dominant-baseline="central" :class="{ assumed: !room.ceiling.measured }"
        >
            {{ sign(room.ceiling.measured) }}{{ formatMm(height) }}
        </text>
        <g v-for="end in [0, 1]" :key="end">
            <circle class="corner" :cx="x(end * length)" :cy="y(0) + 20" r="10" />
            <text :x="x(end * length)" :y="y(0) + 20" font-size="12" text-anchor="middle" dominant-baseline="central">
                {{ cornerNumber(room, room.walls[(index + end) % room.walls.length]!.id) }}
            </text>
        </g>

        <!-- Places to touch, on top of the drawing. The panel has the same numbers for keyboards. -->
        <rect
            v-for="number in numbers"
            :key="placeId(number.place)"
            class="number-touch"
            :data-place="placeId(number.place)"
            :x="number.x - 28"
            :y="number.y - 18"
            width="56"
            height="36"
            @pointerdown="touched = { place: number.place }"
            @click="tap({ place: number.place })"
        />
        <g
            v-for="handle in handles"
            :key="handle.edge"
            class="handle"
            :class="[handle.edge, { held: handle.held }]"
            :data-edge="handle.edge"
            @pointerdown="onEdge($event, handle.object, handle.edge)"
        >
            <circle class="touch" :cx="handle.x" :cy="handle.y" r="20" />
            <circle class="knob" :cx="handle.x" :cy="handle.y" r="7" />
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
}

.dimensions {
    pointer-events: none;
}

.dimensions .inside {
    --halo: var(--tape);

    fill: var(--tape-ink);
}

.number-touch {
    fill: transparent;
    cursor: pointer;
}

.handle {
    cursor: ew-resize;
}

.handle.top,
.handle.bottom {
    cursor: ns-resize;
}

.knob {
    fill: var(--sheet);
    stroke: var(--ink);
    stroke-width: 2.5;
}

/* A measured number holds this edge. */
.held .knob {
    fill: var(--ink);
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

.custom .shape {
    fill: var(--wall);
}

.custom.inside .halo {
    --halo: var(--wall);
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

.selected.inside .halo,
.item.inside:focus-visible .halo {
    --halo: var(--tape);
}

.selected.inside text,
.item.inside:focus-visible text {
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
