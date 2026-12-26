import { expect, test as base, type Page } from '@playwright/test';

/** Every test fails when the page writes an error to the console or throws one. */
export const test = base.extend<{ noErrors: undefined }>({
    noErrors: [
        async ({ page }, use) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            page.on('console', (message) => {
                if (message.type() === 'error') errors.push(message.text());
            });
            await use(undefined);
            expect(errors).toEqual([]);
        },
        { auto: true },
    ],
});

export { expect };

export async function openExample(page: Page): Promise<void> {
    await page.goto('./');
    await page.getByRole('button', { name: 'Open the example' }).click();
    await expect(page.getByRole('group', { name: 'Floor plan' })).toBeVisible();
}

export async function newRectangle(page: Page): Promise<void> {
    await page.goto('./');
    await page.getByRole('button', { name: 'Rectangle' }).click();
    await expect(page.getByRole('group', { name: 'Floor plan' })).toBeVisible();
}

export function panelTab(page: Page, name: 'Plan' | 'Walls' | '3D' | 'Check' | 'Files') {
    return page.getByRole('tablist', { name: 'Sections' }).getByRole('tab', { name });
}

export async function expectSaved(page: Page): Promise<void> {
    await expect(page.locator('[data-save]')).toHaveText('Saved');
}
