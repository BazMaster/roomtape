// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick, type App } from 'vue';
import MeasureField from '../../src/ui/MeasureField.vue';

let app: App | null = null;

function mount(status: 'measured' | 'assumed' | 'derived') {
    const changes: [number, boolean][] = [];
    const box = document.createElement('div');
    document.body.append(box);
    app = createApp(() =>
        ['Wall A', 'Wall B'].map((label) =>
            h(MeasureField, {
                key: label,
                label,
                value: 4000,
                status,
                min: 1,
                max: 50_000,
                onChange: (value: number, measured: boolean) => changes.push([value, measured]),
            }),
        ),
    );
    app.mount(box);
    const [input, second] = [...box.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement];
    const type = async (text: string): Promise<void> => {
        input.value = text;
        input.dispatchEvent(new Event('input'));
        await nextTick();
    };
    const press = async (key: string): Promise<void> => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key }));
        await nextTick();
    };
    return { box, input, second, changes, type, press };
}

afterEach(() => {
    app?.unmount();
    document.body.innerHTML = '';
});

describe('MeasureField', () => {
    it('marks a typed number as measured and goes to the next field', async () => {
        const { input, second, changes, type, press } = mount('assumed');
        input.focus();
        await type('4 010');
        await press('Enter');
        expect(changes).toEqual([[4010, true]]);
        expect(document.activeElement).toBe(second);
    });

    it('counts retyping the same number as a measurement', async () => {
        const { changes, type, press } = mount('assumed');
        await type('4000');
        await press('Enter');
        expect(changes).toEqual([[4000, true]]);
    });

    it('does not confirm a guess when somebody only walks through the fields', async () => {
        const { input, changes, press } = mount('assumed');
        input.focus();
        await press('Enter');
        expect(changes).toEqual([]);
    });

    it('keeps a wrong text, explains it and reports nothing', async () => {
        const { box, input, changes, type, press } = mount('measured');
        await type('4,2');
        await press('Enter');
        expect(changes).toEqual([]);
        expect(input.value).toBe('4,2');
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(box.querySelector('[role=alert]')!.textContent).toContain('whole millimetres');
        await press('Escape');
        expect(input.value).toBe('4,000');
    });

    it('selects the new text when the value changes in the moment of focus', async () => {
        const { input } = mount('assumed');
        input.focus();
        input.setSelectionRange(0, 0);
        await nextTick();
        expect(input.selectionEnd).toBe(input.value.length);
    });

    it('confirms the shown value with the status button', async () => {
        const { box, changes } = mount('derived');
        box.querySelector('button')!.click();
        expect(changes).toEqual([[4000, true]]);
    });
});
