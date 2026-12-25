<script setup lang="ts">
import { count } from '../app/i18n';

/** A tape pulled out of its case: the more numbers are known, the longer it is. */
defineProps<{ known: number; total: number }>();
</script>

<template>
    <div class="tape">
        <div class="track" aria-hidden="true">
            <div class="tape-fill fill" :style="{ width: `${(100 * known) / total}%` }"></div>
        </div>
        <p class="small num">{{ count('known', known, { total }) }}</p>
    </div>
</template>

<style scoped>
.tape {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.track {
    flex: 1;
    height: 1.125rem;
    border-bottom: 1px solid var(--line-strong);
}

.fill {
    position: relative;
    height: 100%;
    /* Short marks for every step, long ones for every tenth, like on a real tape. */
    background:
        repeating-linear-gradient(90deg, var(--tape-ink) 0 1px, transparent 1px 60px) 0 100% / 100% 80% no-repeat,
        repeating-linear-gradient(90deg, var(--tape-ink) 0 1px, transparent 1px 6px) 0 100% / 100% 35% no-repeat,
        var(--tape);
}

/* The steel hook at the end of the tape. */
.fill::after {
    content: '';
    position: absolute;
    top: 0;
    right: -4px;
    width: 4px;
    height: 1.5rem;
    background: var(--line-strong);
}

p {
    white-space: nowrap;
}
</style>
