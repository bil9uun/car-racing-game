// Real client and server code joined by a simulated network, in simulated time.
import { createLobby } from '../server/lobby.js';
import { createNet } from '../src/net/client.js';
import { createDriver } from '../src/race/ai.js';
import { randomFrom } from '../src/race/race.js';

export const STEP = 1 / 120;

export function createWorld({ seed = 1, latency = .05, jitter = .02, stallEvery = 0, drop = 0 } = {}) {
  const random = randomFrom(seed), queue = [], clients = [];
  let time = 1000;
  const at = (when, fn) => { let i = queue.length; while (i > 0 && queue[i - 1].when > when) i--; queue.splice(i, 0, { when, fn }); };
  const every = (period, fn) => { const run = () => { if (fn() !== false) at(time + period, run); }; at(time + period, run); };
  const lobby = createLobby({ now: () => time, random });
  every(STEP, lobby.tick);

  /** One direction of a TCP connection: in order, delayed, sometimes stuck for 200-400 ms. */
  function pipe(stats) {
    let last = 0, stuckUntil = 0, nextStall = stallEvery ? time + stallEvery * (.5 + random()) : Infinity;
    stats.block = (seconds) => { stuckUntil = time + seconds; };
    return (text, deliver) => {
      stats.bytes += text.length; stats.messages++;
      if (time > nextStall) { stuckUntil = time + .2 + random() * .2; nextStall = time + stallEvery * (.5 + random()); stats.stalls++; }
      last = Math.max(last, stuckUntil, time + latency + random() * jitter);
      at(last, () => deliver(text));
    };
  }

  function addClient({ name = 'Бат', carId = 'gtr', color = '#e9e9e4', tune, offset = random() * 5000 } = {}) {
    const up = { bytes: 0, messages: 0, stalls: 0 }, down = { bytes: 0, messages: 0, stalls: 0 }, toServer = pipe(up), toClient = pipe(down);
    const socket = {
      bufferedAmount: 0,
      send(text) { if (text.startsWith('{"type":"car"') && random() < drop) return; toServer(text, (d) => link?.receive(d)); },
      close() { if (client.gone) return; client.gone = true; toServer('', () => link?.closed()); socket.onclose?.(); },
    };
    const client = { up, down, socket, errors: [], events: [], hidden: false, race: null, pilot: null, asOf: 0, gone: false, input: null, onStep: null };
    const net = client.net = createNet(socket, () => { client.ready = true; }, () => time + offset);
    const link = lobby.connect({ send: (text) => toClient(text, (data) => { if (!client.gone) socket.onmessage({ data }); }), close: () => socket.close() });
    client.link = link;
    net.on('error', (e) => client.errors.push(e.code));
    net.on('start', (message) => { client.race = net.createRace(message); client.events = []; client.accumulator = 0; client.lastFrame = time; client.pilot = null; });
    net.on('over', () => { client.sawOver = true; });
    for (let i = 0; i < 5; i++) at(time + i * .1, () => net.ping());
    every(1, () => { net.ping(); return !client.gone; });
    // main.js: frames at 60 Hz, fixed steps inside
    every(1 / 60, () => {
      const { race } = client;
      if (client.gone) return false;
      if (!race || client.hidden) return true;
      client.accumulator += Math.min(.1, time - client.lastFrame);
      client.lastFrame = time;
      while (client.accumulator >= STEP) { race.step(client.input?.(race) ?? steer(client), STEP); client.accumulator -= STEP; client.onStep?.(); }
      client.asOf = time - client.accumulator;
      client.events.push(...race.events.splice(0));
      return true;
    });
    client.join = () => net.join({ name, carId, color, tune });
    client.server = () => lobby.race?.race.entries.find((e) => e.id === net.id);
    clients.push(client);
    return client;
  }
  function steer(client) {
    const { race } = client;
    client.pilot ??= createDriver(race.player, { difficulty: 'hard', skill: .8, random, rubber: false });
    return race.phase === 'racing' ? { ...client.pilot.update(race, STEP) } : {};
  }

  const world = {
    lobby, clients, addClient, at, random, get time() { return time; },
    run(seconds, until = () => false) {
      const end = time + seconds;
      while (queue.length && queue[0].when <= end && !until()) { const { when, fn } = queue.shift(); time = when; fn(); }
      if (!until()) time = end;
    },
    /** People join, get ready, the first one starts, and the race begins. */
    begin(people, settings = {}) {
      const list = people.map((p) => addClient(p));
      world.run(1); for (const c of list) { c.join(); world.run(.2); }
      world.start(list, settings);
      return list;
    },
    start(list, settings = {}) {
      list[0].net.configure(settings);
      for (const c of list.slice(1)) c.net.update({ ready: true });
      world.run(.5); list[0].net.start();
      world.run(20, () => list.every((c) => c.hidden || c.race?.phase === 'racing'));
    },
  };
  return world;
}

/** Distance between how `viewer` shows `owner`'s car and where that car really is, at the same true moment. */
export function viewError(viewer, owner) {
  const shown = viewer.race.entries.find((e) => e.id === owner.net.id).vehicle, real = owner.race.player.vehicle, dt = viewer.asOf - owner.asOf;
  return Math.hypot(shown.x - real.x - real.vx * dt, shown.z - real.z - real.vz * dt);
}
export const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)];
