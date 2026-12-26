// Undead Paws - animacja rozdania kart: karty wylatują z talii do graczy (1-5), jedna po drugiej.
// FX.deal({deckEl, targets:[el,...] albo count + getTarget(i), cardsEach, order, stepMs, flightMs, arc, spin, backUrl, onLaunch, onLand}) -> Promise<boolean>
//   deckEl    - element stosu (z niego startują karty)
//   getTarget - funkcja (i) => element gracza i; wołana przy każdej karcie, więc może odnajdywać element po przerysowaniu strony
//   order     - 'round' (po jednej karcie każdemu po kolei, w kółko) albo 'seq' (każdy dostaje wszystkie naraz)
(function (g) {
  const FX = g.FX = g.FX || {};
  const DEF = {cardsEach: 8, order: 'round', stepMs: 110, flightMs: 520, arc: 70, spin: 14, backUrl: '/assets/cards/back.jpg',
               deckEl: null, targets: [], count: 0, getTarget: null, onLaunch: null, onLand: null};
  let current = null;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function deal(opts) {
    const o = Object.assign({}, DEF, opts || {});
    if (current) current.cancel();
    const n = o.count || o.targets.length, total = n * o.cardsEach;
    if (!n || !o.deckEl || !total) return Promise.resolve(false);
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;inset:0;z-index:30;pointer-events:none;overflow:hidden';
    document.body.appendChild(layer);
    const dr = o.deckEl.getBoundingClientRect(), w = dr.width, h = dr.height, sx = dr.left + w / 2, sy = dr.top + h / 2;
    const counts = new Array(n).fill(0), timers = [], rects = new Array(n).fill(null); let landed = 0, stopped = false, resolveFn;
    const done = new Promise(res => { resolveFn = res; });
    // miejsce lądowania liczone na bieżąco (strona może przerysować panele graczy po każdej karcie);
    // gdy element zniknął, używamy ostatniej poprawnej pozycji
    const targetRect = i => {
      const el = typeof o.getTarget === 'function' ? o.getTarget(i) : o.targets[i];
      const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (r && (r.width > 0 || r.height > 0)) { rects[i] = {left: r.left, top: r.top, width: r.width, height: r.height}; return rects[i]; }
      return rects[i] || {left: sx, top: sy, width: 0, height: 0};
    };
    for (let i = 0; i < n; i++) targetRect(i);             // zapamiętaj pozycje na starcie

    function finish(ok) {
      if (stopped) return; stopped = true; timers.forEach(clearTimeout); layer.remove();
      if (current === api) current = null; resolveFn(!!ok);
    }
    function launch(k) {
      const i = o.order === 'seq' ? Math.floor(k / o.cardsEach) : k % n;
      const tr = targetRect(i), tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
      const scale = tr.height > 0 ? Math.max(0.15, Math.min(1, tr.height / h)) : 0.25;
      const el = document.createElement('div');
      el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;` +
        `background:url(${o.backUrl}) center/cover;border-radius:${Math.round(w * 0.07)}px;box-shadow:0 4px 14px #000a;will-change:transform`;
      layer.appendChild(el);
      const r0 = rnd(-4, 4), r1 = rnd(-o.spin, o.spin), mid = (1 + scale) / 2 + 0.12;
      try {
        el.animate([
          {transform: `translate(${sx}px,${sy}px) rotate(${r0}deg) scale(1)`},
          {transform: `translate(${(sx + tx) / 2}px,${(sy + ty) / 2 - o.arc}px) rotate(${(r0 + r1) / 2}deg) scale(${mid.toFixed(3)})`, offset: 0.5},
          {transform: `translate(${tx}px,${ty}px) rotate(${r1}deg) scale(${scale.toFixed(3)})`}
        ], {duration: o.flightMs, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'forwards'});
      } catch (e) {}
      if (typeof o.onLaunch === 'function') { try { o.onLaunch(k, total, i); } catch (e) {} }
      timers.push(setTimeout(() => {                         // lądowanie liczone zegarem, nie zdarzeniem animacji (pewniejsze)
        if (stopped) return; el.remove(); counts[i]++; landed++;
        if (typeof o.onLand === 'function') { try { o.onLand(i, counts[i], k, total); } catch (e) {} }
        if (landed >= total) finish(true);
      }, o.flightMs));
    }
    for (let k = 0; k < total; k++) timers.push(setTimeout(() => { if (!stopped) launch(k); }, k * o.stepMs));
    const api = {cancel: () => finish(false), done};
    current = api;
    return done;
  }
  FX.deal = deal;
  FX.dealStop = () => { if (current) current.cancel(); };
  FX.DEAL_DEFAULTS = DEF;
  FX.dealDuration = (players, cardsEach, o) => { const c = Object.assign({}, DEF, o || {}); return Math.max(0, players * cardsEach - 1) * c.stepMs + c.flightMs; };
})(typeof window !== 'undefined' ? window : globalThis);
