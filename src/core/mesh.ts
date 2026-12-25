import { triangulate, type Point } from './geometry';
import type { ObjectKind, Room } from './model';
import { isOpening, placeObject, type Rectangle } from './objects';
import type { Outline } from './outline';

/** A point in the room: x and y as on the plan, z is the height above the floor. */
export type Vertex = [x: number, y: number, z: number];

/** A named piece of the room. Faces go counter-clockwise when seen from inside the room. */
export interface Part {
    name: string;
    kind: 'floor' | 'wall' | ObjectKind;
    /** The wall the part belongs to. */
    wall: string | null;
    object: string | null;
    vertices: Vertex[];
    faces: number[][];
}

type OnWall = (along: number, height: number, intoRoom: number) => Vertex;

/** Cuts the wall along the edges of its holes and keeps every piece that is not inside a hole. */
export function wallPieces(length: number, height: number, holes: readonly Rectangle[]): Rectangle[] {
    const cuts = (values: number[], max: number): number[] =>
        [...new Set([0, max, ...values.filter((v) => v > 0 && v < max)])].sort((a, b) => a - b);
    const columns = cuts(holes.flatMap((hole) => [hole.left, hole.right]), length);
    const rows = cuts(holes.flatMap((hole) => [hole.bottom, hole.top]), height);
    const pieces: Rectangle[] = [];
    for (let c = 0; c + 1 < columns.length; c += 1) {
        for (let r = 0; r + 1 < rows.length; r += 1) {
            const piece = { left: columns[c]!, right: columns[c + 1]!, bottom: rows[r]!, top: rows[r + 1]! };
            const x = (piece.left + piece.right) / 2;
            const z = (piece.bottom + piece.top) / 2;
            const inHole = holes.some((h) => x > h.left && x < h.right && z > h.bottom && z < h.top);
            if (!inHole) pieces.push(piece);
        }
    }
    return pieces;
}

function rectangleVertices(box: Rectangle, onWall: OnWall, intoRoom: number): Vertex[] {
    // Seen from inside, left is left: this order is counter-clockwise.
    return [
        onWall(box.left, box.bottom, intoRoom),
        onWall(box.right, box.bottom, intoRoom),
        onWall(box.right, box.top, intoRoom),
        onWall(box.left, box.top, intoRoom),
    ];
}

/** How far a flat object stands off the wall, so that the two surfaces do not flicker in 3D. */
const PLATE = 12;

export function buildParts(room: Room, outline: Outline): Part[] {
    const floor: Part = {
        name: 'floor',
        kind: 'floor',
        wall: null,
        object: null,
        vertices: outline.corners.map((p) => [p.x, p.y, 0]),
        // Corners go clockwise from above, so turn the triangles to face up.
        faces: triangulate(outline.corners).map(([a, b, c]) => [c, b, a]),
    };
    const parts = [floor];
    room.walls.forEach((wall, i) => {
        const start: Point = outline.corners[i]!;
        const end: Point = outline.corners[(i + 1) % outline.corners.length]!;
        const length = outline.lengths[i]!;
        const ux = (end.x - start.x) / length;
        const uy = (end.y - start.y) / length;
        // The room is on the right-hand side when walking clockwise: (uy, -ux).
        const onWall: OnWall = (along, height, intoRoom) => [
            start.x + ux * along + uy * intoRoom,
            start.y + uy * along - ux * intoRoom,
            height,
        ];
        const letter = String.fromCharCode(97 + i);
        const placed = wall.objects.map((object) => ({ object, box: placeObject(object, length) }));
        const holes = placed.filter(({ object }) => isOpening(object.kind)).map(({ box }) => box);
        const pieces = wallPieces(length, room.ceiling.mm, holes);
        parts.push({
            name: `wall_${letter}`,
            kind: 'wall',
            wall: wall.id,
            object: null,
            vertices: pieces.flatMap((piece) => rectangleVertices(piece, onWall, 0)),
            faces: pieces.map((_, p) => [4 * p, 4 * p + 1, 4 * p + 2, 4 * p + 3]),
        });
        placed.forEach(({ object, box }, k) => {
            const depth = isOpening(object.kind) ? 0 : (object.depth?.mm ?? PLATE);
            const front = rectangleVertices(box, onWall, depth);
            const back = rectangleVertices(box, onWall, 0);
            const isBox = depth > 0;
            parts.push({
                name: `${object.kind}_${letter}${k + 1}`,
                kind: object.kind,
                wall: wall.id,
                object: object.id,
                vertices: isBox ? [...front, ...back] : front,
                faces: isBox
                    ? [
                          [0, 1, 2, 3],
                          [1, 5, 6, 2],
                          [4, 0, 3, 7],
                          [3, 2, 6, 7],
                          [4, 5, 1, 0],
                      ]
                    : [[0, 1, 2, 3]],
            });
        });
    });
    return parts;
}
