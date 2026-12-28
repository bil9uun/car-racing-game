// One room: who is here, what they drive, who is the host, and the current race. No sockets here, only messages.
import { CAR_IDS } from '../src/cars/specs.js';
import { cleanTune } from '../src/cars/tuning.js';
import { TRACKS } from '../src/track/trackData.js';
import { createServerRace } from './race.js';

const MAX_PLAYERS = 6, MAX_CONNECTIONS = 24;
const RATE = 90, BURST = 400; // messages per second; the burst lets a stalled Wi-Fi deliver its backlog
const PING_EVERY = 2, ROLL_ON = 300; // s; how long the cars of a decided race keep driving for people who look at the results

const isBool = (v) => typeof v === 'boolean';
const CHECKS = {
  carId: (v) => CAR_IDS.includes(v),
  color: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  ready: isBool, aiFill: isBool,
  track: (v) => typeof v === 'string' && Object.hasOwn(TRACKS, v),
  laps: (v) => Number.isInteger(v) && v >= 1 && v <= 20,
  difficulty: (v) => ['easy', 'normal', 'hard'].includes(v),
};
/** The named fields that are present, or null if one of them is wrong. */
function pickValid(message, keys) {
  const found = keys.filter((k) => message[k] !== undefined);
  return found.every((k) => CHECKS[k](message[k])) ? Object.fromEntries(found.map((k) => [k, message[k]])) : null;
}
/** A printable name of 1 to 16 characters, or null. Control characters and text direction marks are refused. */
function cleanName(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const name = value.trim().normalize('NFC');
  const fine = name.length <= 16 && /[\p{L}\p{N}\p{S}\p{P}]/u.test(name) && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(name);
  return fine ? name : null;
}

export function createLobby({ now, urls = [], random }) {
  const connections = new Set(), settings = { track: 'sakura', laps: 3, difficulty: 'normal', aiFill: true };
  let players = [], race = null, wasOver = true, overAt = 0, serial = 0, races = 0, pingShownAt = 0;

  const view = () => ({
    hostId: players[0]?.id ?? null, state: race && !race.over ? 'race' : 'lobby', ...settings, urls,
    players: players.map(({ id, name, carId, color, tune, ready, ping }) => ({ id, name, carId, color, tune, ready, ping, inRace: !!race && !race.over && race.has(id) })),
  });
  const send = (targets, message) => { const text = JSON.stringify(message); for (const c of targets) c.send(text, message.type === 'cars'); };
  const refresh = () => { pingShownAt = now(); send(connections, { type: 'lobby', lobby: view() }); };

  function startRace() {
    const people = players.map(({ id, name, carId, color, tune }) => ({ id, name, carId, color, tune }));
    const members = players.map((p) => p.connection);
    race = createServerRace({
      number: ++races, people, ...settings, now, random,
      send: (message, id) => send(members.filter((c) => connections.has(c) && (id === undefined || c.id === id)), message),
    });
    wasOver = false;
    for (const p of players) p.ready = false;
    send(members, race.startMessage);
    refresh();
  }

  function handle(connection, m) {
    const me = players.find((p) => p.connection === connection), isHost = !!me && me === players[0];
    const refuse = (code) => send([connection], { type: 'error', code });
    switch (m.type) {
      case 'ping': if (Number.isFinite(m.sent)) send([connection], { type: 'pong', sent: m.sent, time: now() }); break;
      case 'join': {
        if (me) return;
        const name = cleanName(m.name), choice = pickValid(m, ['carId', 'color']);
        if (!choice?.carId || !choice.color) return;
        if (!name) return refuse('badName');
        if (players.length >= MAX_PLAYERS) return refuse('full');
        players.push({ id: connection.id, connection, name, ...choice, tune: cleanTune(m.tune), ready: false, ping: 0 });
        refresh();
        break;
      }
      case 'update': {
        const changes = pickValid(m, ['carId', 'color', 'ready']);
        if (!me || !changes) return;
        if (m.name !== undefined && !(changes.name = cleanName(m.name))) return refuse('badName');
        if (m.tune !== undefined) changes.tune = cleanTune(m.tune);
        Object.assign(me, changes);
        refresh();
        break;
      }
      case 'configure': {
        const changes = pickValid(m, ['track', 'laps', 'difficulty', 'aiFill']);
        if (!isHost || !changes || (race && !race.over)) return;
        Object.assign(settings, changes);
        refresh();
        break;
      }
      case 'start':
        if (!isHost || (race && !race.over)) return;
        if (players.some((p) => p !== me && !p.ready)) return refuse('notReady');
        startRace();
        break;
      case 'loaded': race?.loaded(connection.id, m.race); break;
      case 'car': race?.report(connection.id, m.epoch, m.state); break;
    }
  }

  return {
    get race() { return race; },
    /** connection: { send(text, droppable), close() }. Returns the handlers for its messages, or null when there is no room at all. */
    connect({ send: post, close }) {
      if (connections.size >= MAX_CONNECTIONS) return null;
      const connection = { id: `p${++serial}`, send: post };
      let tokens = BURST, countedAt = now();
      connections.add(connection);
      send([connection], { type: 'welcome', id: connection.id, lobby: view() });
      return {
        receive(text) {
          if (!connections.has(connection)) return;
          tokens = Math.min(BURST, tokens + (now() - countedAt) * RATE) - 1;
          countedAt = now();
          if (tokens < 0) { close(); return; }
          let message;
          try { message = JSON.parse(text); } catch { return; }
          if (message && typeof message === 'object') handle(connection, message);
        },
        pinged(ms) { const p = players.find((q) => q.connection === connection); if (p) p.ping = Math.round(ms); },
        closed() {
          if (!connections.delete(connection)) return;
          players = players.filter((p) => p.connection !== connection);
          race?.leave(connection.id);
          if (!players.length) race = null;
          refresh();
        },
      };
    },
    tick() {
      race?.tick();
      if (race?.over && !wasOver) { wasOver = true; overAt = now(); refresh(); }
      if (race?.over && now() - overAt > ROLL_ON) race = null;
      if (players.length && now() - pingShownAt > PING_EVERY) refresh();
    },
  };
}
