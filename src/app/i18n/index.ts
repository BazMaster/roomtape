import { computed, ref } from 'vue';
import { en } from './en';
import { ro } from './ro';
import { ru } from './ru';

export const LANGUAGES = ['en', 'ro', 'ru'] as const;
export type Language = (typeof LANGUAGES)[number];

export type MessageKey = keyof typeof en.text;
export type CountKey = keyof typeof en.count;
/** Not every language uses all forms. "other" is always there. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export interface Messages {
    text: Record<MessageKey, string>;
    count: Record<CountKey, Forms>;
}

const ALL: Record<Language, Messages> = { en, ro, ru };

export const language = ref<Language>('en');

const plural = computed(() => new Intl.PluralRules(language.value));
const whole = computed(() => new Intl.NumberFormat(language.value, { maximumFractionDigits: 0 }));
const oneDigit = computed(
    () => new Intl.NumberFormat(language.value, { maximumFractionDigits: 1, useGrouping: false }),
);
const date = computed(() => new Intl.DateTimeFormat(language.value, { dateStyle: 'medium', timeStyle: 'short' }));

type Params = Record<string, string | number>;

function fill(message: string, params: Params): string {
    return message.replace(/\{(\w+)\}/g, (whole_, name: string) => String(params[name] ?? whole_));
}

export function t(key: MessageKey, params: Params = {}): string {
    return fill(ALL[language.value].text[key], params);
}

/** A phrase with a number in it: "1 wall", "2 walls". */
export function count(key: CountKey, amount: number, params: Params = {}): string {
    const forms = ALL[language.value].count[key];
    return fill(forms[plural.value.select(amount)] ?? forms.other, { n: whole.value.format(amount), ...params });
}

export function formatMm(value: number): string {
    // "+ 0" turns -0 into 0.
    return whole.value.format(Math.round(value) + 0);
}

/** 4256 mm are 425.6 cm. */
export function formatCentimetres(mm: number): string {
    return oneDigit.value.format(mm / 10);
}

/** Takes tenths of a degree. */
export function formatAngle(tenths: number): string {
    return oneDigit.value.format(Math.round(tenths) / 10 + 0);
}

/** With a sign: a difference must show its direction. */
export function formatDifference(value: number, format: (value: number) => string): string {
    const text = format(Math.abs(value));
    if (text === format(0)) return text;
    return `${value > 0 ? '+' : '−'}${text}`;
}

export function formatDate(time: number): string {
    return date.value.format(time);
}
