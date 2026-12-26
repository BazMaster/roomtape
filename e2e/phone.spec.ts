import type { Locator, Page } from '@playwright/test';
import { expect, expectSaved, newRectangle, openExample, panelTab, test } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const plan = (page: Page) => page.getByRole('group', { name: 'Floor plan' });
const wall = (page: Page, letter: string) => plan(page).getByRole('button', { name: new RegExp(`^Wall ${letter},`) });
const sheet = (page: Page) => page.getByRole('dialog');

async function middle(target: Locator): Promise<{ x: number; y: number }> {
    const box = (await target.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, target: Locator, dx: number, dy: number): Promise<void> {
    const { x, y } = await middle(target);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
}

/** Types into the sheet that asks for `name`. */
async function answer(page: Page, name: string, value: string): Promise<void> {
    await expect(sheet(page).getByRole('heading', { name, exact: true })).toBeVisible();
    await sheet(page).getByRole('textbox').fill(value);
    await page.keyboard.press('Enter');
}

/** The window of wall A, selected in the front view. */
async function addWindow(page: Page): Promise<void> {
    await newRectangle(page);
    await page.getByRole('tab', { name: 'Walls' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Window', exact: true }).click();
    await expect(page.locator('.handle')).toHaveCount(4);
}

test('starts with the drawing and one next step instead of many fields', async ({ page }) => {
    await newRectangle(page);
    await expect(page.getByText('Next: Wall A')).toBeVisible();
    await expect(page.locator('#panel-panel')).toBeHidden();
    await page.getByRole('button', { name: 'Show all numbers' }).click();
    await expect(page.getByLabel('Wall A', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Hide the numbers' }).click();
    await expect(page.locator('#panel-panel')).toBeHidden();
});

test('leads through a whole room one number at a time', async ({ page }) => {
    await newRectangle(page);
    await page.getByRole('button', { name: 'Enter' }).click();
    await answer(page, 'Wall A', '4000');
    await answer(page, 'Wall B', '3000');
    await answer(page, 'Wall C', '4000');
    await sheet(page).getByRole('button', { name: 'Skip' }).click();
    await answer(page, 'Ceiling height', '2650');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    // What was skipped is asked again.
    await expect(page.getByText('Next: Wall D')).toBeVisible();
    await page.getByRole('button', { name: 'Enter' }).click();
    await answer(page, 'Wall D', '3000');
    await answer(page, 'Corners 1–3', '5000');
    await answer(page, 'Corners 2–4', '5000');
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByText('Everything is measured.')).toBeVisible();
    await expect(page.getByText('9 of 9 numbers known')).toBeVisible();
    await expectSaved(page);
});

test('opens only the number that was touched', async ({ page }) => {
    await newRectangle(page);
    await wall(page, 'A').locator('.number-touch').tap();
    await expect(sheet(page).getByRole('heading')).toHaveText('Wall A');
    const field = sheet(page).getByRole('textbox');
    await expect(field).toBeFocused();
    // A guess is not in the field: nobody should confirm it by accident.
    await expect(field).toHaveValue('');
    await field.fill('425');
    await expect(sheet(page).getByText('= 42.5 cm')).toBeVisible();
    await field.fill('4,2');
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByRole('alert')).toContainText('whole millimetres');
    await field.fill('4250');
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toHaveCount(0);
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,250 mm, measured' })).toBeVisible();

    // The wall itself is only selected, even when the touch is near its number.
    const { x, y } = await middle(wall(page, 'B').locator('.wall'));
    await page.touchscreen.tap(x, y);
    await expect(sheet(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Front view' }).click();
    await expect(page.getByRole('group', { name: 'Wall B seen' })).toBeVisible();
});

test('drags a wall and a corner, and undo brings them back', async ({ page }) => {
    await newRectangle(page);
    await drag(page, wall(page, 'B').locator('.wall'), -50, 10);
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm' })).toHaveCount(0);
    await expect(plan(page).getByRole('button', { name: 'Wall B, 3,000 mm, assumed' })).toBeVisible();
    await expect(wall(page, 'B')).toHaveAttribute('aria-pressed', 'false');
    await expectSaved(page);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm, assumed' })).toBeVisible();

    await drag(page, plan(page).getByRole('button', { name: /^Corner 3,/ }).locator('.dot'), -40, -40);
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm' })).toHaveCount(0);
    await expect(plan(page).getByRole('button', { name: 'Wall B, 3,000 mm' })).toHaveCount(0);
});

test('does not drag a measured wall and offers to change its number', async ({ page }) => {
    await newRectangle(page);
    await wall(page, 'A').locator('.number-touch').tap();
    await answer(page, 'Wall A', '4000');
    await drag(page, wall(page, 'B').locator('.wall'), -50, 0);
    await expect(page.getByText('Wall A is measured, so dragging does not change it.')).toBeVisible();
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm, measured' })).toBeVisible();
    await page.getByRole('button', { name: 'Change the number' }).click();
    await sheet(page).getByRole('button', { name: 'Not measured, only a guess' }).click();
    await drag(page, wall(page, 'B').locator('.wall'), -50, 0);
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm' })).toHaveCount(0);
});

test('changes a window by its edges and stores it', async ({ page }) => {
    await addWindow(page);
    const number = (field: string) => page.locator(`[data-place$=":${field}"]`);
    const value = async (field: string): Promise<string> => {
        await number(field).tap();
        const shown = await sheet(page).getByRole('textbox').getAttribute('placeholder');
        await sheet(page).getByRole('button', { name: 'Close' }).click();
        return shown!;
    };
    expect(await value('offset')).toBe('~1,400');
    await drag(page, page.locator('[data-edge=right] .knob'), 30, 0);
    expect(await value('width')).not.toBe('~1,200');
    expect(await value('offset')).toBe('~1,400');
    await drag(page, page.locator('[data-edge=top] .knob'), 0, 20);
    expect(await value('height')).not.toBe('~1,400');
    expect(await value('bottom')).toBe('~900');
    await expectSaved(page);

    // A measured width holds both sides.
    await number('width').tap();
    await answer(page, 'Window: width', '1300');
    await drag(page, page.locator('[data-edge=left] .knob'), 30, 0);
    await expect(page.getByText('Window: width is measured, so dragging does not change it.')).toBeVisible();
    await expectSaved(page);
    await page.reload();
    await page.getByRole('tab', { name: 'Walls' }).click();
    await page.locator('.item.window').dblclick();
    await expect(sheet(page).getByLabel('Width', { exact: true })).toHaveValue('1,300');
});

test('a finger drags the wall and does not scroll the page', async ({ page, browserName }) => {
    // Only Chromium lets a test send real touch moves.
    test.skip(browserName !== 'chromium');
    await newRectangle(page);
    const { x, y } = await middle(wall(page, 'B').locator('.wall'));
    const client = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
        client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await send('touchStart', [{ x, y }]);
    for (let i = 1; i <= 6; i += 1) await send('touchMove', [{ x: x - 10 * i, y }]);
    await send('touchEnd', []);
    await expect(plan(page).getByRole('button', { name: 'Wall A, 4,000 mm' })).toHaveCount(0);
});

test('shows a contradiction in the step line', async ({ page }) => {
    await openExample(page);
    await expect(page.getByText('Wall F looks wrong')).toBeVisible();
    await page.getByRole('button', { name: 'Look', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Wall F looks wrong' })).toBeVisible();
});

/** An own object on wall A: the big button, without choosing anything else. */
async function addOwn(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Add', exact: true }).or(page.getByRole('button', { name: 'Show all numbers' })).first().click();
    await page.getByRole('button', { name: /^Own object/ }).click();
    await expect(page.locator('#panel-panel')).toBeHidden();
}

test('gives the drawing most of the screen, and the numbers wait in a drawer', async ({ page }) => {
    await newRectangle(page);
    for (const name of ['Plan', 'Walls', '3D'] as const) {
        await panelTab(page, name).click();
        await expect(page.locator('#panel-panel')).toBeHidden();
        const box = (await page.locator('.canvas').boundingBox())!;
        expect(box.height, name).toBeGreaterThan(740 * 0.65);
        expect(box.width, name).toBe(360);
    }
    // One tab brings the drawing and its numbers together.
    await panelTab(page, 'Walls').click();
    await page.getByRole('button', { name: 'Show all numbers' }).click();
    await expect(page.getByRole('heading', { name: 'Add to Wall A' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Wall A seen' })).toBeVisible();
});

test('makes an own object, renames it and stores it', async ({ page }) => {
    await newRectangle(page);
    await panelTab(page, 'Walls').click();
    await addOwn(page);
    const board = page.locator('.item.custom');
    const { x, y } = await middle(board.locator('.shape'));
    await page.touchscreen.tap(x, y);
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(sheet(page).getByRole('heading', { name: 'Object' })).toBeVisible();
    for (const [field, value] of [['Width', '800'], ['Height', '800'], ['Depth', '18']] as const) {
        await expect(sheet(page).getByLabel(field, { exact: true })).toHaveValue(value);
    }
    await sheet(page).getByLabel('Name').fill('Side panel');
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: 'Side panel' })).toBeVisible();
    await expectSaved(page);
    await page.reload();

    // The same double touch works on the plan.
    await page.locator('.object.custom .shape').dblclick();
    await expect(sheet(page).getByLabel('Name')).toHaveValue('Side panel');
    // An empty name brings the usual one back.
    await sheet(page).getByLabel('Name').fill('');
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByRole('heading', { name: 'Object' })).toBeVisible();
});

test('a double touch on a wall opens it from the front', async ({ page }) => {
    await newRectangle(page);
    const { x, y } = await middle(wall(page, 'B').locator('.wall'));
    await page.mouse.dblclick(x, y);
    await expect(page.getByRole('group', { name: 'Wall B seen' })).toBeVisible();
    await expect(panelTab(page, 'Walls')).toHaveAttribute('aria-selected', 'true');
});

test('own objects stand side by side and overlap only on purpose', async ({ page }) => {
    await newRectangle(page);
    await panelTab(page, 'Walls').click();
    await addOwn(page);
    await addOwn(page);
    const [first, second] = [page.locator('.item.custom').nth(0), page.locator('.item.custom').nth(1)];
    // From the drawing itself: some browsers add the line width to the box on the screen.
    const read = async (item: Locator, name: string) => Number(await item.locator('.shape').getAttribute(name));
    const gap = async (): Promise<number> => (await read(first, 'x')) - (await read(second, 'x')) - (await read(second, 'width'));
    expect(Math.abs(await gap())).toBeLessThan(1);

    // Pushed a little into the other one it stays beside it. Pulled away it leaves a gap.
    await drag(page, second.locator('.shape'), 15, 0);
    expect(Math.abs(await gap())).toBeLessThan(1);
    await drag(page, second.locator('.shape'), -25, 0);
    expect(await gap()).toBeGreaterThan(5);

    await page.getByRole('button', { name: 'Properties' }).click();
    await sheet(page).getByLabel('May overlap other things').check();
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await drag(page, second.locator('.shape'), 50, 0);
    expect(await gap()).toBeLessThan(-5);
    await expect(page.locator('.item.wrong')).toHaveCount(0);

    // Not allowed any more: now it is a problem, and nothing was moved behind the back.
    await page.getByRole('button', { name: 'Properties' }).click();
    await sheet(page).getByLabel('May overlap other things').uncheck();
    await expect(sheet(page).getByText('Object 1 and Object 2 overlap')).toBeVisible();
});
