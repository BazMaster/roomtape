<script setup lang="ts">
import { language, LANGUAGES, t, type Language } from '../app/i18n';
import { setLanguage, theme, THEMES } from '../app/settings';

/** Every language is named in itself, so that anybody can find the way back. */
const NAMES: Record<Language, string> = { en: 'English', ro: 'Română', ru: 'Русский' };
</script>

<template>
    <div class="settings">
        <label>
            <span class="visually-hidden">{{ t('language') }}</span>
            <select
                class="input"
                :value="language"
                @change="setLanguage(($event.target as HTMLSelectElement).value as Language)"
            >
                <option v-for="code in LANGUAGES" :key="code" :value="code" :lang="code">{{ NAMES[code] }}</option>
            </select>
        </label>
        <label>
            <span class="visually-hidden">{{ t('theme') }}</span>
            <select v-model="theme" class="input">
                <option v-for="item in THEMES" :key="item" :value="item">{{ t(`theme_${item}`) }}</option>
            </select>
        </label>
    </div>
</template>

<style scoped>
.settings {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.input {
    max-width: 11rem;
}
</style>
