// The real server process: files, sockets, and people who send rubbish.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket as Socket } from 'ws';
import { connect } from '../src/net/client.js';
import { STOCK } from '../src/cars/tuning.js';
import { createWorld } from './net-helpers.js';

const PORT = 8231, URL_WS = `ws://127.0.0.1:${PORT}/ws`, CAR = { carId: 'gtr', color: '#e9e9e4' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (env) => spawn(process.execPath, [fileURLToPath(new URL('../server/index.js', import.meta.url))], { env: { ...process.env, ...env } });
async function until(check, ms = 5000) { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (check()) return; assert.fail(`waited in vain for ${check}`); }

let folder, server, output = '';
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'lan-'));
  await mkdir(join(folder, 'dist/assets'), { recursive: true });
  await writeFile(join(folder, 'secret.txt'), 'secret');
  await writeFile(join(folder, 'dist/index.html'), '<title>x</title>');
  await writeFile(join(folder, 'dist/car.glb'), 'glb');
  await writeFile(join(folder, 'dist/assets/index-C3qh5v-J.js'), '1');
  server = run({ PORT, STATIC_DIR: join(folder, 'dist') });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (d) => { output += d; });
  await until(() => output.includes('Ctrl+C'));
});
after(async () => { server.kill(); await rm(folder, { recursive: true }); });

/** path is sent exactly as written; fetch() would tidy up the dots. */
const get = (path, options = {}) => new Promise((done, fail) => {
  http.request({ host: '127.0.0.1', port: PORT, path, ...options }, (res) => { let body = ''; res.on('data', (d) => { body += d; }); res.on('end', () => done({ status: res.statusCode, headers: res.headers, body })); }).on('error', fail).end();
});
const open = async (options) => {
  const socket = new Socket(URL_WS, options), got = [];
  socket.on('message', (d) => got.push(JSON.parse(d))); socket.on('error', () => {});
  await new Promise((r) => { socket.once('open', r); socket.once('close', r); });
  return Object.assign(socket, { got });
};

test('files: types, caching, nothing outside the folder', async () => {
  const index = await get('/?x=1');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /^text\/html/);
  assert.equal(index.headers['cache-control'], 'no-cache');
  assert.equal((await get('/', { headers: { 'If-None-Match': index.headers.etag } })).status, 304);
  assert.equal((await get('/car.glb')).headers['content-type'], 'model/gltf-binary');
  const asset = await get('/assets/index-C3qh5v-J.js');
  assert.match(asset.headers['cache-control'], /immutable/);
  assert.match(asset.headers['content-type'], /^text\/javascript/);
  for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt', '//../secret.txt', '/%00', '/%', '/..%5csecret.txt', '/nothing', '/assets', '/assets/']) {
    const { status, body } = await get(path);
    assert.ok(status >= 400 && status < 500 && !body.includes('secret'), `${path} gave ${status}`);
  }
  assert.equal((await get('/', { method: 'POST' })).status, 405);
});

test('connect(): lobby and clock; fails quickly without a server and within 4 s with a mute one', async () => {
  const lan = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (lan) assert.ok(output.includes(`http://${lan.address}:${PORT}`), output);
  const me = await connect(`ws://${lan?.address ?? '127.0.0.1'}:${PORT}/ws`), lobbies = [];
  assert.deepEqual([me.lobby.state, me.lobby.players, me.lobby.hostId], ['lobby', [], null]);
  me.on('lobby', (l) => lobbies.push(l));
  me.join({ name: ' Бат ', ...CAR });
  await until(() => lobbies.length);
  assert.deepEqual(me.lobby.players, [{ id: me.id, name: 'Бат', ...CAR, tune: STOCK, ready: false, ping: 0, inRace: false }]);
  me.leave();
  await assert.rejects(connect('ws://127.0.0.1:8239/ws'), { code: 'closed' });
  const mute = net.createServer((s) => s.on('error', () => {})).listen(8232), began = Date.now();
  await assert.rejects(connect('ws://127.0.0.1:8232/ws'), { code: 'closed' });
  assert.ok(Date.now() - began < 4500);
  mute.close(); mute.closeAllConnections?.();
});

test('bad clients are cut off or ignored; others notice nothing', async () => {
  const good = await connect(URL_WS);
  good.join({ name: 'Сайн', ...CAR });
  let closed = false; good.on('close', () => { closed = true; });

  const big = await open(); big.send('x'.repeat(5000));
  await until(() => big.readyState === Socket.CLOSED);
  const flood = await open(); for (let i = 0; i < 3000; i++) if (flood.readyState === Socket.OPEN) flood.send('{"type":"ping","sent":1}');
  await until(() => flood.readyState === Socket.CLOSED);
  const odd = await open();
  odd.send(Buffer.from([1, 2, 3, 255])); odd.send(Buffer.alloc(0));
  odd._socket.write(Buffer.from([0xff, 0xff, 0, 0])); // not a WebSocket frame
  await until(() => odd.readyState === Socket.CLOSED);
  const foreign = await open({ origin: 'http://evil.example' });
  assert.equal(foreign.got.length, 0);
  const same = await open({ origin: `http://127.0.0.1:${PORT}` });
  await until(() => same.got.length); same.close();

  good.update({ ready: true });
  await until(() => good.lobby.players[0]?.ready);
  assert.equal(closed, false);
  good.leave();
});

test('a taken port gives a clear message', async () => {
  const second = run({ PORT, STATIC_DIR: join(folder, 'dist') });
  let text = ''; second.stderr.on('data', (d) => { text += d; });
  assert.equal(await new Promise((r) => second.on('exit', r)), 1);
  assert.match(text, /8231 порт аль хэдийн ашиглагдаж байна/);
});

// ---------- message checks, without sockets ----------
test('the seventh player is refused; names, cars and colours are checked', () => {
  const world = createWorld(), clients = Array.from({ length: 7 }, (_, i) => world.addClient({ name: `Т${i}` }));
  world.run(1);
  for (const c of clients) { c.join(); world.run(.2); }
  assert.deepEqual(clients.map((c) => c.errors), [[], [], [], [], [], [], ['full']]);
  assert.equal(clients[6].net.lobby.players.length, 6);
  const [host, guest] = clients, name = () => world.lobby && guest.net.lobby.players[1].name;
  const bad = ['', '   ', 'а'.repeat(17), 'а\nб', 'а\u0000', '\u202eаб', '\u200b', 5, null, {}, 'x'.repeat(900)];
  for (const n of bad) { guest.net.update({ name: n }); world.run(.2); assert.equal(guest.errors.pop(), 'badName', JSON.stringify(n)); }
  assert.equal(name(), 'Т1');
  guest.net.update({ name: '<b>Ө🏁</b>' }); world.run(.2);
  assert.equal(name(), '<b>Ө🏁</b>'); // shown as text by the UI
  for (const change of [{ carId: 'tank' }, { carId: '__proto__' }, { carId: ['gtr'] }, { color: 'red' }, { color: '#12345' }, { color: '#e9e9e4;x' }, { ready: 1 }]) guest.net.update(change);
  for (const change of [{ track: 'moon' }, { track: 'constructor' }, { track: ['city'] }, { laps: 0 }, { laps: 1.5 }, { laps: '3' }, { laps: 1e9 }, { difficulty: 'toString' }, { aiFill: 'yes' }]) host.net.configure(change);
  guest.net.configure({ laps: 7 }); guest.net.start(); world.run(.5);
  const { players, track, laps, difficulty, aiFill, state } = host.net.lobby;
  assert.deepEqual({ ...players[1], ping: 0 }, { id: guest.net.id, name: '<b>Ө🏁</b>', ...CAR, tune: STOCK, ready: false, ping: 0, inRace: false });
  assert.deepEqual([track, laps, difficulty, aiFill, state], ['sakura', 3, 'normal', true, 'lobby']);
  host.net.start(); world.run(.5);
  assert.deepEqual(host.errors, ['notReady']);
});

test('rubbish during a race changes nothing', () => {
  const world = createWorld({ seed: 12 }), [a, b] = world.begin([{ name: 'А' }, { name: 'Б', carId: 'supra' }], { laps: 1, aiFill: false });
  world.run(10);
  const e = b.server(), v = b.race.player.vehicle, right = () => [world.time, v.x, v.z, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
  b.input = () => ({ throttle: .5 }); // keeps reporting normally in between
  const values = [null, 'x', '1e999', -1e9, 1e9, {}, [], true], raw = ['', '{', 'null', '7', '[]', '"car"', '{"type":"__proto__"}', '{"type":"constructor"}', '{"type":"car"}', '{"type":"loaded","race":{}}', '{"type":"ping","sent":1e999}',
    `{"type":"car","epoch":${e.epoch},"state":[${'1e999,'.repeat(12)}0]}`, `{"type":"car","epoch":${e.epoch},"state":${'['.repeat(400)}${']'.repeat(400)}}`];
  let progress = e.progress;
  for (let round = 0; round < 40; round++) {
    const rows = right().map((_, i) => right().with(i, values[Math.floor(world.random() * values.length)]));
    rows.push([], right().slice(1), right().with(1, v.x + 300), right().with(11, 0), right().with(11, 8), right().with(0, world.time + 5));
    for (const text of [raw[round % raw.length], ...rows.slice(round % 2 * 9, round % 2 * 9 + 10).map((state) => JSON.stringify({ type: 'car', epoch: e.epoch, state }))]) if (round % 4 === 0 || !text.startsWith('{"type":"car","epoch"')) b.link.receive(text);
    world.run(.1);
    assert.ok(Number.isFinite(e.vehicle.x + e.vehicle.speed + e.progress) && Math.abs(e.progress - progress) < 60, `progress ${progress} -> ${e.progress}`);
    progress = e.progress;
  }
  assert.equal(b.gone, false);
  assert.ok(seenBy(a, b).speed > 5);
  assert.ok(Math.hypot(seenBy(a, b).x - v.x, seenBy(a, b).z - v.z) < 3);
});
const seenBy = (viewer, owner) => viewer.race.entries.find((x) => x.id === owner.net.id).vehicle;
