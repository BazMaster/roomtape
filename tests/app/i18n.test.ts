import { afterEach, describe, expect, it } from 'vitest';
import { count, formatAngle, formatDifference, formatMm, language, t } from '../../src/app/i18n';
import { en } from '../../src/app/i18n/en';
import { ro } from '../../src/app/i18n/ro';
import { ru } from '../../src/app/i18n/ru';
import { fileName } from '../../src/app/download';
import { parseAngle, parseMm } from '../../src/ui/parseNumber';

afterEach(() => (language.value = 'en'));

const holes = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();

describe('translations', () => {
    it.each([
        ['ro', ro],
        ['ru', ru],
    ])('%s has every phrase with the same values in it', (_, messages) => {
        expect(Object.keys(messages.text).sort()).toEqual(Object.keys(en.text).sort());
        for (const [key, text] of Object.entries(en.text)) {
            expect(holes(messages.text[key as keyof typeof en.text]), key).toEqual(holes(text));
        }
    });

    it.each([
        ['ro', ro],
        ['ru', ru],
    ] as const)('%s has every plural form of the language', (code, messages) => {
        const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
        for (const phrase of Object.values(messages.count)) expect(Object.keys(phrase)).toEqual(expect.arrayContaining(forms));
    });

    it('chooses the plural form', () => {
        expect(count('rooms', 1)).toBe('1 room');
        language.value = 'ru';
        expect([1, 2, 5, 21].map((n) => count('rooms', n))).toEqual(['1 комната', '2 комнаты', '5 комнат', '21 комната']);
        language.value = 'ro';
        expect([1, 2, 20].map((n) => count('rooms', n))).toEqual(['1 cameră', '2 camere', '20 de camere']);
    });
});

describe('numbers', () => {
    it('are read back in every language exactly as they are shown', () => {
        for (const code of ['en', 'ro', 'ru'] as const) {
            language.value = code;
            for (const mm of [0, 7, 999, 1000, 3905, 50_000]) expect(parseMm(formatMm(mm)), code).toBe(mm);
            for (const tenths of [50, 895, 900, 2704]) expect(parseAngle(formatAngle(tenths)), code).toBe(tenths);
        }
    });

    it('are refused when the meaning is not clear', () => {
        for (const text of ['', '3,6', '3.60', '-5', '1e3', '12a', '3 m']) expect(parseMm(text), text).toBeNull();
        for (const text of ['', '89,55', '-90', '1.2.3']) expect(parseAngle(text), text).toBeNull();
    });

    it('show the direction of a difference', () => {
        expect(formatDifference(12.4, formatMm)).toBe('+12');
        expect(formatDifference(-12.4, formatMm)).toBe('−12');
        expect(formatDifference(-0.2, formatMm)).toBe('0');
        expect(t('mm')).toBe('mm');
    });
});

describe('file names', () => {
    it('keep letters of any language and drop everything that a file system may refuse', () => {
        expect(fileName('Кухня: Анна / 2-й этаж', 'json')).toBe('Кухня-Анна-2-й-этаж.json');
        expect(fileName('../..', 'dxf')).toBe('room.dxf');
    });
});
