const durations = {hand:120, foot:45, pedicure:60};
const securityHeaders = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};
const contentSecurityPolicy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src 'self' https:", "media-src 'self' https:", "connect-src 'self'",
  "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'"
].join('; ');
const json = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers:{...securityHeaders, 'Cache-Control':'no-store', ...headers}
});
const bookingWindowSeconds = 600;
const maxBookingAttempts = 8;
const maxUpcomingPerPhone = 3;
const encoder = new TextEncoder();
const tehran = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Tehran', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});

function clock(now = new Date()) {
  const parts = Object.fromEntries(tehran.formatToParts(now).map(({type,value}) => [type,value]));
  return {day:parts.year + '-' + parts.month + '-' + parts.day, minute:Number(parts.hour)*60+Number(parts.minute)};
}

function slots(day, service, now = clock()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Object.hasOwn(durations, service)) return [];
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== day || day < now.day) return [];
  if (+date - Date.parse(now.day) > 30*86400000) return [];
  const weekday = date.getUTCDay();
  if (weekday === 5) return [];
  const open = weekday === 3 ? 540 : 600;
  const close = weekday === 3 ? 1200 : 1140;
  const starts = [];
  for (let start = open; start + durations[service] <= close; start += 15) {
    if (day !== now.day || start > now.minute) starts.push(start);
  }
  return starts;
}

function isOwner(request, env) {
  const email = request.headers.get('oai-authenticated-user-email');
  return Boolean(env.BOOKING_OWNER_EMAIL && email && email.toLowerCase() === env.BOOKING_OWNER_EMAIL.toLowerCase());
}

function normalizePhone(value) {
  return String(value ?? '').trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[\s()-]/g,'').replace(/^(?:\+98|0098)/,'0');
}

async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Object.assign(new Error('Missing JSON'), {status:400});
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        throw Object.assign(new Error('JSON too large'), {status:413});
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid JSON object');
    return body;
  } catch (error) {
    throw Object.assign(error, {status:error.status === 413 ? 413 : 400});
  } finally { reader.releaseLock(); }
}

async function bookingRetryAfter(request, env) {
  if (!env.BOOKING_RATE_LIMIT_SECRET) throw new Error('Booking rate limit is not configured');
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.BOOKING_RATE_LIMIT_SECRET),
    {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  const clientKey = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2,'0')).join('');
  const now = Math.floor(Date.now()/1000);
  const expiresAt = (Math.floor(now/bookingWindowSeconds)+1)*bookingWindowSeconds;
  const limit = ip === 'unknown' ? 25 : maxBookingAttempts;
  const [attempt] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO booking_attempts (client_key, expires_at, attempts)
      VALUES (?, ?, 1)
      ON CONFLICT(client_key) DO UPDATE SET
        attempts = CASE WHEN booking_attempts.expires_at <= ? THEN 1 ELSE booking_attempts.attempts + 1 END,
        expires_at = excluded.expires_at
      WHERE booking_attempts.expires_at <= ? OR booking_attempts.attempts < ?
      RETURNING attempts`).bind(clientKey,expiresAt,now,now,limit),
    env.DB.prepare(`DELETE FROM booking_attempts WHERE client_key IN (
      SELECT client_key FROM booking_attempts WHERE expires_at <= ? ORDER BY expires_at LIMIT 100
    )`).bind(now)
  ]);
  return attempt.results.length ? 0 : expiresAt - now;
}

async function handleApi(request, env, url) {
  const owner = isOwner(request, env);
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return json({}, 403);
  if (url.pathname === '/api/availability' && request.method === 'GET') {
    const now = clock();
    const day = url.searchParams.get('day') || now.day;
    const service = url.searchParams.get('service') || 'hand';
    const starts = slots(day, service, now);
    if (!starts.length) return json({today:now.day, slots:[], owner});
    const {results} = await env.DB.prepare('SELECT start_min, end_min FROM appointments WHERE day = ?').bind(day).all();
    return json({today:now.day, owner, slots:starts.filter(start => results.every(row => start >= row.end_min || start + durations[service] <= row.start_min))});
  }
  if (url.pathname === '/api/book' && request.method === 'POST') {
    let body;
    try {
      body = await readJson(request);
    } catch (error) { return json({}, error.status); }
    const {day, service, start, id} = body;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? normalizePhone(body.phone) : '';
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        typeof service !== 'string' || !Object.hasOwn(durations, service) ||
        !Number.isInteger(start) || start < 0 || start >= 1440 || name.length < 2 || name.length > 80 ||
        !/^09\d{9}$/.test(phone) || typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return json({}, 400);
    const existingBooking = env.DB.prepare(`SELECT day, start_min AS start, end_min AS end, service
      FROM appointments WHERE id=? AND day=? AND start_min=? AND service=? AND name=? AND phone=?`)
      .bind(id,day,start,service,name,phone);
    const previous = await existingBooking.first();
    if (previous) return json({id,...previous});
    const now = clock();
    if (!slots(day, service, now).includes(start)) return json({},400);
    const retryAfter = await bookingRetryAfter(request, env);
    if (retryAfter) return json({code:'rate_limit'},429,{'Retry-After':String(retryAfter)});
    const end = start + durations[service];
    const countUpcoming = `SELECT COUNT(*) AS total FROM appointments
      WHERE phone = ? AND day >= ? AND (day > ? OR end_min > ?)`;
    const phoneWindow = [phone,now.day,now.day,now.minute];
    // Check both limits in the same statement that creates the appointment.
    const result = await env.DB.prepare(`INSERT OR IGNORE INTO appointments (id, day, start_min, end_min, service, name, phone)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
        SELECT 1 FROM appointments WHERE day = ? AND start_min < ? AND end_min > ?
      ) AND (${countUpcoming}) < ?`)
      .bind(id,day,start,end,service,name,phone,day,end,start,...phoneWindow,maxUpcomingPerPhone).run();
    if (result.meta.changes) return json({id,day,start,end,service}, 201);
    const retry = await existingBooking.first();
    if (retry) return json({id,...retry});
    const {total} = await env.DB.prepare(countUpcoming).bind(...phoneWindow).first();
    return total >= maxUpcomingPerPhone ? json({code:'appointment_limit'},422) : json({},409);
  }
  if (url.pathname === '/api/appointments' && request.method === 'GET') {
    if (!owner) return json({},403);
    const {results} = await env.DB.prepare(`SELECT id, day, start_min AS start, end_min AS end, service, name, phone
      FROM appointments WHERE day >= ? ORDER BY day, start_min`).bind(clock().day).all();
    return json({appointments:results});
  }
  if (url.pathname === '/api/cancel' && request.method === 'POST') {
    if (!owner) return json({},403);
    let id;
    try { ({id} = await readJson(request)); } catch (error) { return json({},error.status); }
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return json({},400);
    await env.DB.prepare('DELETE FROM appointments WHERE id = ?').bind(id).run();
    return json({ok:true});
  }
  return json({},404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await handleApi(request, env, url); }
      catch (error) { console.error('Appointment request failed', error?.message); return json({}, 503); }
    }
    const owner = isOwner(request, env);
    if (url.pathname.startsWith('/owner/') && !owner) return json({},403);
    const file = files[url.pathname === '/' ? '/index.html' : url.pathname];
    if (!file || !['GET','HEAD'].includes(request.method)) return new Response('Not found', {status:404,headers:securityHeaders});
    const headers = {...securityHeaders, 'Content-Type':file[0]};
    let body = Uint8Array.from(atob(file[1]), c => c.charCodeAt(0));
    if (file[0].startsWith('text/html')) {
      // Cloudflare reads this response-header nonce when adding JavaScript Detections.
      // Keep it unpredictable and unique per response, including owner pages.
      const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
      headers['Content-Security-Policy'] = contentSecurityPolicy.replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'");
      const html = new TextDecoder().decode(body)
        .replace('<!-- owner-controls -->', owner ? '<button id="edit" class="textlink" hidden>ویرایش محتوا</button>' : '')
        .replace('<!-- owner-editor -->', owner ? new TextDecoder().decode(Uint8Array.from(atob(files['/owner/editor.html'][1]), c => c.charCodeAt(0))) : '')
        .replaceAll('<script type="module"', '<script nonce="' + nonce + '" type="module"');
      body = new TextEncoder().encode(html);
    }
    // Identity-specific pages and editor assets must never enter shared/browser caches.
    if (file[0].startsWith('text/html') || url.pathname.startsWith('/owner/')) {
      headers['Cache-Control'] = 'private, no-store';
      headers['Vary'] = 'Cookie';
    }
    return new Response(request.method === 'HEAD' ? null : body,
      {headers});
  }
};
