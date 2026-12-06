import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-background-networking'] });
try {
  const page = await browser.newPage();
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && url.port === '3456') return route.continue();
    if (url.hostname === 'api.thecatapi.com' && url.pathname === '/v1/images/search') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ url: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E' }]) });
    }
    return route.abort();
  });
  const received = [];
  page.on('websocket', socket => socket.on('framereceived', event => received.push(event.payload)));
  await page.goto('http://127.0.0.1:3456/signup');
  await page.locator('#username').fill('BrowserUser');
  await page.locator('#password').fill('fixture-password');
  await Promise.all([page.waitForURL('**/chat'), page.locator('#signup-form button[type=submit]').click()]);
  assert.match(await page.locator('h1').textContent(), /BrowserUser/);
  await page.waitForFunction(() => document.querySelectorAll('chat-message').length === 2);
  const messages = page.locator('chat-message');
  assert.equal(await messages.nth(0).locator('[slot="username"]').textContent(), 'Кошкин кот');
  assert.equal(await messages.nth(0).locator('[slot="message"]').textContent(), 'Мяу мяу мяу!');
  assert.equal(await messages.nth(1).locator('[slot="username"]').textContent(), 'Тушканчик');
  assert.equal(await messages.nth(1).locator('[slot="message"]').textContent(), 'Ок, понял тебя');
  assert.equal(await messages.nth(0).evaluate(element => element.shadowRoot.querySelector('slot[name="message"]').assignedElements()[0].textContent), 'Мяу мяу мяу!');
  for (let i = 0; i < 50 && !received.includes('fsdfdfds'); i++) await page.waitForTimeout(100);
  assert.ok(received.includes('fsdfdfds'), 'initial authenticated WebSocket echo');
  await page.locator('#message').fill('browser-message');
  await page.locator('#send-form button[type=submit]').click();
  for (let i = 0; i < 50 && !received.includes('browser-message'); i++) await page.waitForTimeout(100);
  assert.ok(received.includes('browser-message'), 'submitted message WebSocket echo');
  console.log('Real signup, chat template/shadow DOM and WebSocket message passed with a local avatar fixture; external CSS was not tested.');
} finally {
  await browser.close();
}
