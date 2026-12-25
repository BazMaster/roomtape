import { ref, watch, watchEffect } from 'vue';
import { language, LANGUAGES, type Language } from './i18n';

export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** The browser may forbid localStorage. Then settings simply last until the page is closed. */
function read(key: string): string | null {
    try {
        return localStorage.getItem(`roomtape.${key}`);
    } catch {
        return null;
    }
}

function write(key: string, value: string): void {
    try {
        localStorage.setItem(`roomtape.${key}`, value);
    } catch {
        // Nothing to do: see above.
    }
}

function pick<T extends string>(allowed: readonly T[], value: string | null | undefined): T | undefined {
    return allowed.find((item) => item === value);
}

export const theme = ref<Theme>(pick(THEMES, read('theme')) ?? 'auto');
/** The theme in use now, with "auto" resolved. */
export const activeTheme = ref<'light' | 'dark'>('light');
/** The example is offered until the person has used or closed it. */
export const exampleOffered = ref(read('example') !== 'seen');

export function setLanguage(next: Language): void {
    language.value = next;
    write('language', next);
}

export function startSettings(): void {
    const fromBrowser = navigator.languages.map((tag) => pick(LANGUAGES, tag.slice(0, 2).toLowerCase()));
    language.value = pick(LANGUAGES, read('language')) ?? fromBrowser.find(Boolean) ?? 'en';

    const systemDark = matchMedia('(prefers-color-scheme: dark)');
    const dark = ref(systemDark.matches);
    systemDark.addEventListener('change', (event) => (dark.value = event.matches));
    watchEffect(() => {
        activeTheme.value = theme.value === 'auto' ? (dark.value ? 'dark' : 'light') : theme.value;
        document.documentElement.dataset.theme = activeTheme.value;
        document.documentElement.lang = language.value;
    });
    watch(theme, (value) => write('theme', value));
    watch(exampleOffered, () => write('example', 'seen'));
}
