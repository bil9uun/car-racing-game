// Browser connection to the LAN server: lobby, clock and the current race.
import { createLanRace } from './lanRace.js';

const MESSAGES = {
  full: 'Өрөө дүүрсэн байна. Нэг өрөөнд 6 хүн тоглоно.',
  badName: 'Нэр 1–16 тэмдэгттэй байх ёстой.',
  notReady: 'Бүх тоглогч бэлэн болоогүй байна.',
  closed: 'Сервертэй холбогдож чадсангүй. Тоглоомыг асаасан компьютер ажиллаж байгаа эсэхийг шалгаарай.',
};
const MAX_BACKLOG = 4000; // bytes; car reports are skipped while the network is stuck

const failure = (code) => Object.assign(new Error(MESSAGES[code]), { code });

/** socket: a WebSocket. local(): seconds on this computer. onReady(net) fires once id, lobby and clock are known. */
export function createNet(socket, onReady, local = () => performance.now() / 1000) {
  const handlers = {}, trips = [];
  let offset = null, race = null, waiting = [], leaving = false, closed = false;
  const emit = (event, value) => handlers[event]?.forEach((fn) => fn(value));

  function send(message, droppable = false) {
    if (closed) { if (!droppable && !leaving) emit('error', { code: 'closed', message: MESSAGES.closed }); return; }
    if (droppable && socket.bufferedAmount > MAX_BACKLOG) return;
    socket.send(JSON.stringify(message));
  }

  function syncClock({ sent, time }) {
    const here = local(), first = offset === null;
    trips.push({ trip: here - sent, offset: time + (here - sent) / 2 - here });
    if (trips.length > 30) trips.shift();
    const best = trips.reduce((a, b) => (b.trip < a.trip ? b : a)).offset;
    offset = first || Math.abs(best - offset) > .05 ? best : offset + (best - offset) * .2;
    if (first) onReady(net);
  }

  function receive(message) {
    switch (message.type) {
      case 'welcome': net.id = message.id; net.lobby = message.lobby; break;
      case 'pong': syncClock(message); break;
      case 'lobby': net.lobby = message.lobby; emit('lobby', net.lobby); break;
      case 'start': race = null; waiting = []; emit('start', message); break;
      case 'error': emit('error', { code: message.code, message: MESSAGES[message.code] }); break;
      default: // race messages
        if (race) race.receive(message); else if (message.type !== 'cars') waiting.push(message);
        if (message.type === 'over') emit('over');
    }
  }

  socket.onmessage = ({ data }) => receive(JSON.parse(data));
  socket.onclose = () => {
    closed = true;
    if (!leaving) emit('error', { code: 'closed', message: MESSAGES.closed });
    emit('close');
  };

  const net = {
    id: null, lobby: null,
    ping: () => send({ type: 'ping', sent: local() }, true),
    join: ({ name, carId, color, tune }) => send({ type: 'join', name, carId, color, tune }),
    update: (changes) => send({ ...changes, type: 'update' }),
    configure: (changes) => send({ ...changes, type: 'configure' }),
    start: () => send({ type: 'start' }),
    leave() { leaving = true; socket.close(); },
    createRace(startMessage) {
      race = createLanRace(startMessage, net.id, { now: () => local() + offset, send });
      waiting.forEach(race.receive);
      waiting = [];
      return race;
    },
    on(event, fn) { (handlers[event] ??= []).push(fn); },
  };
  return net;
}

const defaultUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

export function connect(url = defaultUrl()) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url), net = createNet(socket, (ready) => { clearTimeout(timer); resolve(ready); });
    const timer = setTimeout(() => { reject(failure('closed')); net.leave(); }, 4000);
    let timing;
    socket.onopen = () => {
      for (let i = 0; i < 5; i++) setTimeout(net.ping, i * 100);
      timing = setInterval(net.ping, 1000);
    };
    net.on('close', () => { clearTimeout(timer); clearInterval(timing); reject(failure('closed')); });
  });
}
