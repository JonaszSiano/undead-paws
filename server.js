// Undead Paws - serwer lobby: pliki statyczne, jeden QR, dołączanie (nazwa + Ready), SSE.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.css':'text/css','.json':'application/json'};

const SLOTS = ['a', 'b'];                       // miejsca przy stole (Przeciwnik A, B)
const lobby = {a: null, b: null};               // {token, name, ready}
const phones = {a: new Set(), b: new Set()};    // otwarte strumienie SSE
const views = {a: null, b: null};               // ostatni widok gracza
const hostClients = new Set();
const watchers = new Set();                     // publiczny podgląd lobby (status.html, telefony)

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
const presence = () => Object.fromEntries(SLOTS.map(s => [s, lobby[s]
  ? {name: lobby[s].name, ready: lobby[s].ready, online: phones[s].size > 0} : null]));
const pushHost = (event, data) => hostClients.forEach(r => sse(r, event, data));
const pushPresence = () => { pushHost('presence', presence()); watchers.forEach(r => sse(r, 'presence', presence())); };
const slotOf = token => SLOTS.find(s => lobby[s] && lobby[s].token === token);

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

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const token = u.searchParams.get('token');

  // Wejścia przez proxy/tunel (publiczne) nie mają dostępu do panelu hosta.
  const viaProxy = !!(req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-host']);
  const HOST_ONLY = ['/', '/index.html', '/host-events', '/api/host/state', '/api/host/reset', '/api/info'];
  if (viaProxy && HOST_ONLY.includes(u.pathname)) { res.statusCode = 403; return res.end('host only'); }

  if (u.pathname === '/api/info') return json(res, 200, {base: baseUrl(), ips: lanIps(), presence: presence()});

  if (u.pathname === '/qr') {                       // jeden QR do lobby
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
  if (u.pathname === '/lobby-events') {            // publiczny podgląd (bez tokena)
    res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive'});
    watchers.add(res);
    sse(res, 'presence', presence());
    req.on('close', () => watchers.delete(res));
    return;
  }
  if (u.pathname === '/api/lobby') return json(res, 200, presence());
  if (u.pathname === '/api/ping') return json(res, 200, {ok: true, t: Date.now()});
  if (u.pathname === '/api/leave' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (s) { console.log(`[leave] ${lobby[s].name}`); phones[s].forEach(r => { sse(r, 'kicked', {}); r.end(); }); phones[s].clear(); lobby[s] = null; views[s] = null; pushPresence(); }
      return json(res, 200, {ok: true});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }  if (u.pathname === '/api/join' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const tk = String(b.token || '').slice(0, 64);
      const name = String(b.name || '').trim().slice(0, 20);
      if (!tk || !name) return json(res, 400, {error: 'Podaj nazwę gracza.'});
      let s = slotOf(tk);
      if (!s) s = SLOTS.find(x => !lobby[x]);
      if (!s) return json(res, 409, {error: 'Stół jest pełny.'});
      lobby[s] = {token: tk, name, ready: lobby[s] ? lobby[s].ready : false};
      console.log(`[join] ${name} -> ${s.toUpperCase()}`);
      pushPresence();
      return json(res, 200, {slot: s, ready: lobby[s].ready});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/api/ready' && req.method === 'POST') {
    try {
      const b = await readBody(req);
      const s = slotOf(String(b.token || ''));
      if (!s) return json(res, 403, {error: 'Najpierw dołącz.'});
      lobby[s].ready = !!b.ready;
      console.log(`[ready] ${lobby[s].name} = ${lobby[s].ready}`);
      pushPresence();
      if (views[s]) phones[s].forEach(r => sse(r, 'view', views[s]));
      return json(res, 200, {ready: lobby[s].ready});
    } catch (e) { return json(res, 400, {error: 'bad'}); }
  }
  if (u.pathname === '/events') {                   // telefon (po dołączeniu)
    const s = slotOf(token);
    if (!s) { res.statusCode = 403; return res.end('join first'); }
    res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive'});
    phones[s].add(res);
    sse(res, 'hello', {slot: s, name: lobby[s].name, ready: lobby[s].ready});
    if (views[s]) sse(res, 'view', views[s]);
    pushPresence();
    console.log(`[+] ${lobby[s].name} (${s.toUpperCase()}) online`);
    req.on('close', () => { phones[s].delete(res); pushPresence(); console.log(`[-] ${s.toUpperCase()} offline`); });
    return;
  }
  if (u.pathname === '/api/host/state' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      for (const s of SLOTS) if (body.views && body.views[s]) {
        views[s] = body.views[s];
        phones[s].forEach(r => sse(r, 'view', views[s]));
      }
      return res.end('ok');
    } catch (e) { res.statusCode = 400; return res.end('bad'); }
  }
  if (u.pathname === '/api/host/reset' && req.method === 'POST') {   // wyczyść lobby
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

  // pliki statyczne
  // Publiczny dostęp (tunel/hosting) albo PUBLIC=1: zamiast grafik kart serwujemy własne placeholdery.
  const publicMode = process.env.PUBLIC === '1' || viaProxy;
  let p = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
  const m = p.match(/^\/assets\/cards\/([a-z0-9_-]+)\.jpg$/i);
  if (publicMode && m) p = `/assets/placeholders/${m[1]}.svg`;
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || file.includes('node_modules') || file.endsWith('server.js') || file.endsWith('gen-placeholders.js')) { res.statusCode = 403; return res.end('no'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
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

