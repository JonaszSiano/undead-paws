// Undead Paws - efekty kart (Web Animations API). Używane przez fx.html i później przez tv.html.
// FX.shuffle(stage, opts) -> Promise; style: 'riffle' | 'overhand' | 'cut'
(function (g) {
  const rand = (a, b) => a + Math.random() * (b - a);
  const T = (x, y, r = 0) => `translate(${x}px,${y}px) rotate(${r}deg)`;
  const DEFAULTS = {
    style: 'riffle', count: 24, duration: 2200, riffles: 2, cardW: 130,
    thick: 1.1, tilt: 6, spread: 0.62, lift: 22, easing: 'ease-in-out',
    backUrl: '/assets/placeholders/back.svg'
  };
  let runId = 0;

  function build(stage, cfg) {
    stage.innerHTML = '';
    const h = Math.round(cfg.cardW * 1.4), cards = [];
    for (let i = 0; i < cfg.count; i++) {
      const el = document.createElement('div');
      el.className = 'fxcard';
      el.style.cssText = `position:absolute;left:50%;top:50%;width:${cfg.cardW}px;height:${h}px;margin-left:${-cfg.cardW / 2}px;margin-top:${-h / 2}px;` +
        `background:url(${cfg.backUrl}) center/cover;border-radius:${Math.round(cfg.cardW * 0.06)}px;box-shadow:0 1px 3px #000a;will-change:transform;`;
      stage.appendChild(el); cards.push(el);
    }
    place(cards, cfg);
    return cards;
  }
  function place(cards, cfg) {
    cards.forEach((el, i) => { el.style.zIndex = i; el.style.transform = T(0, -i * cfg.thick); });
  }
  // uruchamia animacje na każdej karcie, kończy ustawieniem pozycji końcowej
  async function runTimeline(plans, cfg, d) {
    const anims = plans.map(p => p.el.animate(p.frames, {duration: d, fill: 'forwards', easing: cfg.easing}));
    await Promise.all(anims.map(a => a.finished.catch(() => {})));
    anims.forEach(a => { try { a.cancel(); } catch (e) {} });
  }
  const frame = (transform, offset) => ({transform, offset});

  async function riffle(cards, cfg, d) {
    const n = cards.length, W = cfg.cardW, th = cfg.thick, sp = W * cfg.spread;
    const m = Math.max(1, Math.min(n - 1, Math.round(n / 2 + rand(-2, 2))));
    const left = cards.slice(0, m), right = cards.slice(m), order = [];
    let li = 0, ri = 0;
    while (li < left.length || ri < right.length) {
      const takeL = ri >= right.length || (li < left.length && Math.random() < 0.5);
      const k = 1 + (Math.random() < 0.35 ? 1 : 0);
      for (let q = 0; q < k; q++) {
        if (takeL && li < left.length) order.push({el: left[li++], side: -1});
        else if (!takeL && ri < right.length) order.push({el: right[ri++], side: 1});
      }
    }
    const tSplit = 0.18, dropStart = 0.24, dropEnd = 0.8, plans = [];
    order.forEach((o, r) => {
      const half = o.side < 0 ? left : right, hi = half.indexOf(o.el), oi = cards.indexOf(o.el);
      const tDrop = dropStart + (n > 1 ? r / (n - 1) : 0) * (dropEnd - dropStart);
      const tHover = Math.max(tSplit + 0.01, tDrop - 0.06), tEnd = Math.min(0.98, tDrop + 0.1);
      o.el.style.zIndex = r;
      plans.push({el: o.el, frames: [
        frame(T(0, -oi * th), 0),
        frame(T(o.side * sp, -hi * th, o.side * cfg.tilt), tSplit),
        frame(T(o.side * sp, -hi * th - cfg.lift, o.side * cfg.tilt * 1.2), tHover),
        frame(T(o.side * sp * 0.3, -r * th - cfg.lift * 1.5, o.side * cfg.tilt * 0.4), tDrop),
        frame(T(0, -r * th, 0), tEnd),
        frame(T(0, -r * th, 0), 1)
      ]});
    });
    await runTimeline(plans, cfg, d);
    return order.map(o => o.el);
  }

  async function overhand(cards, cfg, d) {
    const n = cards.length, W = cfg.cardW, th = cfg.thick, chunks = [];
    let top = n;
    while (top > 0) { const k = Math.min(top, 3 + Math.floor(Math.random() * 5)); chunks.push(cards.slice(top - k, top)); top -= k; }
    const order = [].concat(...chunks), len = 0.84 / chunks.length, plans = [];
    chunks.forEach((chunk, c) => {
      const slot = 0.04 + c * len;
      chunk.forEach(el => {
        const oi = cards.indexOf(el), r = order.indexOf(el), jit = rand(-1.5, 1.5);
        el.style.zIndex = n + r;
        plans.push({el, frames: [
          frame(T(0, -oi * th), 0),
          frame(T(0, -oi * th), slot),
          frame(T(W * 0.35, -oi * th - cfg.lift * 2.2, 8 + jit), slot + len * 0.45),
          frame(T(W * (0.5 + cfg.spread), -r * th, 3 + jit), slot + len),
          frame(T(W * (0.5 + cfg.spread), -r * th, 0), 0.9),
          frame(T(0, -r * th, 0), 1)
        ]});
      });
    });
    await runTimeline(plans, cfg, d);
    return order;
  }

  async function cut(cards, cfg, d) {
    const n = cards.length, W = cfg.cardW, th = cfg.thick, sp = W * cfg.spread;
    const m = Math.max(1, Math.min(n - 1, Math.round(n / 2 + rand(-3, 3))));
    const bottom = cards.slice(0, m), topHalf = cards.slice(m), order = topHalf.concat(bottom), plans = [];
    topHalf.forEach(el => {
      const oi = cards.indexOf(el), hi = oi - m, r = order.indexOf(el);
      el.style.zIndex = r;
      plans.push({el, frames: [
        frame(T(0, -oi * th), 0),
        frame(T(-sp, -hi * th - cfg.lift, -cfg.tilt), 0.22),
        frame(T(0, -r * th, 0), 0.55),
        frame(T(0, -r * th, 0), 1)
      ]});
    });
    bottom.forEach(el => {
      const oi = cards.indexOf(el), r = order.indexOf(el);
      el.style.zIndex = r;
      plans.push({el, frames: [
        frame(T(0, -oi * th), 0),
        frame(T(sp, -oi * th, cfg.tilt), 0.22),
        frame(T(sp, -oi * th - cfg.lift * 2, cfg.tilt), 0.5),
        frame(T(0, -r * th - cfg.lift * 1.2, 0), 0.8),
        frame(T(0, -r * th, 0), 0.92),
        frame(T(0, -r * th, 0), 1)
      ]});
    });
    await runTimeline(plans, cfg, d);
    return order;
  }

  const STYLES = {riffle, overhand, cut};

  async function shuffle(stage, opts) {
    const cfg = Object.assign({}, DEFAULTS, opts || {});
    cfg.count = Math.max(2, Math.min(80, Math.round(cfg.count)));
    const id = ++runId;
    let cards = build(stage, cfg);
    const pass = STYLES[cfg.style] || riffle, d = cfg.duration / Math.max(1, cfg.riffles);
    for (let i = 0; i < cfg.riffles; i++) {
      if (id !== runId) return false;                       // przerwane przez nowe uruchomienie
      cards = await pass(cards, cfg, d);
      place(cards, cfg);
    }
    if (id !== runId) return false;
    // "wyrównanie" talii po tasowaniu
    await stage.animate([
      {transform: 'translateY(0) scale(1)'}, {transform: 'translateY(-10px) scale(1.02)', offset: 0.35},
      {transform: 'translateY(2px) scale(.99,.97)', offset: 0.7}, {transform: 'none'}
    ], {duration: 300, easing: 'ease-out'}).finished.catch(() => {});
    return true;
  }
  const stop = () => { runId++; };

  g.FX = {shuffle, stop, DEFAULTS, STYLES: Object.keys(STYLES)};
})(typeof window !== 'undefined' ? window : globalThis);
