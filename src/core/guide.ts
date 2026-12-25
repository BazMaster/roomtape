import type { Analysis, Finding } from './analysis';
import { canAddDiagonal } from './edit';
import { distance, segmentsCross, type Point } from './geometry';
import type { Room } from './model';
import type { NumberPlace } from './numbers';
import { rulesOf } from './outline';
import { Support } from './solver';

/**
 * The one thing to do next, for a person who does not want to think about the method:
 * all walls, the ceiling, a diagonal instead of angles (a tape cannot measure angles),
 * one more diagonal as a check, then the things on walls.
 */
export type NextStep =
    | { do: 'look'; finding: Finding }
    | { do: 'measure'; place: NumberPlace }
    | { do: 'done' };

/** Text that names a place, so that skipped places can be remembered. */
export function placeId(place: NumberPlace): string {
    return Object.values(place).join(':');
}

/** Even-odd rule: a ray to the right crosses the outline an odd number of times. */
function isInside(p: Point, corners: readonly Point[]): boolean {
    let inside = false;
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % corners.length]!;
        if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
    });
    return inside;
}

/** A tape can only be stretched where no wall is in the way. */
function canBeMeasured(corners: readonly Point[], a: number, b: number): boolean {
    const [from, to] = [corners[a]!, corners[b]!];
    if (!isInside({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, corners)) return false;
    return corners.every((point, i) => !segmentsCross(from, to, point, corners[(i + 1) % corners.length]!));
}

function nextDiagonal(room: Room, analysis: Analysis, skipped: ReadonlySet<string>): NumberPlace | null {
    const { corners } = analysis.outline;
    const support = new Support(
        rulesOf(room).filter((named) => named.measured).map((named) => named.rule),
        corners,
    );
    const shapeOpen = room.walls.some((wall) => analysis.numbers.get(`angle:${wall.id}`)!.status === 'assumed');
    const checked = [...analysis.numbers.values()].some((state) => state.status === 'measured' && state.difference !== null);
    if (!shapeOpen && checked) return null;
    for (let a = 0; a < corners.length; a += 1) {
        for (let b = a + 2; b < corners.length; b += 1) {
            const pair = { what: 'diagonal', from: room.walls[a]!.id, to: room.walls[b]!.id } as const;
            if (skipped.has(placeId(pair)) || !canAddDiagonal(room, pair.from, pair.to)) continue;
            // While the shape is open, a diagonal that is already decided would not help to find it.
            const target = distance(corners[a]!, corners[b]!);
            if (shapeOpen && support.decides({ kind: 'distance', from: a, to: b, target, weight: 1 })) continue;
            if (canBeMeasured(corners, a, b)) return pair;
        }
    }
    return null;
}

export function nextStep(room: Room, analysis: Analysis, skipped: ReadonlySet<string> = new Set()): NextStep {
    const problems = analysis.findings.filter(({ code }) => code !== 'corners-not-as-assumed');
    // An open gap is not a mistake yet: a diagonal will tell, and it is asked for below.
    const urgent = problems.find(({ code }) => code !== 'object' && code !== 'closure-open');
    if (urgent) return { do: 'look', finding: urgent };

    const open = (place: NumberPlace): boolean => !skipped.has(placeId(place));
    const lengths = analysis.unmeasured.flatMap((item): NumberPlace[] => (item.what === 'length' ? [item] : []));
    const ceiling: NumberPlace[] = room.ceiling.measured ? [] : [{ what: 'ceiling' }];
    const place = [...lengths, ...ceiling].find(open);
    if (place) return { do: 'measure', place };

    const diagonal = nextDiagonal(room, analysis, skipped);
    if (diagonal) return { do: 'measure', place: diagonal };

    const things = analysis.unmeasured
        .flatMap((item): NumberPlace[] =>
            item.what === 'object'
                ? item.fields.map((field) => ({ what: 'object', wall: item.wall, object: item.object, field }))
                : [],
        )
        .find(open);
    if (things) return { do: 'measure', place: things };
    return problems[0] ? { do: 'look', finding: problems[0] } : { do: 'done' };
}
