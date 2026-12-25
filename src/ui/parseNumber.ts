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
