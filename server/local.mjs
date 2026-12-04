import { createServer } from 'node:http';
import { open, realpath } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { makeHandler } from './relay.mjs';
import { MemoryStore } from './state.mjs';

const publicRoot = fileURLToPath(new URL('../public/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'audio/webm',
  '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
  '.txt': 'text/plain; charset=utf-8', '.vtt': 'text/vtt; charset=utf-8',
};

function reply(res, status, message) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(message);
}
function lanOrigin(port) {
  const choices = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (/loopback|vethernet|virtualbox|vmware|docker|tailscale|tunnel|^veth|^br-/i.test(name)) continue;
    for (const { address, family, internal } of addresses ?? []) {
      if (internal || family !== 'IPv4' || !/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(address)) continue;
      choices.push({ address, wifi: /wi-?fi|wlan|wireless/i.test(name) });
    }
  }
  const best = choices.find(c => c.wifi) || choices[0];
  return best ? `http://${best.address}:${port}` : null;
}
function rangeOf(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2]) || size <= 0) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end ? { start, end } : null;
}

async function serveFile(req, res, root, rawPath) {
  let pathname;
  try { pathname = decodeURIComponent(rawPath); } catch { return reply(res, 400, 'Invalid URL.'); }
  if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\:<>"|?*\x00-\x1f]/.test(pathname)) {
    return reply(res, 404, 'Not found.');
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts.some(p => p.startsWith('.') || /[ .]$/.test(p) ||
      /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(p))) return reply(res, 404, 'Not found.');
  if (pathname.endsWith('/')) parts.push('index.html');
  let file;
  try {
    const base = await realpath(root);
    const target = await realpath(resolve(base, ...parts));
    const rel = relative(base, target);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return reply(res, 404, 'Not found.');
    file = await open(target, 'r');
    const stat = await file.stat();
    if (!stat.isFile()) return reply(res, 404, 'Not found.');
    let start = 0, end = stat.size - 1;
    res.setHeader('accept-ranges', 'bytes');
    if (req.headers.range !== undefined) {
      const range = rangeOf(req.headers.range, stat.size);
      if (!range) {
        res.setHeader('content-range', `bytes */${stat.size}`);
        return reply(res, 416, 'Range not satisfiable.');
      }
      ({ start, end } = range);
      res.statusCode = 206;
      res.setHeader('content-range', `bytes ${start}-${end}/${stat.size}`);
    }
    res.setHeader('content-type', types[extname(target).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('content-length', end - start + 1);
    res.setHeader('cache-control', 'no-cache');
    if (req.method === 'HEAD' || !stat.size) return res.end();
    await pipeline(file.createReadStream({ start, end }), res);
  } catch {
    if (!res.headersSent && !res.destroyed) reply(res, 404, 'Not found.');
    else if (!res.writableEnded) res.destroy();
  } finally { await file?.close().catch(() => {}); }
}

export function localServer({ root = publicRoot, store = new MemoryStore(), groqKey = process.env.GROQ_API_KEY, ...options } = {}) {
  const relay = makeHandler({ store, groqKey, ...options });
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 30_000 }, async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    const pathname = (req.url ?? '/').split('?')[0];
    if (pathname === '/api/fm') return relay(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('allow', 'GET, HEAD'); return reply(res, 405, 'Use GET or HEAD.'); }
    if (pathname === '/api/lan') {
      const peer = req.socket.remoteAddress;
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer) ||
          !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? '') ||
          req.headers['sec-fetch-site'] === 'cross-site') return reply(res, 404, 'Not found.');
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ origin: lanOrigin(req.socket.localPort) }));
    }
    return serveFile(req, res, root, pathname);
  });
  const sweep = setInterval(() => store?.sweep?.(), 60_000).unref();
  server.once('close', () => clearInterval(sweep));
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const server = localServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`SafeTrase FM: http://localhost:${port} (LAN: ${lanOrigin(port) ?? `http://<this-computer-IP>:${port}`}).`);
  });
}
