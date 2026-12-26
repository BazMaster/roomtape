<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { Editor } from '../app/editor';
import { t } from '../app/i18n';
import AppIcon from './AppIcon.vue';
import { objectName, wallName } from './describe';
import ObjectProperties from './ObjectProperties.vue';

/** The properties of one thing in a window. A double click opens it from every drawing. */
const props = defineProps<{ editor: Editor; id: string }>();
const emit = defineEmits<{ close: [] }>();
const { room } = props.editor;

const dialog = ref<HTMLDialogElement | null>(null);
const wall = computed(() => room.value.walls.find(({ objects }) => objects.some(({ id }) => id === props.id)));
const object = computed(() => wall.value?.objects.find(({ id }) => id === props.id));

onMounted(() => dialog.value!.showModal());
// Removed here, or by an undo.
watch(object, (now) => now ?? emit('close'));
</script>

<template>
    <dialog
        ref="dialog"
        class="sheet"
        aria-labelledby="object-title"
        @cancel.prevent="emit('close')"
        @click.self="emit('close')"
    >
        <div v-if="wall && object" class="inner">
            <div class="head">
                <div>
                    <!-- Takes the focus, so that a phone does not open the keyboard at once. -->
                    <h2 id="object-title" tabindex="-1" autofocus>{{ objectName(room, wall.id, object.id) }}</h2>
                    <p class="small soft">{{ wallName(room, wall.id) }}</p>
                </div>
                <button type="button" class="button icon plain" :aria-label="t('close')" @click="emit('close')">
                    <AppIcon name="close" />
                </button>
            </div>
            <ObjectProperties :editor="editor" :wall="wall" :object="object" flow="object-sheet" />
            <button type="button" class="button main" @click="emit('close')">{{ t('numberDone') }}</button>
        </div>
    </dialog>
</template>

<style scoped>
.inner {
    display: grid;
    gap: 0.75rem;
    padding: 0.75rem 1rem 1rem;
}

.head {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0.75rem;
}

h2 {
    outline: none;
    overflow-wrap: anywhere;
}
</style>
