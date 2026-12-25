import { distance, insideAngle, wrapAngle, type Point } from './geometry';

/**
 * Finds the room outline that agrees best with a list of numbers.
 *
 * Think of springs. Every number is a spring that wants its wall, diagonal or
 * corner to have the typed size. A measured number is a very stiff spring, an
 * assumed one is very soft. The outline is where the springs come to rest:
 * assumptions give way, measured numbers do not, and when two measured numbers
 * disagree the tension that is left shows it.
 *
 * In mathematical terms: weighted least squares, solved by Gauss-Newton steps
 * with Levenberg damping.
 */

export interface DistanceRule {
    kind: 'distance';
    from: number;
    to: number;
    /** Millimetres. */
    target: number;
    weight: number;
}

export interface AngleRule {
    kind: 'angle';
    at: number;
    /** Radians. */
    target: number;
    weight: number;
}

export type Rule = DistanceRule | AngleRule;

/** One line of the equation system: how the value changes when an unknown moves by 1. */
type Row = { unknown: number; slope: number }[];

/** Corner 0 stays at the origin and corner 1 on the x axis, so the room cannot slide or turn. */
function unknownX(corner: number): number {
    return corner === 0 ? -1 : corner === 1 ? 0 : 2 * corner - 3;
}

function unknownY(corner: number): number {
    return corner <= 1 ? -1 : 2 * corner - 2;
}

function unknownCount(corners: number): number {
    return 2 * corners - 3;
}

export function valueOf(rule: Rule, points: readonly Point[]): number {
    if (rule.kind === 'distance') return distance(points[rule.from]!, points[rule.to]!);
    const n = points.length;
    return insideAngle(points[(rule.at + n - 1) % n]!, points[rule.at]!, points[(rule.at + 1) % n]!);
}

/** Typed minus drawn, in millimetres or radians. */
export function residual(rule: Rule, points: readonly Point[]): number {
    const difference = rule.target - valueOf(rule, points);
    return rule.kind === 'angle' ? wrapAngle(difference) : difference;
}

function slopes(rule: Rule, points: readonly Point[]): Row {
    const row: Row = [];
    const add = (corner: number, dx: number, dy: number): void => {
        if (unknownX(corner) >= 0) row.push({ unknown: unknownX(corner), slope: dx });
        if (unknownY(corner) >= 0) row.push({ unknown: unknownY(corner), slope: dy });
    };
    if (rule.kind === 'distance') {
        const a = points[rule.from]!;
        const b = points[rule.to]!;
        const length = Math.max(distance(a, b), 1e-6);
        const ux = (b.x - a.x) / length;
        const uy = (b.y - a.y) / length;
        add(rule.from, -ux, -uy);
        add(rule.to, ux, uy);
        return row;
    }
    // The direction to a point q seen from p turns by (-dy, dx) / distance² when q moves.
    const n = points.length;
    const previous = (rule.at + n - 1) % n;
    const next = (rule.at + 1) % n;
    const p = points[rule.at]!;
    const turn = (q: Point): Point => {
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const squared = Math.max(dx * dx + dy * dy, 1e-6);
        return { x: -dy / squared, y: dx / squared };
    };
    const toNext = turn(points[next]!);
    const toPrevious = turn(points[previous]!);
    add(next, toNext.x, toNext.y);
    add(previous, -toPrevious.x, -toPrevious.y);
    add(rule.at, toPrevious.x - toNext.x, toPrevious.y - toNext.y);
    return row;
}

/** Splits a symmetric matrix into L·Lᵀ. Returns null when the matrix is not positive. */
function cholesky(matrix: readonly Float64Array[]): Float64Array[] | null {
    const n = matrix.length;
    const lower = matrix.map(() => new Float64Array(n));
    for (let i = 0; i < n; i += 1) {
        for (let j = 0; j <= i; j += 1) {
            let sum = matrix[i]![j]!;
            for (let k = 0; k < j; k += 1) sum -= lower[i]![k]! * lower[j]![k]!;
            if (i === j) {
                if (!(sum > 0)) return null;
                lower[i]![i] = Math.sqrt(sum);
            } else {
                lower[i]![j] = sum / lower[j]![j]!;
            }
        }
    }
    return lower;
}

function solveLower(lower: readonly Float64Array[], right: Float64Array): Float64Array {
    const out = Float64Array.from(right);
    for (let i = 0; i < out.length; i += 1) {
        for (let k = 0; k < i; k += 1) out[i]! -= lower[i]![k]! * out[k]!;
        out[i]! /= lower[i]![i]!;
    }
    return out;
}

function solveUpper(lower: readonly Float64Array[], right: Float64Array): Float64Array {
    const out = Float64Array.from(right);
    for (let i = out.length - 1; i >= 0; i -= 1) {
        for (let k = i + 1; k < out.length; k += 1) out[i]! -= lower[k]![i]! * out[k]!;
        out[i]! /= lower[i]![i]!;
    }
    return out;
}

function normalMatrix(rules: readonly Rule[], rows: readonly Row[], size: number): Float64Array[] {
    const matrix = Array.from({ length: size }, () => new Float64Array(size));
    rules.forEach((rule, r) => {
        for (const a of rows[r]!) {
            for (const b of rows[r]!) matrix[a.unknown]![b.unknown]! += rule.weight ** 2 * a.slope * b.slope;
        }
    });
    return matrix;
}

function tension(rules: readonly Rule[], points: readonly Point[]): number {
    return rules.reduce((sum, rule) => sum + (rule.weight * residual(rule, points)) ** 2, 0);
}

function move(points: readonly Point[], step: Float64Array): Point[] {
    return points.map((p, i) => ({
        x: p.x + (unknownX(i) >= 0 ? step[unknownX(i)]! : 0),
        y: p.y + (unknownY(i) >= 0 ? step[unknownY(i)]! : 0),
    }));
}

const MAX_STEPS = 40;
const MIN_DAMPING = 1e-12;

export interface Solution {
    points: Point[];
    /** What is left in the springs: the sum of (weight · residual)². */
    tension: number;
    settled: boolean;
}

export function settle(rules: readonly Rule[], start: readonly Point[]): Solution {
    const size = unknownCount(start.length);
    let points = [...start];
    let current = tension(rules, points);
    let damping = MIN_DAMPING;
    for (let step = 0; step < MAX_STEPS; step += 1) {
        const rows = rules.map((rule) => slopes(rule, points));
        const matrix = normalMatrix(rules, rows, size);
        const right = new Float64Array(size);
        rules.forEach((rule, r) => {
            const pull = rule.weight ** 2 * residual(rule, points);
            for (const { unknown, slope } of rows[r]!) right[unknown]! += slope * pull;
        });
        // More damping means a shorter and safer step. Keep adding it until the step helps.
        let improved = false;
        let moved = 0;
        let gained = 0;
        while (damping < 1e6) {
            const damped = matrix.map((line, i) => {
                const copy = Float64Array.from(line);
                copy[i]! += damping * copy[i]! + 1e-16;
                return copy;
            });
            const lower = cholesky(damped);
            if (lower) {
                const change = solveUpper(lower, solveLower(lower, right));
                const candidate = move(points, change);
                const next = tension(rules, candidate);
                if (next <= current) {
                    moved = Math.max(...change.map(Math.abs));
                    gained = current - next;
                    points = candidate;
                    current = next;
                    damping = Math.max(damping / 10, MIN_DAMPING);
                    improved = true;
                    break;
                }
            }
            damping *= 100;
        }
        if (!improved) return { points, tension: current, settled: true };
        // At rest: the springs hardly relax any more, or the corners hardly move. With strong
        // damping a small step only means "careful", not "arrived".
        if (gained <= 1e-9 * current) return { points, tension: current, settled: true };
        if (moved < 1e-3 && damping <= 10 * MIN_DAMPING) {
            return { points, tension: current, settled: true };
        }
    }
    return { points, tension: current, settled: false };
}

/**
 * Answers "do these numbers really decide that value?" for a settled outline.
 * Only the given rules count, so pass the measured ones and leave the guesses out.
 */
export class Support {
    private readonly lower: Float64Array[];

    constructor(
        rules: readonly Rule[],
        private readonly points: readonly Point[],
    ) {
        const rows = rules.map((rule) => slopes(rule, points));
        const matrix = normalMatrix(rules, rows, unknownCount(points.length));
        // A trace of support everywhere keeps the matrix solvable when something is still free.
        matrix.forEach((line, i) => (line[i]! += 1e-6));
        this.lower = cholesky(matrix)!;
    }

    /**
     * How loosely the value is held: about 1 when decided by one reading, huge when free.
     * Its square root says how reading errors grow: errors of 1 mm become errors of about this size.
     */
    looseness(rule: Rule): number {
        const right = new Float64Array(unknownCount(this.points.length));
        for (const { unknown, slope } of slopes(rule, this.points)) right[unknown]! += slope;
        return solveLower(this.lower, right).reduce((sum, value) => sum + value * value, 0);
    }

    /** True when the measured numbers leave no freedom for this value. */
    decides(rule: Rule): boolean {
        // Angles are in radians, so compare them as sideways movement at one metre.
        const scale = rule.kind === 'angle' ? 1000 ** 2 : 1;
        return this.looseness(rule) * scale < 1e4;
    }

    /**
     * How much the other numbers check this one, from 0 to 1. At 0 the drawing
     * simply follows the number, so a mistake in it cannot be noticed.
     */
    checkOf(rule: Rule): number {
        return 1 - rule.weight ** 2 * this.looseness(rule);
    }
}
