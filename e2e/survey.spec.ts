import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, expectSaved, newRectangle, openExample, panelTab, test } from './helpers';

/** A rectangle whose wall C was misread by 100 mm, typed without touching the mouse. */
async function typeMisreadRoom(page: Page): Promise<void> {
    await newRectangle(page);
    // Type a wall, press Enter, type the next one.
    await page.getByLabel('Ceiling height', { exact: true }).fill('2650');
    await page.keyboard.press('Enter');
    for (const length of ['4000', '3000', '4100', '3000']) {
        await page.keyboard.type(length);
        await page.keyboard.press('Enter');
    }
    const plan = page.getByRole('group', { name: 'Floor plan' });
    await expect(plan.getByRole('button', { name: 'Wall C, 4,100 mm, measured' })).toBeVisible();
}

/** Both diagonals of the true room, so the misread wall contradicts them. */
async function addDiagonals(page: Page): Promise<void> {
    const diagonal = page.getByRole('group', { name: 'Add a diagonal' }).getByLabel('Length', { exact: true });
    await diagonal.fill('5000');
    await diagonal.press('Enter');
    await diagonal.fill('5000');
    await diagonal.press('Enter');
    await expect(page.getByRole('heading', { name: 'These numbers cannot all be right' })).toBeVisible();
}

test('measures a room with the keyboard and says that something is wrong', async ({ page }) => {
    await typeMisreadRoom(page);

    // Four walls and no diagonal: something is wrong, but nobody is accused.
    await panelTab(page, 'Check').click();
    await expect(page.getByRole('heading', { name: 'The walls miss each other by 100 mm' })).toBeVisible();

    await addDiagonals(page);
});

test('finds the misread wall after a few more readings', async ({ page }) => {
    await typeMisreadRoom(page);
    await panelTab(page, 'Check').click();
    await addDiagonals(page);
    const plan = page.getByRole('group', { name: 'Floor plan' });

    // Second readings clear the honest walls, measured corners clear the diagonals. Only C is left.
    for (const [wall, length] of [
        ['A', '4002'],
        ['B', '2999'],
        ['D', '3001'],
    ] as const) {
        await plan.getByRole('button', { name: new RegExp(`^Wall ${wall},`) }).press('Enter');
        await page.getByLabel('Add a reading').fill(length);
        await page.keyboard.press('Enter');
        await expect(page.getByLabel('Reading 1', { exact: true })).toBeVisible();
    }
    await panelTab(page, 'Plan').click();
    await page.getByLabel('Corner 1', { exact: true }).fill('90');
    await page.keyboard.press('Enter');
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');
    await panelTab(page, 'Check').click();
    await expect(page.getByRole('heading', { name: 'Wall C looks wrong' })).toBeVisible();

    // Reading it again solves everything.
    await page.getByRole('button', { name: 'Wall C', exact: true }).click();
    await page.getByLabel('Wall C', { exact: true }).fill('4000');
    await page.keyboard.press('Enter');
    await panelTab(page, 'Check').click();
    await expect(page.getByRole('heading', { name: 'Nothing contradicts so far.' })).toBeVisible();
    await expect(page.getByText('Everything is measured or follows from the measurements.')).toBeVisible();
});

test('keeps the room after a reload, and undo works', async ({ page }) => {
    await newRectangle(page);
    await page.getByLabel('Room name').fill('Kitchen on the second floor');
    await page.getByLabel('Wall A', { exact: true }).fill('4321');
    await page.keyboard.press('Enter');
    await expectSaved(page);

    await page.reload();
    await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,321');
    await expect(page.getByLabel('Room name')).toHaveValue('Kitchen on the second floor');

    await page.getByLabel('Wall A', { exact: true }).fill('4000');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+z');
    await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,321');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByLabel('Wall A', { exact: true })).toHaveValue('4,000');
});

test('puts things on a wall and warns when they do not fit', async ({ page }) => {
    await newRectangle(page);
    await panelTab(page, 'Walls').click();
    await page.getByRole('button', { name: 'Door', exact: true }).click();
    await page.getByLabel('Distance from the corner', { exact: true }).fill('3500');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel-panel').getByText('Door does not fit on the wall. Wall A: 300 mm too far to the right.')).toBeVisible();

    // The same door is selected on the drawing beside the numbers, where it can be dragged back.
    const door = page.getByRole('group', { name: 'Wall A seen' }).getByRole('button', { name: 'Door' });
    await expect(door).toHaveAttribute('aria-pressed', 'true');
    const dragLeft = async (): Promise<void> => {
        const box = (await door.locator('.shape').boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 150, y, { steps: 5 });
        await page.mouse.up();
    };
    // A typed distance counts as measured and holds the door until the person says it is a guess.
    await dragLeft();
    await expect(page.getByText('Door: distance from the corner is measured, so dragging does not change it.')).toBeVisible();
    await expect(page.locator('#panel-panel').getByText('does not fit on the wall')).toHaveCount(1);
    await page.getByRole('button', { name: 'Distance from the corner: mark as assumed' }).click();
    await dragLeft();
    await expect(page.locator('#panel-panel').getByText('does not fit on the wall')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Distance from the corner: mark as measured' })).toBeVisible();
});

test('renames, deletes and brings back a room', async ({ page }) => {
    await newRectangle(page);
    await expectSaved(page);
    await page.getByRole('link', { name: 'All rooms' }).click();
    await page.getByRole('button', { name: 'Rename: Room 1' }).click();
    await page.getByLabel('New name for “Room 1”').fill('Bathroom');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: /Bathroom/ })).toBeVisible();

    await page.getByRole('button', { name: 'Delete: Bathroom' }).click();
    await expect(page.getByRole('link', { name: /Bathroom/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('link', { name: /Bathroom/ }).click();
    await expect(page.getByLabel('Room name')).toHaveValue('Bathroom');
});

test('saves files, and a saved file opens as a new room', async ({ page }) => {
    await openExample(page);
    await panelTab(page, 'Files').click();
    const starts = { JSON: '{', DXF: '999', OBJ: '# RoomTape' };
    let json = '';
    for (const [kind, start] of Object.entries(starts)) {
        const waiting = page.waitForEvent('download');
        await page.getByRole('button', { name: new RegExp(`\\(${kind}\\)`) }).click();
        const file = await waiting;
        expect(file.suggestedFilename()).toBe(`Example-kitchen.${kind.toLowerCase()}`);
        const path = await file.path();
        expect((await readFile(path, 'utf8')).trimStart().startsWith(start)).toBe(true);
        if (kind === 'JSON') json = path;
    }
    await expectSaved(page);

    await page.getByRole('link', { name: 'All rooms' }).click();
    await page.getByLabel('Open a RoomTape file').setInputFiles(json);
    await expect(page.getByText('“Example kitchen” opened from the file as a new room.')).toBeVisible();
    await expectSaved(page);
    await page.getByRole('link', { name: 'All rooms' }).click();
    await expect(page.getByRole('link', { name: /Example kitchen/ })).toHaveCount(2);
});

test('refuses a bad file and changes nothing', async ({ page }) => {
    await page.goto('./');
    const open = (text: string) =>
        page.getByLabel('Open a RoomTape file').setInputFiles({
            name: 'room.json',
            mimeType: 'application/json',
            buffer: Buffer.from(text),
        });
    await open('this is not json');
    await expect(page.getByRole('alert')).toContainText('It is not a JSON file.');
    await open('{"format":"roomtape","version":1,"room":{"id":"x"}}');
    await expect(page.getByRole('alert')).toContainText('Missing field: room.name.');
    await expect(page.getByText('No rooms yet.')).toBeVisible();
});

test('shows the survey sheet', async ({ page }) => {
    await openExample(page);
    await panelTab(page, 'Files').click();
    await page.getByRole('link', { name: 'Open sheet' }).click();
    await expect(page.getByRole('heading', { name: 'Example kitchen' })).toBeVisible();
    await expect(page.getByText('Wall F looks wrong')).toBeVisible();
    await expect(page.getByText('Wall A, Water: width, height')).toBeVisible();
    await expect(page.getByRole('img', { name: /seen from inside/ })).toHaveCount(6);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
});
