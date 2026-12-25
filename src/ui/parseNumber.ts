import { formatAngle, formatMm, t } from '../app/i18n';

export type Unit = 'mm' | 'deg';

/** People and keyboards put spaces between thousands: "3 600", also non-breaking ones. */
function withoutSpaces(text: string): string {
    return text.replace(/\s/g, '');
}

/**
 * Whole millimetres. A thousands mark as in "3,600" or "3.600" is accepted because the
 * app shows numbers like that. "3,6" is refused: it could mean metres, and we do not guess.
 */
export function parseMm(text: string): number | null {
    const clean = withoutSpaces(text);
    if (/^\d{1,6}$/.test(clean)) return Number(clean);
    if (/^\d{1,3}[.,]\d{3}$/.test(clean)) return Number(clean.replace(/[.,]/, ''));
    return null;
}

/** Degrees with at most one digit after a point or comma. Returns tenths of a degree. */
export function parseAngle(text: string): number | null {
    const clean = withoutSpaces(text).replace(/°$/, '');
    if (!/^\d{1,3}([.,]\d)?$/.test(clean)) return null;
    return Math.round(Number(clean.replace(',', '.')) * 10);
}

/** Reads what a person typed, or explains what is wrong with it. */
export function readTyped(text: string, unit: Unit, min: number, max: number): { value: number } | { error: string } {
    const value = unit === 'mm' ? parseMm(text) : parseAngle(text);
    if (value === null) return { error: t(unit === 'mm' ? 'errorWhole' : 'errorAngle') };
    const format = unit === 'mm' ? formatMm : formatAngle;
    if (value < min || value > max) return { error: t('errorRange', { min: format(min), max: format(max) }) };
    return { value };
}
