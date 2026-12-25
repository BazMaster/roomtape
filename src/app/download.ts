/** File systems do not like some characters, and a hidden or endless name helps nobody. */
export function fileName(roomName: string, extension: string): string {
    const clean = roomName
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
    return `${clean || 'room'}.${extension}`;
}

export function download(name: string, type: string, content: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    // Give the browser time to start reading before the data is released.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
