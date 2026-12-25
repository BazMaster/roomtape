/** Plain plane geometry. x goes right, y goes up, millimetres, angles in radians. */

export interface Point {
    x: number;
    y: number;
}

export const DEGREE = Math.PI / 180;

export function distance(a: Point, b: Point): number {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Brings an angle into -π..π. */
export function wrapAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Inside angle at `at` for a room that is walked clockwise, 0..2π. */
export function insideAngle(previous: Point, at: Point, next: Point): number {
    const toPrevious = Math.atan2(previous.y - at.y, previous.x - at.x);
    const toNext = Math.atan2(next.y - at.y, next.x - at.x);
    const angle = toNext - toPrevious;
    return angle < 0 ? angle + 2 * Math.PI : angle;
}

/** Positive for a clockwise room. */
export function area(points: readonly Point[]): number {
    let sum = 0;
    points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]!;
        sum += b.x * a.y - a.x * b.y;
    });
    return sum / 2;
}

/** Which side of the line a-b the point c is on: above 0 is left, below 0 is right. */
function side(a: Point, b: Point, c: Point): number {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Index pairs of walls that run through each other. */
export function crossingWalls(points: readonly Point[]): [number, number][] {
    const n = points.length;
    const found: [number, number][] = [];
    for (let i = 0; i < n; i += 1) {
        for (let j = i + 2; j < n; j += 1) {
            if (i === 0 && j === n - 1) continue;
            if (segmentsCross(points[i]!, points[i + 1]!, points[j]!, points[(j + 1) % n]!)) found.push([i, j]);
        }
    }
    return found;
}

function insideTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
    // For a clockwise triangle an inner point is on the right of all three sides.
    return side(a, b, p) <= 0 && side(b, c, p) <= 0 && side(c, a, p) <= 0;
}

/**
 * Cuts a clockwise polygon into triangles by "ear clipping": find a corner whose
 * triangle contains no other corner, cut it off, repeat.
 */
export function triangulate(points: readonly Point[]): [number, number, number][] {
    const left = points.map((_, i) => i);
    const triangles: [number, number, number][] = [];
    while (left.length > 3) {
        const n = left.length;
        const ear = left.findIndex((at, i) => {
            const previous = left[(i + n - 1) % n]!;
            const next = left[(i + 1) % n]!;
            const [a, b, c] = [points[previous]!, points[at]!, points[next]!];
            if (side(a, b, c) >= 0) return false;
            return left.every((k) => k === previous || k === at || k === next || !insideTriangle(points[k]!, a, b, c));
        });
        // A straight corner has no ear of its own. If nothing else is left, drop the first corner.
        const cut = ear === -1 ? 0 : ear;
        if (ear !== -1) triangles.push([left[(cut + n - 1) % n]!, left[cut]!, left[(cut + 1) % n]!]);
        left.splice(cut, 1);
    }
    triangles.push([left[0]!, left[1]!, left[2]!]);
    return triangles;
}

/** Centre of the outline by area. Falls back to the mean corner for a flat outline. */
export function centre(points: readonly Point[]): Point {
    const total = area(points);
    if (Math.abs(total) < 1) {
        const sum = points.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y }), { x: 0, y: 0 });
        return { x: sum.x / points.length, y: sum.y / points.length };
    }
    let x = 0;
    let y = 0;
    points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]!;
        const cross = b.x * a.y - a.x * b.y;
        x += (a.x + b.x) * cross;
        y += (a.y + b.y) * cross;
    });
    return { x: x / (6 * total), y: y / (6 * total) };
}
