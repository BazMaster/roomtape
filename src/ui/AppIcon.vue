<script lang="ts">
/** Simple line icons on a 24 × 24 grid. */
const PATHS = {
    back: 'M14 6l-6 6 6 6',
    forward: 'M10 6l6 6-6 6',
    undo: 'M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3',
    redo: 'M15 5l5 5-5 5M20 10H10a5 5 0 0 0 0 10h3',
    'turn-left': 'M8 8l-4 4 4 4M4 12c0 4 4 6 8 6s8-2 8-6-4-6-8-6',
    'turn-right': 'M16 8l4 4-4 4M20 12c0 4-4 6-8 6s-8-2-8-6 4-6 8-6',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
    file: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
} as const;

export type IconName = keyof typeof PATHS;
</script>

<script setup lang="ts">
defineProps<{ name: IconName }>();
</script>

<template>
    <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
        <path :d="PATHS[name]" />
    </svg>
</template>
