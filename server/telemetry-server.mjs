import { createServer } from 'node:http';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { validEvent, aggregateFile } from './telemetry-stats.mjs';

const dashboard = new URL('./dashboard.html', import.meta.url);
function equal(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function authorized(header = '', token) {
  if (!token || token.length < 16) return false;
  return equal(header, 'Bearer ' + token) ||
    equal(header, 'Basic ' + Buffer.from('stats:' + token).toString('base64'));
}
export function makeServer({
  file = resolve('data/telemetry.jsonl'), token = process.env.STATS_TOKEN,
  origin = process.env.PUBLIC_ORIGIN, limit = 120, now = Date.now,
} = {}) {
  if (origin && new URL(origin).origin !== origin) throw Error('PUBLIC_ORIGIN must be a canonical origin');
  const buckets = new Map();
  let ready;
  let statsCache;
  const server = createServer(async (req, res) => {
    const done = (status, body = '', mime = 'text/plain') => {
      res.writeHead(status, {
        'Content-Type': mime + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      });
      res.end(body);
    };
    try {
      if (req.url === '/api/stats' || req.url === '/api/dashboard') {
        if (req.method !== 'GET') return done(405);
        if (!authorized(req.headers.authorization, token)) {
          res.setHeader('WWW-Authenticate', 'Basic realm="MiniNoita stats"');
          return done(401);
        }
        if (req.url === '/api/dashboard') return done(200, await readFile(dashboard), 'text/html');
        if (!statsCache || now() >= statsCache.until) {
          statsCache = { until: now() + 5000, data: aggregateFile(file, now()) };
        }
        return done(200, JSON.stringify(await statsCache.data), 'application/json');
      }
      if (req.url !== '/api/telemetry') return done(404);
      if (req.method === 'HEAD') {
        res.setHeader('X-MiniNoita-Telemetry', '1');
        return done(204);
      }
      if (req.method !== 'POST') return done(405);
      const expected = origin || 'http://' + req.headers.host;
      if (req.headers.origin !== expected || req.headers['sec-fetch-site'] === 'cross-site') return done(403);
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return done(415);
      if (Number(req.headers['content-length']) > 4096) return done(413);
      const t = now();
      // Behind the trusted loopback proxy a shared budget intentionally bounds total disk writes.
      const key = req.socket.remoteAddress;
      if (buckets.size >= 1024) {
        for (const [k, v] of buckets) if (v.until <= t) buckets.delete(k);
      }
      if (!buckets.has(key) && buckets.size >= 1024) return done(429);
      let b = buckets.get(key);
      if (!b || b.until <= t) buckets.set(key, b = { until: t + 60000, count: 0 });
      if (++b.count > limit) return done(429);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) return done(413);
        chunks.push(chunk);
      }
      let event;
      try { event = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return done(400); }
      if (!validEvent(event, t)) return done(422);
      await (ready ??= mkdir(dirname(file), { recursive: true, mode: 0o700 }));
      await appendFile(file, JSON.stringify(event) + '\n', { mode: 0o600 });
      return done(204);
    } catch {
      if (!res.headersSent && !res.destroyed) done(500);
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  makeServer().listen(8787, '127.0.0.1');
}
