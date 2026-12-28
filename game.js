'use strict';
// Undead Paws - logika gry po stronie serwera (2-5 graczy). Własne nazwy kart.

const T = {
  attack:     {n: 'Natarcie x2',         cnt: 2},
  attackdead: {n: 'Fala Upiorów',   cnt: 3},
  cat5:       {n: 'Slifer Niebiański Kot', cnt: 4, img: 'cat-slifer'},
  cat6:       {n: 'Skrzydlaty Kot Ra', cnt: 4, img: 'cat-ra'},
  cat7:       {n: 'Catelisk Dręczyciel', cnt: 4, img: 'cat-catelisk'},
  cat8:       {n: 'Niebieskooki Kot-Smok', cnt: 4, img: 'cat-dragon'},
  cat9:       {n: 'Kot Magik',      cnt: 4, img: 'cat-magician'},
  cat10:      {n: 'Czerwonooki Czarny Kot', cnt: 4, img: 'cat-redeyes'},
  clair:      {n: 'Wróżka',       cnt: 2, any: 1},
  clone:      {n: 'Odbicie',        cnt: 3},
  dig:        {n: 'Szperacz',   cnt: 4},
  explode:    {n: 'Lont',       cnt: 4},
  favor:      {n: 'Datek',       cnt: 3},
  feed:       {n: 'Ofiara dla Duchów', cnt: 2, any: 1},
  grave:      {n: 'Kopacz Mogił',    cnt: 1},
  nope:       {n: 'Veto!',           cnt: 5, any: 1},
  relicA:     {n: 'Lewa Łapa Zakazanego', cnt: 1, img: 'catsodia-left-paw', relic: true},
  relicB:     {n: 'Prawa Łapa Zakazanego', cnt: 1, img: 'catsodia-right-paw', relic: true},
  relicC:     {n: 'Tylne Łapy Zakazanego', cnt: 1, img: 'catsodia-hind-paws', relic: true},
  relicD:     {n: 'Ogon Zakazanego', cnt: 1, img: 'catsodia-tail', relic: true},
  relicE:     {n: 'Catsodia Zakazany', cnt: 1, img: 'catsodia-forbidden', relic: true},
  see:        {n: 'Wizja x3',   cnt: 4},
  shufflenow: {n: 'Wir',     cnt: 2, any: 1},
  skip:       {n: 'Pas',             cnt: 3},
  superskip:  {n: 'Ucieczka',       cnt: 2},
  zombie:     {n: 'Wskrzeszenie',      cnt: 5}
};
const isCat = t => t.startsWith('cat');
const isRelic = t => !!(T[t] && T[t].relic);
const RELIC_TYPES = Object.keys(T).filter(isRelic);
const imgOf = t => T[t].img || t;
const INVALID_CLONE = new Set(['clone', 'nope', 'zombie', 'explode', 'cat5', 'cat6', 'cat7', 'cat8', 'cat9', 'cat10', 'relicA', 'relicB', 'relicC', 'relicD', 'relicE']);
const WINDOW_MS = 5000;       // okno na Veto
const PROMPT_MS = 90000;      // limit czasu na decyzję
const START_CARDS = 5;        // + 1 Wskrzeszenie

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function createGame(entries, onChange, opts) {
  // czasy sceny z Lontem (ms); testy podają krótsze
  const K = Object.assign({introMs: 1300, fuseWithMs: 4000, fuseWithoutMs: 4000, explodeMs: 2800, defuseMs: 350, openingMs: null, dealStepMs: 110, dealFlightMs: 520, firstFlightMs: 1600, dealPauseMs: 500}, opts || {});
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let uid = 0;
  const mk = t => ({id: ++uid, t});
  const g = {players: [], deck: [], discard: [], cur: 0, turnsLeft: 1, pending: null, prompt: null,
             log: [], lastHidden: [], over: false, winner: null, promptSeq: 0, playSeq: 0, lastPlay: null, shuffleSeq: 0,
             bomb: null, bombSeq: 0, busy: false, destroyed: false};
  const log = m => { g.log.push(m); if (g.log.length > 60) g.log.shift(); };
  const changed = () => { if (onChange) onChange(); };
  const err = error => ({ok: false, error});
  const OK = {ok: true};
  const cn = c => T[c.t].n;
  const setLast = (by, t, n, kind) => { g.lastPlay = {seq: ++g.playSeq, by: by.name, t, img: imgOf(t), n, kind: kind || 'play'}; };
  const living = () => g.players.filter(p => p.alive);
  const dead = () => g.players.filter(p => !p.alive);
  const pickRandom = arr => arr.splice(Math.floor(Math.random() * arr.length), 1)[0];

  // ---------- start ----------
  const pool = [];
  for (const t in T) { if (t === 'explode' || t === 'zombie') continue; for (let i = 0; i < T[t].cnt; i++) pool.push(mk(t)); }
  shuffle(pool);
  const zombies = []; for (let i = 0; i < T.zombie.cnt; i++) zombies.push(mk('zombie'));
  g.players = entries.map(e => ({slot: e.slot, name: e.name, hand: [], alive: true, revealed: 0}));
  if (K.testHand) {
    g.players.forEach(p => { p.hand.push(mk('zombie')); K.testHand.forEach(t => p.hand.push(mk(t))); });
    g.deck = pool;
  } else {
    g.players.forEach(p => { p.hand.push(zombies.pop()); for (let k = 0; k < START_CARDS; k++) p.hand.push(pool.pop()); });
    g.deck = pool.concat(zombies);
  }
  for (let i = 0; i < Math.min(g.players.length - 1, T.explode.cnt); i++) g.deck.push(mk('explode'));
  shuffle(g.deck);
  g.shuffleSeq = 1;                     // pierwsze tasowanie przy starcie partii
  g.cur = K.testFirst != null ? Math.max(0, g.players.findIndex(p => p.name === K.testFirst)) : Math.floor(Math.random() * g.players.length);
  log(`Gra rozpoczęta. Zaczyna ${g.players[g.cur].name}.`);
  // otwarcie partii: ekran stołu tasuje talię i rozdaje karty; na ten czas gra jest zablokowana.
  // opts.openingMs ustawiony na liczbe (>=0): zegar zapasowy jak dawniej (testy). Bez niego: czeka w pelni na TV (revealNext / host.dealt).
  if (K.openingMs != null && K.openingMs > 0) {
    g.busy = true; g.opening = true;
    g.openT = setTimeout(() => { g.busy = false; g.opening = false; g.players.forEach(p => { p.revealed = p.hand.length; }); changed(); }, K.openingMs);
  } else if (K.openingMs === 0) {
    g.players.forEach(p => { p.revealed = p.hand.length; });   // brak animacji hosta (np. testy): karty od razu widoczne
  } else {
    g.busy = true; g.opening = true;   // host (TV) steruje odslanianiem kart przez revealNext/host.dealt, bez zegara zapasowego - zeby karty naprawde czekaly na animacje
  }

  // ---------- decyzje graczy ----------
  function openPrompt(p, data, resolve, o) {
    const ms = (o && o.ms) || PROMPT_MS;
    g.prompt = {slot: p.slot, data: {...data, id: ++g.promptSeq, ms}, resolve, def: o && o.def, endsAt: Date.now() + ms};
    g.prompt.t = setTimeout(autoAnswer, ms);
    changed();
  }
  const ask = (p, text, options, o) => new Promise(res => openPrompt(p, {kind: 'choose', text, options: options.map(x => x.label)}, i => res(options[i].value), o));
  const askNumber = (p, text, min, max) => new Promise(res => openPrompt(p, {kind: 'number', text, min, max}, res));
  const info = (p, text) => new Promise(res => openPrompt(p, {kind: 'info', text}, res));
  function closePrompt(value) {
    const pr = g.prompt; if (!pr) return;
    clearTimeout(pr.t); g.prompt = null; pr.resolve(value);
  }
  function autoAnswer() {
    const pr = g.prompt; if (!pr) return;
    const d = pr.data;
    if (pr.def !== undefined) { closePrompt(pr.def); return; }          // z góry znana odpowiedź przy upływie czasu (np. wypalony lont)
    log('Czas na decyzję minął, wybrano automatycznie.');
    closePrompt(d.kind === 'choose' ? 0 : d.kind === 'number' ? Math.round((d.min + d.max) / 2) : true);
  }
  function answer(p, value) {
    const pr = g.prompt;
    if (!pr || pr.slot !== p.slot) return err('Nie ma teraz pytania do Ciebie.');
    const d = pr.data;
    if (d.kind === 'choose') { const i = parseInt(value, 10); if (!(i >= 0 && i < d.options.length)) return err('Zły wybór.'); closePrompt(i); }
    else if (d.kind === 'number') { let v = parseInt(value, 10); if (isNaN(v)) v = d.min; closePrompt(Math.max(d.min, Math.min(d.max, v))); }
    else closePrompt(true);
    return OK;
  }
  async function run(fn) {
    try { await fn(); } catch (e) { log('Błąd: ' + e.message); console.error(e); }
    changed();
  }

  // ---------- tury ----------
  function checkWinner() {
    const l = living();
    if (l.length === 1 && !g.over) { g.over = true; g.winner = l[0].name; log(`Koniec gry! Wygrywa ${l[0].name}.`); }
    return g.over;
  }
  function checkRelicWin(p) {
    if (g.over || !p.alive) return;
    const have = new Set(p.hand.filter(c => isRelic(c.t)).map(c => c.t));
    if (RELIC_TYPES.every(t => have.has(t))) { g.over = true; g.winner = p.name; log(`${p.name} zebrał wszystkie części Catsodii! Koniec gry! Wygrywa ${p.name}.`); }
  }
  function advance(n) {
    if (g.over) return;
    let i = g.cur; do { i = (i + 1) % g.players.length; } while (!g.players[i].alive);
    g.cur = i; g.turnsLeft = n;
    log(`Tura: ${g.players[i].name}` + (n > 1 ? ` (x${n})` : ''));
  }
  const finishTurn = () => { if (g.over) return; if (g.turnsLeft > 1) { g.turnsLeft--; log(`${g.players[g.cur].name}: zostało tur ${g.turnsLeft}`); } else advance(1); };
  const owedBase = () => (g.turnsLeft > 1 ? g.turnsLeft : 0);

  function die(p, card) {
    p.alive = false; g.discard.push(...p.hand); p.hand = []; if (card) g.discard.push(card);
    log(`${p.name} zginął.`);
    checkWinner();
  }
  async function handleExplode(p, c) {
    g.busy = true;
    try {
      log(`${p.name} dobrał Lont!`);
      setLast(p, 'explode', 'Lont!', 'boom');
      const z = p.hand.find(x => x.t === 'zombie');
      const fuse = z ? K.fuseWithMs : K.fuseWithoutMs;
      g.bomb = {by: p.name, slot: p.slot, seq: ++g.bombSeq, state: 'burning', introMs: K.introMs, fuseMs: fuse, endsAt: Date.now() + K.introMs + fuse};
      changed();
      let saved = false;
      if (z) saved = await ask(p, 'Lont się pali! Zagraj Wskrzeszenie, zanim się wypali!',
        [{label: 'Zagraj Wskrzeszenie', value: true}, {label: 'Poddaj się', value: false}], {ms: K.introMs + fuse, def: 1});
      else await sleep(K.introMs + fuse);
      if (g.destroyed) return;
      if (saved) {
        g.bomb.state = 'defused'; setLast(p, 'zombie', 'Wskrzeszenie', 'save'); log(`${p.name} gasi lont!`); changed();   // bomba znika i przywołanie startuje w tej samej chwili
        await sleep(K.defuseMs); if (g.destroyed) return;
        await playZombie(p, z, c);
      } else {
        g.bomb.state = 'exploded'; log('Lont się wypalił!'); changed();
        await sleep(K.explodeMs); if (g.destroyed) return;
        die(p, c);
      }
    } finally { g.busy = false; }
  }
  async function playZombie(p, z, c) {
    p.hand.splice(p.hand.indexOf(z), 1); g.discard.push(z);
    const d = dead();
    let revived = null;
    if (d.length) {
      revived = d.length === 1 ? d[0] : await ask(p, 'Kogo ożywić?', d.map(x => ({label: x.name, value: x})));
      revived.alive = true; revived.hand = [];
      log(`${p.name} ożywia ${revived.name}.`);
    }
    const kittens = [c];
    if (revived) { const k = g.discard.findIndex(x => x.t === 'explode'); kittens.push(k >= 0 ? g.discard.splice(k, 1)[0] : mk('explode')); }
    const hidden = [];
    for (let i = 0; i < kittens.length; i++) {
      const pos = await askNumber(p, (i === 0 ? 'Gdzie schować swojego Lont?' : `Gdzie schować Lont gracza ${revived.name}?`) +
        ` Pozycja od wierzchu (1 = następna karta, ${g.deck.length + 1} = spód).`, 1, g.deck.length + 1);
      g.deck.splice(pos - 1, 0, kittens[i]); hidden.push(kittens[i]);
    }
    g.lastHidden = hidden;
    log(`${p.name} zagrał Wskrzeszenie i schował ${hidden.length} Lont(y) w talii.`);
  }
  async function drawOne(p) {
    if (!g.deck.length) { log('Talia jest pusta.'); return; }
    const c = g.deck.shift();
    if (c.t === 'explode') await handleExplode(p, c);
    else { p.hand.push(c); log(`${p.name} dobiera kartę.`); checkRelicWin(p); }
  }

  // ---------- okno Veto ----------
  function queue(label, by, apply) {
    g.pending = {label, by: by.name, nopes: 0, apply, endsAt: 0};
    schedule(); changed();
  }
  function schedule() {
    const p = g.pending; clearTimeout(p.t); p.endsAt = Date.now() + WINDOW_MS;
    p.t = setTimeout(() => run(resolvePending), WINDOW_MS);
  }
  async function resolvePending() {
    const p = g.pending; if (!p) return; g.pending = null;
    if (p.nopes % 2 === 0) { log(`Wykonano: ${p.label}`); await p.apply(); }
    else log(`Zablokowane przez Veto: ${p.label}`);
  }
  function playNope(p, card) {
    p.hand.splice(p.hand.indexOf(card), 1); g.discard.push(card);
    g.pending.nopes++; setLast(p, 'nope', 'Veto!', 'nope'); log(`${p.name} zagrywa Veto!`); schedule(); changed();
  }

  // ---------- efekty ----------
  async function pickOpp(p, needCards, prompt) {
    const c = g.players.filter(x => x !== p && x.alive && (!needCards || x.hand.length));
    if (!c.length) { log('Brak odpowiedniego żywego przeciwnika.'); return null; }
    return c.length === 1 ? c[0] : ask(p, prompt || 'Wybierz gracza', c.map(x => ({label: x.name, value: x})));
  }
  async function effect(type, p) {
    switch (type) {
      case 'skip': finishTurn(); break;
      case 'superskip': advance(1); break;
      case 'attack': advance(owedBase() + 2); break;
      case 'attackdead': advance(owedBase() + 3 * dead().length); break;
      case 'see': await info(p, 'Wierzch talii (1 = następna karta):\n' + (g.deck.slice(0, 3).map((c, i) => `${i + 1}. ${cn(c)}`).join('\n') || 'talia pusta')); break;
      case 'shufflenow': shuffle(g.deck); g.shuffleSeq++; log('Talia przetasowana.'); break;
      case 'favor': {
        const t = await pickOpp(p, true, 'Od kogo chcesz kartę?'); if (!t) break;
        const c = pickRandom(t.hand); p.hand.push(c); log(`${t.name} oddaje ${p.name} kartę.`); checkRelicWin(p); break; }
      case 'feed': {
        const d = dead();
        const target = d.length === 1 ? d[0] : await ask(p, 'Którego martwego nakarmić?', d.map(x => ({label: x.name, value: x})));
        g.players.filter(x => x !== p && x.alive && x.hand.length).forEach(x => { target.hand.push(pickRandom(x.hand)); log(`${x.name} daje kartę graczowi ${target.name}.`); });
        checkRelicWin(target);
        break; }
      case 'grave': {
        let n = 0;
        dead().filter(x => x.hand.length).forEach(x => { g.deck.push(pickRandom(x.hand)); n++; });
        shuffle(g.deck); g.shuffleSeq++; log(`Kopacz Mogił: ${n} kart wróciło do talii, talia przetasowana.`); break; }
      case 'clair': {
        const pos = g.lastHidden.map(c => g.deck.indexOf(c) + 1).filter(x => x > 0);
        await info(p, 'Lont(y) leżą na pozycjach od wierzchu: ' + (pos.join(', ') || 'brak'));
        g.lastHidden = []; break; }
      case 'dig': {
        if (!g.deck.length) { log('Talia pusta.'); finishTurn(); break; }
        const c1 = g.deck.shift();
        if (c1.t === 'explode') { await handleExplode(p, c1); if (!p.alive) advance(1); else finishTurn(); break; }
        const keep = await ask(p, `Wzięta karta: ${cn(c1)}. Zostawić, czy dobrać następną (a tę odłożyć na wierzch)?`,
          [{label: 'Zostaw', value: true}, {label: 'Dobierz następną', value: false}]);
        if (keep) p.hand.push(c1);
        else {
          g.deck.unshift(c1);
          const c2 = g.deck.splice(1, 1)[0];
          if (!c2) log('Brak następnej karty.');
          else if (c2.t === 'explode') await handleExplode(p, c2);
          else p.hand.push(c2);
        }
        if (!p.alive) advance(1); else finishTurn();
        break; }
    }
  }
  function precheck(type) {
    if ((type === 'attackdead' || type === 'feed' || type === 'grave') && !dead().length) return 'Nie ma martwych graczy.';
    if (type === 'clair' && !g.lastHidden.length) return 'Nikt teraz nie chował Lontu.';
    return null;
  }

  // ---------- zagrywanie kart ----------
  function play(p, ids) {
    if (g.over) return err('Gra się skończyła.');
    if (!Array.isArray(ids) || !ids.length) return err('Zaznacz kartę.');
    if (g.pending) {
      const c = p.hand.find(x => x.id === ids[0]);
      if (ids.length === 1 && c && c.t === 'nope' && p.alive) { playNope(p, c); return OK; }
      return err('Trwa okno Veto. Możesz tylko zagrać Veto!.');
    }
    if (g.busy && !g.prompt) return err(g.opening ? 'Trwa rozdanie kart. Poczekaj.' : 'Lont się pali. Poczekaj.');
    if (g.prompt) return err('Czekamy na decyzję gracza ' + g.players.find(x => x.slot === g.prompt.slot).name + '.');
    if (new Set(ids).size !== ids.length) return err('Zła selekcja.');
    const cards = ids.map(id => p.hand.find(c => c.id === id));
    if (cards.some(c => !c)) return err('Nie masz tej karty.');
    const isTurn = g.players[g.cur] === p && p.alive;

    if (cards.length === 1) {
      const c = cards[0]; let type = c.t, eff = null;
      if (type === 'nope') return err('Nie ma czego blokować.');
      if (type === 'zombie') return err('Wskrzeszenie zagrywasz tylko zamiast wybuchu, po dobraniu Lontu.');
      if (type === 'explode') return err('Lontu nie da się zagrać.');
      if (isCat(type)) return err('Kot sam nic nie robi. Zaznacz parę lub trójkę takich samych.');
      if (isRelic(type)) return err('Ta karta sama w sobie nic nie robi. Zbierz wszystkie 5 części Catsodii, żeby wygrać.');
      if (type === 'clone') {
        if (!isTurn) return err('Odbicie zagrywasz tylko w swojej turze.');
        const top = g.discard[g.discard.length - 1]; const base = top && (top.eff || top.t);
        if (!base || INVALID_CLONE.has(base)) return err('Odbicie nie ma na kim się wzorować.');
        eff = base; type = base;
      } else if (!T[type].any && !isTurn) return err('To nie Twoja tura.');
      if (!p.alive && !T[type].any) return err('Martwy gracz może zagrywać tylko karty „w dowolnym momencie”.');
      const msg = precheck(type); if (msg) return err(msg);
      p.hand.splice(p.hand.indexOf(c), 1); if (eff) c.eff = eff; g.discard.push(c);
      setLast(p, c.t, eff ? `Odbicie (jako ${T[eff].n})` : cn(c));
      log(`${p.name} zagrywa: ${cn(c)}` + (eff ? ` (jako ${T[eff].n})` : ''));
      queue(T[type].n, p, () => effect(type, p)); changed();
      return OK;
    }
    // kombo 2-3 karty
    if (!isTurn) return err('Kombo zagrywasz tylko w swojej turze.');
    if (cards.length > 3) return err('Maksymalnie 3 karty.');
    const non = cards.filter(c => c.t !== 'clone');
    if (!non.length || new Set(non.map(c => c.t)).size > 1 || non[0].t === 'explode') return err('Kombo: wszystkie karty muszą mieć ten sam tytuł (Odbicie pasuje do każdej).');
    const n = cards.length, t = non[0].t;
    cards.forEach(c => { p.hand.splice(p.hand.indexOf(c), 1); g.discard.push(c); });
    setLast(p, t, `Kombo ${n}x ${T[t].n}`, 'combo');
    log(`${p.name} zagrywa kombo ${n}x ${T[t].n}`);
    queue(`kombo ${n}x ${T[t].n}`, p, async () => {
      const tgt = await pickOpp(p, true, n === 2 ? 'Od kogo ukraść losową kartę?' : 'Od kogo chcesz wziąć nazwaną kartę?'); if (!tgt) return;
      if (n === 2) { const c = pickRandom(tgt.hand); p.hand.push(c); log(`${p.name} kradnie losową kartę od ${tgt.name}.`); checkRelicWin(p); }
      else {
        const want = await ask(p, 'Nazwij kartę', Object.keys(T).filter(x => x !== 'explode').map(x => ({label: T[x].n, value: x})));
        const k = tgt.hand.findIndex(c => c.t === want);
        if (k < 0) log(`${tgt.name} nie ma karty ${T[want].n}. ${p.name} nic nie dostaje.`);
        else { p.hand.push(tgt.hand.splice(k, 1)[0]); log(`${tgt.name} oddaje ${p.name} kartę: ${T[want].n}.`); checkRelicWin(p); }
      }
    });
    changed();
    return OK;
  }

  function draw(p) {
    if (g.over) return err('Gra się skończyła.');
    if (g.pending || g.prompt || g.busy) return err('Poczekaj na zakończenie akcji.');
    if (g.players[g.cur] !== p || !p.alive) return err('To nie Twoja tura.');
    run(async () => { await drawOne(p); if (!p.alive) advance(1); else finishTurn(); });
    return OK;
  }

  function act(slot, msg) {
    const p = g.players.find(x => x.slot === slot);
    if (!p) return err('Nie jesteś w tej grze.');
    switch (msg.type) {
      case 'play': return play(p, (msg.ids || []).map(Number));
      case 'draw': return draw(p);
      case 'answer': { const r = answer(p, msg.value); changed(); return r; }
      default: return err('Nieznana akcja.');
    }
  }

  // ---------- widoki ----------
  function viewFor(slot) {
    const me = g.players.find(p => p.slot === slot);
    const top = g.discard[g.discard.length - 1];
    const cur = g.players[g.cur];
    return {
      game: true, over: g.over, winner: g.winner,
      me: me ? {name: me.name, alive: me.alive, hand: me.hand.slice(0, g.opening ? me.revealed : me.hand.length).map(c => ({id: c.id, t: c.t, n: cn(c), img: imgOf(c.t)}))} : null,
      players: g.players.map((p, i) => ({name: p.name, count: p.hand.length, alive: p.alive, cur: i === g.cur && !g.over})),
      deckCount: g.deck.length, discardCount: g.discard.length,
      discardTop: top ? {n: top.eff ? `${cn(top)} (jako ${T[top.eff].n})` : cn(top), img: imgOf(top.t)} : null,
      lastPlay: g.lastPlay, shuffleSeq: g.shuffleSeq, opening: !!g.opening, cur: cur.name, turnsLeft: g.turnsLeft, yourTurn: !!me && me === cur && me.alive && !g.over,
      pending: g.pending ? {label: g.pending.label, by: g.pending.by, nopes: g.pending.nopes, active: g.pending.nopes % 2 === 0, msLeft: Math.max(0, g.pending.endsAt - Date.now()), lastPlay: g.lastPlay} : null,
      prompt: g.prompt && me && g.prompt.slot === me.slot ? {...g.prompt.data, msLeft: Math.max(0, g.prompt.endsAt - Date.now())} : null,
      waitingOn: g.prompt ? g.players.find(p => p.slot === g.prompt.slot).name : null,
      bomb: g.bomb ? {by: g.bomb.by, seq: g.bomb.seq, state: g.bomb.state, introMs: g.bomb.introMs, fuseMs: g.bomb.fuseMs, msLeft: Math.max(0, g.bomb.endsAt - Date.now()), explodeMs: K.explodeMs, defuseMs: K.defuseMs} : null,
      log: g.log.slice(-25)
    };
  }
  function destroy() { if (g.pending) clearTimeout(g.pending.t); if (g.prompt) clearTimeout(g.prompt.t); g.over = true; g.destroyed = true; clearTimeout(g.openT); }
  function revealNext(slot) {     // host (TV): karta "wylądowała" w animacji rozdania, telefon moze ja juz pokazac
    const p = g.players.find(x => x.slot === slot);
    if (!p || !g.opening) return;
    p.revealed = Math.min(p.hand.length, p.revealed + 1);
    changed();
  }
  function finishOpening() {      // host (TV): animacja rozdania skonczona - odkryj wszystko, co ewentualnie zostalo (np. zgubiony request)
    if (!g.opening) return;
    clearTimeout(g.openT); g.busy = false; g.opening = false;
    g.players.forEach(p => { p.revealed = p.hand.length; });
    changed();
  }

  return {act, viewFor, destroy, revealNext, finishOpening, state: g};
}

module.exports = {createGame, T};
