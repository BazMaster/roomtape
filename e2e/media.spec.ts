import { test, type Page } from '@playwright/test';

/** Pictures for the README and for looking at the design. Not part of the normal test run. */

const OUT = 'docs/media';
/** Not used in the README, only to look at. */
const LOOK = 'test-results/look';

async function openExample(page: Page): Promise<void> {
    await page.goto('./');
    await page.getByRole('button', { name: /Open the example|Открыть пример|Deschide exemplul/ }).click();
    await page.getByRole('group', { name: /Floor plan|План комнаты|Planul camerei/ }).waitFor();
}

test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('list, check and plan', async ({ page }) => {
        await page.goto('./');
        await page.screenshot({ path: `${LOOK}/start.png` });
        await openExample(page);
        await page.getByRole('tab', { name: /^Check/ }).click();
        await page.getByRole('button', { name: 'Wall F', exact: true }).click();
        await page.screenshot({ path: `${LOOK}/measure.png` });
        await page.getByRole('tab', { name: /^Check/ }).click();
        await page.screenshot({ path: `${OUT}/check.png` });

        // A fresh room: everything is still a guess.
        await page.goto('./');
        await page.getByRole('button', { name: 'L-shape' }).click();
        await page.getByLabel('Wall A', { exact: true }).fill('4600');
        await page.keyboard.press('Enter');
        await page.getByLabel('Wall A', { exact: true }).click();
        await page.screenshot({ path: `${LOOK}/fresh.png` });
    });

    test('3D', async ({ page }) => {
        await openExample(page);
        await page.getByRole('tab', { name: '3D' }).click();
        await page.getByRole('button', { name: 'Turn left' }).click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${OUT}/space.png` });
    });

    test('dark wall view', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await openExample(page);
        await page.getByRole('tab', { name: 'Wall', exact: true }).click();
        await page.getByRole('group', { name: /Wall A seen/ }).getByRole('button', { name: 'Socket' }).click();
        await page.screenshot({ path: `${LOOK}/wall-dark.png` });
        await page.getByRole('tab', { name: '3D' }).click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${LOOK}/space-dark.png` });
    });

    test('sheet', async ({ page }) => {
        await openExample(page);
        await page.getByRole('tab', { name: 'Files' }).click();
        await page.getByRole('link', { name: 'Open sheet' }).click();
        await page.getByRole('heading', { name: 'Measurements' }).waitFor();
        await page.pdf({ path: `${LOOK}/sheet.pdf`, preferCSSPageSize: true });
        await page.emulateMedia({ media: 'print' });
        await page.screenshot({ path: `${LOOK}/sheet.png`, fullPage: true });
    });
});

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });

    test('measure and check', async ({ page }) => {
        await page.goto('./');
        await page.screenshot({ path: `${LOOK}/phone-start.png`, fullPage: true });
        await openExample(page);
        await page.screenshot({ path: `${LOOK}/phone-measure.png` });
        await page.getByRole('tab', { name: /^Check/ }).click();
        await page.screenshot({ path: `${OUT}/phone-check.png` });
    });

    test('a window with edges to drag', async ({ page }) => {
        await page.goto('./');
        await page.getByRole('button', { name: 'Rectangle' }).click();
        await page.getByRole('tab', { name: 'Wall', exact: true }).click();
        await page.getByRole('button', { name: 'Add', exact: true }).click();
        await page.getByRole('button', { name: 'Window', exact: true }).click();
        await page.screenshot({ path: `${OUT}/phone-window.png` });
    });

    test('Russian', async ({ browser }) => {
        const page = await browser.newPage({ locale: 'ru-RU', viewport: { width: 360, height: 740 } });
        await openExample(page);
        await page.screenshot({ path: `${LOOK}/phone-ru.png` });
        await page.close();
    });
});
