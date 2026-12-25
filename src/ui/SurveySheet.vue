<script setup lang="ts">
import { computed } from 'vue';
import type { Editor } from '../app/editor';
import { formatDate, formatMm, language, t } from '../app/i18n';
import { shownValue } from '../core/analysis';
import { area } from '../core/geometry';
import type { Length, Wall } from '../core/model';
import AppIcon from './AppIcon.vue';
import {
    cornerNumber,
    differenceText,
    findingText,
    numberName,
    objectName,
    statusName,
    unmeasuredText,
    wallName,
    withUnit,
} from './describe';
import PlanView from './PlanView.vue';
import WallView from './WallView.vue';

const props = defineProps<{ editor: Editor }>();
const { room, analysis } = props.editor;

const rows = computed(() =>
    [...analysis.value.numbers.values()].map((state) => ({
        key: state.key,
        name: numberName(room.value, state.key),
        value: `${state.status === 'assumed' ? '~' : ''}${withUnit(state.key, shownValue(state))}`,
        status: statusName(state.status),
        difference: differenceText(state),
        wrong: !state.withinTolerance,
    })),
);
/** Lengths first, then angles, then diagonals: the order in which people look for them. */
const ORDER = ['length', 'angle', 'diagonal'];
const groups = computed(() => ORDER.map((kind) => rows.value.filter((row) => row.key.startsWith(kind))).filter((g) => g.length > 0));

const objects = computed(() =>
    room.value.walls.flatMap((wall, i) =>
        wall.objects.map((object) => {
            const corner = object.from === 'left' ? wall : room.value.walls[(i + 1) % room.value.walls.length]!;
            const depth = object.depth ? ` × ${length(object.depth)}` : '';
            return {
                id: object.id,
                wall: wallName(room.value, wall.id),
                name: objectName(room.value, wall.id, object.id),
                position: `${cornerNumber(room.value, corner.id)}: ${length(object.offset)}`,
                floor: length(object.bottom),
                size: `${length(object.width)} × ${length(object.height)}${depth}`,
            };
        }),
    ),
);

function length(value: Length): string {
    return `${value.measured ? '' : '~'}${formatMm(value.mm)}`;
}

const findings = computed(() => analysis.value.findings.map((f) => findingText(room.value, analysis.value, f)));
const missing = computed(() => analysis.value.unmeasured.map((item) => unmeasuredText(room.value, item).label));

const squareMetres = computed(() =>
    new Intl.NumberFormat(language.value, { maximumFractionDigits: 2 }).format(
        area(analysis.value.outline.corners) / 1e6,
    ),
);

const needsWidth = (wall: Wall): boolean =>
    wall.objects.length > 1 || (wall.objects.length === 1 && wall.length.mm > 3000);

const print = (): void => window.print();
</script>

<template>
    <div class="desk">
        <nav>
            <a class="button" :href="`#/room/${room.id}`"><AppIcon name="back" />{{ t('backToRoom') }}</a>
            <button type="button" class="button main" @click="print"><AppIcon name="print" />{{ t('print') }}</button>
        </nav>
        <!-- Paper is white, whatever theme the screen has. -->
        <main class="paper" data-theme="light">
            <header>
                <div>
                    <h1>{{ room.name }}</h1>
                    <p class="soft">{{ t('sheetTitle') }} · {{ t('sheetDate', { date: formatDate(Date.now()) }) }}</p>
                </div>
                <dl class="num">
                    <div>
                        <dt>{{ t('ceiling') }}</dt>
                        <dd>{{ length(room.ceiling) }} {{ t('mm') }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('area') }}</dt>
                        <dd>{{ squareMetres }} m²</dd>
                    </div>
                </dl>
            </header>

            <section>
                <h2>{{ t('sheetPlan') }}</h2>
                <div class="plan"><PlanView :room="room" :analysis="analysis" still /></div>
                <p class="soft small">{{ t('sheetLegend') }}</p>
            </section>

            <section>
                <h2>{{ t('sheetProblems') }}</h2>
                <p v-if="findings.length === 0">{{ t('sheetNoProblems', { mm: room.tolerance.mm }) }}</p>
                <ul v-else class="findings">
                    <li v-for="(finding, i) in findings" :key="i">
                        <strong>{{ finding.title }}.</strong> {{ finding.text }}
                        <span v-if="finding.links.length > 1" class="num">
                            ({{ finding.links.map((link) => link.label).join('; ') }})
                        </span>
                    </li>
                </ul>
            </section>

            <section>
                <h2>{{ t('missing') }}</h2>
                <p v-if="missing.length === 0">{{ t('missingNone') }}</p>
                <ul v-else class="missing">
                    <li v-for="item in missing" :key="item">{{ item }}</li>
                </ul>
            </section>

            <section>
                <h2>{{ t('sheetNumbers') }}</h2>
                <div class="tables">
                    <table v-for="group in groups" :key="group[0]!.key" class="num">
                        <thead>
                            <tr>
                                <th>{{ t('sheetWhat') }}</th>
                                <th>{{ t('sheetTyped') }}</th>
                                <th>{{ t('sheetStatus') }}</th>
                                <th>{{ t('sheetDifference') }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="row in group" :key="row.key" :class="{ wrong: row.wrong }">
                                <td>{{ row.name }}</td>
                                <td>{{ row.value }}</td>
                                <td>{{ row.status }}</td>
                                <td>{{ row.difference }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section>
                <h2>{{ t('sheetWalls') }}</h2>
                <div class="walls">
                    <!-- A wall with things on it needs the full width for its dimensions. -->
                    <figure v-for="wall in room.walls" :key="wall.id" :class="{ wide: needsWidth(wall) }">
                        <figcaption>{{ wallName(room, wall.id) }}</figcaption>
                        <div class="wall"><WallView :room="room" :analysis="analysis" :wall="wall" still /></div>
                    </figure>
                </div>
            </section>

            <section v-if="objects.length > 0">
                <h2>{{ t('sheetObjects') }}</h2>
                <table class="num">
                    <thead>
                        <tr>
                            <th>{{ t('wallChoice') }}</th>
                            <th>{{ t('sheetWhat') }}</th>
                            <th>{{ t('sheetPosition') }}</th>
                            <th>{{ t('sheetFloor') }}</th>
                            <th>{{ t('sheetSize') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="object in objects" :key="object.id">
                            <td>{{ object.wall }}</td>
                            <td>{{ object.name }}</td>
                            <td>{{ object.position }}</td>
                            <td>{{ object.floor }}</td>
                            <td>{{ object.size }}</td>
                        </tr>
                    </tbody>
                </table>
            </section>
        </main>
    </div>
</template>

<style scoped>
.desk {
    max-width: 210mm;
    margin: 0 auto;
    padding: 0.75rem 0.5rem 3rem;
}

nav {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.75rem;
}

.paper {
    display: grid;
    gap: 1.25rem;
    padding: clamp(1rem, 4vw, 12mm);
    background: var(--sheet);
    color: var(--ink);
    font-size: 0.875rem;
}

.paper > section,
.paper > header {
    min-width: 0;
}

header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.75rem 2rem;
    padding-bottom: 0.75rem;
    border-bottom: 2px solid var(--ink);
}

h1 {
    font-size: 1.5rem;
    line-height: 1.2;
    overflow-wrap: anywhere;
}

h2 {
    margin-bottom: 0.375rem;
}

dl {
    display: flex;
    gap: 1.5rem;
    margin: 0;
}

dt {
    color: var(--ink-soft);
    font-size: 0.8125rem;
}

dd {
    margin: 0;
    font-size: 1.125rem;
}

.plan {
    height: 105mm;
}

.walls {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 75mm), 1fr));
    grid-auto-flow: dense;
    gap: 0.75rem;
}

.wide {
    grid-column: 1 / -1;
}

.wide .wall {
    height: 88mm;
}

figure {
    break-inside: avoid;
}

figcaption {
    font-weight: 650;
}

.wall {
    height: 62mm;
}

.tables {
    display: grid;
    gap: 0.75rem;
    overflow-x: auto;
}

table {
    width: 100%;
    border-collapse: collapse;
}

th,
td {
    padding: 0.1875rem 0.5rem 0.1875rem 0;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: top;
}

th {
    border-bottom-color: var(--ink);
    font-weight: 600;
}

tr {
    break-inside: avoid;
}

.tables th:nth-child(1) {
    width: 28%;
}

.tables th:nth-child(2),
.tables th:nth-child(3) {
    width: 22%;
}

.wrong {
    color: var(--wrong);
    font-weight: 600;
}

.findings {
    display: grid;
    gap: 0.375rem;
    padding-left: 0.75rem;
    border-left: 4px solid var(--wrong);
}

.missing {
    padding-left: 1.125rem;
    list-style: square;
}

@media print {
    @page {
        size: A4;
        margin: 12mm;
    }

    nav {
        display: none;
    }

    .desk {
        max-width: none;
        padding: 0;
    }

    /* Browsers break pages badly inside a grid: rows of the next table can land on top. */
    .paper,
    .tables {
        display: block;
    }

    .paper {
        padding: 0;
        background: none;
    }

    .paper > section {
        margin-top: 6mm;
    }

    .tables {
        overflow: visible;
    }

    .tables table {
        margin-bottom: 4mm;
        break-inside: avoid;
    }

    h2 {
        break-after: avoid;
    }
}
</style>
