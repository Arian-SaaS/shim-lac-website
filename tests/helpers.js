import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export const origin = 'http://127.0.0.1:4173';
export async function control(request, path, data = {}) {
  const response = await request.post('http://127.0.0.1:4174' + path, {
    headers: { Authorization: `Bearer ${process.env.LOCAL_TEST_TOKEN}` }, data
  });
  expect(response.ok()).toBeTruthy();
  return response.json();
}
export async function session(request, { identity, ip = '192.0.2.1' } = {}) {
  const { id } = await control(request, '/session', { identity, ip });
  return { Cookie: `local-test-session=${id}` };
}
export async function openDay(request, offset = 1) {
  const { today } = await (await request.get('/api/availability?day=invalid')).json();
  let date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  if (date.getUTCDay() === 5) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
export function booking(day, changes = {}) {
  return { id: randomUUID(), day, service: 'foot', start: 600, name: 'مشتری آزمایشی', phone: '09120000001', ...changes };
}
export function book(request, data, headers = {}) {
  return request.post('/api/book', { headers: { Origin: origin, ...headers }, data });
}
export async function selectBooking(page, request) {
  const day = await openDay(request);
  await page.goto('/#booking');
  await expect(page.locator('#reserve-day option')).not.toHaveCount(0);
  await page.locator('#reserve-service').selectOption('foot');
  await page.locator('#reserve-day').selectOption(day);
  await expect(page.locator('#reserve-time option[value="600"]')).toHaveCount(1);
  await page.locator('#reserve-time').selectOption('600');
  return day;
}
