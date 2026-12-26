import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { expect, expectSaved, newRectangle, openExample, panelTab, test } from './helpers';

test('fits a phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openExample(page);
    for (const name of ['Plan', 'Walls', 'Check', 'Files'] as const) {
        await panelTab(page, name).click();
        if (await page.locator('#panel-panel').isHidden()) await page.getByRole('button', { name: 'Show all numbers' }).click();
        const wide = await page.evaluate(() =>
            [document.documentElement, document.querySelector('#panel-panel')!].some(
                (element) => element.scrollWidth > element.clientWidth,
            ),
        );
        expect(wide, name).toBe(false);
        // Everything that can be touched is at least 40 pixels high.
        const small = await page
            .locator('#panel-panel')
            .locator('button, input, select, a')
            .evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().height < 40).map((i) => i.outerHTML));
        expect(small, name).toEqual([]);
    }
});

test('switches the language, also for numbers, and remembers it', async ({ page }) => {
    await openExample(page);
    await page.getByLabel('Language').selectOption('ru');
    await expect(page.getByRole('tab', { name: 'Проверка' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.getByText('известно 38 чисел из 42')).toBeVisible();
    await expect(page.getByLabel('Угол 2', { exact: true })).toHaveValue('90,3');
    await page.reload();
    await page.getByLabel('Язык').selectOption('ro');
    await expect(page.getByText('38 de cifre din 42 sunt cunoscute')).toBeVisible();
    await expect(page.getByLabel('Perete A', { exact: true })).toHaveValue('4.480');
});

test('uses the language of the browser at the first visit', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ro-MD', baseURL: 'http://localhost:8171' });
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByRole('button', { name: 'Deschide exemplul' })).toBeVisible();
    await context.close();
});

test('follows the dark theme of the device and lets the person choose', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByLabel('Theme').selectOption('light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('shows 3D, or says clearly that it is not possible', async ({ page }) => {
    await openExample(page);
    const webgl = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    await page.getByRole('tab', { name: '3D' }).click();
    if (webgl) {
        await expect(page.getByRole('img', { name: 'Room in 3D' })).toBeVisible();
        await page.getByRole('button', { name: 'Turn left' }).click();
    } else {
        await expect(page.getByText('3D is not available in this browser.')).toBeVisible();
    }
});

test('says clearly when WebGL is missing', async ({ page }) => {
    await page.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
    });
    await openExample(page);
    await page.getByRole('tab', { name: '3D' }).click();
    await expect(page.getByText('3D is not available in this browser.')).toBeVisible();
    await page.getByRole('tab', { name: 'Plan' }).click();
    await expect(page.getByRole('group', { name: 'Floor plan' })).toBeVisible();
});

test('works without storage and says that rooms will be lost', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'indexedDB', { value: undefined });
    });
    await newRectangle(page);
    await expect(page.getByText('This browser does not let RoomTape store rooms.')).toBeVisible();
    await expect(page.locator('[data-save]')).toHaveText('Not stored');
});

test('keeps both versions when two tabs change the same room', async ({ page, context }) => {
    await newRectangle(page);
    await expectSaved(page);
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByLabel('Wall A', { exact: true }).fill('4100');
    await other.keyboard.press('Enter');
    await expectSaved(other);

    await page.getByLabel('Wall A', { exact: true }).fill('4200');
    await page.keyboard.press('Enter');
    await expect(page.getByText('This room was changed in another tab.')).toBeVisible();
    await page.getByRole('button', { name: 'Keep mine as a copy' }).click();
    await expect(page.getByLabel('Room name')).toHaveValue('Room 1 (copy)');
    await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,200');
    await other.reload();
    await expect(other.getByLabel('Wall A', { exact: true })).toHaveValue('4,100');
});

// --- offline and update: a server of our own, so that it can really be switched off ----------

const TYPES: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json',
};

/** Serves the built site under /tools/roomtape/, like GitHub Pages does, and can pretend a new version. */
async function serveSite(port: number): Promise<{ stop: () => Promise<void>; release: () => void }> {
    let suffix = '';
    const server: Server = createServer(async (request, response) => {
        const name = normalize(new URL(request.url!, 'http://x').pathname.replace('/tools/roomtape/', '') || 'index.html');
        try {
            let body = await readFile(join('dist', name));
            if (name === 'sw.js') body = Buffer.concat([body, Buffer.from(suffix)]);
            response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'text/plain', 'cache-control': 'no-cache' });
            response.end(body);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise<void>((resolve) => server.listen(port, 'localhost', resolve));
    return {
        release: () => (suffix = '\n// a newer version'),
        stop: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };
}

test('opens and works with the server switched off', async ({ page }, info) => {
    const port = 8172 + info.parallelIndex;
    const site = await serveSite(port);
    try {
        await page.goto(`http://localhost:${port}/tools/roomtape/`);
        const active = await page.evaluate(async () => {
            if (!('serviceWorker' in navigator)) return false;
            await navigator.serviceWorker.ready;
            return true;
        });
        test.skip(!active, 'This browser build has no service workers');
        await page.getByRole('button', { name: 'Rectangle' }).click();
        await page.getByLabel('Wall A', { exact: true }).fill('4321');
        await page.keyboard.press('Enter');
        await expectSaved(page);
        await site.stop();

        await page.reload();
        await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,321');
        await page.getByRole('tab', { name: '3D' }).click();
        await expect(page.locator('.space')).not.toHaveAttribute('data-state', 'loading');
    } finally {
        await site.stop().catch(() => undefined);
    }
});

test('a new version waits for the person and keeps the room', async ({ page }, info) => {
    const port = 8174 + info.parallelIndex;
    const site = await serveSite(port);
    try {
        await page.goto(`http://localhost:${port}/tools/roomtape/`);
        const active = await page.evaluate(async () => {
            if (!('serviceWorker' in navigator)) return false;
            await navigator.serviceWorker.ready;
            return true;
        });
        test.skip(!active, 'This browser build has no service workers');
        await page.getByRole('button', { name: 'Rectangle' }).click();
        await expect(page.getByText('A new version of RoomTape is ready.')).toHaveCount(0);

        site.release();
        await page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            await registration!.update();
        });
        await expect(page.getByText('A new version of RoomTape is ready.')).toBeVisible();
        await page.getByLabel('Wall A', { exact: true }).fill('4321');
        await Promise.all([
            page.waitForEvent('load'),
            page.getByRole('button', { name: 'Save and update' }).click(),
        ]);
        await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,321');
        await expect(page.getByText('A new version of RoomTape is ready.')).toHaveCount(0);
    } finally {
        await site.stop();
    }
});
