// Undead Paws - serwer: lobby (QR, nazwa, Ready), gra serwerowa, SSE, pliki statyczne.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const {createGame} = require('./game');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.jpg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml','.webm':'video/webm','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf','.mp3':'audio/mpeg','.css':'text/css','.json':'application/json'};

const SLOTS = ['a', 'b', 'c', 'd', 'e'];                                  // do 5 graczy
const CATS = ['czarny', 'niebieski', 'rudy', 'sfinks', 'szary'];          // koty do wyboru (po jednym na gracza)
const MAX_PLAYERS = 4;                                                    // stol ma 4 miejsca
let begun = false, dealt = false;                                        // faza: gra wystartowala z menu / karty rozdane na ekranie
const mapSlots = f => Object.fromEntries(SLOTS.map(s => [s, f(s)]));
const lobby = mapSlots(() => null);                // {token, name, ready, cat, bot}
const phones = mapSlots(() => new Set());          // strumienie SSE graczy
const views = mapSlots(() => null);                // widoki z trybu sandbox (host)
const hostClients = new Set();
const watchers = new Set();                        // publiczny podgląd (status.html, telefony)
let game = null;

function lanIps() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push({name, address: i.address});
  }
  const virt = n => /vpn|anyconnect|cisco|virtual|vethernet|vmware|vbox|tap|tun|proton|hyper-v|loopback/i.test(n);
  const priv = a => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  const score = i => (virt(i.name) ? 0 : 2) + (priv(i.address) ? 1 : 0);
  out.sort((x, y) => score(y) - score(x));
  return out;
}
const sse = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const presence = () => mapSlots(s => lobby[s]
  ? {name: lobby[s].name, ready: lobby[s].ready, online: lobby[s].bot ? true : phones[s].size > 0, cat: lobby[s].cat || null, bot: !!lobby[s].bot} : null);
const pushHost = (event, data) => hostClients.forEach(r => sse(r, event, data));
const pushPresence = () => { pushHost('presence', presence()); watchers.forEach(r => sse(r, 'presence', presence())); };
const offTimers = {};
function offlineCheck(s, ms = 30000) {                 // kto jest offline, ten zwalnia kota i miejsce
  clearTimeout(offTimers[s]);
  offTimers[s] = setTimeout(() => {
    const e = lobby[s];
    if (e && !e.bot && phones[s].size === 0 && !gameRunning()) { console.log(`[offline] usunięto z lobby: ${e.name}`); lobby[s] = null; views[s] = null; pushPresence(); }
  }, ms);
}
const slotOf = token => SLOTS.find(s => lobby[s] && lobby[s].token === token);
const gameRunning = () => game && !game.state.over;
const pushPhones = (ev, data) => SLOTS.forEach(s => phones[s].forEach(r => sse(r, ev, data)));
const playerCount = () => SLOTS.filter(x => lobby[x]).length;

function broadcast() {                               // wyślij aktualny stan gry wszystkim
  if (!game) return;
  SLOTS.forEach(s => phones[s].forEach(r => sse(r, 'view', game.viewFor(s))));
  const table = game.viewFor(null);
  watchers.forEach(r => sse(r, 'table', table));
  botAutoPlay();
}
let botTimer = null;
function botAutoPlay() {                             // AI w lobby/grze: nigdy nie zagrywa kart, tylko dobiera, zeby jego tura kiedykolwiek sie skonczyla
  clearTimeout(botTimer);
  if (!game || game.state.over) return;
  const cur = game.state.players[game.state.cur];
  if (!cur || !cur.alive) return;
  const lb = lobby[cur.slot];
  if (!lb || !lb.bot) return;
  if (game.state.pending || game.state.prompt || game.state.busy) return;   // czeka na Veto/decyzje/Lont, nie przerywaj
  botTimer = setTimeout(() => { if (game && !game.state.over) { game.act(cur.slot, {type: 'draw'}); } }, 900 + Math.random() * 500);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 2e6) { req.destroy(); reject(new Error('too big')); } });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } });
  });
}
const publicBase = req => `${(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim()}://${req.headers['x-forwarded-host'] || req.headers.host}`;
const baseUrl = () => { const ips = lanIps(); return `http://${ips.length ? ips[0].address : 'localhost'}:${PORT}`; };
const json = (res, code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); };

function handleAct(s, b) {
  if (b.type === 'start') {
    if (gameRunning()) return {ok: false, error: 'Gra już trwa.'};
    const entries = SLOTS.filter(x => lobby[x]).map(x => ({slot: x, name: lobby[x].name, ready: lobby[x].ready}));
    if (entries.length < 2) return {ok: false, error: 'Potrzeba co najmniej 2 graczy.'};
    if (SLOTS.some(x => lobby[x] && lobby[x].bot)) return {ok: false, error: 'Gra z AI nie jest jeszcze dostępna.'};
    const nr = entries.filter(e => !e.ready);
    if (nr.length) return {ok: false, error: 'Nie są gotowi: ' + nr.map(e => e.name).join(', ') + '.'};
    if (game) game.destroy();
    game = createGame(entries, broadcast);
    console.log('[game] start: ' + entries.map(e => e.name).join(', '));
    broadcast();
    return {ok: true};
  }
  if (b.type === 'endgame') {
    if (game) game.destroy();
    game = null; begun = false; dealt = false;
    SLOTS.forEach(x => { if (lobby[x]) lobby[x].ready = false; phones[x].forEach(r => sse(r, 'ended', {})); });
    watchers.forEach(r => sse(r, 'ended', {}));
    pushPresence();
    console.log('[game] zakończona, powrót do lobby');
    return {ok: true};
  }
  if (!game) return {ok: false, error: 'Gra nie trwa.'};
  return game.act(s, b);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const token = u.searchParams.get('token');

  // Wejścia przez proxy/tunel (publiczne) nie mają dostępu do panelu hosta.
  const viaProxy = !!(req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-host']);
  const HOST_ONLY = ['/', '/index.html', '/host-events', '/api/host/state', '/api/host/reset', '/api/info'];
  if (viaProxy && HOST_ONLY.includes(u.pathname)) { res.statusCode = 403; return res.end('host only'); }

  if (u.pathname === '/api/info') return json(res, 200, {base: baseUrl(), ips: lanIps(), presence: presence()});
  if (u.pathname === '/api/ping') return json(res, 200, {ok: true, t: Date.now()});
  if (u.pathname === '/tv') { res.writeHead(302, {Location: '/tv.html'}); return res.end(); }
  if (u.pathname === '/api/lobby') return json(res, 200, presence());

  if (u.pathname === '/qr') {
    const png = await QRCode.toBuffer(`${viaProxy ? publicBase(req) : baseUrl()}/play.html`, {width: 260, margin: 1});
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(png);
  }
  if (u.pathname === '/host-events') {
    res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive'});
    hostClients.add(res);
    sse(res, 'presence', presence());
    req.on('close', () => hostClients.delete(res));
    return;
  }
  if (u.pathname === '/lobby-events') {
    res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive'});
    watchers.add(res);
    sse(res, 'presence', presence());
    if (game) sse(res, 'table', game.viewFor(null));
    req.on('close', () => watchers.delete(res));
    return;
  }
  if (u.pathname === '/api/join' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const tk = String(b.token || '').slice(0, 64);
      const name = String(b.name || '').trim().slice(0, 20);
      if (!tk || !name) return json(res, 400, {error: 'Podaj nazwę gracza.'});
      let s = slotOf(tk);
      if (!s) {
        if (gameRunning()) return json(res, 409, {error: 'Gra już trwa. Poczekaj na następną partię.'});
        s = SLOTS.find(x => !lobby[x]);
        if (playerCount() >= MAX_PLAYERS) s = null;
      }
      if (!s) return json(res, 409, {error: 'Stół jest pełny.'});
      const reqCat = String(b.cat || '').trim();
      if (reqCat && !CATS.includes(reqCat)) return json(res, 400, {error: 'Nieznany kot.'});
      const wantCat = reqCat || (lobby[s] && lobby[s].cat) || '';
      if (!wantCat) return json(res, 400, {error: 'Wybierz kota.'});
      if (SLOTS.some(x => x !== s && lobby[x] && lobby[x].cat === wantCat)) return json(res, 409, {error: 'Ten kot jest już zajęty. Wybierz innego.'});
      lobby[s] = {token: tk, name: gameRunning() ? lobby[s].name : name, ready: lobby[s] ? lobby[s].ready : false, cat: gameRunning() ? lobby[s].cat : wantCat};
      console.log(`[join] ${lobby[s].name} -> ${s.toUpperCase()}`);
      pushPresence(); offlineCheck(s);
      return json(res, 200, {slot: s, ready: lobby[s].ready, name: lobby[s].name, cat: lobby[s].cat});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/ready' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (!s) return json(res, 403, {error: 'Najpierw dołącz.'});
      if (gameRunning()) return json(res, 409, {error: 'Gra już trwa.'});
      lobby[s].ready = !!b.ready;
      console.log(`[ready] ${lobby[s].name} = ${lobby[s].ready}`);
      pushPresence();
      return json(res, 200, {ready: lobby[s].ready});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/leave' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (s && gameRunning()) return json(res, 409, {error: 'Gra trwa. Najpierw zakończ grę.'});
      if (s) { console.log(`[leave] ${lobby[s].name}`); phones[s].forEach(r => { sse(r, 'kicked', {}); r.end(); }); phones[s].clear(); lobby[s] = null; views[s] = null; pushPresence(); }
      return json(res, 200, {ok: true});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/events') {
    const s = slotOf(token);
    if (!s) { res.statusCode = 403; return res.end('join first'); }
    res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive'});
    phones[s].add(res);
    sse(res, 'hello', {slot: s, name: lobby[s].name, ready: lobby[s].ready});
    sse(res, 'phase', {begun, dealt});
    if (game) sse(res, 'view', game.viewFor(s)); else if (views[s]) sse(res, 'view', views[s]);
    pushPresence();
    console.log(`[+] ${lobby[s].name} (${s.toUpperCase()}) online`);
    req.on('close', () => { phones[s].delete(res); pushPresence(); console.log(`[-] ${s.toUpperCase()} offline`); offlineCheck(s); });
    return;
  }
  if (u.pathname === '/api/act' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (!s) return json(res, 403, {ok: false, error: 'Najpierw dołącz.'});
      const r = handleAct(s, b);
      return json(res, r.ok ? 200 : 400, r);
    } catch (e) { return json(res, 400, {ok: false, error: 'bad'}); }
  }
  if (u.pathname === '/api/taunt' && req.method === 'POST') {    // telefon: megafon -> dzwiek na ekranie TV
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (!s) return json(res, 403, {error: 'Najpierw dołącz.'});
      watchers.forEach(r => sse(r, 'taunt', {by: lobby[s].name}));
      console.log(`[taunt] ${lobby[s].name}`);
      return json(res, 200, {ok: true});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/host/endgame' && req.method === 'POST') {   // TV: 3x ESC w 3s -> koniec gry, powrot do lobby (gracze zostaja w lobby)
    if (game) { game.destroy(); game = null; begun = false; dealt = false; }
    SLOTS.forEach(x => { if (lobby[x]) lobby[x].ready = false; phones[x].forEach(r => sse(r, 'ended', {})); });
    watchers.forEach(r => sse(r, 'ended', {}));
    pushPresence();
    console.log('[game] zakonczona przez TV (3x ESC), powrot do lobby');
    return json(res, 200, {ok: true});
  }
  if (u.pathname === '/api/host/begin' && req.method === 'POST') {    // menu: Play -> startuje gre dla graczy z lobby
    if (gameRunning() && begun) return json(res, 200, {ok: true, again: true});
    const entries = SLOTS.filter(x => lobby[x]).map(x => ({slot: x, name: lobby[x].name, ready: lobby[x].ready}));
    if (entries.length < 1) return json(res, 409, {error: 'Potrzeba co najmniej 1 gracza.'});
    const nr = entries.filter(e => !e.ready);
    if (nr.length) return json(res, 409, {error: 'Nie są gotowi: ' + nr.map(e => e.name).join(', ') + '.'});
    if (game) game.destroy();
    // TRYB TESTOWY NA STALE: kazdy dostaje Wir (shuffle), zawsze zaczyna pierwszy zywy (nie-bot) gracz
    const humanFirst = entries.find(e => !(lobby[e.slot] && lobby[e.slot].bot));
    game = createGame(entries, broadcast, {testHand: ['shufflenow'], testFirst: humanFirst ? humanFirst.name : undefined}); begun = true; dealt = false;
    console.log('[begin] ' + entries.map(e => e.name).join(', ') + ' (test)');
    pushPhones('begin', {}); broadcast();
    return json(res, 200, {ok: true});
  }
  if (u.pathname === '/api/host/dealt' && req.method === 'POST') {    // stol: karty rozdane, telefony moga pokazac rece
    if (begun) { dealt = true; pushPhones('dealt', {}); if (game) { game.finishOpening(); broadcast(); } }
    return json(res, 200, {ok: true});
  }
  if (u.pathname === '/api/host/reveal' && req.method === 'POST') {   // stol: karta wyladowala w animacji u gracza slot -> telefon moze ja pokazac
    try {
      const b = await readBody(req);
      const s = String(b.slot || '');
      if (game && SLOTS.includes(s)) { game.revealNext(s); broadcast(); }
      return json(res, 200, {ok: true});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/host/bot' && req.method === 'POST') {     // AI do lobby (na razie tylko, zeby dalo sie wystartowac)
    try {
      const b = await readBody(req);
      if (gameRunning()) return json(res, 409, {error: 'Gra trwa.'});
      if (b.action === 'add') {
        const s = SLOTS.find(x => !lobby[x]), cat = CATS.find(c => !SLOTS.some(x => lobby[x] && lobby[x].cat === c));
        if (!s || !cat || playerCount() >= MAX_PLAYERS) return json(res, 409, {error: 'Brak wolnego miejsca albo kota.'});
        let k = 1; while (SLOTS.some(x => lobby[x] && lobby[x].name === 'AI ' + k)) k++;
        lobby[s] = {token: '__bot_' + s, name: 'AI ' + k, ready: true, bot: true, cat};
        console.log(`[bot] + ${lobby[s].name} (${cat})`); pushPresence();
        return json(res, 200, {ok: true});
      }
      if (b.action === 'remove') {
        const s = SLOTS.slice().reverse().find(x => lobby[x] && lobby[x].bot);
        if (!s) return json(res, 409, {error: 'Nie ma żadnego AI.'});
        console.log(`[bot] - ${lobby[s].name}`); lobby[s] = null; views[s] = null; pushPresence();
        return json(res, 200, {ok: true});
      }
      return json(res, 400, {error: 'bad'});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/host/state' && req.method === 'POST') {   // sandbox hosta
    try {
      const body = await readBody(req);
      for (const s of SLOTS) if (body.views && body.views[s]) {
        views[s] = body.views[s];
        if (!game) phones[s].forEach(r => sse(r, 'view', views[s]));
      }
      return res.end('ok');
    } catch (e) { res.statusCode = 400; return res.end('bad'); }
  }
  if (u.pathname === '/api/host/reset' && req.method === 'POST') {
    if (game) { game.destroy(); game = null; }
    for (const s of SLOTS) { lobby[s] = null; phones[s].forEach(r => { sse(r, 'kicked', {}); r.end(); }); phones[s].clear(); }
    pushPresence();
    return res.end('ok');
  }
  if (u.pathname === '/api/msg' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (!s) return json(res, 403, {error: 'join first'});
      pushHost('msg', {slot: s, name: lobby[s].name, type: b.type, at: b.at});
      return res.end('ok');
    } catch (e) { res.statusCode = 400; return res.end('bad'); }
  }

  // pliki statyczne; dla wejść publicznych zamiast grafik kart serwujemy własne placeholdery
  const publicMode = process.env.PUBLIC === '1' || viaProxy;
  let p = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const m = p.match(/^\/assets\/cards\/([a-z0-9_-]+)\.jpg$/i);
  // karty AI sa publiczne: placeholdery juz nie podmieniaja grafik
  const file = path.normalize(path.join(ROOT, p));
  const blocked = ['server.js', 'game.js', 'gen-placeholders.js', 'package.json', 'package-lock.json', 'render.yaml'];
  if (!file.startsWith(ROOT) || file.includes('node_modules') || file.includes(path.sep + '.git') || blocked.includes(path.basename(file))) { res.statusCode = 403; return res.end('no'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');
    const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');                  // zakresy: potrzebne audio (zapetlanie muzyki)
    if (rg && (rg[1] || rg[2])) {
      const a = rg[1] === '' ? Math.max(0, data.length - Number(rg[2])) : Number(rg[1]);
      const e = rg[1] === '' || rg[2] === '' ? data.length - 1 : Math.min(Number(rg[2]), data.length - 1);
      if (a > e || a >= data.length) { res.statusCode = 416; res.setHeader('Content-Range', `bytes */${data.length}`); return res.end(); }
      res.statusCode = 206; res.setHeader('Content-Range', `bytes ${a}-${e}/${data.length}`);
      return res.end(data.subarray(a, e + 1));
    }
    res.end(data);
  });
});

setInterval(() => {
  SLOTS.forEach(s => phones[s].forEach(r => r.write(': ping\n\n')));
  hostClients.forEach(r => r.write(': ping\n\n'));
  watchers.forEach(r => r.write(': ping\n\n'));
}, 15000);

// Keep-alive: darmowy plan Rendera usypia serwer po ok. 15 min bez ruchu przychodzącego.
// Gdy ktoś jest w lobby albo połączony, serwer co 4-6 min (losowo) pinguje swój publiczny adres.
const hasActivity = () => SLOTS.some(s => lobby[s] || phones[s].size) || watchers.size > 0;
function scheduleSelfPing() {
  const ms = (4 + Math.random() * 2) * 60 * 1000;
  setTimeout(async () => {
    const url = process.env.RENDER_EXTERNAL_URL;
    if (url && hasActivity()) {
      try { const r = await fetch(url + '/api/ping'); console.log(`[keepalive] ping ${r.status}`); }
      catch (e) { console.log('[keepalive] błąd: ' + e.message); }
    }
    scheduleSelfPing();
  }, ms).unref();
}
scheduleSelfPing();

server.listen(PORT, '0.0.0.0', () => {
  console.log('Undead Paws - serwer działa.');
  console.log('Host (komputer):  http://localhost:' + PORT + '/');
  lanIps().forEach(i => console.log(`Sieć ${i.name}: http://${i.address}:${PORT}/`));
});
