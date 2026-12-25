import type { Part } from './mesh';

/**
 * Wavefront OBJ, text. One unit is one millimetre and Y points up, which is what
 * most programs expect from OBJ: (x, y, z) of the room becomes (x, z, -y).
 */
export function toObj(parts: readonly Part[]): string {
    const lines = ['# RoomTape', '# units: millimetres, Y is up'];
    let offset = 1;
    for (const part of parts) {
        lines.push(`o ${part.name}`);
        for (const [x, y, z] of part.vertices) lines.push(`v ${number(x)} ${number(z)} ${number(-y)}`);
        for (const face of part.faces) lines.push(`f ${face.map((i) => i + offset).join(' ')}`);
        offset += part.vertices.length;
    }
    return `${lines.join('\n')}\n`;
}

/** Tenths of a millimetre, and never "-0". */
function number(value: number): string {
    return String(Math.round(value * 10) / 10 + 0);
}
