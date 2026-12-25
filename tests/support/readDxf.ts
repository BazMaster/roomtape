/** A tiny DXF reader written only for the tests. It knows nothing about the exporter. */
export interface DxfEntity {
    type: string;
    layer: string;
    /** All values by group code. */
    values: Map<number, string>;
}

export interface DxfFile {
    header: Map<string, string[]>;
    layers: string[];
    entities: DxfEntity[];
}

export function readDxf(text: string): DxfFile {
    const lines = text.split('\r\n');
    if (lines.pop() !== '') throw new Error('The last line must end with a line break');
    if (lines.length % 2 !== 0) throw new Error('A DXF file is made of pairs of lines');
    const pairs: [number, string][] = [];
    for (let i = 0; i < lines.length; i += 2) {
        const code = Number(lines[i]);
        if (!Number.isInteger(code)) throw new Error(`Bad group code on line ${i + 1}: ${lines[i]}`);
        const value = lines[i + 1]!;
        const numeric = (code >= 10 && code <= 59) || (code >= 60 && code <= 79);
        if (numeric && !Number.isFinite(Number(value))) throw new Error(`Bad number on line ${i + 2}: ${value}`);
        if (code !== 999) pairs.push([code, value]);
    }
    if (pairs.at(-1)!.join() !== '0,EOF') throw new Error('EOF is missing');

    const file: DxfFile = { header: new Map(), layers: [], entities: [] };
    let section: string | null = null;
    let table: string | null = null;
    let variable = '';
    for (let i = 0; i < pairs.length - 1; i += 1) {
        const [code, value] = pairs[i]!;
        if (code === 0 && value === 'SECTION') {
            if (section) throw new Error('A section starts inside another one');
            section = pairs[(i += 1)]![1];
        } else if (code === 0 && value === 'ENDSEC') {
            section = null;
        } else if (section === 'HEADER') {
            if (code === 9) file.header.set((variable = value), []);
            else file.header.get(variable)!.push(value);
        } else if (section === 'TABLES') {
            if (code === 0 && value === 'TABLE') table = pairs[(i += 1)]![1];
            else if (code === 0 && value === 'ENDTAB') table = null;
            else if (code === 0 && value === 'LAYER' && table === 'LAYER') file.layers.push(pairs[(i += 1)]![1]);
        } else if (section === 'ENTITIES') {
            if (code === 0) file.entities.push({ type: value, layer: '', values: new Map() });
            else {
                const entity = file.entities.at(-1)!;
                if (code === 8) entity.layer = value;
                entity.values.set(code, value);
            }
        } else {
            throw new Error(`Pair outside of any section: ${code} ${value}`);
        }
    }
    if (section) throw new Error('A section is not closed');
    return file;
}
