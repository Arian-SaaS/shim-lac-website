// Loopback-only development gateway. Never deploy this file or expose its ports.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Miniflare } from 'miniflare';

const testing = process.argv.includes('--test');
const owner = process.argv.includes('--owner');
const port = Number(process.env.PORT || 4173);
const controlToken = process.env.LOCAL_TEST_TOKEN;
if (testing && !controlToken) throw new Error('LOCAL_TEST_TOKEN is required for test controls');
const localOwner = 'owner@example.test';
const mf = new Miniflare({
  modules: true,
  scriptPath: 'dist/server/index.js',
  compatibilityDate: '2026-08-06',
  d1Databases: { DB: 'shim-lac-local-only' },
  d1Persist: testing ? false : '.local/d1',
  bindings: {
    BOOKING_OWNER_EMAIL: localOwner,
    BOOKING_RATE_LIMIT_SECRET: 'local-only-sample-secret-never-use-in-production'
  }
});
const db = await mf.getD1Database('DB');
const worker = await mf.getWorker();
await db.prepare('CREATE TABLE IF NOT EXISTS __local_migrations (tag TEXT PRIMARY KEY)').run();
const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8'));
for (const { tag } of journal.entries) {
  if (await db.prepare('SELECT tag FROM __local_migrations WHERE tag = ?').bind(tag).first()) continue;
  const sql = await readFile(`drizzle/${tag}.sql`, 'utf8');
  const statements = sql.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean);
  await db.batch([...statements.map(s => db.prepare(s)), db.prepare('INSERT INTO __local_migrations VALUES (?)').bind(tag)]);
}

const sessions = new Map();
async function bodyOf(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw new Error('Local request too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const server = createServer(async (req, res) => {
  try {
    // Host validation prevents DNS rebinding against the local owner simulation.
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) {
      res.writeHead(403).end(); return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (/^(oai-|cf-|x-forwarded-|forwarded$|host$|connection$)/i.test(name)) continue;
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const sessionId = /(?:^|;\s*)local-test-session=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    const session = testing ? sessions.get(sessionId) : undefined;
    const ip = session ? session.ip : req.socket.remoteAddress;
    if (ip) headers.set('CF-Connecting-IP', ip);
    if (owner || session?.identity) {
      headers.set('oai-authenticated-user-email', owner ? localOwner : session.identity);
      headers.set('oai-authenticated-user-id', 'local-sample-user');
    }
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await bodyOf(req);
    // Service binding preserves an intentionally absent IP for fallback-limit tests.
    const response = await worker.fetch(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error.message);
    res.writeHead(500).end('Local development server error');
  }
});
await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));

// Separate authenticated control port exists only in the test process. No SQL endpoint.
let control;
if (testing) {
  control = createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${controlToken}` || req.method !== 'POST') {
      res.writeHead(403).end(); return;
    }
    try {
      let result = { ok: true };
      if (req.url === '/reset') {
        await db.batch([db.prepare('DELETE FROM appointments'), db.prepare('DELETE FROM booking_attempts')]);
        sessions.clear();
      } else if (req.url === '/session') {
        const { identity, ip } = JSON.parse(await bodyOf(req));
        const id = randomUUID();
        sessions.set(id, { identity, ip });
        result = { id };
      } else if (req.url === '/expire-limits') {
        await db.prepare('UPDATE booking_attempts SET expires_at = 0').run();
      } else if (req.url === '/counts') {
        result = {
          appointments: await db.prepare('SELECT COUNT(*) AS total FROM appointments').first(),
          attempts: (await db.prepare('SELECT attempts FROM booking_attempts ORDER BY attempts').all()).results,
          migrations: (await db.prepare('SELECT tag FROM __local_migrations ORDER BY tag').all()).results
        };
      } else { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    } catch (error) { console.error(error.message); res.writeHead(500).end(); }
  });
  await new Promise(resolve => control.listen(port + 1, '127.0.0.1', resolve));
}
console.log(`SHIM_LAC local ${owner ? 'OWNER SIMULATION' : 'anonymous'}: http://127.0.0.1:${port}`);
console.log(`D1: ${testing ? 'disposable test database' : '.local/d1 (sample/local data only)'}`);
async function close() {
  server.close();
  control?.close();
  await mf.dispose();
  process.exit();
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
