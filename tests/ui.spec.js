import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { origin, control, session, openDay, booking, book, selectBooking } from './helpers.js';

test.beforeEach(async ({ request }) => { await control(request, '/reset'); });

test('direct booking works by keyboard with Persian phone digits', async ({ page, request }) => {
  await selectBooking(page, request);
  await page.locator('#reserve-name').fill('مشتری آزمایشی');
  await page.locator('#reserve-phone').fill('۰۹۱۲۰۰۰۰۰۰۱');
  await page.locator('#reserve-submit').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#reserve-status')).toContainText('وقتت ثبت شد.');
  expect((await control(request, '/counts')).appointments.total).toBe(1);
  await expect(page.locator('#reserve-submit')).toBeDisabled();
});

test('guided booking, back navigation, confirmation and another reservation', async ({ page, request }) => {
  const day = await openDay(request);
  await page.goto('/#booking');
  await page.locator('#assistant-toggle').click();
  await expect(page.locator('#reserve-service')).toBeFocused();
  await page.locator('#reserve-service').selectOption('foot');
  await page.locator('#assistant-next').click();
  await page.locator('#reserve-day').selectOption(day);
  await page.locator('#assistant-next').click();
  await expect(page.locator('#reserve-time option[value="600"]')).toHaveCount(1);
  await page.locator('#reserve-time').selectOption('600');
  await page.locator('#assistant-back').click();
  await expect(page.locator('#reserve-day')).toBeFocused();
  await page.locator('#assistant-next').click();
  await page.locator('#assistant-next').click();
  await expect(page.locator('#assistant-summary')).toContainText('۱۰:۰۰');
  await page.locator('#reserve-name').fill('مشتری آزمایشی');
  await page.locator('#reserve-phone').fill('09120000001');
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('وقتت ثبت شد.');
  await expect(page.locator('#assistant-next')).toBeFocused();
  await page.locator('#assistant-next').click();
  await expect(page.locator('#reserve-service')).toBeVisible();
});

test('Enter advances guided choices and final validation focuses the visible name field', async ({ page, request }) => {
  await selectBooking(page, request);
  await page.locator('#assistant-toggle').click();
  await page.locator('#assistant-next').click();
  await page.locator('#assistant-next').click();
  // Select widgets consume Enter themselves; dispatch a form submission to reproduce
  // implicit submission from assistive input without invoking hidden-field validation.
  await page.locator('#reservation-form').evaluate(form => form.requestSubmit());
  await expect(page.locator('#reserve-name')).toBeVisible();
  await page.locator('#reservation-form').evaluate(form => form.requestSubmit());
  await expect(page.locator('#reserve-name')).toBeFocused();
  expect((await control(request, '/counts')).appointments.total).toBe(0);
});

test('lost response retries the same booking ID without duplicating the appointment', async ({ page, request }) => {
  const ids = [];
  await page.route('**/api/book', async route => {
    ids.push(route.request().postDataJSON().id);
    if (ids.length === 1) { await route.fetch(); await route.abort('failed'); }
    else await route.continue();
  });
  await selectBooking(page, request);
  await page.locator('#reserve-name').fill('مشتری آزمایشی');
  await page.locator('#reserve-phone').fill('09120000001');
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('ارتباط قطع شد');
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('وقتت ثبت شد.');
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  expect((await control(request, '/counts')).appointments.total).toBe(1);
});

test('availability failure has a working retry and stale responses cannot overwrite a new choice', async ({ page, request }) => {
  let fail = true;
  await page.route('**/api/availability?**', async route => {
    if (fail) await route.fulfill({ status: 503, body: '{}' });
    else await route.continue();
  });
  await page.goto('/#booking');
  await expect(page.locator('#reserve-retry')).toBeVisible();
  fail = false;
  await page.locator('#reserve-retry').click();
  await expect(page.locator('#reserve-retry')).toBeHidden();
  const day = await openDay(request);
  await page.locator('#reserve-day').selectOption(day);
  await expect(page.locator('#reserve-time')).toBeEnabled();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/availability?**service=hand**', async route => {
    const response = await route.fetch(); await gate; await route.fulfill({ response });
  });
  await page.locator('#reserve-service').selectOption('hand');
  await page.locator('#reserve-service').selectOption('foot');
  await expect(page.locator('#reserve-time option[value="1095"]')).toHaveCount(1);
  release();
  await expect(page.locator('#reserve-time option[value="1095"]')).toHaveCount(1);
});

test('conflict returns guided users to available times', async ({ page, request }) => {
  const day = await selectBooking(page, request);
  await book(request, booking(day, { phone: '09120000002' }));
  await page.locator('#assistant-toggle').click();
  for (let i = 0; i < 3; i++) await page.locator('#assistant-next').click();
  await page.locator('#reserve-name').fill('مشتری آزمایشی');
  await page.locator('#reserve-phone').fill('09120000001');
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('این ساعت تازه پر شد');
  await expect(page.locator('#reserve-time')).toBeVisible();
  await expect(page.locator('#reserve-time')).toBeFocused();
  await expect(page.locator('#reserve-time option[value="600"]')).toHaveCount(0);
});

test('invalid phone and server limits produce Persian feedback and allow corrections', async ({ page, request }) => {
  await selectBooking(page, request);
  await page.locator('#reserve-name').fill('مشتری آزمایشی');
  await page.locator('#reserve-phone').fill('123');
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('شماره موبایل ایران');
  await page.locator('#reserve-phone').fill('09120000001');
  await page.route('**/api/book', route => route.fulfill({ status: 429, headers: { 'Retry-After': '61' }, json: { code: 'rate_limit' } }));
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('۲ دقیقه');
  await page.unroute('**/api/book');
  await page.route('**/api/book', route => route.fulfill({ status: 422, json: { code: 'appointment_limit' } }));
  await page.locator('#reserve-submit').click();
  await expect(page.locator('#reserve-status')).toContainText('سه وقت فعال');
  await expect(page.locator('#reserve-submit')).toBeEnabled();
});

test('simulated owner dashboard shows correct times and cancellation frees the slot', async ({ page, request, context }) => {
  const day = await openDay(request);
  await book(request, booking(day));
  const headers = await session(request, { identity: 'owner@example.test' });
  await context.addCookies([{ name: 'local-test-session', value: headers.Cookie.split('=')[1], url: origin }]);
  await page.goto('/#booking');
  await page.locator('#manage-bookings').click();
  await expect(page.locator('.appointment h3')).toContainText('۱۰:۰۰ تا ۱۰:۴۵');
  await expect(page.locator('#appointments')).not.toContainText('ناعدد');
  await page.getByRole('button', { name: 'لغو نوبت', exact: true }).click();
  await page.getByRole('button', { name: 'تأیید لغو و آزاد کردن ساعت' }).click();
  await expect(page.locator('#appointments-status')).toHaveText('نوبتی ثبت نشده.');
  expect((await (await request.get(`/api/availability?day=${day}&service=foot`)).json()).slots).toContain(600);
  await page.keyboard.press('Escape');
  await expect(page.locator('#manage-bookings')).toBeFocused();
});

test('RTL layout, navigation, accessibility and CSP compatibility', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => window.cspViolations.push(e.violatedDirective));
  });
  await page.goto('/');
  await expect(page.locator('#gallery article').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const widths = testInfo.project.name === 'mobile' ? [320, 375, 390] : [768, 1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const link of await page.locator('nav a').all()) await expect(link).toBeVisible();
  }
  await page.getByRole('link', { name: 'تماس و رزرو' }).click();
  await expect(page).toHaveURL(/#booking$/);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
  expect(errors).toEqual([]);
});

test('anonymous and non-owner visitors cannot open the editor or apply cached drafts', async ({ page, request, context }) => {
  const initial = await (await request.get('/content.json')).json();
  const saved = structuredClone(initial);
  saved.gallery[0].title = 'LOCAL DRAFT SHOULD NOT BE PUBLIC';
  await page.addInitScript(saved => {
    localStorage.setItem('shim-lac-content-v1', JSON.stringify(saved));
  }, saved);
  for (const identity of [undefined, 'visitor@example.test']) {
    await context.clearCookies();
    if (identity) {
      const headers = await session(request, { identity });
      await context.addCookies([{ name: 'local-test-session', value: headers.Cookie.split('=')[1], url: origin }]);
    }
    await page.goto('/');
    await expect(page.locator('#gallery h3').first()).toHaveText(initial.gallery[0].title);
    await expect(page.locator('#edit')).toHaveCount(0);
    await expect(page.locator('#editor')).toHaveCount(0);
  }
});

test('owner can edit, save and export a private draft; signing out restores published content', async ({ page, request, context }) => {
  const initial = await (await request.get('/content.json')).json();
  const headers = await session(request, { identity: 'owner@example.test' });
  await context.addCookies([{ name: 'local-test-session', value: headers.Cookie.split('=')[1], url: origin }]);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.violatedDirective));
  });
  await page.goto('/');
  await page.locator('#edit').click();
  await expect(page.locator('#editor')).toBeVisible();
  for (const label of ['نمونه‌کارها','دسته‌بندی‌ها','ایده‌ها و ترندها','خدمات','پالت‌ها','ویدیوها','تماس و رزرو','نمونه‌کارها']) {
    await page.locator('#editor-tabs').getByRole('button', {name:label,exact:true}).click();
    const fields = await page.locator('#fields input, #fields select').evaluateAll(nodes => nodes.map(node => ({id:node.id,name:node.name})));
    expect(fields.every(field => field.id && field.name)).toBe(true);
    expect(new Set(fields.map(field => field.id)).size).toBe(fields.length);
  }
  await page.locator('#fields input').first().fill('پیش‌نویس خصوصی شیما');
  await page.getByRole('button', { name: 'ذخیره در مرورگر', exact: true }).click();
  await expect(page.locator('#feedback')).toContainText('تغییرات در همین مرورگر ذخیره شد.');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('shim-lac-content.json');
  expect(await download.failure()).toBeNull();
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#edit')).toBeFocused();
  await page.reload();
  await expect(page.locator('#gallery h3').first()).toHaveText('پیش‌نویس خصوصی شیما');
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
  await context.clearCookies();
  await page.reload();
  await expect(page.locator('#edit')).toHaveCount(0);
  await expect(page.locator('#gallery h3').first()).toHaveText(initial.gallery[0].title);
  expect(errors).toEqual([]);
});

test('nonce-authorized edge scripts run while unapproved inline scripts stay blocked', async ({ page }) => {
  // Emulate the documented edge nonce propagation; this is not a real Cloudflare challenge.
  await page.route(origin + '/', async route => {
    const response = await route.fetch();
    const nonce = /'nonce-([^']+)'/.exec(response.headers()['content-security-policy'])[1];
    const injected = `<script nonce="${nonce}">window.approvedEdgeScript = true;</script>` +
      '<script>window.unapprovedInlineScript = true;</script>' +
      '<script nonce="wrong-nonce">window.wrongNonceScript = true;</script>';
    await route.fulfill({response,body:(await response.text()).replace('</body>',injected+'</body>')});
  });
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.violatedDirective));
  });
  await page.goto('/');
  await expect(page.locator('#gallery article').first()).toBeVisible();
  expect(await page.evaluate(() => window.approvedEdgeScript)).toBe(true);
  expect(await page.evaluate(() => window.unapprovedInlineScript)).toBeUndefined();
  expect(await page.evaluate(() => window.wrongNonceScript)).toBeUndefined();
  await expect.poll(() => page.evaluate(() => window.cspViolations.length)).toBe(2);
});
