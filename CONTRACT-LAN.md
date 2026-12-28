# LAN multiplayer contract (extends CONTRACT.md)

One Node process on the host's computer serves `dist/` and a WebSocket at `/ws` on the same port (default 8080). One lobby per server, up to 6 cars. No accounts, no internet, trusted friends on one Wi-Fi, but every message from the network is still validated.

## Model
- Each client simulates ONLY its own car (stepVehicle at 1/120 s) and reports its state 30 times a second. Steering therefore has no network delay.
- The server is the authority for: lobby, countdown/clock, AI cars (existing race.js/ai.js in Node), laps, positions, finish order, results.
- Other cars are drawn dead-reckoned to the present (position + velocity + yaw rate from the sample's timestamp, clamped to 250 ms), with visual error smoothing. Do not draw them in the past: at 60 m/s 80 ms is 5 m, and side-by-side racing and contact would break.
- Contact: each client resolves collisions between its own car and the dead-reckoned others and keeps only the change to its own car. Damage works the same way: the owner's report (`damage`, eight zones in one integer) is what everybody shows. The server does the same for AI cars.
- Clock: client estimates the server clock from ping round trips (lowest RTT wins). All samples carry server-clock time.
- race.js charges a lap when s jumps forward more than 5 m in a step (shortcut rule). Late or missing packets at 100 m/s must NOT trigger that for remote humans, and must not hand out free laps either.
- No pause in a LAN race: the menu opens over a running race. A client that sends nothing for 1.5 s (hidden tab) or disconnects gets its car driven by the AI until it returns; a disconnected player is marked `left`.
- Race ends when every connected human has finished, or 60 s after the first human finishes; the rest are ranked by progress. Then everyone may return to the lobby. People joining during a race wait in the lobby.
- Host = longest-connected player. Only the host changes laps/difficulty/AI fill and starts. The host role moves on if the host leaves.

## src/net/client.js (browser; owner NET)
connect(url?) -> Promise<net>, default url derived from location (ws:// or wss://, path /ws). Rejects within 4 s if there is no LAN server (for example plain static hosting or `vite dev` without the server).
net = {
  id, lobby,                       // latest lobby: { hostId, state:'lobby'|'race', laps, difficulty, aiFill:bool, urls:[string], players:[{ id, name, carId, color, ready, inRace, ping }] }
  join({ name, carId, color }), update({ name?, carId?, color?, ready? }),
  configure({ laps?, difficulty?, aiFill? }), start(),            // host only; the server ignores others. Start needs every other player ready.
  leave(),                         // closes the socket
  createRace(startMessage) -> race // same shape as createRace() in CONTRACT.md: step(input, dt), phase, countdown, time, laps, entries, player, events, results(); plus isLan: true and `over` (bool)
  on(event, fn)                    // 'lobby'(lobby) 'start'(startMessage) 'over'() 'error'({ code, message }) 'close'()
}
Error codes: 'full' | 'badName' | 'notReady' | 'closed'; messages are Mongolian Cyrillic and shown to the player.
entries[i] gains: id (player id or null for AI), isLocal, left:bool. isPlayer is true only for the local player's entry.

## server/index.js (owner NET)
`npm run lan` = vite build && node server/index.js. Env PORT. Prints the LAN URLs (http://<ip>:<port>) in Mongolian. Static files with correct MIME types, no path traversal, long cache only for hashed assets. Only new dependency allowed: ws.
vite.config.js and tools/vite.view.config.js proxy /ws to localhost:8080 so `vite dev` works beside the server.

## UI (src/ui/*, owner UI)
- Garage gets a clear «Найзуудтай уралдах» button next to «Уралдах». Event 'lanOpen'().
- showLobby(lobby, myId) also serves as the live update; showLobbyError(message). Lobby screen: name field (remembered in localStorage, max 16 characters), own car/colour picker with the garage car still visible behind, player list with car, colour, ready state, host mark and ping, the join address in large type so others can type it, host controls (laps, difficulty, fill with AI), ready button for guests, start button for the host (disabled with a reason until all are ready), leave button.
- Events: 'lanUpdate'({ name?, carId?, color?, ready? }) 'lanConfigure'({ laps?, difficulty?, aiFill? }) 'lanStart' 'lanLeave' (from the lobby or the in-race menu) 'lanLobby' (back to lobby from results). Car/colour picks in the lobby also emit the existing 'selectCar' / 'selectColor' so the turntable updates.
- showPause(bool, { lan:true }) shows a menu without restart and says the race is still running. showResults(race) for race.isLan shows «Өрөө рүү буцах» instead of restart, updates live, and marks players who left or did not finish.
- HUD name tags are not required; standings show player names, humans distinguishable from AI.
- All names from the network are rendered with textContent only.
- main.js (INTEGRATOR) connects ui and net.

## Fixed decisions
- **Insecure origin.** Guests open http://192.168.x.x, which is not a secure context. Do not use crypto.randomUUID/subtle, navigator.clipboard, AudioWorklet or wake lock. getGamepads may be missing: optional-call it.
- **Ownership.** NET owns src/net, server, src/race/race.js, src/race/ai.js and tests/net*. Solo behaviour, its API and all 75 existing tests stay unchanged.
- **AI in LAN.** No rubber-banding. Pace reference = the slowest human car in the race.
- **Control hand-over.** Every car has a control epoch, sent in snapshots. Silent 1.5 s with an open socket: epoch++, server AI drives. When the client speaks again: epoch++, the server sends the current state, the client adopts it and then reports with the new epoch; reports with an old epoch are ignored. A closed socket means `left` for good for that race (AI drives on); reconnecting puts the person in the lobby. After finishing, the server AI drives the car (epoch++) and the client shows it like any other car, so there is exactly one driver.
- **Take-over state.** Wheel speeds, track frame and other internals are initialised from pose and velocity so a car at 200 km/h does not jolt.
- **Start barrier.** 'start' message -> clients build the race and answer 'loaded' -> when all answered or after 8 s the server sends startAt (server clock, about 4 s ahead). Until then phase 'countdown' with countdown at its maximum.
- **Time.** Race time and countdown derive from the server clock on both sides, not from accumulated dt. Lap and finish times are interpolated from sample timestamps, never from arrival time. The server loop uses a monotonic clock with an accumulator.
- **Progress of remote humans.** The server projects x,z itself; allowed forward jump = elapsed sample time x plausible speed + margin; a global project() after long gaps. The solo 5 m rule stays for solo.
- **Reset (R)** teleports by at most a lateral move, but remote views must cut, not sweep: send a teleport counter.
- **Port in use.** Print a clear Mongolian message and exit.
- **Parallel work.** The user is playing on port 5199: never stop it. Use ports 82xx and build with `--outDir` in a temp directory, not dist/.
