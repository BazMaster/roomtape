/** A tiny OBJ reader written only for the tests. It knows nothing about the exporter. */
export interface ObjModel {
    vertices: [number, number, number][];
    objects: { name: string; faces: number[][] }[];
}

export function readObj(text: string): ObjModel {
    const model: ObjModel = { vertices: [], objects: [] };
    for (const [i, line] of text.split('\n').entries()) {
        const [word, ...rest] = line.trim().split(/\s+/);
        if (!word || word.startsWith('#')) continue;
        if (word === 'v') {
            const numbers = rest.map(Number);
            if (numbers.length !== 3 || numbers.some((n) => !Number.isFinite(n))) throw new Error(`Bad vertex, line ${i + 1}`);
            model.vertices.push(numbers as [number, number, number]);
        } else if (word === 'o') {
            if (rest.length !== 1) throw new Error(`Bad object name, line ${i + 1}`);
            model.objects.push({ name: rest[0]!, faces: [] });
        } else if (word === 'f') {
            const face = rest.map((part) => Number(part) - 1);
            if (face.length < 3 || face.some((k) => !Number.isInteger(k) || k < 0 || k >= model.vertices.length)) {
                throw new Error(`Bad face, line ${i + 1}`);
            }
            model.objects.at(-1)!.faces.push(face);
        } else {
            throw new Error(`Unknown word "${word}", line ${i + 1}`);
        }
    }
    return model;
}
