/** Works on plain http too, where crypto.randomUUID does not exist. */
export function newId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
