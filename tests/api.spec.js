import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { origin, control, session, openDay, booking, book } from './helpers.js';

test.beforeEach(async ({ request }) => { await control(request, '/reset'); });

test('migrations, duration, studio hours, Tehran day and booking horizon', async ({ request }) => {
  const counts = await control(request, '/counts');
  expect(counts.migrations.map(row => row.tag)).toEqual(['0000_appointments', '0001_booking_limits']);
  const invalid = await (await request.get('/api/availability?day=invalid')).json();
  expect(invalid.today).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date()));
  for (let offset = 1; offset <= 7; offset++) {
    const date = new Date(invalid.today + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    const day = date.toISOString().slice(0, 10);
    for (const [service, duration] of Object.entries({ hand: 120, foot: 45, pedicure: 60 })) {
      const { slots } = await (await request.get(`/api/availability?day=${day}&service=${service}`)).json();
      if (date.getUTCDay() === 5) expect(slots).toEqual([]);
      else {
        expect(slots[0]).toBe(date.getUTCDay() === 3 ? 540 : 600);
        expect(slots.at(-1) + duration).toBe(date.getUTCDay() === 3 ? 1200 : 1140);
      }
    }
  }
  for (const day of ['2026-02-30', '2000-01-01', await openDay(request, 32)]) {
    expect((await (await request.get(`/api/availability?day=${day}`)).json()).slots).toEqual([]);
  }
});

test('competing overlapping reservations have one winner; adjacent slots stay available', async ({ request }) => {
  const day = await openDay(request);
  const responses = await Promise.all([
    book(request, booking(day, { start: 600 })),
    book(request, booking(day, { start: 615, phone: '09120000002' }))
  ]);
  expect(responses.map(r => r.status()).sort()).toEqual([201, 409]);
  const winner = await responses.find(r => r.status() === 201).json();
  const { slots } = await (await request.get(`/api/availability?day=${day}&service=foot`)).json();
  expect(slots).not.toContain(winner.start);
  expect(slots).toContain(winner.end);
  expect((await book(request, booking(day, { start: winner.end, phone: '09120000003' }))).status()).toBe(201);
});

test('concurrent exact retries create one record and completed retries do not consume limits', async ({ request }) => {
  const payload = booking(await openDay(request));
  const responses = await Promise.all([book(request, payload), book(request, payload)]);
  expect(responses.map(r => r.status()).sort()).toEqual([200, 201]);
  const before = await control(request, '/counts');
  for (let i = 0; i < 10; i++) expect((await book(request, payload)).status()).toBe(200);
  expect(await control(request, '/counts')).toEqual(before);
  expect(before.appointments.total).toBe(1);
  expect((await book(request, { ...payload, name: 'شخص دیگر' })).status()).toBe(409);
});

test('validates malformed, oversized and invalid requests without allocating bookings', async ({ request }) => {
  const payload = booking(await openDay(request));
  const invalid = [null, [], '{', { ...payload, name: ' ' }, { ...payload, phone: '123' },
    { ...payload, service: 'constructor' }, { ...payload, start: 601 }, { ...payload, start: '600' },
    { ...payload, day: '2026-02-30' }, { ...payload, id: 'bad' }];
  for (const data of invalid) expect((await book(request, data)).status()).toBe(400);
  expect((await book(request, { ...payload, name: 'x'.repeat(2100) })).status()).toBe(413);
  expect((await control(request, '/counts')).appointments.total).toBe(0);
});

test('phone normalization shares the atomic three-appointment cap', async ({ request }) => {
  const day = await openDay(request);
  for (const [index, phone] of ['۰۹۱۲۰۰۰۰۰۰۱', '+98 912-000-0001', '٠٩١٢٠٠٠٠٠٠١'].entries()) {
    expect((await book(request, booking(day, { phone, start: 600 + index * 60 }))).status()).toBe(201);
  }
  const response = await book(request, booking(day, { phone: '00989120000001', start: 900 }));
  expect(response.status()).toBe(422);
  expect(await response.json()).toEqual({ code: 'appointment_limit' });
  await control(request, '/reset');
  const results = await Promise.all([600, 660, 720, 780].map(start => book(request, booking(day, { start }))));
  expect(results.map(r => r.status()).sort()).toEqual([201, 201, 201, 422]);
});

test('eight attempts per IP, independent clients, expiry and retry-after', async ({ request }) => {
  const day = await openDay(request);
  const headers = await session(request);
  const responses = await Promise.all(Array.from({ length: 9 }, () => book(request, booking(day), headers)));
  expect(responses.filter(r => r.status() === 429)).toHaveLength(1);
  const limited = responses.find(r => r.status() === 429);
  expect(Number(limited.headers()['retry-after'])).toBeGreaterThan(0);
  expect(Number(limited.headers()['retry-after'])).toBeLessThanOrEqual(600);
  expect((await book(request, booking(day), await session(request, { ip: '192.0.2.2' }))).status()).toBe(409);
  await control(request, '/expire-limits');
  expect((await book(request, booking(day), headers)).status()).toBe(409);
});

test('missing client IP uses one shared 25-attempt fallback', async ({ request }) => {
  const day = await openDay(request);
  const a = await session(request, { ip: null });
  const b = await session(request, { ip: null });
  for (let i = 0; i < 25; i++) {
    const result = await book(request, booking(day), i % 2 ? a : b);
    expect(result.status()).toBe(i ? 409 : 201);
  }
  expect((await book(request, booking(day), b)).status()).toBe(429);
});

test('gateway strips forged identity and IP headers; Worker denies anonymous and non-owner management', async ({ request }) => {
  const forged = { 'oai-authenticated-user-email': 'owner@example.test', 'oai-authenticated-user-id': 'fake' };
  for (const headers of [{}, forged, await session(request, { identity: 'visitor@example.test' })]) {
    expect((await request.get('/api/appointments', { headers })).status()).toBe(403);
    expect((await request.post('/api/cancel', { headers: { Origin: origin, ...headers }, data: { id: randomUUID() } })).status()).toBe(403);
    expect((await (await request.get('/api/availability?day=invalid', { headers })).json()).owner).toBe(false);
  }
  const day = await openDay(request);
  for (let i = 0; i < 8; i++) {
    expect((await book(request, booking(day), { 'CF-Connecting-IP': `192.0.2.${i}`, 'X-Forwarded-For': `192.0.2.${i}` })).status()).toBe(i ? 409 : 201);
  }
  expect((await book(request, booking(day), { 'CF-Connecting-IP': '192.0.2.99' })).status()).toBe(429);
});

test('cross-origin and missing-origin writes are rejected, including owner cancellation', async ({ request }) => {
  const payload = booking(await openDay(request));
  const owner = await session(request, { identity: 'owner@example.test' });
  for (const Origin of [undefined, 'null', 'https://evil.example', 'http://127.0.0.1:9999']) {
    const headers = { ...owner, ...(Origin ? { Origin } : {}) };
    expect((await request.post('/api/book', { headers, data: payload })).status()).toBe(403);
    expect((await request.post('/api/cancel', { headers, data: { id: payload.id } })).status()).toBe(403);
  }
  const preflight = await request.fetch('/api/book', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  expect(preflight.headers()['access-control-allow-origin']).toBeUndefined();
});

test('owner gets start/end fields and can cancel; responses carry security headers', async ({ request }) => {
  const payload = booking(await openDay(request));
  expect((await book(request, payload)).status()).toBe(201);
  const headers = await session(request, { identity: 'OWNER@example.test' });
  const appointments = await request.get('/api/appointments', { headers });
  expect(appointments.headers()['cache-control']).toBe('no-store');
  expect((await appointments.json()).appointments[0]).toMatchObject({ start: 600, end: 645, phone: payload.phone });
  expect((await request.post('/api/cancel', { headers: { ...headers, Origin: origin }, data: { id: payload.id } })).status()).toBe(200);
  expect((await (await request.get('/api/appointments', { headers })).json()).appointments).toEqual([]);
  const home = await request.get('/');
  expect(home.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(home.headers()['strict-transport-security']).toBe('max-age=31536000');
  expect(home.headers()['x-content-type-options']).toBe('nosniff');
});

test('owner cancellation rejects null and oversized JSON with client errors', async ({ request }) => {
  const headers = { ...await session(request, { identity: 'owner@example.test' }), Origin: origin };
  const invalid = await request.post('/api/cancel', { headers: { ...headers, 'Content-Type': 'application/json' }, data: 'null' });
  expect(invalid.status()).toBe(400);
  const oversized = await request.post('/api/cancel', { headers, data: { id: 'x'.repeat(3000) } });
  expect(oversized.status()).toBe(413);
});

test('editor markup and assets require owner identity, including direct and HEAD requests', async ({ request }) => {
  const owner = await session(request, { identity: 'owner@example.test' });
  const other = await session(request, { identity: 'visitor@example.test' });
  const forged = { 'oai-authenticated-user-email': 'owner@example.test', 'oai-authenticated-user-id': 'fake' };
  for (const headers of [{}, other, forged]) {
    for (const path of ['/', '/index.html']) {
      const response = await request.get(path, { headers });
      expect(await response.text()).not.toContain('id="edit"');
      expect(await response.text()).not.toContain('id="editor"');
      expect(response.headers()['cache-control']).toContain('no-store');
    }
    for (const path of ['/owner/editor.js', '/owner/editor.html', '/owner/editor.js?download=1']) {
      expect((await request.get(path, { headers })).status()).toBe(403);
      expect((await request.head(path, { headers })).status()).toBe(403);
    }
  }
  for (const path of ['/', '/index.html', '/owner/editor.js', '/owner/editor.html']) {
    const response = await request.get(path, { headers: owner });
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    expect(response.headers().vary).toBe('Cookie');
    if (path === '/' || path === '/index.html') expect(await response.text()).toContain('id="editor"');
  }
});

test('HTML CSP nonces match module tags and change for each anonymous/owner response', async ({ request }) => {
  const seen = new Set();
  for (const headers of [{}, await session(request, {identity:'owner@example.test'})]) {
    for (const path of ['/', '/index.html', '/']) {
      const response = await request.get(path, {headers});
      const csp = response.headers()['content-security-policy'];
      const nonce = /'nonce-([A-Za-z0-9+/]{22}==)'/.exec(csp)?.[1];
      expect(nonce).toBeTruthy();
      expect(seen.has(nonce)).toBe(false);
      seen.add(nonce);
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).toContain("frame-ancestors 'none'");
      const tags = [...(await response.text()).matchAll(/<script\b[^>]*>/g)].map(match => match[0]);
      expect(tags).toHaveLength(2);
      expect(tags.every(tag => tag.includes(`nonce="${nonce}"`))).toBe(true);
      expect(response.headers()['cache-control']).toContain('no-store');
    }
  }
});
