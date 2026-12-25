<script setup lang="ts">
import { computed } from 'vue';
import type { Analysis } from '../core/analysis';
import type { Point } from '../core/geometry';
import { wallIndex, type Room } from '../core/model';
import type { NumberPlace } from '../core/numbers';
import { placeObject } from '../core/objects';

/** A tiny drawing that answers "which one?": the room or the wall with the measured line in yellow. */
const props = defineProps<{ room: Room; analysis: Analysis; place: NumberPlace }>();

const rectangle = (left: number, right: number, bottom: number, top: number): Point[] => [
    { x: left, y: bottom },
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
];

/** Outlines in millimetres, y up, and the line or corner to show. */
const picture = computed<{ shapes: Point[][]; line: Point[] }>(() => {
    const { room, place } = props;
    const { corners, lengths } = props.analysis.outline;
    const at = (wall: string, by = 0): Point => corners[(wallIndex(room, wall) + by + corners.length) % corners.length]!;
    if (place.what === 'length') return { shapes: [corners], line: [at(place.wall), at(place.wall, 1)] };
    if (place.what === 'diagonal') return { shapes: [corners], line: [at(place.from), at(place.to)] };
    if (place.what === 'angle') {
        // A short way along both walls.
        const [a, b, c] = [at(place.wall, -1), at(place.wall), at(place.wall, 1)];
        const part = (p: Point): Point => ({ x: b.x + (p.x - b.x) * 0.35, y: b.y + (p.y - b.y) * 0.35 });
        return { shapes: [corners], line: [part(a), b, part(c)] };
    }
    const ceiling = room.ceiling.mm;
    if (place.what === 'ceiling') {
        const width = lengths[0]!;
        return {
            shapes: [rectangle(0, width, 0, ceiling)],
            line: [
                { x: width / 2, y: 0 },
                { x: width / 2, y: ceiling },
            ],
        };
    }
    const wall = lengths[wallIndex(room, place.wall)] ?? 1;
    const object = room.walls.find(({ id }) => id === place.wall)?.objects.find(({ id }) => id === place.object);
    if (!object) return { shapes: [], line: [] };
    const box = placeObject(object, wall);
    const [x, y] = [(box.left + box.right) / 2, (box.bottom + box.top) / 2];
    const lines: Record<typeof place.field, Point[]> = {
        offset: object.from === 'left' ? [{ x: 0, y }, { x: box.left, y }] : [{ x: box.right, y }, { x: wall, y }],
        bottom: [{ x, y: 0 }, { x, y: box.bottom }],
        width: [{ x: box.left, y: box.top }, { x: box.right, y: box.top }],
        height: [{ x: box.right, y: box.bottom }, { x: box.right, y: box.top }],
        depth: [],
    };
    return {
        shapes: [rectangle(0, wall, 0, ceiling), rectangle(box.left, box.right, box.bottom, box.top)],
        line: lines[place.field],
    };
});

const SIZE = { width: 72, height: 52, edge: 5 };
const toText = computed(() => {
    const points = picture.value.shapes.flat();
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const [left, top] = [Math.min(...xs), Math.max(...ys)];
    const [width, height] = [Math.max(...xs) - left, top - Math.min(...ys)];
    const scale = Math.min((SIZE.width - 2 * SIZE.edge) / width, (SIZE.height - 2 * SIZE.edge) / height);
    const free = { x: (SIZE.width - width * scale) / 2, y: (SIZE.height - height * scale) / 2 };
    return (list: Point[]): string =>
        list.map((p) => `${free.x + (p.x - left) * scale},${free.y + (top - p.y) * scale}`).join(' ');
});
</script>

<template>
    <svg :width="SIZE.width" :height="SIZE.height" aria-hidden="true">
        <polygon v-for="(shape, i) in picture.shapes" :key="i" :points="toText(shape)" />
        <polyline class="back" :points="toText(picture.line)" />
        <polyline class="line" :points="toText(picture.line)" />
    </svg>
</template>

<style scoped>
polygon {
    fill: var(--floor);
    stroke: var(--line-strong);
    stroke-width: 1.5;
}

polyline {
    fill: none;
    stroke-linecap: round;
}

.back {
    stroke: var(--ink);
    stroke-width: 7;
}

.line {
    stroke: var(--tape);
    stroke-width: 4;
}
</style>
