import { crossingWalls, DEGREE, distance } from './geometry';
import { LIMITS, type ObjectKind, type Room } from './model';
import { checkObjects, type ObjectProblem } from './objects';
import { drawOutline, readingError, rulesOf, walk, type NamedRule, type NumberKey, type Outline } from './outline';
import { residual, Support, valueOf } from './solver';

/**
 * measured: somebody typed it from a tape or laser.
 * derived:  nobody measured it, but the measured numbers leave no freedom for it.
 * assumed:  still a guess.
 */
export type NumberStatus = 'measured' | 'derived' | 'assumed';

/** Lengths are millimetres, angles tenths of a degree. */
export interface NumberState {
    key: NumberKey;
    status: NumberStatus;
    typed: number;
    drawn: number;
    /** What the other measured numbers say. Null when they say nothing about it. */
    expected: number | null;
    /** Typed minus expected. */
    difference: number | null;
    withinTolerance: boolean;
}

export type Closure =
    | { state: 'waiting'; missing: string[] }
    | { state: 'closes'; gap: number }
    /** `along`: walls that run in the direction of the gap. */
    | { state: 'open'; gap: number; along: string[]; corners: 'measured' | 'assumed' | 'derived' }
    | { state: 'impossible'; wall: string; tooLongBy: number };

export type Finding =
    | {
          code: 'contradiction';
          /** Named only when leaving out this number, and no other, makes the rest agree. */
          suspect: NumberKey | null;
          /** The numbers that could be the mistake, most likely first, with the value the others give. Never empty. */
          candidates: { key: NumberKey; expected: number }[];
          /** False when no single number explains everything: several mistakes, or rough readings. */
          oneIsEnough: boolean;
          disagreeing: NumberKey[];
      }
    | { code: 'closure-open'; closure: Extract<Closure, { state: 'open' }> }
    | { code: 'closure-impossible'; wall: string; tooLongBy: number }
    | { code: 'corners-not-as-assumed'; corners: string[] }
    | { code: 'repeat-differs'; wall: string; repeat: string; atHeight: number; difference: number }
    | { code: 'walls-cross'; walls: [string, string] }
    | { code: 'no-outline' }
    | ({ code: 'object' } & ObjectProblem);

export type ObjectField = 'offset' | 'bottom' | 'width' | 'height' | 'depth';

export type Unmeasured =
    | { what: 'ceiling' }
    | { what: 'length'; wall: string }
    | { what: 'angle'; wall: string }
    | { what: 'object'; wall: string; object: string; kind: ObjectKind; fields: ObjectField[] };

export interface Analysis {
    /** Drawn without the suspect, if there is one: a number that is known to be wrong must not bend the room. */
    outline: Outline;
    numbers: Map<NumberKey, NumberState>;
    closure: Closure;
    findings: Finding[];
    unmeasured: Unmeasured[];
    /** Known means measured or derived. */
    progress: { known: number; total: number };
}

/** Below this the other numbers know the value too roughly to show a difference to them. */
const MIN_CHECK = 0.1;
/** Below this nothing checks the number at all, and dividing by the check would only blow up rounding. */
const NO_CHECK = 0.02;

/**
 * How many tolerances a number may stand out before we speak of a contradiction.
 * A room has many numbers, and one of them is always the most unlucky, so the limit
 * for "somebody made a mistake" must be higher than the tolerance of one reading.
 */
const LIMIT = 1.2;
/** By how many tolerances one explanation must be better than the next before we believe only it. */
const CLEAR_LEAD = 1;

interface Judgement {
    named: NamedRule;
    /** Typed minus what the other measured numbers say; null when they say too little. */
    difference: number | null;
    /** True when ordinary reading errors do not explain the difference. */
    disagrees: boolean;
}

function toUnits(named: NamedRule, value: number): number {
    return named.rule.kind === 'angle' ? (value / DEGREE) * 10 : value;
}

/** Compares every measured number with all the others. */
function judge(room: Room, outline: Outline, without?: NumberKey): Judgement[] {
    const measured = rulesOf(room, without).filter((named) => named.measured);
    const support = new Support(
        measured.map((named) => named.rule),
        outline.corners,
    );
    const error = readingError(room);
    return measured.map((named) => {
        const left = toUnits(named, residual(named.rule, outline.corners));
        const tolerance = named.rule.kind === 'angle' ? error.tenths : error.mm;
        const check = support.checkOf(named.rule);
        // The best fit spreads one mistake over several numbers. Dividing by the check brings
        // back the full distance to what the other numbers say. But that distance contains the
        // reading errors of all of them, and the weaker the check, the more they grow. Dividing
        // by the square root instead gives a value whose ordinary size is the same everywhere.
        const standsOut = check >= NO_CHECK ? left / Math.sqrt(check) : left;
        const disagrees = Math.abs(standsOut) > LIMIT * tolerance;
        // Nothing checks a diagonal that is longer than both walls together, but it cannot be drawn either.
        const difference = check >= MIN_CHECK ? left / check : disagrees ? left : null;
        return { named, difference, disagrees };
    });
}

/** A second reading that agrees with the first one clears the wall of suspicion. */
function readTwice(room: Room, key: NumberKey): boolean {
    const wall = room.walls.find(({ id }) => key === `length:${id}`);
    return wall?.repeats.some((repeat) => Math.abs(repeat.mm - wall.length.mm) <= room.tolerance.mm) ?? false;
}

type Contradiction = Extract<Finding, { code: 'contradiction' }>;

function explainContradiction(room: Room, judgements: Judgement[]): Contradiction | null {
    const disagreeing = judgements.filter((judgement) => judgement.disagrees).map(({ named }) => named.key);
    if (disagreeing.length === 0) return null;
    // Leave out one number at a time and see how much disagreement is left. Leaving out the
    // mistake helps most, and reading errors blur this only a little.
    const trials = judgements
        .map(({ named }) => ({ named, rest: drawOutline(room, named.key) }))
        .sort((a, b) => a.rest.tension - b.rest.tension);
    const best = trials[0]!;
    const blur = (CLEAR_LEAD * readingError(room).mm) ** 2;
    const similar = trials.filter(({ rest }) => rest.tension <= best.rest.tension + blur);
    const unclear = similar.filter(({ named }) => !readTwice(room, named.key));
    // If every candidate was read twice, one of them is still wrong: show them all.
    const chosen = unclear.length > 0 ? unclear : similar;
    const restAgrees = chosen.some(
        ({ named, rest }) => rest.settled && !judge(room, rest, named.key).some((judgement) => judgement.disagrees),
    );
    return {
        code: 'contradiction',
        suspect: unclear.length === 1 && restAgrees ? unclear[0]!.named.key : null,
        candidates: chosen.map(({ named, rest }) => ({
            key: named.key,
            expected: toUnits(named, valueOf(named.rule, rest.corners)),
        })),
        oneIsEnough: restAgrees,
        disagreeing,
    };
}

function checkClosure(room: Room, support: Support): Closure {
    const missing = room.walls.filter((wall) => !wall.length.measured).map((wall) => wall.id);
    if (missing.length > 0) return { state: 'waiting', missing };

    const total = room.walls.reduce((sum, wall) => sum + wall.length.mm, 0);
    const tooLong = room.walls.find((wall) => 2 * wall.length.mm - total > room.tolerance.mm);
    if (tooLong) return { state: 'impossible', wall: tooLong.id, tooLongBy: 2 * tooLong.length.mm - total };

    const path = walk(room);
    const end = path.at(-1)!;
    const gap = distance(path[0]!, end);
    // The gap collects the errors of all walls. Errors of both signs partly cancel out, so
    // it grows with the square root, and about half of the walls run in each direction.
    const allowed = LIMIT * readingError(room).mm * Math.sqrt(room.walls.length / 2);
    if (gap <= allowed) return { state: 'closes', gap };

    const along = room.walls
        .filter((_, i) => {
            const [a, b] = [path[i]!, path[i + 1]!];
            const cosine = ((b.x - a.x) * end.x + (b.y - a.y) * end.y) / (distance(a, b) * gap);
            return Math.abs(cosine) > Math.cos(20 * DEGREE);
        })
        .map((wall) => wall.id);
    const guessed = rulesOf(room).filter(({ rule, measured }) => rule.kind === 'angle' && !measured);
    const corners =
        guessed.length === 0 ? 'measured' : guessed.every(({ rule }) => support.decides(rule)) ? 'derived' : 'assumed';
    return { state: 'open', gap, along, corners };
}

function listUnmeasured(room: Room, numbers: Map<NumberKey, NumberState>): Unmeasured[] {
    const list: Unmeasured[] = [];
    if (!room.ceiling.measured) list.push({ what: 'ceiling' });
    for (const wall of room.walls) {
        if (numbers.get(`length:${wall.id}`)!.status === 'assumed') list.push({ what: 'length', wall: wall.id });
    }
    for (const wall of room.walls) {
        if (numbers.get(`angle:${wall.id}`)!.status === 'assumed') list.push({ what: 'angle', wall: wall.id });
    }
    for (const wall of room.walls) {
        for (const object of wall.objects) {
            const fields = (['offset', 'bottom', 'width', 'height', 'depth'] as const).filter(
                (field) => object[field] !== null && !object[field].measured,
            );
            if (fields.length > 0) {
                list.push({ what: 'object', wall: wall.id, object: object.id, kind: object.kind, fields });
            }
        }
    }
    return list;
}

function countProgress(room: Room, unmeasured: Unmeasured[]): Analysis['progress'] {
    const fields = room.walls
        .flatMap((wall) => wall.objects)
        .reduce((sum, object) => sum + (object.depth === null ? 4 : 5), 0);
    const total = 1 + 2 * room.walls.length + fields;
    const open = unmeasured.reduce((sum, item) => sum + (item.what === 'object' ? item.fields.length : 1), 0);
    return { known: total - open, total };
}

export function analyse(room: Room): Analysis {
    let outline = drawOutline(room);
    let judgements = judge(room, outline);
    const contradiction = explainContradiction(room, judgements);
    const suspect = contradiction?.suspect ? contradiction.candidates[0]! : null;
    if (suspect) {
        outline = drawOutline(room, suspect.key);
        judgements = judge(room, outline, suspect.key);
    }
    const support = new Support(
        rulesOf(room, suspect?.key)
            .filter((named) => named.measured)
            .map((named) => named.rule),
        outline.corners,
    );
    const byKey = new Map(judgements.map((judgement) => [judgement.named.key, judgement]));

    const numbers = new Map<NumberKey, NumberState>();
    for (const named of rulesOf(room)) {
        const typed = toUnits(named, named.rule.target);
        const judgement = byKey.get(named.key);
        const isSuspect = named.key === suspect?.key;
        const difference = isSuspect ? typed - suspect!.expected : (judgement?.difference ?? null);
        numbers.set(named.key, {
            key: named.key,
            status: named.measured ? 'measured' : support.decides(named.rule) ? 'derived' : 'assumed',
            typed: Math.round(typed),
            drawn: toUnits(named, valueOf(named.rule, outline.corners)),
            expected: difference === null ? null : typed - difference,
            difference,
            withinTolerance: !isSuspect && !judgement?.disagrees,
        });
    }

    const closure = checkClosure(room, support);
    const findings: Finding[] = [];
    if (!outline.settled && !contradiction) findings.push({ code: 'no-outline' });
    if (contradiction) findings.push(contradiction);
    if (closure.state === 'impossible') {
        findings.push({ code: 'closure-impossible', wall: closure.wall, tooLongBy: closure.tooLongBy });
    }
    if (closure.state === 'open' && closure.corners === 'assumed' && !contradiction) {
        findings.push({ code: 'closure-open', closure });
    }
    const bent = room.walls.filter((wall) => {
        const state = numbers.get(`angle:${wall.id}`)!;
        if (state.status !== 'derived') return false;
        // Between short walls a few millimetres already turn the corner. That proves nothing.
        const { rule } = rulesOf(room).find(({ key }) => key === state.key)!;
        const blur = ((LIMIT * readingError(room).mm * Math.sqrt(support.looseness(rule))) / DEGREE) * 10;
        return Math.abs(state.drawn - state.typed) > Math.max(room.tolerance.tenths, blur);
    });
    if (bent.length > 0 && !contradiction) {
        findings.push({ code: 'corners-not-as-assumed', corners: bent.map((wall) => wall.id) });
    }
    for (const [a, b] of crossingWalls(outline.corners)) {
        findings.push({ code: 'walls-cross', walls: [room.walls[a]!.id, room.walls[b]!.id] });
    }
    for (const wall of room.walls) {
        for (const repeat of wall.repeats) {
            const difference = repeat.mm - wall.length.mm;
            if (wall.length.measured && Math.abs(difference) > room.tolerance.mm) {
                findings.push({
                    code: 'repeat-differs',
                    wall: wall.id,
                    repeat: repeat.id,
                    atHeight: repeat.atHeight,
                    difference,
                });
            }
        }
    }
    for (const problem of checkObjects(room, outline)) findings.push({ code: 'object', ...problem });

    const unmeasured = listUnmeasured(room, numbers);
    return { outline, numbers, closure, findings, unmeasured, progress: countProgress(room, unmeasured) };
}

/** The value to show: what was typed when measured, otherwise what the drawing says. */
export function shownValue(state: NumberState): number {
    if (state.status === 'measured') return state.typed;
    return Math.min(Math.max(Math.round(state.drawn), LIMITS.lengthMin), LIMITS.lengthMax);
}
