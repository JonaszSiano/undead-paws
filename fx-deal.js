// Undead Paws - animacja rozdania kart: karty wylatują z talii do graczy (1-5), jedna po drugiej.
// FX.deal({deckEl, count|targets, getTarget(i), cardsEach, order, stepMs, flightMs, arc, spin, backUrl,
//          firstCard:{faceUrl}, pauseMs, firstFlightMs, onLaunch, onLand}) -> Promise<boolean>
//   deckEl    - element stosu (z niego startują karty)
//   getTarget - funkcja (i) => element gracza i; wołana przy każdej karcie, więc znajdzie element po przerysowaniu strony
//   order     - 'round' (po jednej karcie każdemu po kolei, w kółko) albo 'seq' (każdy dostaje wszystkie naraz)
//   firstCard - pierwsza karta każdego gracza leci odkryta (awersem do góry) i ląduje odkryta ({faceUrl, heightPx});
//               strona trzyma ją odkrytą przez pauzę pauseMs, a w onRestStart() odwraca ją i rusza reszta kart rewersem
//   restHeightPx - wysokość, na jaką lądują karty rewersem (px); onLand(i, count, k, total, isFirst)
(function (g) {
  const FX = g.FX = g.FX || {};
  const DEF = {cardsEach: 8, order: 'round', stepMs: 110, flightMs: 520, arc: 70, spin: 14, backUrl: '/assets/cards/back.jpg',
               deckEl: null, targets: [], count: 0, getTarget: null, firstCard: null, pauseMs: 500, firstFlightMs: 1600, restHeightPx: 0, liftPx: 0,
               onLaunch: null, onLand: null, onRestStart: null};
  let current = null;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function deal(opts) {
    const o = Object.assign({}, DEF, opts || {});
    if (current) current.cancel();
    const n = o.count || o.targets.length, total = n * o.cardsEach;
    if (!n || !o.deckEl || !total) return Promise.resolve(false);
    if (o.firstCard) o.order = 'round';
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

    const isFirst = k => !!o.firstCard && k < n;
    const flightOf = k => isFirst(k) ? o.firstFlightMs : o.flightMs;
    const launchAt = k => (o.firstCard && k >= n) ? (n - 1) * o.stepMs + o.firstFlightMs + o.pauseMs + (k - n) * o.stepMs : k * o.stepMs;

    function finish(ok) {
      if (stopped) return; stopped = true; timers.forEach(clearTimeout); layer.remove();
      if (current === api) current = null; resolveFn(!!ok);
    }
    function launch(k) {
      const i = o.order === 'seq' ? Math.floor(k / o.cardsEach) : k % n, first = isFirst(k), flight = flightOf(k);
      const tr = targetRect(i), tx = tr.left + tr.width / 2;
      const landH = first ? ((o.firstCard && o.firstCard.heightPx) || 0) : (o.restHeightPx || 0);
      const ty = landH > 0 && tr.height > 0 ? tr.top + tr.height - Math.min(landH, tr.height) / 2 : tr.top + tr.height / 2;
      const scale = landH > 0 ? Math.max(0.1, Math.min(1.2, landH / h)) : (tr.height > 0 ? Math.max(0.15, Math.min(1, tr.height / h)) : 0.25);
      const r = Math.round(w * 0.07);
      const el = document.createElement('div');
      el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;transform-style:preserve-3d;will-change:transform`;
      const back = document.createElement('div');
      back.style.cssText = `position:absolute;inset:0;background:url(${o.backUrl}) center/cover;border-radius:${r}px;box-shadow:0 4px 14px #000a;backface-visibility:hidden`;
      el.appendChild(back);
      if (first) {                                           // awers (odkryta karta) na odwrocie rewersu
        const face = document.createElement('div');
        face.style.cssText = `position:absolute;inset:0;background:url(${o.firstCard.faceUrl}) center/cover;border-radius:${r}px;box-shadow:0 0 22px 4px rgba(182,255,60,.65);backface-visibility:hidden;transform:rotateY(180deg)`;
        el.appendChild(face);
      }
      layer.appendChild(el);
      const r0 = rnd(-4, 4), r1 = rnd(-o.spin, o.spin);
      const T = (x, y, rot, sc, ry) => `perspective(900px) translate(${x}px,${y}px) rotate(${rot}deg) scale(${sc}) rotateY(${ry}deg)`;
      try {
        if (first) {                                         // wylot rewersem, odwrócenie awersem do góry, lot odkryty, przed lądowaniem znów rewers
          el.animate([
            {transform: T(sx, sy, r0, 1, 0)},
            {transform: T(sx + (tx - sx) * 0.3, sy + (ty - sy) * 0.3 - o.arc, r0, 1.35, 180), offset: 0.35},
            {transform: T(sx + (tx - sx) * 0.6, sy + (ty - sy) * 0.6 - o.arc * 0.6, r0 / 2, 1.2, 180), offset: 0.7},
            {transform: T(tx, ty, 0, scale, 180)}
          ], {duration: flight, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards'});
        } else {
          const kf = [{transform: T(sx, sy, r0, 1, 0), offset: 0}];
          if (o.liftPx > 0) {                                                                      // wierzchnia karta zsuwa sie ze stosu w strone celu
            const dd = Math.hypot(tx - sx, ty - sy) || 1, ux = (tx - sx) / dd, uy = (ty - sy) / dd;
            kf.push({transform: T(sx + ux * o.liftPx * 0.6, sy + uy * o.liftPx * 0.6, r0 * 0.5, 1, 0), offset: 0.14, easing: 'ease-out'},
                    {transform: T(sx + ux * o.liftPx, sy + uy * o.liftPx - h * 0.03, r0, 1.05, 0), offset: 0.26});
          }
          kf.push({transform: T((sx + tx) / 2, (sy + ty) / 2 - o.arc, (r0 + r1) / 2, ((1 + scale) / 2 + 0.12).toFixed(3), 0), offset: o.liftPx > 0 ? 0.55 : 0.5},
                  {transform: T(tx, ty, r1, scale.toFixed(3), 0), offset: 1});
          el.animate(kf, {duration: flight, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'forwards'});
        }
      } catch (e) {}
      if (typeof o.onLaunch === 'function') { try { o.onLaunch(k, total, i); } catch (e) {} }
      timers.push(setTimeout(() => {                         // lądowanie liczone zegarem, nie zdarzeniem animacji (pewniejsze)
        if (stopped) return; el.remove(); counts[i]++; landed++;
        if (typeof o.onLand === 'function') { try { o.onLand(i, counts[i], k, total, first); } catch (e) {} }
        if (o.firstCard && landed === n && total > n) {        // pierwsza runda wylądowała: pauza, potem reszta kart
          for (let q = n; q < total; q++) timers.push(setTimeout(() => {
            if (stopped) return;
            if (q === n && typeof o.onRestStart === 'function') { try { o.onRestStart(); } catch (e) {} }   // pauza skończona: odkryte karty odwracają się, rusza reszta
            launch(q);
          }, o.pauseMs + (q - n) * o.stepMs));
        }
        if (landed >= total) finish(true);
      }, flight));
    }
    for (let k = 0; k < total; k++) { if (o.firstCard && k >= n) break; timers.push(setTimeout(() => { if (!stopped) launch(k); }, k * o.stepMs)); }
    const api = {cancel: () => finish(false), done};
    current = api;
    return done;
  }
  FX.deal = deal;
  FX.dealStop = () => { if (current) current.cancel(); };
  FX.DEAL_DEFAULTS = DEF;
  // łączny czas rozdania (ms), np. do blokady gry po stronie serwera
  FX.dealDuration = (players, cardsEach, o) => {
    const c = Object.assign({}, DEF, o || {}), n = players, total = n * cardsEach;
    if (total <= 0) return 0;
    if (c.firstCard) {
      const rest = n * (cardsEach - 1);
      return rest > 0 ? (n - 1) * c.stepMs + c.firstFlightMs + c.pauseMs + (rest - 1) * c.stepMs + c.flightMs : (n - 1) * c.stepMs + c.firstFlightMs;
    }
    return Math.max(0, total - 1) * c.stepMs + c.flightMs;
  };
})(typeof window !== 'undefined' ? window : globalThis);
