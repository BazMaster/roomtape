import { onBeforeUnmount } from 'vue';

export interface DragSteps {
    /** How far the finger went since the start, in pixels. */
    move: (dx: number, dy: number) => void;
    end: () => void;
    cancel: () => void;
}

/** A few pixels are a shaky finger, not a move. */
const SHAKE = 6;

/**
 * Follows one finger, pen or mouse until it is lifted. A touch without movement stays an
 * ordinary click. After a real drag the click that browsers send at the end is swallowed.
 */
export function useDrag() {
    let stop: (() => void) | null = null;

    function start(event: PointerEvent, steps: DragSteps): void {
        // A second finger is zooming, not dragging.
        if (stop || event.button !== 0 || !event.isPrimary) return;
        const { pointerId, clientX, clientY } = event;
        let moved = false;
        const life = new AbortController();
        const on = <K extends keyof WindowEventMap>(name: K, act: (event: WindowEventMap[K]) => void): void =>
            window.addEventListener(name, act, { signal: life.signal });
        stop = () => {
            life.abort();
            stop = null;
        };
        const cancel = (): void => {
            stop?.();
            if (moved) steps.cancel();
        };

        on('pointermove', (now) => {
            if (now.pointerId !== pointerId) return;
            const [dx, dy] = [now.clientX - clientX, now.clientY - clientY];
            if (!moved && Math.hypot(dx, dy) < SHAKE) return;
            moved = true;
            steps.move(dx, dy);
        });
        on('pointerup', (now) => {
            if (now.pointerId !== pointerId) return;
            stop?.();
            if (!moved) return;
            const swallow = (click: Event): void => click.stopPropagation();
            window.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
            steps.end();
        });
        on('pointercancel', (now) => now.pointerId === pointerId && cancel());
        on('keydown', (now) => now.key === 'Escape' && cancel());
    }

    onBeforeUnmount(() => stop?.());
    return start;
}
