import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const demoFile = path.join(process.cwd(), 'fixtures', 'hierarchical-navigation-3-level.json');

async function loadDemo(page: Page) {
  await page.goto('/');
  await page.getByLabel('Import External JSON').setInputFiles(demoFile);
  await expect(page.locator('[data-node-id="checking"]')).toBeVisible();
}

async function rightClickBoundary(page: Page, regionId: string) {
  const rect = page.locator(`[data-region-id="${regionId}"] .region-boundary`);
  await expect(rect).toBeVisible();
  const bounds = await rect.boundingBox();
  if (!bounds) throw new Error(`No visible boundary for ${regionId}`);
  await page.mouse.click(bounds.x + 3, bounds.y + bounds.height / 2, { button: 'right' });
}

async function rightClickProxy(page: Page, regionId: string) {
  // The compact node contains real interactive children. Use its actual outline,
  // not its group centre (which may belong to a child or an edge).
  const rect = page.locator(`[data-node-id="${regionId}"] .submachine-proxy`);
  const bounds = await rect.boundingBox();
  if (!bounds) throw new Error(`No proxy for ${regionId}`);
  await page.mouse.click(bounds.x + Math.min(1, bounds.width / 10), bounds.y + bounds.height / 2, { button: 'right' });
}

async function svgGeometry(page: Page, selector: string) {
  return page.locator(selector).evaluate((element) => ['x', 'y', 'width', 'height'].map((attr) => Number(element.getAttribute(attr))));
}

async function viewportTransform(page: Page) {
  const value = await page.locator('.diagram-canvas > g').getAttribute('transform');
  const match = value?.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/);
  if (!match) throw new Error(`Unexpected viewport transform: ${value}`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
}

test('three-level depth, mode menus, compact expansion and geometry persistence work in the browser', async ({ page, context }) => {
  await loadDemo(page);

  await page.getByRole('button', { name: 'Hierarchy 1' }).click();
  await expect(page.locator('[data-node-id="authentication"]')).toBeVisible();
  await expect(page.locator('[data-node-id="methods"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hierarchy 2' }).click();
  await expect(page.locator('[data-node-id="methods"]')).toBeVisible();
  await expect(page.locator('[data-node-id="credentials"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hierarchy 3' }).click();
  await expect(page.locator('[data-node-id="credentials"]')).toBeVisible();

  await rightClickBoundary(page, 'authentication');
  await expect(page.getByText('Submachine Display')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Collapse Submachine' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();
  await expect(page.locator('[data-node-id="authentication"]')).toHaveClass(/collapsed-region/);
  await expect(page.locator('.edge.redirected')).toHaveCount(6);
  await rightClickProxy(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Expand Compactly' }).click();
  await expect(page.locator('[data-node-id="authentication"]')).toHaveClass(/compact-region/);
  const compactNode = page.locator('[data-node-id="checking"]');
  await expect(compactNode).toBeVisible();
  const compactBounds = await compactNode.boundingBox();
  if (!compactBounds) throw new Error('Compact child node has no bounds');
  await page.mouse.move(compactBounds.x + compactBounds.width / 2, compactBounds.y + compactBounds.height / 2);
  const compactGeometry = await svgGeometry(page, '[data-node-id="checking"] rect');
  const scaleBeforeDeepZoom = (await viewportTransform(page)).scale;
  const fontSize = Number(await compactNode.locator('text').getAttribute('font-size'));
  // Zoom until the nested label is at least a normal reading size. Geometry
  // must remain identical in SVG world coordinates (no layout regeneration).
  await page.mouse.wheel(0, -2600);
  await expect.poll(async () => fontSize * (await viewportTransform(page)).scale).toBeGreaterThan(12);
  expect(await svgGeometry(page, '[data-node-id="checking"] rect')).toEqual(compactGeometry);
  await page.mouse.wheel(0, 2600);
  await expect.poll(async () => Math.abs((await viewportTransform(page)).scale - scaleBeforeDeepZoom)).toBeLessThan(0.001);
  await page.mouse.wheel(0, -260);
  await expect.poll(async () => (await compactNode.boundingBox())?.width ?? compactBounds.width).toBeGreaterThan(compactBounds.width);
  const zoomedCompactBounds = await compactNode.boundingBox();
  if (!zoomedCompactBounds) throw new Error('Zoomed compact child node has no bounds');
  await page.mouse.move(zoomedCompactBounds.x + zoomedCompactBounds.width / 2, zoomedCompactBounds.y + zoomedCompactBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(zoomedCompactBounds.x + zoomedCompactBounds.width / 2 + 16, zoomedCompactBounds.y + zoomedCompactBounds.height / 2 + 7, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await compactNode.boundingBox())?.x ?? zoomedCompactBounds.x).toBeGreaterThan(zoomedCompactBounds.x + 8);

  await rightClickProxy(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Expand Submachine' }).click();
  await expect(page.locator('[data-region-id="authentication"] .region-boundary')).toBeVisible();
  // Expanded geometry can extend beyond the current compact zoom; fit explicitly before testing another boundary.
  await page.getByRole('button', { name: '符合畫面' }).click();
  await rightClickBoundary(page, 'authentication');
  await expect(page.getByRole('menuitem', { name: 'Fade Submachine' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Fade Submachine' }).click();
  await expect(page.locator('[data-region-id="authentication"]')).toHaveClass(/faded/);
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Hide Submachine Contents' }).click();
  await expect(page.locator('[data-node-id="checking"]')).toHaveCount(0);
  await expect(page.locator('[data-region-id="authentication"] .region-boundary')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  const download = await downloadPromise;
  const savedFile = await download.path();
  if (!savedFile) throw new Error('Save JSON produced no file');
  const savedViewport = await viewportTransform(page);
  const fresh = await context.newPage();
  await loadDemo(fresh);
  await fresh.getByLabel('Load Saved JSON').setInputFiles(savedFile);
  await expect(fresh.locator('[data-region-id="authentication"]')).toHaveClass(/hidden/);
  expect(await viewportTransform(fresh)).toEqual(savedViewport);
  await fresh.close();
  await page.getByLabel('Load Saved JSON').setInputFiles(savedFile);
  await expect(page.locator('[data-region-id="authentication"]')).toHaveClass(/hidden/);
  await expect(page.locator('[data-node-id="checking"]')).toHaveCount(0);
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await expect(page.locator('[data-node-id="checking"]')).toBeVisible();
});

test('wheel and Ctrl zoom stay independent of pan and hierarchy depth', async ({ page }) => {
  await loadDemo(page);
  const canvas = page.locator('.diagram-canvas');
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Canvas has no bounds');
  const state = page.locator('[data-node-id="start"]');
  const stateTitle = state.locator('title');
  const stateBefore = await stateTitle.textContent();
  const stateBounds = await state.boundingBox();
  if (!stateBounds) throw new Error('State has no bounds');
  await page.mouse.move(stateBounds.x + stateBounds.width / 2, stateBounds.y + stateBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(stateBounds.x + stateBounds.width / 2 + 22, stateBounds.y + stateBounds.height / 2 + 8, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => stateTitle.textContent()).not.toBe(stateBefore);

  const label = page.locator('[data-edge-label-id="enter-1"]');
  await expect(label).toBeVisible();
  const labelX = Number(await label.getAttribute('x'));
  const labelBounds = await label.boundingBox();
  if (!labelBounds) throw new Error('Transition label has no bounds');
  await expect(page.locator('[data-edge-id="enter-1"]')).not.toHaveClass(/redirected/);
  const hitClass = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('class'), {
    x: labelBounds.x + labelBounds.width / 2,
    y: labelBounds.y + labelBounds.height / 2,
  });
  expect(hitClass).toContain('edge-label');
  await page.mouse.move(labelBounds.x + labelBounds.width / 2, labelBounds.y + labelBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(labelBounds.x + labelBounds.width / 2 + 20, labelBounds.y + labelBounds.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => Number(await label.getAttribute('x'))).not.toBe(labelX);

  const initial = await viewportTransform(page);

  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => (await viewportTransform(page)).scale).toBeGreaterThan(initial.scale);
  const wheel = await viewportTransform(page);
  await page.mouse.wheel(0, 180);
  await expect.poll(async () => (await viewportTransform(page)).scale).toBeLessThan(wheel.scale);
  const zoomedOut = await viewportTransform(page);
  await canvas.focus();
  await page.keyboard.press('Control+=');
  await expect.poll(async () => (await viewportTransform(page)).scale).toBeGreaterThan(zoomedOut.scale);
  const plus = await viewportTransform(page);
  await page.keyboard.press('Control+-');
  await expect.poll(async () => (await viewportTransform(page)).scale).toBeLessThan(plus.scale);

  const beforePan = await viewportTransform(page);
  await page.mouse.move(bounds.x + 8, bounds.y + 8);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 38, bounds.y + 28, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await viewportTransform(page)).x).toBeGreaterThan(beforePan.x);

  await canvas.focus();
  const scaleBeforeDepthKeys = (await viewportTransform(page)).scale;
  await page.keyboard.press('1');
  await expect(page.locator('[data-node-id="authentication"]')).toBeVisible();
  await page.keyboard.press('2');
  await expect(page.locator('[data-node-id="methods"]')).toBeVisible();
  await page.keyboard.press('3');
  await expect(page.locator('[data-node-id="credentials"]')).toBeVisible();
  expect((await viewportTransform(page)).scale).toBe(scaleBeforeDepthKeys);
});

test('submachine windows retain document identity, external placeholders and main-window state', async ({ page, context }) => {
  await loadDemo(page);
  await rightClickBoundary(page, 'authentication');
  const popupPromise = context.waitForEvent('page');
  await page.getByRole('menuitem', { name: 'Open in New Window' }).click();
  const child = await popupPromise;
  await child.waitForLoadState();
  await expect(child.locator('[data-node-id^="external:"]')).toHaveCount(6);
  expect(new URL(child.url()).searchParams.get('smdDoc')).toBe(new URL(page.url()).searchParams.get('smdDoc'));
  expect(new URL(child.url()).searchParams.get('smdView')).not.toBe(new URL(page.url()).searchParams.get('smdView'));
  await expect(child.locator('[data-external-state-id][data-external-transition-id][data-internal-endpoint-id]')).toHaveCount(6);
  const mainScale = (await viewportTransform(page)).scale;
  const childScale = (await viewportTransform(child)).scale;
  const childBounds = await child.locator('.diagram-canvas').boundingBox();
  if (!childBounds) throw new Error('Child canvas has no bounds');
  await child.mouse.move(childBounds.x + childBounds.width / 2, childBounds.y + childBounds.height / 2);
  await child.mouse.wheel(0, -240);
  await expect.poll(async () => (await viewportTransform(child)).scale).toBeGreaterThan(childScale);
  expect((await viewportTransform(page)).scale).toBe(mainScale);
  await child.getByRole('button', { name: 'Hide External Connections' }).click();
  await expect(child.locator('[data-node-id^="external:"]')).toHaveCount(0);
  await child.getByRole('button', { name: 'Show External Connections' }).click();
  await expect(child.locator('[data-node-id^="external:"]')).toHaveCount(6);

  await child.getByRole('button', { name: '符合畫面' }).click();
  await rightClickBoundary(child, 'methods');
  await child.getByRole('menuitem', { name: 'Hide Submachine Contents' }).click();
  await expect(child.locator('[data-region-id="methods"]')).toHaveClass(/hidden/);
  await expect(page.locator('[data-region-id="methods"]')).toHaveClass(/expanded/);
  await rightClickBoundary(child, 'methods');
  await child.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await rightClickBoundary(child, 'methods');
  const nestedPromise = context.waitForEvent('page');
  await child.getByRole('menuitem', { name: 'Open in New Window' }).click();
  const nested = await nestedPromise;
  await nested.waitForLoadState();
  await expect(nested.locator('.diagram-canvas')).toBeVisible();
  await expect(nested.locator('[data-node-id="password"]')).toBeVisible();
  await expect(nested.locator('[data-node-id="local"]')).toBeVisible();
  await expect(nested.locator('[data-edge-id="method-internal"]')).toHaveAttribute('data-display-target', 'local');
  await expect(nested.locator('[data-external-transition-id="auth-internal"]')).toBeVisible();
  await nested.getByRole('button', { name: 'Hierarchy 1' }).click();
  await expect(nested.locator('[data-node-id="credentials"]')).toHaveClass(/collapsed-region/);
  await expect(nested.locator('[data-node-id="password"]')).toBeVisible();
  await expect(nested.locator('[data-edge-id="peripheral:enter-2"]')).toHaveAttribute('data-display-target', 'credentials');
  await expect(child.locator('[data-node-id="local"]')).toBeVisible();
  await nested.close();
  await expect(child.locator('.diagram-canvas')).toBeVisible();
  await child.close();
  await expect(page.locator('.diagram-canvas')).toBeVisible();
});


test('expanded geometry and semantic endpoints survive collapse, pan, hide and restore', async ({ page }) => {
  await loadDemo(page);
  const region = '[data-region-id="authentication"] .region-boundary';
  const regionBounds = await page.locator(region).boundingBox();
  if (!regionBounds) throw new Error('No visible boundary for authentication');
  await page.mouse.click(regionBounds.x + 3, regionBounds.y + regionBounds.height / 2);
  await expect(page.locator('[data-region-id="authentication"]')).toHaveClass(/selected/);
  const node = '[data-node-id="checking"] rect';
  const beforeRegion = await svgGeometry(page, region);
  const beforeNode = await svgGeometry(page, node);
  const beforeEndpoints = await page.locator('[data-edge-id]').evaluateAll((edges) => edges.map((edge) => [edge.getAttribute('data-edge-id'), edge.getAttribute('data-original-source'), edge.getAttribute('data-original-target')]));
  const edge = page.locator('[data-edge-id="enter-1"]');
  const originalPath = await edge.locator('.edge-line').getAttribute('d');
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();
  const proxy = '[data-node-id="authentication"] .submachine-proxy';
  const proxyGeometry = await svgGeometry(page, proxy);
  expect(proxyGeometry.slice(2)).toEqual([120, 50]);
  await expect(page.locator(proxy)).toHaveAttribute('stroke-width', '3');
  await expect(page.locator('[data-edge-id^="enter-"][data-display-target="authentication"]')).toHaveCount(3);
  await expect(page.locator('[data-edge-id^="exit-"][data-display-source="authentication"]')).toHaveCount(3);
  const canvas = await page.locator('.diagram-canvas').boundingBox();
  if (!canvas) throw new Error('No canvas');
  const beforePan = await viewportTransform(page);
  await page.mouse.move(canvas.x + 8, canvas.y + 8);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 32, canvas.y + 28, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await viewportTransform(page)).x).toBeGreaterThan(beforePan.x);
  await rightClickProxy(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Expand Submachine' }).click();
  expect(await svgGeometry(page, region)).toEqual(beforeRegion);
  expect(await svgGeometry(page, node)).toEqual(beforeNode);
  await expect(edge.locator('.edge-line')).toHaveAttribute('d', originalPath!);
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Fade Submachine' }).click();
  await expect(page.locator('[data-node-id="checking"]')).toHaveCSS('opacity', '0.24');
  await expect(page.locator(region)).toHaveCSS('stroke-dasharray', 'none');
  expect(await svgGeometry(page, region)).toEqual(beforeRegion);
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Hide Submachine Contents' }).click();
  expect(await svgGeometry(page, region)).toEqual(beforeRegion);
  await expect(page.locator('[data-node-id="checking"]')).toHaveCount(0);
  expect(beforeRegion[2]).toBeGreaterThan(proxyGeometry[2]);
  await rightClickBoundary(page, 'authentication');
  await page.getByRole('menuitem', { name: 'Show Submachine Normally' }).click();
  await expect(page.locator(region)).toHaveAttribute('stroke-dasharray', '6 4');
  expect(await svgGeometry(page, node)).toEqual(beforeNode);
  expect(await page.locator('[data-edge-id]').evaluateAll((edges) => edges.map((edge) => [edge.getAttribute('data-edge-id'), edge.getAttribute('data-original-source'), edge.getAttribute('data-original-target')]))).toEqual(beforeEndpoints);
});

test('nested edits synchronize once, then file replacement detaches only the importing window', async ({ page, context }) => {
  await page.goto('/');
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: '在新視窗開啟 Payment' }).click();
  const child = await popup;
  const childState = child.locator('[data-node-id="authorize"] rect');
  const mainState = page.locator('[data-node-id="authorize"] rect');
  await expect(childState).toBeVisible();
  await child.getByRole('button', { name: 'Hide External Connections' }).click();
  await child.locator('.diagram-canvas').focus();
  await child.keyboard.press('Control+=');
  const view = await viewportTransform(child);
  const before = await mainState.getAttribute('x');
  const bounds = (await childState.boundingBox())!;
  await child.mouse.move(bounds.x + 15, bounds.y + 15);
  await child.mouse.down();
  await child.mouse.move(bounds.x + 36, bounds.y + 15, { steps: 6 });
  await child.mouse.up();
  await expect(mainState).not.toHaveAttribute('x', before!);
  await expect(mainState).toHaveAttribute('x', (await childState.getAttribute('x'))!);

  const download = child.waitForEvent('download');
  await child.getByRole('button', { name: 'Save JSON' }).click();
  const file = await (await download).path();
  await page.getByLabel('Load Saved JSON').setInputFiles(file!);
  await expect(page.getByRole('button', { name: 'Show External Connections' })).toBeVisible();
  expect(await viewportTransform(page)).toEqual(view);
  await expect(page.locator('[data-node-id="cart"]')).toHaveCount(0);
  await expect(page.locator('.external-placeholder')).toHaveCount(0);
  await page.reload();
  expect(await viewportTransform(page)).toEqual(view);
  const views = page.getByLabel('還原存檔中的視窗');
  const mainOption = views.locator('option').filter({ hasText: '完整狀態機' });
  await views.selectOption((await mainOption.getAttribute('value'))!);
  await expect(page.locator('[data-node-id="cart"]')).toBeVisible();
  await page.getByLabel('Import External JSON').setInputFiles(demoFile);
  await expect(page.locator('[data-node-id="checking"]')).toBeVisible();
  await expect(childState).toBeVisible();
  expect(await viewportTransform(child)).toEqual(view);
  expect(new URL(child.url()).searchParams.get('smdDoc')).not.toBe(new URL(page.url()).searchParams.get('smdDoc'));
  await child.close();
});

test('nested compact bend deletion preserves the other model coordinates', async ({ page }) => {
  await page.goto('/');
  await rightClickBoundary(page, 'payment');
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();
  await rightClickProxy(page, 'payment');
  await page.getByRole('menuitem', { name: 'Expand Compactly' }).click();
  await rightClickBoundary(page, 'order');
  await page.getByRole('menuitem', { name: 'Collapse Submachine' }).click();
  await rightClickProxy(page, 'order');
  await page.getByRole('menuitem', { name: 'Expand Compactly' }).click();
  await expect(page.locator('.compact-region')).toHaveCount(2);
  const edge = page.locator('[data-edge-id="approve"] .edge-line');
  // Put the pointer on an internal edge, then zoom until waypoint handles are distinct.
  const bounds = (await edge.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -3300);
  await expect.poll(async () => (await viewportTransform(page)).scale).toBeGreaterThan(50);
  // A path's bounding box can include its arrowhead. Target its actual centerline.
  const pointAt = (fraction: number) => edge.evaluate((element, t) => {
    const path = element as SVGPathElement;
    const point = path.getPointAtLength(path.getTotalLength() * t).matrixTransform(path.getScreenCTM()!);
    return { x: point.x, y: point.y };
  }, fraction);
  const first = await pointAt(.35);
  await page.mouse.dblclick(first.x, first.y);
  await expect(page.locator('.waypoint')).toHaveCount(1);
  const savedPoint = await page.locator('.waypoint').getAttribute('cy');
  const second = await pointAt(.78);
  await page.mouse.dblclick(second.x, second.y);
  await expect(page.locator('.waypoint')).toHaveCount(2);
  await page.locator('.waypoint').last().click({ button: 'right' });
  await expect(page.locator('.waypoint')).toHaveCount(1);
  expect(Number(await page.locator('.waypoint').getAttribute('cy'))).toBeCloseTo(Number(savedPoint), 6);
});

test('menu fits near lower right corner and can be operated with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 560 });
  await page.goto('/');
  const box = (await page.locator('[data-region-id="order"] rect').boundingBox())!;
  await page.mouse.click(box.x + box.width - 1, box.y + box.height - 8, { button: 'right' });
  const menu = page.getByRole('menu');
  const canvas = (await page.locator('.diagram-canvas').boundingBox())!;
  const rect = (await menu.boundingBox())!;
  expect(rect.x + rect.width).toBeLessThanOrEqual(canvas.x + canvas.width);
  expect(rect.y + rect.height).toBeLessThanOrEqual(canvas.y + canvas.height);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-region-id="order"]')).toHaveClass(/faded/);
  await expect(page.locator('.diagram-canvas')).toBeFocused();
  await page.keyboard.press('1');
  const proxy = page.locator('[data-node-id="order"] rect');
  const initial = (await proxy.boundingBox())!;
  await page.mouse.move(initial.x + 12, initial.y + 12);
  await page.mouse.down();
  await page.mouse.move(initial.x + 43, initial.y + 22, { steps: 4 });
  await page.mouse.up();
  expect((await proxy.boundingBox())!.x - initial.x).toBeCloseTo(31, 0);
  await page.keyboard.press('3');
  expect((await page.locator('[data-region-id="order"] rect').boundingBox())!.x).toBeCloseTo(box.x, 2);
});

test('storage-restricted browser can navigate and export without crashing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked'); } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Hierarchy 1' }).click();
  await expect(page.locator('[data-node-id="order"]')).toHaveClass(/collapsed-region/);
  await page.getByRole('button', { name: '在新視窗開啟 Payment' }).click();
  await expect(page.getByRole('status').filter({ hasText: '瀏覽器未允許' })).toBeVisible();
  const result = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save JSON' }).click();
  expect((await result).suggestedFilename()).toBe('state-machine-layout.json');
});
