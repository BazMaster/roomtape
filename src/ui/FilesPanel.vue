<script setup lang="ts">
import { computed } from 'vue';
import { download, fileName } from '../app/download';
import type { Editor } from '../app/editor';
import { count, t } from '../app/i18n';
import { toDxf } from '../core/dxf';
import { buildParts } from '../core/mesh';
import { toObj } from '../core/obj';
import { writeRoomFile } from '../core/roomFile';
import AppIcon from './AppIcon.vue';

const props = defineProps<{ editor: Editor; sheetLink: string }>();
const { room, analysis } = props.editor;

const FILES = {
    json: { type: 'application/json', make: () => writeRoomFile(room.value) },
    dxf: { type: 'image/vnd.dxf', make: () => toDxf(room.value, analysis.value) },
    obj: { type: 'model/obj', make: () => toObj(buildParts(room.value, analysis.value.outline)) },
} as const;
type FileKind = keyof typeof FILES;
const kinds = Object.keys(FILES) as FileKind[];

const missing = computed(() => analysis.value.progress.total - analysis.value.progress.known);

function saveFile(kind: FileKind): void {
    download(fileName(room.value.name, kind), FILES[kind].type, FILES[kind].make());
}
</script>

<template>
    <div class="panel">
        <div v-if="missing > 0 || analysis.findings.length > 0" class="notice">
            <p>
                <template v-if="missing > 0">{{ count('missing', missing) }}. </template>
                <template v-if="analysis.findings.length > 0">
                    {{ count('problems', analysis.findings.length) }}.
                </template>
                {{ t('filesHonest') }}
            </p>
        </div>
        <ul>
            <li>
                <div>
                    <h2>{{ t('file_sheet') }}</h2>
                    <p class="soft small">{{ t('fileText_sheet') }}</p>
                </div>
                <a class="button main" :href="sheetLink"><AppIcon name="print" />{{ t('openSheet') }}</a>
            </li>
            <li v-for="kind in kinds" :key="kind">
                <div>
                    <h2 :id="`file-${kind}`">{{ t(`file_${kind}`) }}</h2>
                    <p class="soft small">{{ t(`fileText_${kind}`) }}</p>
                </div>
                <button
                    :id="`save-${kind}`"
                    type="button"
                    class="button"
                    :aria-labelledby="`save-${kind} file-${kind}`"
                    @click="saveFile(kind)"
                >
                    <AppIcon name="file" />{{ t('saveFile') }}
                </button>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.panel {
    display: grid;
    gap: 1rem;
}

li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.875rem 0;
    border-bottom: 1px solid var(--line);
}

li > div {
    flex: 1 1 13rem;
}
</style>
