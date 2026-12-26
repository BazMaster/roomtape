/** Two touches of one thing in this time and distance open it. */
const TIME = 450;
const NEAR = 24;

/**
 * Notices a double click or a double touch on elements with `data-open`. The browser event
 * "dblclick" is not enough: the first touch selects the thing, then its handles and numbers
 * lie on top, and the second touch lands on one of them. So the first touch decides.
 */
export function useDoubleTap(open: (id: string) => void) {
    let pressed: string | null = null;
    let first: { id: string; time: number; x: number; y: number } | null = null;

    /** For `pointerdown.capture`. The place of the first contact is exact, a click may be moved by the phone. */
    function press(event: PointerEvent): void {
        pressed = (event.target as Element).closest<SVGElement>('[data-open]')?.dataset.open ?? null;
    }

    /** For `click.capture`. The second click does nothing else. */
    function click(event: MouseEvent): void {
        const { timeStamp: time, clientX: x, clientY: y } = event;
        if (first && time - first.time < TIME && Math.hypot(x - first.x, y - first.y) < NEAR) {
            const { id } = first;
            first = null;
            event.stopPropagation();
            open(id);
            return;
        }
        first = pressed === null ? null : { id: pressed, time, x, y };
    }

    return { press, click };
}
