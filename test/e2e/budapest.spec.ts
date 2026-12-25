import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Page } from '@playwright/test';

const axe = async (page: Page) => expect((await new AxeBuilder({ page }).disableRules(['region']).analyze()).violations.map(item => item.id + ': ' + item.nodes[0]!.html)).toEqual([]);

test('one phone, a TV and three bots play two rounds', async ({ browser, baseURL }) => {
  const { defaultBrowserType: _, ...iphone } = devices['iPhone 13'];
  const phone = await (await browser.newContext({ ...iphone, baseURL })).newPage();
  const tv = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, baseURL })).newPage();
  const errors: string[] = [];
  const outside: string[] = [];
  const tvFrames: string[] = [];
  for (const page of [phone, tv]) {
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (!/^(data|blob):/.test(request.url()) && !['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) outside.push(request.url()); });
  }
  tv.on('websocket', socket => socket.on('framereceived', frame => tvFrames.push(String(frame.payload))));

  await phone.goto('/');
  await axe(phone);
  await phone.getByRole('button', { name: 'Create a room' }).first().click();
  await phone.getByLabel('Your name').fill('Anna');
  await phone.locator('button[type=submit].main').click();
  await tv.goto('/tv');
  await phone.getByRole('button', { name: 'Connect the TV' }).click();
  await tv.locator('input').fill(await phone.locator('.pair-code').innerText());
  await tv.locator('button[type=submit]').click();
  await expect(tv.locator('.tv-lobby')).toBeVisible();
  await phone.locator('dialog button').last().click();
  for (let bot = 1; bot <= 3; bot++) {
    await phone.getByRole('button', { name: 'Add a computer player' }).click();
    await expect(phone.locator('.roster li')).toHaveCount(bot + 1);
  }
  await axe(phone);
  await phone.getByRole('button', { name: /^Start with/ }).click();
  await phone.getByRole('button', { name: /^Medic/ }).click();
  await phone.getByRole('button', { name: 'Start here as Medic' }).click();

  await expect(phone.getByRole('heading', { name: 'Round 1' })).toBeVisible({ timeout: 20_000 });
  await axe(phone);
  await expect(tv.getByText('© OpenStreetMap contributors, Overture Maps Foundation')).toBeVisible();
  for (const tab of ['Bag', 'Group', 'Ask']) {
    await phone.locator('.tabs').getByRole('button', { name: tab }).click();
    await axe(phone);
  }
  await phone.locator('.tabs').getByRole('button', { name: 'Act' }).click();
  // Your own words, without AI.
  await phone.locator('textarea').fill('I search the homes');
  await phone.locator('.words .main').click();
  await phone.locator('dialog .main').click();
  await expect(phone.locator('.picked')).toContainText('Search the homes');
  await expect(phone.locator('.roll')).toBeVisible({ timeout: 45_000 });
  await phone.getByRole('button', { name: 'Continue' }).click();

  await expect(phone.getByRole('heading', { name: 'Round 2' })).toBeVisible({ timeout: 45_000 });
  await phone.getByRole('button', { name: 'Move', exact: true }).click();
  const map = (await phone.locator('.tapmap svg').boundingBox())!;
  // Tap next to yourself; try the other sides if that hex is out of reach.
  for (const [dx, dy] of [[0, -46], [0, 46], [42, 24], [-42, -24]] as const) {
    if (await phone.locator('.bottom .main').isEnabled()) break;
    await phone.touchscreen.tap(map.x + map.width / 2 + dx, map.y + map.height / 2 + dy);
  }
  await axe(phone);
  await phone.locator('.bottom .main').click();
  await expect(phone.locator('.picked')).toContainText('Go to');

  expect(tvFrames.length).toBeGreaterThan(5);
  for (const frame of tvFrames) expect(frame).not.toMatch(/"(items|goal|bite)":(?!null)/);
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});
