/**
 * Laptop hosting: serves the built game and runs the match on this computer.
 * Friends on the same hotspot open the address it prints. No internet needed.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';
import { HostSession } from '../src/net/host';
import type { Link } from '../src/net/protocol';
import { rank } from './addresses';

const port = Number(process.env.PORT) || 3000;
const dist = resolve(import.meta.dirname, '../dist');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

if (!existsSync(join(dist, 'index.html'))) {
  console.error('The game is not built yet. Run: npm run lan');
  process.exit(1);
}

/** Addresses friends can use, the likeliest first. */
const addresses = () => rank(Object.entries(networkInterfaces()).flatMap(([name, l]) =>
  (l ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, address: i.address })))).map((a) => a.address);

const http = createServer((req, res) => {
  let path: string;
  try { path = decodeURIComponent((req.url ?? '/').split('?')[0]); } catch { res.writeHead(400); res.end('Bad address'); return; }
  if (path === '/lan.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ plaza: true, urls: addresses().map((a) => `http://${a}:${port}`) }));
    return;
  }
  const file = normalize(join(dist, path === '/' ? 'index.html' : path));
  if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});

// Nobody plays on the server itself, so whoever has been here longest is in charge.
const host = new HostSession({ code: 'LAN', sharedAdmin: true });
const wss = new WebSocketServer({ server: http, path: '/play', maxPayload: 256 * 1024 });
wss.on('error', () => {}); // the web server below reports it in plain words
wss.on('connection', (ws, req) => {
  req.socket.setNoDelay(true);
  const link: Link = {
    fast: (d) => { if (ws.readyState === 1 && ws.bufferedAmount < 32_000) ws.send(d); },
    sure: (t) => { if (ws.readyState === 1) ws.send(t); },
    onfast() {}, onsure() {}, onclose() {}, close: () => ws.close(),
  };
  ws.on('message', (data, binary) => {
    const b = data as Buffer;
    if (binary) link.onfast(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); else link.onsure(b.toString());
  });
  ws.on('close', () => link.onclose());
  ws.on('error', () => ws.terminate());
  host.connect(link);
});

setInterval(() => host.update(), 8);

http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Close the other copy, or start with another port: PORT=3001 npm run lan` : e.message);
  process.exit(1);
});
http.listen(port, '0.0.0.0', async () => {
  const urls = addresses().map((a) => `http://${a}:${port}`);
  console.log('\nGully Karts is running on this computer.\n');
  if (!urls.length) { console.log('No network found. Connect to the hotspot, then start this again.'); return; }
  console.log(await QRCode.toString(urls[0], { type: 'terminal', small: true }));
  console.log(`Friends on the same hotspot open:  ${urls[0]}\n`);
  if (urls.length > 1) console.log(`If that does not open for them, try:  ${urls.slice(1).join('   or   ')}\n`);
  console.log('If it does not load for them, allow Node through this computer\'s firewall.\nPress Ctrl+C to stop.\n');
});
process.on('SIGINT', () => { host.close('The laptop stopped the game.'); setTimeout(() => process.exit(0), 200); });
