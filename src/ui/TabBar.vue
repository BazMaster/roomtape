<script setup lang="ts" generic="T extends string">
/** Tabs as the ARIA pattern describes them: one stop for Tab, arrows move between the tabs. */
const props = defineProps<{
    label: string;
    tabs: { id: T; label: string; badge?: number }[];
    /** Prefix for ids: the panel is `${name}-panel`. */
    name: string;
}>();
const current = defineModel<T>({ required: true });
const emit = defineEmits<{ pick: [] }>();

function onKey(event: KeyboardEvent): void {
    const index = props.tabs.findIndex((tab) => tab.id === current.value);
    const last = props.tabs.length - 1;
    const next = {
        ArrowRight: index === last ? 0 : index + 1,
        ArrowLeft: index === 0 ? last : index - 1,
        Home: 0,
        End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    current.value = props.tabs[next]!.id;
    emit('pick');
    document.getElementById(`${props.name}-${current.value}`)?.focus();
}
</script>

<template>
    <div class="tabs" role="tablist" :aria-label="label" @keydown="onKey">
        <button
            v-for="tab in tabs"
            :id="`${name}-${tab.id}`"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="tab.id === current"
            :aria-controls="`${name}-panel`"
            :tabindex="tab.id === current ? 0 : -1"
            @click="((current = tab.id), emit('pick'))"
        >
            {{ tab.label }}<span v-if="tab.badge" class="badge num">{{ tab.badge }}</span>
        </button>
    </div>
</template>

<style scoped>
.tabs {
    display: flex;
    overflow-x: auto;
}

button {
    flex: 1 1 auto;
    min-height: 2.75rem;
    padding: 0 0.5rem;
    border: 0;
    border-bottom: 3px solid transparent;
    background: none;
    color: var(--ink-soft);
    white-space: nowrap;
    cursor: pointer;
}

button:hover {
    color: var(--ink);
}

button[aria-selected='true'] {
    border-bottom-color: var(--tape);
    color: var(--ink);
    font-weight: 650;
}

.badge {
    display: inline-block;
    min-width: 1.25rem;
    margin-left: 0.375rem;
    padding: 0 0.25rem;
    border-radius: 4px;
    background: var(--wrong);
    color: var(--sheet);
    font-size: 0.875rem;
    font-weight: 600;
    text-align: center;
}
</style>
