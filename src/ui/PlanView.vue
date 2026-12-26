<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { Selection } from '../app/editor';
import { formatAngle, formatMm, t } from '../app/i18n';
import { shownValue, type Analysis, type NumberStatus } from '../core/analysis';
import { applyCorners, dragWalls } from '../core/drag';
import type { Point } from '../core/geometry';
import { wallLetter, type Room, type WallObject } from '../core/model';
import { placeOf, type NumberPlace } from '../core/numbers';
import type { NumberKey } from '../core/outline';
import { isOpening, placeObject } from '../core/objects';
import { diagonalName, numberName, objectName, statusName, withUnit } from './describe';
import { useDoubleTap } from './useDoubleTap';
import { useDrag } from './useDrag';
import { useSize } from './useSize';

const props = withDefaults(
    defineProps<{ room: Room; analysis: Analysis; selection?: Selection | null; still?: boolean }>(),
    { selection: null, still: false },
);
const emit = defineEmits<{
    select: [selection: Selection | null];
    /** A number was touched. */
    edit: [place: NumberPlace];
    /** Walls were dragged. */
    reshape: [room: Room];
    /** This number holds what the person tried to drag. */
    locked: [place: NumberPlace];
    /** A double click or touch: open this wall, or show everything about this thing. */
    open: [id: string];
}>();

const svg = ref<SVGSVGElement | null>(null);
/** On the printed sheet there is no screen to measure, so the size is fixed there. */
const size = useSize(svg, { width: 640, height: 420 });

/** On a phone there is no room for every label: only the selected and the wrong ones stay. */
const compact = computed(() => Math.min(size.value.width, size.value.height * 1.4) < 460);
/** Free space around the room for the dimensions, in pixels. */
const margin = computed(() => (compact.value ? 40 : 58));

/** The corners under the finger while a wall is being dragged. */
const dragged = shallowRef<Point[] | null>(null);

/** Always of the room as it was: the drawing must not change its scale under the finger. */
const bounds = computed(() => {
    const xs = props.analysis.outline.corners.map((p) => p.x);
    const ys = props.analysis.outline.corners.map((p) => p.y);
    const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { left, top, width: Math.max(right - left, 1), height: Math.max(top - bottom, 1) };
});

/** Pixels per millimetre. */
const scale = computed(() =>
    Math.min(
        Math.max(size.value.width - 2 * margin.value, 40) / bounds.value.width,
        Math.max(size.value.height - 2 * margin.value, 40) / bounds.value.height,
    ),
);

/** From the room (y up, millimetres) to the screen (y down, pixels). */
function toScreen(p: Point): Point {
    const free = {
        x: (size.value.width - bounds.value.width * scale.value) / 2,
        y: (size.value.height - bounds.value.height * scale.value) / 2,
    };
    return {
        x: free.x + (p.x - bounds.value.left) * scale.value,
        y: free.y + (bounds.value.top - p.y) * scale.value,
    };
}

const corners = computed(() => (dragged.value ?? props.analysis.outline.corners).map(toScreen));

const startDrag = useDrag();

/** One wall moves in parallel, a corner moves the two walls that meet there. */
function onDown(event: PointerEvent, moving: number[]): void {
    if (props.still) return;
    let lock: NumberKey | null = null;
    startDrag(event, {
        move(dx, dy) {
            const move = { x: dx / scale.value, y: -dy / scale.value };
            const result = dragWalls(props.room, props.analysis, moving, move);
            lock = result.lock;
            // Where the walls cannot go they wait at the last good place.
            if (result.corners) dragged.value = result.corners;
        },
        end() {
            const corners = dragged.value;
            dragged.value = null;
            if (corners) emit('reshape', applyCorners(props.room, props.analysis, corners));
            else if (lock) emit('locked', placeOf(props.room, lock));
        },
        cancel: () => (dragged.value = null),
    });
}

const around = (i: number): number[] => [(i + props.room.walls.length - 1) % props.room.walls.length, i];

/**
 * The number that was really touched. Phones move a click to the nearest thing that can be
 * clicked, so a touch on a wall would often end on its number. The first contact is exact.
 */
let touched: NumberKey | null = null;
const touch = (key: NumberKey | null): void => void (touched = key);

const doubleTap = useDoubleTap((id) => emit('open', id));
function onPress(event: PointerEvent): void {
    touched = null;
    doubleTap.press(event);
}

const path = (points: Point[]): string => points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

const suspect = computed(() => {
    const found = props.analysis.findings.find((finding) => finding.code === 'contradiction');
    return found?.code === 'contradiction' ? found.suspect : null;
});

interface DrawnObject {
    object: WallObject;
    outline: Point[];
    name: string;
    middle: Point;
}

interface DrawnWall {
    id: string;
    letter: string;
    from: Point;
    to: Point;
    label: Point;
    /** Middle of the place to touch: it reaches outwards, so that it does not cover the wall. */
    touch: Point;
    turn: number;
    value: string;
    status: NumberStatus;
    wrong: boolean;
    title: string;
    objects: DrawnObject[];
}

const walls = computed<DrawnWall[]>(() =>
    props.room.walls.map((wall, i) => {
        const from = corners.value[i]!;
        const to = corners.value[(i + 1) % corners.value.length]!;
        const pixels = Math.max(Math.hypot(to.x - from.x, to.y - from.y), 0.01);
        const [ux, uy] = [(to.x - from.x) / pixels, (to.y - from.y) / pixels];
        // On the screen y goes down, so the outside of a clockwise room is (uy, -ux).
        const at = (along: number, out: number): Point => ({
            x: from.x + ux * along + uy * out,
            y: from.y + uy * along - ux * out,
        });
        const key: NumberKey = `length:${wall.id}`;
        const state = props.analysis.numbers.get(key)!;
        const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
        const length = dragged.value ? pixels / scale.value : props.analysis.outline.lengths[i]!;
        const shown = dragged.value && state.status !== 'measured' ? Math.round(length) : shownValue(state);
        // Outside a corner that points into the room two labels would meet, so both move away from it.
        const { angles } = props.analysis.outline;
        const away = Math.min(16, pixels * 0.2);
        const shift = (angles[i]! > 1800 ? away : 0) - (angles[(i + 1) % angles.length]! > 1800 ? away : 0);
        return {
            id: wall.id,
            letter: wallLetter(i),
            from,
            to,
            label: at(pixels / 2 + shift, compact.value ? 19 : 24),
            touch: at(pixels / 2 + shift, compact.value ? 24 : 29),
            turn: angle > 90.5 ? angle - 180 : angle < -89.5 ? angle + 180 : angle,
            value: `${state.status === 'assumed' ? '~' : ''}${formatMm(shown)}`,
            status: state.status,
            wrong: suspect.value === key || !state.withinTolerance,
            title: `${numberName(props.room, key)}, ${withUnit(key, shownValue(state))}, ${statusName(state.status)}`,
            objects: wall.objects.map((object) => {
                const box = placeObject(object, length);
                const depth = isOpening(object.kind) ? 0 : Math.max((object.depth?.mm ?? 0) * scale.value, 7);
                const [left, right] = [box.left * scale.value, box.right * scale.value];
                const outer = isOpening(object.kind) ? 5 : 0;
                return {
                    object,
                    name: objectName(props.room, wall.id, object.id),
                    outline: [at(left, outer), at(right, outer), at(right, -Math.max(depth, 5)), at(left, -Math.max(depth, 5))],
                    middle: at((left + right) / 2, -Math.max(depth, 5) - 9),
                };
            }),
        };
    }),
);

const cornerMarks = computed(() =>
    props.room.walls.map((wall, i) => {
        const n = corners.value.length;
        const at = corners.value[i]!;
        const next = corners.value[(i + 1) % n]!;
        const previous = corners.value[(i + n - 1) % n]!;
        // The label sits inside the room, on the line that halves the corner.
        const toNext = Math.atan2(next.y - at.y, next.x - at.x);
        const half = (props.analysis.outline.angles[i]! / 10 / 2) * (Math.PI / 180);
        const direction = toNext + half;
        const key: NumberKey = `angle:${wall.id}`;
        const state = props.analysis.numbers.get(key)!;
        const shown = shownValue(state);
        const square = state.status === 'assumed' && shown === 900;
        const wrong = suspect.value === key || !state.withinTolerance;
        const crowded = compact.value && !wrong && !isCorner(wall.id);
        const near = Math.min(Math.hypot(next.x - at.x, next.y - at.y), Math.hypot(previous.x - at.x, previous.y - at.y));
        return {
            id: wall.id,
            number: i + 1,
            at,
            label: { x: at.x + 30 * Math.cos(direction), y: at.y + 30 * Math.sin(direction) },
            // A guessed right angle says nothing new, and in a short corner there is no room for a label.
            value: square || crowded || near < 45 ? '' : `${state.status === 'assumed' ? '~' : ''}${formatAngle(shown)}°`,
            status: state.status,
            wrong,
            title: `${numberName(props.room, key)}, ${withUnit(key, shown)}, ${statusName(state.status)}`,
        };
    }),
);

const diagonals = computed(() =>
    props.room.diagonals.map((diagonal) => {
        const key: NumberKey = `diagonal:${diagonal.id}`;
        const wrong = suspect.value === key || !props.analysis.numbers.get(key)!.withinTolerance;
        const from = corners.value[props.room.walls.findIndex((wall) => wall.id === diagonal.from)]!;
        const to = corners.value[props.room.walls.findIndex((wall) => wall.id === diagonal.to)]!;
        return {
            id: diagonal.id,
            from,
            to,
            // Not in the middle, where the diagonals meet and the labels would cover each other.
            label: { x: from.x + (to.x - from.x) * 0.36, y: from.y + (to.y - from.y) * 0.36 },
            value: compact.value && !wrong && !isDiagonal(diagonal.id) ? '' : formatMm(diagonal.mm),
            wrong,
            title: `${diagonalName(props.room, diagonal.id)}, ${withUnit(key, diagonal.mm)}`,
        };
    }),
);

/** Attributes for everything that can be selected with a mouse, a finger or a keyboard. */
function selectable(label: string, selection: Selection, selected: boolean) {
    if (props.still) return {};
    return {
        role: 'button',
        tabindex: 0,
        'aria-label': label,
        'aria-pressed': selected,
        onClick: (event: Event) => {
            event.stopPropagation();
            if (touched) emit('edit', placeOf(props.room, touched));
            else emit('select', selection);
        },
        onKeydown: (event: KeyboardEvent) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            emit('select', selection);
        },
    };
}

const isWall = (id: string): boolean => props.selection?.what === 'wall' && props.selection.wall === id;
const isCorner = (id: string): boolean => props.selection?.what === 'corner' && props.selection.wall === id;
const isObject = (id: string): boolean => props.selection?.what === 'object' && props.selection.object === id;
const isDiagonal = (id: string): boolean => props.selection?.what === 'diagonal' && props.selection.diagonal === id;
</script>

<template>
    <svg
        ref="svg"
        class="drawing plan"
        :viewBox="`0 0 ${size.width} ${size.height}`"
        :role="still ? 'img' : 'group'"
        :aria-label="t('planLabel')"
        @pointerdown.capture="onPress"
        @click.capture="doubleTap.click"
        @click="emit('select', null)"
    >
        <polygon class="floor" :points="path(corners)" />

        <g
            v-for="diagonal in diagonals"
            :key="diagonal.id"
            class="pick diagonal"
            :class="{ selected: isDiagonal(diagonal.id), wrong: diagonal.wrong }"
            v-bind="
                selectable(diagonal.title, { what: 'diagonal', diagonal: diagonal.id }, isDiagonal(diagonal.id))
            "
        >
            <line class="glow" :x1="diagonal.from.x" :y1="diagonal.from.y" :x2="diagonal.to.x" :y2="diagonal.to.y" />
            <line
                class="line thin"
                :class="{ wrong: diagonal.wrong }"
                :x1="diagonal.from.x"
                :y1="diagonal.from.y"
                :x2="diagonal.to.x"
                :y2="diagonal.to.y"
            />
            <text
                class="halo on-floor"
                :class="{ wrong: diagonal.wrong }"
                :x="diagonal.label.x"
                :y="diagonal.label.y"
                font-size="12"
                text-anchor="middle"
                dominant-baseline="central"
                @pointerdown="touch(`diagonal:${diagonal.id}`)"
            >
                {{ diagonal.value }}
            </text>
        </g>

        <g
            v-for="(wall, i) in walls"
            :key="wall.id"
            class="pick"
            :class="{ selected: isWall(wall.id) }"
            v-bind="selectable(wall.title, { what: 'wall', wall: wall.id }, isWall(wall.id))"
            @pointerdown="onDown($event, [i])"
        >
            <line class="touch" :data-open="wall.id" :x1="wall.from.x" :y1="wall.from.y" :x2="wall.to.x" :y2="wall.to.y" />
            <line class="glow" :data-open="wall.id" :x1="wall.from.x" :y1="wall.from.y" :x2="wall.to.x" :y2="wall.to.y" />
            <line
                class="line wall"
                :data-open="wall.id"
                :class="[wall.status, { wrong: wall.wrong }]"
                :x1="wall.from.x"
                :y1="wall.from.y"
                :x2="wall.to.x"
                :y2="wall.to.y"
            />
            <rect
                class="number-touch"
                :transform="`translate(${wall.touch.x} ${wall.touch.y}) rotate(${wall.turn})`"
                x="-42"
                y="-16"
                width="84"
                height="32"
                @pointerdown="touch(`length:${wall.id}`)"
            />
            <text
                class="through"
                :class="[wall.status, { wrong: wall.wrong }]"
                :transform="`translate(${wall.label.x} ${wall.label.y}) rotate(${wall.turn})`"
                :font-size="compact ? 13 : 15"
                text-anchor="middle"
                dominant-baseline="central"
            >
                <tspan class="letter">{{ wall.letter }}</tspan>
                <tspan dx="6">{{ wall.value }}</tspan>
            </text>
        </g>

        <g v-for="wall in walls" :key="`objects-${wall.id}`">
            <g
                v-for="item in wall.objects"
                :key="item.object.id"
                class="pick object"
                :data-open="item.object.id"
                :class="[item.object.kind, { selected: isObject(item.object.id) }]"
                v-bind="
                    selectable(
                        `${item.name}, ${numberName(room, `length:${wall.id}`)}`,
                        { what: 'object', wall: wall.id, object: item.object.id },
                        isObject(item.object.id),
                    )
                "
            >
                <polygon class="touch" :points="path(item.outline)" />
                <polygon class="shape" :points="path(item.outline)" />
            </g>
        </g>

        <g
            v-for="(corner, i) in cornerMarks"
            :key="`corner-${corner.id}`"
            class="pick corner"
            :class="{ selected: isCorner(corner.id), wrong: corner.wrong }"
            v-bind="selectable(corner.title, { what: 'corner', wall: corner.id }, isCorner(corner.id))"
            @pointerdown="onDown($event, around(i))"
        >
            <circle class="touch" :cx="corner.at.x" :cy="corner.at.y" r="16" />
            <circle class="dot" :cx="corner.at.x" :cy="corner.at.y" r="10" />
            <text
                class="number"
                :x="corner.at.x"
                :y="corner.at.y"
                font-size="12"
                text-anchor="middle"
                dominant-baseline="central"
            >
                {{ corner.number }}
            </text>
            <text
                v-if="corner.value"
                class="halo on-floor"
                :class="[corner.status, { wrong: corner.wrong }]"
                :x="corner.label.x"
                :y="corner.label.y"
                font-size="12"
                text-anchor="middle"
                dominant-baseline="central"
                @pointerdown="touch(`angle:${corner.id}`)"
            >
                {{ corner.value }}
            </text>
        </g>
    </svg>
</template>

<style scoped>
.floor {
    fill: var(--floor);
}

.pick {
    cursor: pointer;
    outline: none;
}

.number-touch {
    fill: transparent;
}

.through {
    pointer-events: none;
}

.touch {
    fill: transparent;
    stroke: transparent;
    stroke-width: 30;
}

circle.touch {
    stroke: none;
}

.object .touch {
    stroke-width: 14;
}

.glow {
    stroke: transparent;
    stroke-width: 13;
    stroke-linecap: round;
}

.selected .glow {
    stroke: var(--tape);
}

.pick:focus-visible .glow {
    stroke: var(--tape);
    stroke-width: 17;
}

.wall {
    stroke-width: 4.5;
}

.thin {
    stroke-width: 1.25;
    opacity: 0.75;
}

.wrong .thin,
.selected .thin {
    opacity: 1;
}

.letter {
    font-weight: 700;
}

.on-floor {
    --halo: var(--floor);

    stroke-width: 5;
}

.shape {
    fill: var(--sheet);
    stroke: var(--ink);
    stroke-width: 1.5;
}

.socket .shape,
.water .shape,
.gas .shape,
.vent .shape {
    fill: var(--ink);
}

.pipebox .shape,
.custom .shape {
    fill: var(--line-strong);
}

.object.selected .shape,
.object:focus-visible .shape {
    fill: var(--tape);
    stroke: var(--ink);
    stroke-width: 2.5;
}

.dot {
    fill: var(--sheet);
    stroke: var(--ink);
    stroke-width: 1.5;
}

.corner.wrong .dot {
    stroke: var(--wrong);
}

.corner.selected .dot,
.corner:focus-visible .dot {
    fill: var(--tape);
    stroke-width: 2.5;
}

.corner.selected .number,
.corner:focus-visible .number {
    fill: var(--tape-ink);
}
</style>
