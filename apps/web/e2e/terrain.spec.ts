import { expect, test, type Page } from '@playwright/test';
import { pageApi, registerViaUi, serveFixtureTiles, uniqueName } from './fixtures';

/**
 * 3D terrain (FEATURES F26): a "3D view" toggle in rooms on PUBG maps, the real terrain files
 * from public/terrain, tap-for-height, height boost remembered per device, Escape back to 2D.
 * Headless Chromium renders WebGL in software (SwiftShader), which has to be allowed.
 */
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

async function erangelRoom(page: Page) {
  await serveFixtureTiles(page);
  await registerViaUi(page, uniqueName('ter'));
  const { room } = await pageApi<{ room: { id: string } }>(page, 'POST', '/rooms', {
    name: `Terrain ${Date.now().toString(36)}`,
    firstBoard: { name: 'Erangel – Plan 1', mapId: 'erangel' },
  });
  await page.goto(`/rooms/${room.id}`);
  await page.waitForSelector('[data-testid="sync-indicator"][data-state="synced"]');
}

test('3D view: open, read a height, boost remembered, Escape back to the flat map', async ({
  page,
}) => {
  await erangelRoom(page);
  const canvas = page.getByTestId('map-canvas');
  await expect(canvas).toHaveAttribute('data-view', '2d');

  const toggle = page.getByTestId('terrain-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(canvas).toHaveAttribute('data-view', '3d');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const view = page.getByTestId('terrain-3d');
  await expect(view).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  // the flat map's zoom stack and vehicle toggle step aside; labels and grid stay
  await expect(page.getByRole('group', { name: 'Zoom' })).toBeHidden();
  await expect(page.getByTestId('vehicles-toggle')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Grid' })).toBeVisible();
  await expect(page.getByText(/Heights from [\d,]+ PUBG PC matches/)).toBeVisible();

  // tap the middle of the island: a grid square and a height
  const box = await view.locator('canvas').boundingBox();
  if (!box) throw new Error('no 3D canvas');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('terrain-probe')).toHaveText(/^[A-H]-[I-P] \d,\d · \d+ m up$/);

  // height boost is remembered per device
  await page.getByTestId('terrain-boost').fill('3');
  await expect(page.getByText('3×', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(canvas).toHaveAttribute('data-view', '2d');
  await expect(page.getByTestId('terrain-3d')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Zoom' })).toBeVisible();

  await page.reload();
  await page.waitForSelector('[data-testid="sync-indicator"][data-state="synced"]');
  await page.getByTestId('terrain-toggle').click();
  await expect(page.getByTestId('terrain-3d')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('terrain-boost')).toHaveValue('3');
  // the same 3D button, now lit and reading "2D", goes back
  await expect(page.getByTestId('terrain-toggle')).toHaveText('2D');
  await page.getByTestId('terrain-toggle').click();
  await expect(canvas).toHaveAttribute('data-view', '2d');
  await expect(page.getByTestId('terrain-toggle')).toHaveText('3D');
});

test('3D view: a map without terrain data says so instead of breaking', async ({ page }) => {
  await page.route('**/terrain/erangel.json', (route) =>
    route.fulfill({ status: 404, body: 'not found' }),
  );
  await erangelRoom(page);
  await page.getByTestId('terrain-toggle').click();
  await expect(page.getByTestId('terrain-3d')).toHaveAttribute('data-state', 'none');
  await expect(page.getByText('No 3D terrain for Erangel yet.')).toBeVisible();
  await page.getByTestId('terrain-toggle').click();
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-view', '2d');
});
