import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const orderFixture = path.join(process.cwd(), 'fixtures', 'order-processing-3-level.json');

async function loadOrderDiagram(page: Page) {
  await page.goto('/');
  await page.getByLabel('Import External JSON').setInputFiles(orderFixture);
  await expect(page.locator('[data-node-id="validate"]')).toBeVisible();
}

async function clickBoundary(page: Page, regionId: string, button: 'left' | 'right') {
  const rect = page.locator(`[data-region-id="${regionId}"] .region-boundary`);
  await expect(rect).toBeVisible();
  const box = await rect.boundingBox();
  if (!box) throw new Error(`Missing boundary box for ${regionId}`);
  await page.mouse.click(box.x + 3, box.y + box.height / 2, { button });
}

async function rightClickSubmachineBox(page: Page, regionId: string) {
  const rect = page.locator(`[data-node-id="${regionId}"] .submachine-box`);
  await expect(rect).toBeVisible();
  const box = await rect.boundingBox();
  if (!box) throw new Error(`Missing proxy box for ${regionId}`);
  await page.mouse.click(box.x + Math.min(2, box.width / 10), box.y + box.height / 2, {
    button: 'right',
  });
}

async function getSvgRect(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) =>
    ['x', 'y', 'width', 'height'].map((attr) => Number(el.getAttribute(attr))),
  );
}

async function getViewport(page: Page) {
  const tf = await page.locator('.diagram-canvas > g').getAttribute('transform');
  const m = tf?.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/);
  if (!m) throw new Error(`Unexpected transform: ${tf}`);
  return { x: Number(m[1]), y: Number(m[2]), scale: Number(m[3]) };
}

test('boundary hit selection, collapse/expand, fade/hide, and geometry preservation', async ({ page }) => {
  await loadOrderDiagram(page);

  // Left-click near dotted boundary selects the region
  await clickBoundary(page, 'process_order', 'left');
  await expect(page.locator('[data-region-id="process_order"]')).toHaveClass(/selected/);

  const origRegion = await getSvgRect(page, '[data-region-id="process_order"] .region-boundary');
  const origValidate = await getSvgRect(page, '[data-node-id="validate"] rect');

  // Right-click opens Submachine Display menu & collapses with 3 incoming + 3 outgoing redirected edges
  await clickBoundary(page, 'process_order', 'right');
  await expect(page.getByText('Submachine Display')).toBeVisible();
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();

  const proxyRect = await getSvgRect(page, '[data-node-id="process_order"] .submachine-box');
  expect(proxyRect.slice(2)).toEqual([120, 50]);
  await expect(page.locator('[data-node-id="process_order"] .submachine-box')).toHaveAttribute('stroke-width', '3');
  await expect(page.locator('[data-edge-id^="in_"][data-display-target="process_order"]')).toHaveCount(3);
  await expect(page.locator('[data-edge-id^="out_"][data-display-source="process_order"]')).toHaveCount(3);

  // Pan viewport while collapsed, then expand and verify exact geometry return
  const canvasBox = (await page.locator('.diagram-canvas').boundingBox())!;
  const beforePan = await getViewport(page);
  await page.mouse.move(canvasBox.x + 10, canvasBox.y + 10);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + 40, canvasBox.y + 30, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await getViewport(page)).x).toBeGreaterThan(beforePan.x);

  await rightClickSubmachineBox(page, 'process_order');
  await page.getByRole('menuitem', { name: 'Expand Submachine' }).click();
  expect(await getSvgRect(page, '[data-region-id="process_order"] .region-boundary')).toEqual(origRegion);
  expect(await getSvgRect(page, '[data-node-id="validate"] rect')).toEqual(origValidate);

  // Fade submachine: solid boundary, low-contrast contents, unchanged dimensions
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Fade Submachine' }).click();
  await expect(page.locator('[data-region-id="process_order"]')).toHaveClass(/faded/);
  await expect(page.locator('[data-node-id="validate"]')).toHaveCSS('opacity', '0.25');
  expect(await getSvgRect(page, '[data-region-id="process_order"] .region-boundary')).toEqual(origRegion);

  // Restore normal display
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await expect(page.locator('[data-node-id="validate"]')).toHaveCSS('opacity', '1');

  // Hide contents: retains expanded size (larger than collapsed proxy), hides internal states
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Hide Submachine Contents' }).click();
  expect(await getSvgRect(page, '[data-region-id="process_order"] .region-boundary')).toEqual(origRegion);
  expect(origRegion[2]).toBeGreaterThan(proxyRect[2]);
  await expect(page.locator('[data-node-id="validate"]')).toHaveCount(0);

  // Restore normal again
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await expect(page.locator('[data-node-id="validate"]')).toBeVisible();
});

test('compact recursive zoom, wheel/Ctrl zoom, pan, state drag, label drag, and 1/2/3 depth independence', async ({ page }) => {
  await loadOrderDiagram(page);
  const canvas = page.locator('.diagram-canvas');
  const bounds = (await canvas.boundingBox())!;

  // Drag individual state & transition label
  const idleNode = page.locator('[data-node-id="idle"]');
  const idleBefore = await idleNode.locator('title').textContent();
  const idleBox = (await idleNode.boundingBox())!;
  await page.mouse.move(idleBox.x + idleBox.width / 2, idleBox.y + idleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(idleBox.x + idleBox.width / 2 + 24, idleBox.y + idleBox.height / 2 + 10, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => idleNode.locator('title').textContent()).not.toBe(idleBefore);

  const label = page.locator('[data-edge-label-id="in_order"]');
  const labelBeforeX = Number(await label.getAttribute('x'));
  const labelBox = (await label.boundingBox())!;
  await page.mouse.move(labelBox.x + labelBox.width / 2, labelBox.y + labelBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(labelBox.x + labelBox.width / 2 + 18, labelBox.y + labelBox.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => Number(await label.getAttribute('x'))).not.toBe(labelBeforeX);

  // Compact expansion and deep zoom into compact submachine
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();
  await rightClickSubmachineBox(page, 'process_order');
  await page.getByRole('menuitem', { name: 'Expand Compactly' }).click();
  await expect(page.locator('[data-node-id="process_order"]')).toHaveClass(/compact-region/);
  await expect(page.locator('[data-node-id="validate"]')).toBeVisible();

  const compactRectBefore = await getSvgRect(page, '[data-node-id="validate"] rect');
  const validateBox = (await page.locator('[data-node-id="validate"]').boundingBox())!;
  await page.mouse.move(validateBox.x + validateBox.width / 2, validateBox.y + validateBox.height / 2);
  await page.mouse.wheel(0, -2400);
  await expect.poll(async () => (await getViewport(page)).scale).toBeGreaterThan(8);
  expect(await getSvgRect(page, '[data-node-id="validate"] rect')).toEqual(compactRectBefore);

  // Ctrl+Plus / Ctrl+Minus zoom
  await canvas.focus();
  const afterWheel = await getViewport(page);
  await page.keyboard.press('Control+=');
  await expect.poll(async () => (await getViewport(page)).scale).toBeGreaterThan(afterWheel.scale);
  const afterPlus = await getViewport(page);
  await page.keyboard.press('Control+-');
  await expect.poll(async () => (await getViewport(page)).scale).toBeLessThan(afterPlus.scale);

  // Keys 1 / 2 / 3 control hierarchy depth independently of zoom
  const scaleBeforeKeys = (await getViewport(page)).scale;
  await page.keyboard.press('1');
  await expect(page.locator('[data-node-id="process_order"]')).toHaveClass(/collapsed-region/);
  await page.keyboard.press('2');
  await expect(page.locator('[data-node-id="payment"]')).toHaveClass(/collapsed-region/);
  await page.keyboard.press('3');
  await expect(page.locator('[data-node-id="settlement"]')).toHaveClass(/collapsed-region/);
  expect((await getViewport(page)).scale).toBe(scaleBeforeKeys);

  // Fit view and pan
  await page.getByRole('button', { name: '符合畫面' }).click();
  const panStart = await getViewport(page);
  await page.mouse.move(bounds.x + 8, bounds.y + 8);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 38, bounds.y + 24, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await getViewport(page)).x).toBeGreaterThan(panStart.x);
});

test('multi-window submachine navigation, external connection toggle, nested window, and save/reopen', async ({ page, context }) => {
  await loadOrderDiagram(page);

  await clickBoundary(page, 'process_order', 'right');
  const childPopup = context.waitForEvent('page');
  await page.getByRole('menuitem', { name: 'Open Submachine in New Window' }).click();
  const child = await childPopup;
  await child.waitForLoadState();

  await expect(child.locator('[data-focused-region="process_order"]')).toBeVisible();
  await expect(child.locator('[data-node-kind="external-ref"]')).toHaveCount(6);
  expect(new URL(child.url()).searchParams.get('docId')).toBe(
    new URL(page.url()).searchParams.get('docId'),
  );

  // Independent zoom in child window does not change main window
  const mainScale = (await getViewport(page)).scale;
  const childScale = (await getViewport(child)).scale;
  const childCanvas = (await child.locator('.diagram-canvas').boundingBox())!;
  await child.mouse.move(childCanvas.x + childCanvas.width / 2, childCanvas.y + childCanvas.height / 2);
  await child.mouse.wheel(0, -240);
  await expect.poll(async () => (await getViewport(child)).scale).toBeGreaterThan(childScale);
  expect((await getViewport(page)).scale).toBe(mainScale);

  // Toggle external connections off and back on
  await child.getByRole('button', { name: /Show External Connections/ }).click();
  await expect(child.locator('[data-node-kind="external-ref"]')).toHaveCount(0);
  await child.getByRole('button', { name: /Show External Connections/ }).click();
  await expect(child.locator('[data-node-kind="external-ref"]')).toHaveCount(6);

  // Open nested submachine (Payment) in a third window, then close secondary windows
  await child.getByRole('button', { name: '符合畫面' }).click();
  await clickBoundary(child, 'payment', 'right');
  const nestedPopup = context.waitForEvent('page');
  await child.getByRole('menuitem', { name: 'Open Submachine in New Window' }).click();
  const nested = await nestedPopup;
  await nested.waitForLoadState();
  await expect(nested.locator('[data-focused-region="payment"]')).toBeVisible();

  await nested.close();
  await expect(child.locator('.diagram-canvas')).toBeVisible();
  await child.close();
  await expect(page.locator('.diagram-canvas')).toBeVisible();

  // Hide process_order, save JSON, and reload in a fresh page
  await clickBoundary(page, 'process_order', 'right');
  await page.getByRole('menuitem', { name: 'Hide Submachine Contents' }).click();
  await expect(page.locator('[data-region-id="process_order"]')).toHaveClass(/hidden/);

  const savedViewport = await getViewport(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const savedPath = await (await downloadPromise).path();
  if (!savedPath) throw new Error('Save JSON produced no file');

  const fresh = await context.newPage();
  await fresh.goto('/');
  await fresh.getByLabel('Load Saved JSON').setInputFiles(savedPath);
  await expect(fresh.locator('[data-region-id="process_order"]')).toHaveClass(/hidden/);
  await expect(fresh.locator('[data-node-id="validate"]')).toHaveCount(0);
  expect(await getViewport(fresh)).toEqual(savedViewport);
  await fresh.close();
});
