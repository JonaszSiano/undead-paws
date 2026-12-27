// Undead Paws - scena Lontu: karta wysuwa się z talii, zamienia się w bombę z płonącym lontem.
// Lont się wypala => wybuch. Zagranie Wskrzeszenia => zgaszenie ognia i powrót karty do talii.
// Bomba (okrągła, z łapą), lont, iskry, dym i wybuch to własny projekt, rysowany w SVG i na canvasie.
// FX.bomb.start({by, introMs, fuseMs, remainMs, explodeMs, defuseMs, cardImg, deckEl, shakeTarget, shake})
//   (opcjonalnie onDefuse: wywoływane w chwili, gdy zaczyna się zgaszenie)
//   -> {defuse(), explode(), cancel(), done: Promise, state, outcome}
(function (g) {
  const FX = g.FX = g.FX || {};
  const NS = 'http://www.w3.org/2000/svg';
  const DEF = {by: 'Gracz', introMs: 1300, fuseMs: 4000, remainMs: null, explodeMs: 2800, defuseMs: 350, shake: 19,
               cardImg: '/assets/cards/explode.jpg', backImg: '/assets/cards/back.jpg', deckEl: null, shakeTarget: null,
               cat: null, catBase: '/assets/fx/cats', catBoomMs: 5700, stageColor: 'rgb(27,21,48)', stageOpacity: 0.7, avatarEl: null, hideEls: [], onTake: null, onBurnt: null, onBack: null};
  const keep = [];   // trzymane obrazy (zeby przegladarka nie wyrzucila zdekodowanych klatek)
const blobs = {};   // cache GIF-a wybuchu (kazde odtworzenie dostaje nowy blob URL, wiec animacja zawsze startuje od klatki 0)
  const getBlob = url => blobs[url] || (blobs[url] = fetch(url).then(r => r.blob()).catch(() => null));
  let current = null, uidN = 0;

  const mk = (tag, css, parent) => { const e = document.createElement(tag); e.style.cssText = css; if (parent) parent.appendChild(e); return e; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  const bombSvg = (id, img) => `
<svg viewBox="0 0 400 500" xmlns="${NS}" style="display:block;width:100%;height:auto;overflow:visible">
 <defs>
  <radialGradient id="ubBody${id}" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="#52457c"/><stop offset=".5" stop-color="#1e1833"/><stop offset="1" stop-color="#06040e"/></radialGradient>
  <linearGradient id="ubCap${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7b8099"/><stop offset=".45" stop-color="#e6e9f5"/><stop offset="1" stop-color="#5d627c"/></linearGradient>
  <clipPath id="ubClip${id}"><rect x="148" y="240" width="104" height="147" rx="7"/></clipPath>
  <mask id="ubMask${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="500"><path class="ub-mask-path" d="M200 142 C198 98 252 108 250 72 S 300 30 338 50" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="butt"/></mask>
 </defs>
 <ellipse cx="200" cy="474" rx="125" ry="14" fill="#000" opacity=".35"/>
 <circle cx="200" cy="310" r="142" fill="url(#ubBody${id})" stroke="#2d2549" stroke-width="5"/>
 <path d="M104 262 Q122 206 186 190" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="12" stroke-linecap="round"/>
 <g transform="rotate(-5 200 314)">
  <rect x="145" y="237" width="110" height="153" rx="10" fill="#3b3157" stroke="#b6ff3c" stroke-width="3.5"/>
  <image href="${img}" x="148" y="240" width="104" height="147" preserveAspectRatio="xMidYMid slice" clip-path="url(#ubClip${id})"/>
 </g>
 <rect x="162" y="152" width="76" height="46" rx="9" fill="url(#ubCap${id})" stroke="#4a4e68" stroke-width="3"/>
 <rect x="172" y="140" width="56" height="18" rx="6" fill="#a4aac6" stroke="#4a4e68" stroke-width="2"/>
 <g mask="url(#ubMask${id})">
  <path d="M200 142 C198 98 252 108 250 72 S 300 30 338 50" fill="none" stroke="#d9bc7c" stroke-width="10" stroke-linecap="round"/>
  <path d="M200 142 C198 98 252 108 250 72 S 300 30 338 50" fill="none" stroke="#7a5a2c" stroke-width="10" stroke-dasharray="3 9"/>
 </g>
</svg>`;

  function preload(o) {
    const opt = Object.assign({}, DEF, o || {});
    const a = new Image(); a.src = opt.cardImg; const b = new Image(); b.src = opt.backImg;
    if (opt.cat) { ['idle.gif', 'scared.gif', 'burnt-idle.gif', 'avatar-burnt.webp', 'avatar-idle.webp'].forEach(n => { const i = new Image(); i.src = `${opt.catBase}/${opt.cat}/${n}`; keep.push(i); if (i.decode) i.decode().catch(() => {}); });  }
  }

  function start(opts) {
    const o = Object.assign({}, DEF, opts || {});
    if (current) current.cancel();
    let intro = o.introMs, fuse = o.fuseMs;
    if (o.remainMs != null) {                       // dołączenie w trakcie: skróć wstęp i lont do tego, co zostało
      const r = Math.max(0, o.remainMs);
      if (r < intro + fuse) { if (r >= fuse) intro = r - fuse; else { intro = 0; fuse = Math.max(300, r); } }
    }
    const skipFlight = intro < 450;
    const catMode = !!o.cat, catUrl = n => `${o.catBase}/${o.cat}/${n}.gif`;
    const id = ++uidN;
    const layer = mk('div', 'position:fixed;inset:0;z-index:40;pointer-events:none;overflow:hidden;font-family:Segoe UI,Arial,sans-serif', document.body);
    const timers = [], anims = []; let raf = 0, stopped = false, resolveFn, state = 'intro', pendingEnd = null, outcome = null;
    const A = (el, frames, opt) => { const a = el.animate(frames, Object.assign({fill: 'forwards'}, opt)); anims.push(a); return a; };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn(); }, ms));
    const VW = innerWidth, VH = innerHeight;

    const dim = mk('div', `position:absolute;inset:0;background:${catMode ? o.stageColor : 'rgba(8,4,18,.84)'};opacity:0`, layer);
    const red = mk('div', 'position:absolute;inset:0;background:radial-gradient(ellipse at 50% 55%,rgba(0,0,0,0) 38%,rgba(170,20,10,.62) 100%);opacity:0', layer);
    A(dim, [{opacity: 0}, {opacity: catMode ? o.stageOpacity : 1}], {duration: 350});
    // --- kot gracza (GIF): spokojny -> przestraszony -> wybuch -> spopielony ---
    const bombW = Math.min((catMode ? 0.22 : 0.27) * VW, VH * (catMode ? 0.5 : 0.62)), bombX = catMode ? (VW - (bombW + VW * 0.02 + bombW * 1.25)) / 2 + bombW / 2 : VW / 2;
    let catEl = null, catImg = null, catPhase = 'idle', charredImg = null;
    // przekształcenie, ktore uklada kwadrat kota dokladnie na okraglym awatarze (okno awatara: x0 .1317, y0 .0467, szer. 2/3 obrazu kota)
    const avXf = av => { const cr = catEl.getBoundingClientRect(), D = av.width; return {tf: `translate(${av.left - 0.1975 * D - cr.left}px,${av.top - 0.07 * D - cr.top}px) scale(${1.5 * D / cr.width})`}; };
    if (catMode) {
      const cs = bombW * 1.25, catCx = bombX + bombW / 2 + VW * 0.02 + cs / 2;   // kot mniej wiecej wielkosci bomby, tuz obok niej
      catEl = mk('div', `position:absolute;left:${catCx - cs / 2}px;top:${VH * 0.5 - cs / 2}px;width:${cs}px;height:${cs}px;opacity:0`, layer);
      catImg = mk('img', 'position:absolute;inset:0;width:100%;height:100%;display:block', catEl); catImg.alt = ''; catImg.src = catUrl('idle');
      layer.insertBefore(catEl, red);
      charredImg = new Image(); charredImg.alt = ''; charredImg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; charredImg.src = catUrl('burnt-idle'); if (charredImg.decode) charredImg.decode().catch(() => {}); const scaredPre = new Image(); scaredPre.src = catUrl('scared'); keep.push(scaredPre); if (scaredPre.decode) scaredPre.decode().catch(() => {});
      const av0 = o.avatarEl && o.avatarEl.getBoundingClientRect();
      if (av0 && av0.width > 0) {                              // kot znika z awatara i przenosi sie na ekran
        const f = avXf(av0); catEl.style.transformOrigin = '0 0';
        A(catEl, [{opacity: 1, transform: f.tf, clipPath: 'circle(33.33% at 46.5% 38%)'}, {opacity: 1, transform: 'none', clipPath: 'circle(75% at 50% 50%)'}], {duration: 750, easing: 'cubic-bezier(.3,.7,.3,1)'});
      } else A(catEl, [{opacity: 0, transform: 'translateY(30px)'}, {opacity: 1, transform: 'none'}], {duration: 450, easing: 'ease-out'});
      if (typeof o.onTake === 'function') { try { o.onTake(); } catch (e) {} }
    }

    // --- karta wysuwa się z talii ---
    const cw = Math.min(VW * (catMode ? 0.13 : 0.17), 260), ch = cw * 1.4, cy0 = VH * 0.42;
    const cardWrap = mk('div', `position:absolute;left:${bombX}px;top:42%;width:${cw}px;height:${ch}px;margin-left:${-cw / 2}px;margin-top:${-ch / 2}px;perspective:1200px;opacity:0`, layer);
    const inner = mk('div', 'position:absolute;inset:0;transform-style:preserve-3d', cardWrap);
    mk('div', `position:absolute;inset:0;border-radius:12px;background:url(${o.backImg}) center/cover;backface-visibility:hidden;box-shadow:0 8px 30px #000a`, inner);
    const front = mk('div', 'position:absolute;inset:0;border-radius:12px;overflow:hidden;background:#3b3157;backface-visibility:hidden;transform:rotateY(180deg);box-shadow:0 0 40px 8px rgba(255,120,30,.55)', inner);
    const fim = mk('img', 'width:100%;height:100%;object-fit:cover;display:block', front); fim.src = o.cardImg; fim.alt = '';
    let dx = -VW * 0.3, dy = VH * 0.15, s0 = 0.6;
    if (o.deckEl && o.deckEl.getBoundingClientRect) { const r = o.deckEl.getBoundingClientRect(); if (r.width > 0) { dx = r.left + r.width / 2 - bombX; dy = r.top + r.height / 2 - cy0; s0 = r.width / cw; } }
    const T0 = `translate(${dx}px,${dy}px) scale(${s0})`;

    // --- bomba ---
    const bw = mk('div', `position:absolute;left:${bombX}px;top:48%;width:min(${catMode ? 22 : 27}vw,${VH * (catMode ? 0.5 : 0.62)}px);transform:translate(-50%,-50%) scale(.35);opacity:0;will-change:transform,filter`, layer);
    bw.innerHTML = bombSvg(id, o.cardImg);
    const svg = bw.querySelector('svg'), maskPath = bw.querySelector('.ub-mask-path');
    const L = maskPath.getTotalLength();
    const setVis = v => { maskPath.style.strokeDasharray = `${Math.max(0, v)} ${L + 80}`; };
    setVis(L);
    const sparkPos = v => { const pt = maskPath.getPointAtLength(Math.max(0, Math.min(L, v))); const r = svg.getBoundingClientRect();
      return {x: r.left + pt.x / 400 * r.width, y: r.top + pt.y / 500 * r.height, k: r.width / 400}; };

    // --- canvas na iskry, płomień, dym i wybuch ---
    const cv = mk('canvas', 'position:absolute;inset:0;width:100%;height:100%', layer);
    const Q = catMode ? 0.5 : 1;   // przy wybuchu na caly ekran rysujemy w polowie rozdzielczosci (CSS rozciaga), to tnie koszt ~4x
    const W = VW, H = VH; cv.width = Math.round(VW * Q); cv.height = Math.round(VH * Q);
    const ctx = cv.getContext('2d'); ctx.setTransform(Q, 0, 0, Q, 0, 0);
    // gotowe tekstury zamiast gradientu tworzonego co klatke dla kazdej plamy
    const sprite = stops => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(s => gr.addColorStop(s[0], s[1])); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return c; };
    const fireSpr = sprite([[0, 'rgba(255,243,192,1)'], [0.35, 'rgba(255,176,48,.9)'], [0.7, 'rgba(255,74,16,.6)'], [1, 'rgba(255,40,0,0)']]);
    const smokeSpr = sprite([[0, 'rgba(40,34,52,1)'], [1, 'rgba(40,34,52,0)']]);
    const wispSpr = sprite([[0, 'rgba(170,166,180,1)'], [0.5, 'rgba(140,136,152,.55)'], [1, 'rgba(120,116,134,0)']]);
    const wisps = []; let wispOn = false, wispAcc = 0, wispAt = 0;   // dym unoszacy sie ze spopielonego kota
    const sparks = [], steam = [], fire = [], debris = [], embers = [], smoke = [], rings = [];
    let burning = false, fuseStart = 0, vis = L, endAuto = 0, flameScale = 1, flameOutAt = 0, last = performance.now();

    function drawFlame(x, y, k, now, sc) {
      if (sc <= 0.01) return;
      const base = 26 * k * sc; ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const f = base * (1 + 0.25 * Math.sin(now * 0.03 + i * 2.1)), gy = y - f * (i ? 0.55 : 0.2);
        const gr = ctx.createRadialGradient(x, gy, 0, x, gy, f * 1.7);
        gr.addColorStop(0, `rgba(255,250,210,${0.95 - i * 0.2})`); gr.addColorStop(0.35, `rgba(255,190,50,${0.75 - i * 0.15})`); gr.addColorStop(1, 'rgba(255,70,0,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, gy, f * 1.7, 0, 6.3); ctx.fill();
      }
      ctx.restore();
    }
    function tension(p, now) {
      const a = (1 + 9 * p * p) * (VW / 1280), jx = rnd(-a, a), jy = rnd(-a, a), sc = 1 + 0.035 * p * Math.sin(now * 0.025);
      bw.style.transform = `translate(calc(-50% + ${jx.toFixed(1)}px),calc(-50% + ${jy.toFixed(1)}px)) scale(${sc.toFixed(3)})`;
      bw.style.filter = `drop-shadow(0 0 ${(10 + 34 * p).toFixed(0)}px rgba(255,${Math.round(150 - 110 * p)},20,${(0.35 + 0.4 * p).toFixed(2)}))`;
      red.style.opacity = ((0.12 + 0.62 * p) * (0.6 + 0.4 * Math.sin(now * (0.006 + 0.02 * p)))).toFixed(3);
    }
    function frame(now) {
      if (stopped) return; raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, W, H);
      if (burning) {
        const p = Math.min(1, (now - fuseStart) / fuse); vis = L * (1 - p); setVis(vis); tension(p, now);
        if (catMode && catPhase === 'idle' && p >= 0.5) { catPhase = 'scared'; catImg.src = catUrl('scared'); }
        const sp = sparkPos(vis);
        drawFlame(sp.x, sp.y, sp.k, now, 1);
        for (let i = 0; i < 3; i++) { const ang = -Math.PI / 2 + rnd(-1.2, 1.2), v = rnd(60, 230) * sp.k;
          sparks.push({x: sp.x, y: sp.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 0, max: rnd(0.3, 0.75), r: rnd(1.2, 3) * Math.max(0.7, sp.k)}); }
        if (p >= 1 && !endAuto) endAuto = now;
        if (endAuto && now - endAuto > 900 && state === 'burning') api.explode();       // zapas, gdyby serwer się spóźnił
      } else if ((state === 'defusing' || state === 'held') && flameScale > 0) {
        flameScale = Math.max(0, 1 - (now - flameOutAt) / 260);
        const sp = sparkPos(vis); drawFlame(sp.x, sp.y, sp.k, now, flameScale);
      }
      if (wispOn && catEl) {
        wispAcc += dt * 50 * Math.min(1, (now - wispAt) / 900); const cr = catEl.getBoundingClientRect(), k2 = cr.width / 512;
        while (wispAcc >= 1) { wispAcc--; wisps.push({x: cr.left + cr.width * rnd(0.18, 0.82), y: cr.top + cr.height * rnd(0.25, 0.8), vx: rnd(-14, 14) * k2, vy: -rnd(60, 125) * k2, r: rnd(24, 44) * k2, k: k2, ph: rnd(0, 6.3), life: 0, max: rnd(2.6, 4.0)}); }
      }
      for (let i = wisps.length - 1; i >= 0; i--) { const w = wisps[i]; w.life += dt; if (w.life > w.max) { wisps.splice(i, 1); continue; }
        w.x += (w.vx + Math.sin(w.life * 2.2 + w.ph) * 16 * w.k) * dt; w.y += w.vy * dt; const t = w.life / w.max, r = w.r * (1 + t * 2.4);
        ctx.globalAlpha = Math.min(1, t * 7) * (1 - t) * 0.5; ctx.drawImage(wispSpr, w.x - r, w.y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.life += dt; if (s.life > s.max) { sparks.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 280 * dt; const al = 1 - s.life / s.max;
        ctx.fillStyle = `rgba(255,${Math.round(150 + 90 * al)},60,${al.toFixed(2)})`; ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2); }
      for (let i = fire.length - 1; i >= 0; i--) { const f = fire[i]; f.life += dt; if (f.life > f.max) { fire.splice(i, 1); continue; }
        const t = f.life / f.max, r = f.maxR * (1 - Math.pow(1 - t, 3)), al = 1 - t;
        const rr = Math.max(1, r); ctx.globalAlpha = Math.max(0, al); ctx.drawImage(fireSpr, f.x - rr, f.y - rr, rr * 2, rr * 2); ctx.globalAlpha = 1; }
      for (let i = embers.length - 1; i >= 0; i--) { const e = embers[i]; e.life += dt; if (e.life > e.max) { embers.splice(i, 1); continue; }
        e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 700 * dt; const al = 1 - e.life / e.max;
        ctx.fillStyle = `rgba(255,${Math.round(120 + 100 * al)},40,${al.toFixed(2)})`; ctx.fillRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2); }
      ctx.restore();
      for (let i = steam.length - 1; i >= 0; i--) { const s = steam[i]; s.life += dt; if (s.life > s.max) { steam.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy *= 0.985; const t = s.life / s.max, r = s.r * (1 + t * 1.6), al = (1 - t) * 0.42;
        const gr = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r); gr.addColorStop(0, `rgba(238,244,238,${al})`); gr.addColorStop(1, 'rgba(238,244,238,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.3); ctx.fill(); }
      for (let i = smoke.length - 1; i >= 0; i--) { const s = smoke[i]; s.life += dt; if (s.life > s.max) { smoke.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; const t = s.life / s.max, r = s.r * (1 + t * 1.8), al = (1 - t) * 0.5;
        ctx.globalAlpha = Math.max(0, al); ctx.drawImage(smokeSpr, s.x - r, s.y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
      for (let i = debris.length - 1; i >= 0; i--) { const d = debris[i]; d.life += dt; if (d.life > d.max) { debris.splice(i, 1); continue; }
        d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 1500 * dt; d.rot += d.vr * dt;
        ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.globalAlpha = Math.min(1, (d.max - d.life) * 2); ctx.fillStyle = d.c; ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); ctx.restore(); }
      for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.life += dt; if (r.life > r.max) { rings.splice(i, 1); continue; }
        const t = Math.max(0, r.life / r.max), sc = 0.2 + t * 10.8, rad = r.size / 2 * sc, lw = Math.max(1, r.lw * (1 - t * 0.3)), al = 0.95 * (1 - t);
        if (al <= 0.01 || rad <= 0.5) continue;
        ctx.save(); ctx.globalAlpha = al; ctx.shadowColor = r.color; ctx.shadowBlur = 22 * sc; ctx.strokeStyle = r.color; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.3); ctx.stroke(); ctx.restore(); }
    }
    raf = requestAnimationFrame(frame);

    // --- przebieg: wstęp ---
    if (!skipFlight) {
      const flight = intro * 0.5;
      A(cardWrap, [{transform: T0, opacity: 1},
                   {transform: `translate(${dx * 0.4}px,${dy * 0.4 - 60}px) scale(${((s0 + 1) / 2 + 0.15).toFixed(2)})`, opacity: 1, offset: 0.5},
                   {transform: 'translate(0,0) scale(1)', opacity: 1}], {duration: flight, easing: 'cubic-bezier(.3,.7,.3,1)'});
      A(inner, [{transform: 'rotateY(0deg)'}, {transform: 'rotateY(180deg)'}], {duration: flight, easing: 'ease-in-out'});
      A(cardWrap, [{opacity: 1, transform: 'translate(0,0) scale(1)', filter: 'brightness(1)'}, {opacity: 0, transform: 'translate(0,0) scale(1.25)', filter: 'brightness(2.4)'}],
        {duration: intro * 0.22, delay: intro * 0.78, easing: 'ease-in'});
    }
    const pop = A(bw, [{transform: 'translate(-50%,-50%) scale(.35)', opacity: 0}, {transform: 'translate(-50%,-50%) scale(1.12)', opacity: 1, offset: 0.6}, {transform: 'translate(-50%,-50%) scale(1)', opacity: 1}],
      {duration: skipFlight ? 300 : Math.max(250, intro * 0.25), delay: skipFlight ? 0 : intro * 0.78, easing: 'ease-out'});
    pop.onfinish = () => { try { pop.cancel(); } catch (e) {} bw.style.opacity = 1; bw.style.transform = 'translate(-50%,-50%) scale(1)'; };
    at(intro, () => {
      if (state !== 'intro') return;
      state = 'burning'; burning = true; fuseStart = performance.now();
      if (pendingEnd === 'hold') api.hold(); else if (pendingEnd === 'defuse') api.defuse(); else if (pendingEnd === 'explode') api.explode();
    });

    const target = o.shakeTarget || document.body;
    const shakeFrames = (n, amp) => Array.from({length: n}, (_, i) => { const a = amp * (1 - i / n); return {transform: `translate(${rnd(-a, a).toFixed(1)}px,${rnd(-a, a).toFixed(1)}px)`}; }).concat([{transform: 'none'}]);
    const ring = (x, y, color, delay, dur, size) => {
      const lw = Math.max(3, size / 14);
      const push = () => rings.push({x, y, color, size, lw, life: 0, max: dur / 1000});
      if (delay > 0) at(delay, push); else push();
    };
    const banner = text => {
      const b = mk('div', 'position:absolute;left:0;right:0;top:15%;text-align:center;opacity:0', layer);
      mk('div', 'display:inline-block;padding:1.4vh 4vw;background:linear-gradient(90deg,rgba(80,10,10,0),rgba(80,10,10,.92) 12%,rgba(80,10,10,.92) 88%,rgba(80,10,10,0));font-size:6vh;font-weight:800;color:#fff;letter-spacing:.08em;text-shadow:0 0 22px #ff7a2a;border-top:2px solid #ff9d4d;border-bottom:2px solid #ff9d4d', b).textContent = text;
      A(b, [{transform: 'scale(.6)', opacity: 0}, {transform: 'scale(1.06)', opacity: 1, offset: .6}, {transform: 'scale(1)', opacity: 1}], {duration: 380, easing: 'ease-out'});
    };
    function finish(done) {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
      anims.forEach(a => { try { a.cancel(); } catch (e) {} });
      (o.hideEls || []).forEach(e => { if (e && e.dataset.bombHid !== undefined) { e.style.visibility = e.dataset.bombHid === '-' ? '' : e.dataset.bombHid; delete e.dataset.bombHid; } });
      layer.remove(); if (current === api) current = null; state = 'done'; resolveFn(!!done);
    }
    const fadeOutAndFinish = ms => { A(layer, [{opacity: 1}, {opacity: 0}], {duration: 350, easing: 'ease-in'}); at(ms, () => finish(true)); };

    // --- zgaszenie lontu (Wskrzeszenie): bomba znika od razu, w tej samej chwili startuje przywołanie ---
    // --- wstrzymanie lontu (Wskrzeszenie zagrane): lont przestaje sie palic, z koncowki wychodzi kilka klebkow dymu, kot wraca do spokojnej animacji
    function hold() {
      if (state === 'intro') { pendingEnd = 'hold'; return; }
      if (state !== 'burning') return;
      state = 'held'; burning = false; flameOutAt = performance.now(); outcome = 'held';
      const sp = sparkPos(vis);
      for (let i = 0; i < 9; i++) steam.push({x: sp.x + rnd(-8, 8) * sp.k, y: sp.y + rnd(-4, 4) * sp.k, vx: rnd(-22, 22), vy: -rnd(40, 120), r: rnd(16, 30) * Math.max(0.9, sp.k), life: 0, max: rnd(1.0, 1.8)});
      for (let i = 0; i < 6; i++) sparks.push({x: sp.x, y: sp.y, vx: rnd(-90, 90), vy: -rnd(30, 120), life: 0, max: rnd(0.2, 0.4), r: rnd(1, 2)});
      bw.style.transform = 'translate(-50%,-50%) scale(1)'; bw.style.filter = 'none';
      A(red, [{opacity: parseFloat(red.style.opacity) || 0}, {opacity: 0}], {duration: 400});
      if (catMode) { catPhase = 'held'; catImg.src = catUrl('idle'); }
    }
    function defuse() {
      if (state === 'defusing' || state === 'exploding' || state === 'done') return;
      outcome = 'defused';
      if (state === 'intro') { pendingEnd = 'defuse'; return; }
      const wasHeld = state === 'held'; state = 'defusing'; burning = false; if (!wasHeld) flameOutAt = performance.now();
      const sp = sparkPos(vis), D = Math.max(250, o.defuseMs);
      for (let i = 0; i < (wasHeld ? 4 : 22); i++) steam.push({x: sp.x + rnd(-10, 10) * sp.k, y: sp.y + rnd(-6, 6) * sp.k, vx: rnd(-34, 34), vy: -rnd(70, 190), r: rnd(11, 24) * Math.max(0.8, sp.k), life: 0, max: rnd(0.5, 1.0)});
      for (let i = 0; i < 12; i++) sparks.push({x: sp.x, y: sp.y, vx: rnd(-120, 120), vy: -rnd(40, 160), life: 0, max: rnd(0.2, 0.45), r: rnd(1, 2.4)});
      const br = svg.getBoundingClientRect();
      ring(br.left + br.width / 2, br.top + br.height * 0.62, '#b6ff3c', 0, Math.max(500, D), br.width * 0.5);
      bw.style.transform = 'translate(-50%,-50%) scale(1)'; bw.style.filter = 'drop-shadow(0 0 44px rgba(182,255,60,.95))';
      A(bw, [{transform: 'translate(-50%,-50%) scale(1)', opacity: 1, filter: 'brightness(1)'}, {transform: 'translate(-50%,-50%) scale(1.28)', opacity: 0, filter: 'brightness(2.4)'}], {duration: D, easing: 'ease-out'});
      A(red, [{opacity: parseFloat(red.style.opacity) || 0}, {opacity: 0}], {duration: D});
      let backAv = null;
      if (catMode) {
        catImg.src = catUrl('idle'); backAv = o.avatarEl && o.avatarEl.getBoundingClientRect();
        if (backAv && backAv.width > 0) {                       // kot wraca zywy do awatara
          catEl.style.transformOrigin = '0 0';
          A(catEl, [{transform: 'none', clipPath: 'circle(75% at 50% 50%)'}, {transform: avXf(backAv).tf, clipPath: 'circle(33.33% at 46.5% 38%)'}], {duration: 650, easing: 'cubic-bezier(.5,0,.2,1)'});
          at(640, () => { if (typeof o.onBack === 'function') { try { o.onBack(); } catch (e) {} } });
        } else { backAv = null; A(catEl, [{opacity: 1}, {opacity: 0}], {duration: D}); }
      }
      A(dim, [{opacity: catMode ? o.stageOpacity : 1}, {opacity: 0}], {duration: D});                 // dalsze przyciemnienie przejmuje efekt przywołania
      if (typeof o.onDefuse === 'function') { try { o.onDefuse(); } catch (e) {} }
      at(catMode && backAv ? 700 : D + 60, () => finish(true));
    }

    // --- wybuch ---
    function explode() {
      if (state === 'defusing' || state === 'held' || state === 'exploding' || state === 'done') return;
      outcome = 'exploded';
      if (state === 'intro') { pendingEnd = 'explode'; return; }
      state = 'exploding'; burning = false;
      (o.hideEls || []).forEach(e => { if (e) { e.dataset.bombHid = e.style.visibility || '-'; e.style.visibility = 'hidden'; } });   // ciezkie warstwy sceny (reflektor, tabliczki 3D) chowamy na czas wybuchu
      const br = svg.getBoundingClientRect(), cx = br.left + br.width / 2, cy = br.top + br.height * 0.62, k = br.width / 400, E = catMode ? Math.max(o.explodeMs, o.catBoomMs) : o.explodeMs;
      const big = catMode ? 2.4 : 1;   // z kotem wybuch zalewa caly ekran
      const flash = mk('div', `position:absolute;inset:0;background:${catMode ? '#fff6d7' : `radial-gradient(circle at ${cx}px ${cy}px,#fff 0%,#ffd27a 22%,rgba(255,120,20,.72) 52%,rgba(255,60,0,0) 80%)`};opacity:0`, layer);
      if (catMode) {
        const wash = mk('div', 'position:absolute;inset:0;background:rgb(255,150,40);opacity:0', layer), veil = mk('div', 'position:absolute;inset:0;background:rgb(58,54,62);opacity:0', layer);
        layer.insertBefore(wash, cv); layer.insertBefore(veil, cv);
        A(wash, [{opacity: 0}, {opacity: 1, offset: 0.03}, {opacity: 1, offset: 0.3}, {opacity: 0}], {duration: 1100});
        A(veil, [{opacity: 0}, {opacity: 1, offset: 0.06}, {opacity: 1, offset: 0.53}, {opacity: 0}], {duration: 1900});
      }
      A(flash, catMode ? [{opacity: 0}, {opacity: 1, offset: 0.03}, {opacity: 1, offset: 0.2}, {opacity: 0}] : [{opacity: 0}, {opacity: 1, offset: 0.16}, {opacity: 0}], {duration: 560});
      at(70, () => { bw.style.opacity = 0; bw.style.filter = 'none'; });
      A(red, [{opacity: 0.7}, {opacity: 0.25}], {duration: E * 0.8});
      ring(cx, cy, '#ffb14a', 0, 900, br.width * 0.28 * big); ring(cx, cy, '#ff5a1e', 140, 1100, br.width * 0.22 * big);
      for (let i = 0; i < (catMode ? 4 : 7); i++) fire.push({x: cx + rnd(-50, 50) * k, y: cy + rnd(-50, 50) * k, maxR: rnd(150, 270) * k * big, life: -rnd(0, 0.18), max: rnd(0.55, 0.95)});
      for (let i = 0; i < (catMode ? 22 : 80); i++) { const a = rnd(0, 6.283), v = rnd(260, 1150) * (VW / 1280);
        debris.push({x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(150, 500), rot: rnd(0, 6.3), vr: rnd(-12, 12), w: rnd(8, 26) * k, h: rnd(4, 14) * k, life: 0, max: rnd(1, 1.9), c: ['#1e1833', '#2d2549', '#52457c', '#b6ff3c', '#0a0814'][Math.floor(rnd(0, 5))]}); }
      for (let i = 0; i < (catMode ? 26 : 110); i++) { const a = rnd(0, 6.283), v = rnd(120, 900) * (VW / 1280);
        embers.push({x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(100, 380), r: rnd(1.5, 4.2), life: 0, max: rnd(0.8, 1.7)}); }
      for (let i = 0; i < (catMode ? 7 : 18); i++) smoke.push({x: cx + rnd(-90, 90) * k, y: cy + rnd(-60, 40) * k, vx: rnd(-40, 40), vy: -rnd(40, 130), r: rnd(70, 140) * k * big, life: -rnd(0, 0.4), max: rnd(1.4, 2.4)});
      target.animate(shakeFrames(catMode ? 12 : 30, o.shake * 1.7), {duration: catMode ? 480 : 760, easing: 'linear'});
      at(520, () => banner(o.by + ' wylatuje w powietrze!'));
      if (catMode) {
        at(60, () => { if (charredImg) { catImg.replaceWith(charredImg); catImg = charredImg; } });   // spopielony kot pod blyskiem, od pierwszej klatki po wybuchu
        at(1250, () => { wispOn = true; wispAt = performance.now(); }); at(Math.max(1900, E - 800), () => { wispOn = false; });
        catPhase = 'burnt';   // pod zaslona dymu (pelny ekran): podmiana na spopielonego kota, jego dym opada razem z zaslona
        const FLY = 650;
        at(E - FLY, () => {                                      // kot wedruje pod imie gracza (do kolka z awatarem), reszta sceny gasnie
          if (typeof o.onBurnt === 'function') { try { o.onBurnt(); } catch (e) {} }
          const av = o.avatarEl && o.avatarEl.getBoundingClientRect();
          Array.from(layer.children).forEach(c => { if (c !== catEl) A(c, [{opacity: 0}], {duration: 450, easing: 'ease-in'}); });
          if (av && av.width > 0) {
            const cr = catEl.getBoundingClientRect(), D = av.width, sz = 1.5 * D, dx = av.left - 0.1975 * D - cr.left, dy = av.top - 0.07 * D - cr.top;   // okno awatara: x0 .1317, y0 .0467, szer. 2/3 obrazu kota
            catEl.style.transformOrigin = '0 0'; catEl.style.willChange = 'transform, clip-path';
            A(catEl, [{transform: 'none', clipPath: 'circle(75% at 50% 50%)'}, {transform: `translate(${dx}px,${dy}px) scale(${sz / cr.width})`, clipPath: 'circle(33.33% at 46.5% 38%)'}], {duration: FLY - 50, easing: 'cubic-bezier(.5,0,.2,1)'});
          } else A(catEl, [{opacity: 0}], {duration: FLY - 50});
        });
        at(E, () => finish(true));
      } else fadeOutAndFinish(E);
    }

    function cancel() { finish(false); }
    const done = new Promise(res => { resolveFn = res; });
    const api = {hold, defuse, explode, cancel, done, get state() { return state; }, get outcome() { return outcome; }};
    current = api;
    return api;
  }
  FX.bomb = {start, preload};
  FX.bombStop = () => { if (current) current.cancel(); };
  FX.BOMB_DEFAULTS = DEF;
})(typeof window !== 'undefined' ? window : globalThis);
