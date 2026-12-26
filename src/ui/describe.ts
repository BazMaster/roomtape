import type { Analysis, Finding, NumberState, NumberStatus, Unmeasured } from '../core/analysis';
import { wallLetter, type ObjectKind, type Room } from '../core/model';
import type { NumberPlace } from '../core/numbers';
import type { NumberKey } from '../core/outline';
import type { Selection } from '../app/editor';
import { formatAngle, formatDifference, formatMm, language, t, type MessageKey } from '../app/i18n';

/** Turns results of the core into words. The core itself knows no language. */

export function wallName(room: Room, id: string): string {
    return t('wallN', { name: wallLetter(room.walls.findIndex((wall) => wall.id === id)) });
}

export function cornerNumber(room: Room, id: string): number {
    return room.walls.findIndex((wall) => wall.id === id) + 1;
}

export function cornerName(room: Room, id: string): string {
    return t('cornerN', { n: cornerNumber(room, id) });
}

export function diagonalName(room: Room, id: string): string {
    const diagonal = room.diagonals.find((item) => item.id === id)!;
    return t('diagonalN', { a: cornerNumber(room, diagonal.from), b: cornerNumber(room, diagonal.to) });
}

export function kindName(kind: ObjectKind): string {
    return t(`kind_${kind}`);
}

/** The own name of the thing, or its kind: "Socket 2" when there are several of a kind on the wall. */
export function objectName(room: Room, wallId: string, objectId: string): string {
    const objects = room.walls.find((wall) => wall.id === wallId)!.objects;
    const object = objects.find((item) => item.id === objectId)!;
    if (object.name !== null) return object.name;
    const same = objects.filter((item) => item.kind === object.kind && item.name === null);
    return same.length === 1 ? kindName(object.kind) : `${kindName(object.kind)} ${same.indexOf(object) + 1}`;
}

/** For a drawing, where a long name would run over everything else. */
export function shortName(name: string): string {
    return name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name;
}

function splitKey(key: NumberKey): [kind: 'length' | 'angle' | 'diagonal', id: string] {
    const at = key.indexOf(':');
    return [key.slice(0, at) as 'length' | 'angle' | 'diagonal', key.slice(at + 1)];
}

export function numberName(room: Room, key: NumberKey): string {
    const [kind, id] = splitKey(key);
    if (kind === 'length') return wallName(room, id);
    return kind === 'angle' ? cornerName(room, id) : diagonalName(room, id);
}

export function selectionOf(key: NumberKey): Selection {
    const [kind, id] = splitKey(key);
    if (kind === 'diagonal') return { what: 'diagonal', diagonal: id };
    return { what: kind === 'length' ? 'wall' : 'corner', wall: id };
}

export function placeName(room: Room, place: NumberPlace): string {
    switch (place.what) {
        case 'ceiling':
            return t('ceiling');
        case 'length':
            return wallName(room, place.wall);
        case 'angle':
            return cornerName(room, place.wall);
        case 'diagonal':
            return t('diagonalN', { a: cornerNumber(room, place.from), b: cornerNumber(room, place.to) });
        case 'object': {
            const field = t(`field_${place.field}` satisfies MessageKey).toLocaleLowerCase(language.value);
            return `${objectName(room, place.wall, place.object)}: ${field}`;
        }
    }
}

export function withUnit(key: NumberKey, value: number): string {
    return key.startsWith('angle:') ? `${formatAngle(value)}°` : `${formatMm(value)} ${t('mm')}`;
}

export function differenceText(state: NumberState): string {
    if (state.difference === null) return '';
    return state.key.startsWith('angle:')
        ? `${formatDifference(state.difference, formatAngle)}°`
        : `${formatDifference(state.difference, formatMm)} ${t('mm')}`;
}

export function statusName(status: NumberStatus): string {
    return t(`status_${status}`);
}

function joined(items: string[]): string {
    return new Intl.ListFormat(language.value, { type: 'conjunction' }).format(items);
}

export interface FindingText {
    level: 'wrong' | 'warning' | 'note';
    title: string;
    text: string;
    /** Things to look at, each can be selected. */
    links: { label: string; selection: Selection }[];
}

export function findingText(room: Room, analysis: Analysis, finding: Finding): FindingText {
    const mm = (value: number): string => `${formatMm(value)} ${t('mm')}`;
    const wallLink = (id: string): FindingText['links'][number] => ({
        label: wallName(room, id),
        selection: { what: 'wall', wall: id },
    });
    switch (finding.code) {
        case 'contradiction': {
            const links = finding.candidates.map(({ key, expected }) => ({
                label: `${numberName(room, key)}: ${withUnit(key, analysis.numbers.get(key)!.typed)} → ${withUnit(key, expected)}`,
                selection: selectionOf(key),
            }));
            if (finding.suspect) {
                const [only] = finding.candidates;
                return {
                    level: 'wrong',
                    title: t('suspectTitle', { name: numberName(room, finding.suspect) }),
                    text: t('suspectText', {
                        typed: withUnit(finding.suspect, analysis.numbers.get(finding.suspect)!.typed),
                        expected: withUnit(finding.suspect, only!.expected),
                    }),
                    links: [{ label: numberName(room, finding.suspect), selection: selectionOf(finding.suspect) }],
                };
            }
            if (finding.oneIsEnough) {
                return { level: 'wrong', title: t('contradictionTitle'), text: t('contradictionText'), links };
            }
            return {
                level: 'wrong',
                title: t('contradictionTitle'),
                text: t('contradictionManyText'),
                links,
            };
        }
        case 'closure-open':
            return {
                level: 'warning',
                title: t('closureOpenTitle', { gap: mm(finding.closure.gap) }),
                text: finding.closure.along.length > 0 ? t('closureOpenAlong') : t('closureOpenText'),
                links: finding.closure.along.map(wallLink),
            };
        case 'closure-impossible':
            return {
                level: 'wrong',
                title: t('closureImpossibleTitle'),
                text: t('closureImpossibleText', {
                    name: wallName(room, finding.wall),
                    by: mm(finding.tooLongBy),
                }),
                links: [wallLink(finding.wall)],
            };
        case 'corners-not-as-assumed':
            return {
                level: 'note',
                title: t('cornersTitle'),
                text: t('cornersText'),
                links: finding.corners.map((id) => ({
                    label: `${cornerName(room, id)}: ${formatAngle(analysis.numbers.get(`angle:${id}`)!.drawn)}°`,
                    selection: { what: 'corner', wall: id },
                })),
            };
        case 'repeat-differs':
            return {
                level: 'warning',
                title: t('repeatTitle', { name: wallName(room, finding.wall) }),
                text: t('repeatText', {
                    height: mm(finding.atHeight),
                    difference: `${formatDifference(finding.difference, formatMm)} ${t('mm')}`,
                }),
                links: [wallLink(finding.wall)],
            };
        case 'walls-cross':
            return {
                level: 'wrong',
                title: t('crossTitle'),
                text: t('crossText', { names: joined(finding.walls.map((id) => wallName(room, id))) }),
                links: finding.walls.map(wallLink),
            };
        case 'no-outline':
            return { level: 'wrong', title: t('noOutlineTitle'), text: t('noOutlineText'), links: [] };
        case 'object': {
            const name = objectName(room, finding.wall, finding.object);
            const link = (object: string): FindingText['links'][number] => ({
                label: objectName(room, finding.wall, object),
                selection: { what: 'object', wall: finding.wall, object },
            });
            if (finding.problem === 'overlap') {
                const other = objectName(room, finding.wall, finding.other);
                return {
                    level: 'warning',
                    title: t('overlapTitle', { a: name, b: other }),
                    text: wallName(room, finding.wall),
                    links: [link(finding.object), link(finding.other)],
                };
            }
            return {
                level: 'warning',
                title: t('outsideTitle', { name }),
                text: t('outsideText', {
                    wall: wallName(room, finding.wall),
                    edge: t(`edge_${finding.edge}`),
                    by: mm(finding.by),
                }),
                links: [link(finding.object)],
            };
        }
    }
}

export function unmeasuredText(room: Room, item: Unmeasured): { label: string; selection: Selection | null } {
    switch (item.what) {
        case 'ceiling':
            return { label: t('ceiling'), selection: null };
        case 'length':
            return { label: t('missingLength', { wall: wallName(room, item.wall) }), selection: { what: 'wall', wall: item.wall } };
        case 'angle':
            return { label: t('missingAngle', { corner: cornerName(room, item.wall) }), selection: { what: 'corner', wall: item.wall } };
        case 'object':
            return {
                label: `${wallName(room, item.wall)}, ${objectName(room, item.wall, item.object)}: ${item.fields
                    .map((field) => t(`field_${field}` satisfies MessageKey).toLocaleLowerCase(language.value))
                    .join(', ')}`,
                selection: { what: 'object', wall: item.wall, object: item.object },
            };
    }
}
