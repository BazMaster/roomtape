import type { Diagonal, Length, Room, Wall, WallObject } from './model';

/**
 * An invented kitchen. The real room has wall F = 3805 mm, but the survey says
 * 3905: one wrong digit. The controls are good enough to point at exactly this wall.
 */

const measured = (mm: number): Length => ({ mm, measured: true });
const assumed = (mm: number): Length => ({ mm, measured: false });

function wall(id: string, tenths: number, cornerMeasured: boolean, mm: number, more: Partial<Wall> = {}): Wall {
    return {
        id,
        corner: { tenths, measured: cornerMeasured },
        length: measured(mm),
        repeats: [],
        objects: [],
        ...more,
    };
}

function flat(
    id: string,
    kind: WallObject['kind'],
    from: 'left' | 'right',
    [offset, bottom, width, height]: [Length, Length, Length, Length],
    depth: Length | null = null,
): WallObject {
    return { id, kind, name: null, overlaps: false, from, offset, bottom, width, height, depth };
}

const diagonal = (id: string, from: string, to: string, mm: number): Diagonal => ({ id, from, to, mm });

export function exampleRoom(id: string, name: string): Room {
    return {
        id,
        name,
        ceiling: measured(2620),
        tolerance: { mm: 5, tenths: 5 },
        walls: [
            wall('wall-a', 900, false, 4480, {
                repeats: [{ id: 'repeat-a', mm: 4483, atHeight: 1500 }],
                objects: [
                    flat('window', 'window', 'left', [
                        measured(1450),
                        measured(910),
                        measured(1500),
                        measured(1380),
                    ]),
                    flat('water', 'water', 'left', [measured(1980), measured(520), assumed(150), assumed(80)]),
                    flat('socket-1', 'socket', 'right', [
                        measured(620),
                        measured(1100),
                        measured(80),
                        measured(80),
                    ]),
                ],
            }),
            wall('wall-b', 900, false, 2010, {
                objects: [flat('gas', 'gas', 'left', [measured(540), measured(700), assumed(60), assumed(60)])],
            }),
            wall('wall-c', 900, false, 1985),
            wall('wall-d', 2700, false, 1790),
            wall('wall-e', 900, false, 2520, {
                objects: [
                    flat('door', 'door', 'right', [measured(710), measured(0), measured(860), measured(2060)]),
                ],
            }),
            wall('wall-f', 899, true, 3905, {
                objects: [
                    flat(
                        'pipes',
                        'pipebox',
                        'right',
                        [measured(0), measured(0), measured(210), measured(2620)],
                        measured(180),
                    ),
                    flat('vent', 'vent', 'left', [measured(2400), measured(2280), measured(150), measured(150)]),
                ],
            }),
        ],
        diagonals: [
            diagonal('control-1', 'wall-a', 'wall-c', 4920),
            diagonal('control-2', 'wall-a', 'wall-d', 3216),
            diagonal('control-3', 'wall-a', 'wall-e', 4560),
            diagonal('control-4', 'wall-b', 'wall-f', 5884),
            diagonal('control-5', 'wall-d', 'wall-f', 3086),
        ],
    };
}
