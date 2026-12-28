// LAN server: the built game and the multiplayer socket on one port.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createLobby } from './lobby.js';

const port = Number(process.env.PORT || 8080);
const root = resolve(process.env.STATIC_DIR || fileURLToPath(new URL('../dist', import.meta.url)));
const now = () => performance.now() / 1000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.hdr': 'image/vnd.radiance', '.wasm': 'application/wasm',
};
const MAX_MESSAGE = 1024, MAX_UNSENT = 64 * 1024; // bytes
const HEARTBEAT = 2000, MISSED = 5;

// ---------- files ----------
async function serve(req, res) {
  const refuse = (code) => res.writeHead(code).end();
  if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405);
  let path;
  try { path = decodeURIComponent(req.url.split('?')[0]); } catch { return refuse(400); }
  if (path.includes('\0')) return refuse(400);
  const file = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
  if (!file.startsWith(root + sep)) return refuse(403);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return refuse(404);
  const etag = `"${info.size}-${Math.round(info.mtimeMs)}"`, hashed = /^\/assets\/.*-[\w-]{8}\.\w+$/.test(path);
  const headers = { 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (req.headers['if-none-match'] === etag) return res.writeHead(304, headers).end();
  res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Content-Length': info.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
const server = createServer((req, res) => { serve(req, res).catch(() => res.destroy()); });

// ---------- players ----------
const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address);
const urls = addresses.map((a) => `http://${a}:${port}`);
const lobby = createLobby({ now, urls });

// Other web sites open in a player's browser must not be able to connect.
const sameSite = ({ origin, req }) => { try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } };
const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MESSAGE, verifyClient: sameSite });
sockets.on('error', () => {}); // the http server reports its own errors
sockets.on('connection', (socket) => {
  socket.on('error', () => {}); // oversized or broken frames; ws closes the socket itself
  const player = lobby.connect({
    send(text, droppable) { if (socket.readyState === socket.OPEN && !(droppable && socket.bufferedAmount > MAX_UNSENT)) socket.send(text); },
    close: () => socket.terminate(),
  });
  if (!player) { socket.terminate(); return; }
  socket.missed = 0;
  socket.on('message', (data) => {
    try { player.receive(data.toString()); } catch (error) { console.error(error); socket.terminate(); } // never let one message stop the race
  });
  socket.on('pong', () => { socket.missed = 0; player.pinged(performance.now() - socket.pingedAt); });
  socket.on('close', player.closed);
});
setInterval(lobby.tick, 1000 / 120);
setInterval(() => {
  for (const socket of sockets.clients) {
    if (++socket.missed > MISSED) { socket.terminate(); continue; }
    socket.pingedAt = performance.now();
    socket.ping();
  }
}, HEARTBEAT);

// ---------- start ----------
function stop(message) { console.error(message); process.exit(1); }
if (!Number.isInteger(port) || port < 1 || port > 65535) stop(`PORT буруу байна: ${process.env.PORT}`);
if (!(await stat(resolve(root, 'index.html')).catch(() => null))) stop(`Тоглоомын файл олдсонгүй: ${root}\nЭхлээд «npm run lan» эсвэл «npm run build» ажиллуулна уу.`);
server.on('error', (error) => stop(error.code === 'EADDRINUSE'
  ? `${port} порт аль хэдийн ашиглагдаж байна. Нөгөө серверийг хаах эсвэл өөр порт сонгоно уу: PORT=8090 npm run lan`
  : `Сервер асахад алдаа гарлаа: ${error.message}`));
server.listen(port, () => {
  console.log('\nХУРД сервер ажиллаж байна. Нэг Wi-Fi-д байгаа найзууд тань энэ хаягийг browser дээрээ нээнэ:\n');
  for (const url of urls.length ? urls : [`http://localhost:${port}`]) console.log(`   ${url}`);
  console.log('\nЗогсоох: Ctrl+C\n');
});
