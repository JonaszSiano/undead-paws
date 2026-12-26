// Undead Paws - scena Lontu: karta wysuwa się z talii, zamienia się w bombę z płonącym lontem.
// Lont się wypala => wybuch. Zagranie Wskrzeszenia => zgaszenie ognia i powrót karty do talii.
// Bomba (okrągła, z łapą), lont, iskry, dym i wybuch to własny projekt, rysowany w SVG i na canvasie.
// FX.bomb.start({by, introMs, fuseMs, remainMs, explodeMs, defuseMs, cardImg, deckEl, shakeTarget, shake})
//   -> {defuse(), explode(), cancel(), done: Promise, state}
(function (g) {
  const FX = g.FX = g.FX || {};
  const NS = 'http://www.w3.org/2000/svg';
  const DEF = {by: 'Gracz', introMs: 1500, fuseMs: 9000, remainMs: null, explodeMs: 2800, defuseMs: 1800, shake: 16,
               cardImg: '/assets/cards/explode.jpg', backImg: '/assets/placeholders/back.svg', deckEl: null, shakeTarget: null};
  let current = null, uidN = 0;

  const mk = (tag, css, parent) => { const e = document.createElement(tag); e.style.cssText = css; if (parent) parent.appendChild(e); return e; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  const bombSvg = id => `
<svg viewBox="0 0 400 500" xmlns="${NS}" style="display:block;width:100%;height:auto;overflow:visible">
 <defs>
  <radialGradient id="ubBody${id}" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="#52457c"/><stop offset=".5" stop-color="#1e1833"/><stop offset="1" stop-color="#06040e"/></radialGradient>
  <linearGradient id="ubCap${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7b8099"/><stop offset=".45" stop-color="#e6e9f5"/><stop offset="1" stop-color="#5d627c"/></linearGradient>
  <mask id="ubMask${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="500"><path class="ub-mask-path" d="M200 142 C198 98 252 108 250 72 S 300 30 338 50" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="butt"/></mask>
 </defs>
 <ellipse cx="200" cy="474" rx="125" ry="14" fill="#000" opacity=".35"/>
 <circle cx="200" cy="310" r="142" fill="url(#ubBody${id})" stroke="#2d2549" stroke-width="5"/>
 <path d="M104 262 Q122 206 186 190" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="12" stroke-linecap="round"/>
 <g fill="#b6ff3c" opacity=".92">
  <ellipse cx="200" cy="352" rx="46" ry="36"/>
  <ellipse cx="146" cy="304" rx="16" ry="22" transform="rotate(-24 146 304)"/>
  <ellipse cx="180" cy="274" rx="16" ry="23"/>
  <ellipse cx="220" cy="274" rx="16" ry="23"/>
  <ellipse cx="254" cy="304" rx="16" ry="22" transform="rotate(24 254 304)"/>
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
    const id = ++uidN;
    const layer = mk('div', 'position:fixed;inset:0;z-index:40;pointer-events:none;overflow:hidden;font-family:Segoe UI,Arial,sans-serif', document.body);
    const timers = [], anims = []; let raf = 0, stopped = false, resolveFn, state = 'intro', pendingEnd = null, outcome = null;
    const A = (el, frames, opt) => { const a = el.animate(frames, Object.assign({fill: 'forwards'}, opt)); anims.push(a); return a; };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn(); }, ms));
    const VW = innerWidth, VH = innerHeight;

    const dim = mk('div', 'position:absolute;inset:0;background:rgba(8,4,18,.84);opacity:0', layer);
    const red = mk('div', 'position:absolute;inset:0;background:radial-gradient(ellipse at 50% 55%,rgba(0,0,0,0) 38%,rgba(170,20,10,.62) 100%);opacity:0', layer);
    A(dim, [{opacity: 0}, {opacity: 1}], {duration: 350});

    // --- karta wysuwa się z talii ---
    const cw = Math.min(VW * 0.17, 260), ch = cw * 1.4, cy0 = VH * 0.42;
    const cardWrap = mk('div', `position:absolute;left:50%;top:42%;width:${cw}px;height:${ch}px;margin-left:${-cw / 2}px;margin-top:${-ch / 2}px;perspective:1200px;opacity:0`, layer);
    const inner = mk('div', 'position:absolute;inset:0;transform-style:preserve-3d', cardWrap);
    mk('div', `position:absolute;inset:0;border-radius:12px;background:url(${o.backImg}) center/cover;backface-visibility:hidden;box-shadow:0 8px 30px #000a`, inner);
    const front = mk('div', 'position:absolute;inset:0;border-radius:12px;overflow:hidden;background:#3b3157;backface-visibility:hidden;transform:rotateY(180deg);box-shadow:0 0 40px 8px rgba(255,120,30,.55)', inner);
    const fim = mk('img', 'width:100%;height:100%;object-fit:cover;display:block', front); fim.src = o.cardImg; fim.alt = '';
    let dx = -VW * 0.3, dy = VH * 0.15, s0 = 0.6;
    if (o.deckEl && o.deckEl.getBoundingClientRect) { const r = o.deckEl.getBoundingClientRect(); if (r.width > 0) { dx = r.left + r.width / 2 - VW / 2; dy = r.top + r.height / 2 - cy0; s0 = r.width / cw; } }
    const T0 = `translate(${dx}px,${dy}px) scale(${s0})`;

    // --- bomba ---
    const bw = mk('div', `position:absolute;left:50%;top:48%;width:min(27vw,${VH * 0.62}px);transform:translate(-50%,-50%) scale(.35);opacity:0;will-change:transform,filter`, layer);
    bw.innerHTML = bombSvg(id);
    const svg = bw.querySelector('svg'), maskPath = bw.querySelector('.ub-mask-path');
    const L = maskPath.getTotalLength();
    const setVis = v => { maskPath.style.strokeDasharray = `${Math.max(0, v)} ${L + 80}`; };
    setVis(L);
    const sparkPos = v => { const pt = maskPath.getPointAtLength(Math.max(0, Math.min(L, v))); const r = svg.getBoundingClientRect();
      return {x: r.left + pt.x / 400 * r.width, y: r.top + pt.y / 500 * r.height, k: r.width / 400}; };

    // --- canvas na iskry, płomień, dym i wybuch ---
    const cv = mk('canvas', 'position:absolute;inset:0;width:100%;height:100%', layer);
    const W = cv.width = VW, H = cv.height = VH, ctx = cv.getContext('2d');
    const sparks = [], steam = [], fire = [], debris = [], embers = [], smoke = [];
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
        const sp = sparkPos(vis);
        drawFlame(sp.x, sp.y, sp.k, now, 1);
        for (let i = 0; i < 3; i++) { const ang = -Math.PI / 2 + rnd(-1.2, 1.2), v = rnd(60, 230) * sp.k;
          sparks.push({x: sp.x, y: sp.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 0, max: rnd(0.3, 0.75), r: rnd(1.2, 3) * Math.max(0.7, sp.k)}); }
        if (p >= 1 && !endAuto) endAuto = now;
        if (endAuto && now - endAuto > 900 && state === 'burning') api.explode();       // zapas, gdyby serwer się spóźnił
      } else if (state === 'defusing' && flameScale > 0) {
        flameScale = Math.max(0, 1 - (now - flameOutAt) / 260);
        const sp = sparkPos(vis); drawFlame(sp.x, sp.y, sp.k, now, flameScale);
      }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.life += dt; if (s.life > s.max) { sparks.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 280 * dt; const al = 1 - s.life / s.max;
        ctx.fillStyle = `rgba(255,${Math.round(150 + 90 * al)},60,${al.toFixed(2)})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.3); ctx.fill(); }
      for (let i = fire.length - 1; i >= 0; i--) { const f = fire[i]; f.life += dt; if (f.life > f.max) { fire.splice(i, 1); continue; }
        const t = f.life / f.max, r = f.maxR * (1 - Math.pow(1 - t, 3)), al = 1 - t;
        const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, Math.max(1, r));
        gr.addColorStop(0, `rgba(255,243,192,${al})`); gr.addColorStop(0.35, `rgba(255,176,48,${al * 0.9})`); gr.addColorStop(0.7, `rgba(255,74,16,${al * 0.6})`); gr.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(1, r), 0, 6.3); ctx.fill(); }
      for (let i = embers.length - 1; i >= 0; i--) { const e = embers[i]; e.life += dt; if (e.life > e.max) { embers.splice(i, 1); continue; }
        e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 700 * dt; const al = 1 - e.life / e.max;
        ctx.fillStyle = `rgba(255,${Math.round(120 + 100 * al)},40,${al.toFixed(2)})`; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.3); ctx.fill(); }
      ctx.restore();
      for (let i = steam.length - 1; i >= 0; i--) { const s = steam[i]; s.life += dt; if (s.life > s.max) { steam.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy *= 0.985; const t = s.life / s.max, r = s.r * (1 + t * 1.6), al = (1 - t) * 0.42;
        const gr = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r); gr.addColorStop(0, `rgba(238,244,238,${al})`); gr.addColorStop(1, 'rgba(238,244,238,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.3); ctx.fill(); }
      for (let i = smoke.length - 1; i >= 0; i--) { const s = smoke[i]; s.life += dt; if (s.life > s.max) { smoke.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; const t = s.life / s.max, r = s.r * (1 + t * 1.8), al = (1 - t) * 0.5;
        const gr = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r); gr.addColorStop(0, `rgba(40,34,52,${al})`); gr.addColorStop(1, 'rgba(40,34,52,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.3); ctx.fill(); }
      for (let i = debris.length - 1; i >= 0; i--) { const d = debris[i]; d.life += dt; if (d.life > d.max) { debris.splice(i, 1); continue; }
        d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 1500 * dt; d.rot += d.vr * dt;
        ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.globalAlpha = Math.min(1, (d.max - d.life) * 2); ctx.fillStyle = d.c; ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); ctx.restore(); }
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
      if (pendingEnd === 'defuse') api.defuse(); else if (pendingEnd === 'explode') api.explode();
    });

    const target = o.shakeTarget || document.body;
    const shakeFrames = (n, amp) => Array.from({length: n}, (_, i) => { const a = amp * (1 - i / n); return {transform: `translate(${rnd(-a, a).toFixed(1)}px,${rnd(-a, a).toFixed(1)}px)`}; }).concat([{transform: 'none'}]);
    const ring = (x, y, color, delay, dur, size) => {
      const r = mk('div', `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border-radius:50%;border:${Math.max(3, size / 14)}px solid ${color};opacity:0;box-shadow:0 0 30px ${color}`, layer);
      A(r, [{transform: 'scale(.2)', opacity: .95}, {transform: 'scale(11)', opacity: 0}], {duration: dur, delay, easing: 'ease-out'});
    };
    const banner = text => {
      const b = mk('div', 'position:absolute;left:0;right:0;top:15%;text-align:center;opacity:0', layer);
      mk('div', 'display:inline-block;padding:1.4vh 4vw;background:linear-gradient(90deg,rgba(80,10,10,0),rgba(80,10,10,.92) 12%,rgba(80,10,10,.92) 88%,rgba(80,10,10,0));font-size:6vh;font-weight:800;color:#fff;letter-spacing:.08em;text-shadow:0 0 22px #ff7a2a;border-top:2px solid #ff9d4d;border-bottom:2px solid #ff9d4d', b).textContent = text;
      A(b, [{transform: 'scale(.6)', opacity: 0}, {transform: 'scale(1.06)', opacity: 1, offset: .6}, {transform: 'scale(1)', opacity: 1}], {duration: 380, easing: 'ease-out'});
    };
    function finish(done) {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
      anims.forEach(a => { try { a.cancel(); } catch (e) {} });
      layer.remove(); if (current === api) current = null; state = 'done'; resolveFn(!!done);
    }
    const fadeOutAndFinish = ms => { A(layer, [{opacity: 1}, {opacity: 0}], {duration: 350, easing: 'ease-in'}); at(ms, () => finish(true)); };

    // --- zgaszenie lontu (Wskrzeszenie) ---
    function defuse() {
      if (state === 'defusing' || state === 'exploding' || state === 'done') return;
      outcome = 'defused';
      if (state === 'intro') { pendingEnd = 'defuse'; return; }
      state = 'defusing'; burning = false; flameOutAt = performance.now();
      const sp = sparkPos(vis), D = o.defuseMs;
      for (let i = 0; i < 30; i++) steam.push({x: sp.x + rnd(-10, 10) * sp.k, y: sp.y + rnd(-6, 6) * sp.k, vx: rnd(-34, 34), vy: -rnd(70, 190), r: rnd(11, 24) * Math.max(0.8, sp.k), life: 0, max: rnd(0.9, 1.7)});
      for (let i = 0; i < 14; i++) sparks.push({x: sp.x, y: sp.y, vx: rnd(-120, 120), vy: -rnd(40, 160), life: 0, max: rnd(0.2, 0.5), r: rnd(1, 2.4)});
      const br = svg.getBoundingClientRect(), cx = br.left + br.width / 2, cy = br.top + br.height * 0.62;
      ring(cx, cy, '#b6ff3c', 0, 700, br.width * 0.5);
      bw.style.filter = 'drop-shadow(0 0 44px rgba(182,255,60,.95))';
      A(red, [{opacity: parseFloat(red.style.opacity) || 0}, {opacity: 0}], {duration: 500});
      bw.style.transform = 'translate(-50%,-50%) scale(1)';
      at(D * 0.5, () => {
        A(bw, [{transform: 'translate(-50%,-50%) scale(1)', opacity: 1}, {transform: 'translate(-50%,-50%) scale(.3)', opacity: 0}], {duration: D * 0.22, easing: 'ease-in'});
        A(cardWrap, [{opacity: 0, transform: 'translate(0,0) scale(1.2)'}, {opacity: 1, transform: 'translate(0,0) scale(1)'}], {duration: D * 0.2, easing: 'ease-out'});
        A(inner, [{transform: 'rotateY(180deg)'}, {transform: 'rotateY(180deg)'}], {duration: 10});
      });
      at(D * 0.72, () => {
        A(inner, [{transform: 'rotateY(180deg)'}, {transform: 'rotateY(0deg)'}], {duration: D * 0.26, easing: 'ease-in-out'});
        A(cardWrap, [{opacity: 1, transform: 'translate(0,0) scale(1)'}, {opacity: 1, transform: `translate(${dx * 0.5}px,${dy * 0.5 - 50}px) scale(${((1 + s0) / 2).toFixed(2)})`, offset: 0.5}, {opacity: 1, transform: T0}], {duration: D * 0.28, easing: 'ease-in'});
      });
      fadeOutAndFinish(D);
    }

    // --- wybuch ---
    function explode() {
      if (state === 'defusing' || state === 'exploding' || state === 'done') return;
      outcome = 'exploded';
      if (state === 'intro') { pendingEnd = 'explode'; return; }
      state = 'exploding'; burning = false;
      const br = svg.getBoundingClientRect(), cx = br.left + br.width / 2, cy = br.top + br.height * 0.62, k = br.width / 400, E = o.explodeMs;
      const flash = mk('div', `position:absolute;inset:0;background:radial-gradient(circle at ${cx}px ${cy}px,#fff 0%,#ffd27a 22%,rgba(255,120,20,.72) 52%,rgba(255,60,0,0) 80%);opacity:0`, layer);
      A(flash, [{opacity: 0}, {opacity: 1, offset: 0.16}, {opacity: 0}], {duration: 560});
      at(70, () => { bw.style.opacity = 0; });
      A(red, [{opacity: 0.7}, {opacity: 0.25}], {duration: E * 0.8});
      ring(cx, cy, '#ffb14a', 0, 900, br.width * 0.28); ring(cx, cy, '#ff5a1e', 140, 1100, br.width * 0.22);
      for (let i = 0; i < 7; i++) fire.push({x: cx + rnd(-50, 50) * k, y: cy + rnd(-50, 50) * k, maxR: rnd(150, 270) * k, life: -rnd(0, 0.18), max: rnd(0.55, 0.95)});
      for (let i = 0; i < 80; i++) { const a = rnd(0, 6.283), v = rnd(260, 1150) * (VW / 1280);
        debris.push({x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(150, 500), rot: rnd(0, 6.3), vr: rnd(-12, 12), w: rnd(8, 26) * k, h: rnd(4, 14) * k, life: 0, max: rnd(1, 1.9), c: ['#1e1833', '#2d2549', '#52457c', '#b6ff3c', '#0a0814'][Math.floor(rnd(0, 5))]}); }
      for (let i = 0; i < 110; i++) { const a = rnd(0, 6.283), v = rnd(120, 900) * (VW / 1280);
        embers.push({x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(100, 380), r: rnd(1.5, 4.2), life: 0, max: rnd(0.8, 1.7)}); }
      for (let i = 0; i < 18; i++) smoke.push({x: cx + rnd(-90, 90) * k, y: cy + rnd(-60, 40) * k, vx: rnd(-40, 40), vy: -rnd(40, 130), r: rnd(70, 140) * k, life: -rnd(0, 0.4), max: rnd(1.4, 2.4)});
      target.animate(shakeFrames(30, o.shake * 1.7), {duration: 760, easing: 'linear'});
      at(520, () => banner(o.by + ' wylatuje w powietrze!'));
      fadeOutAndFinish(E);
    }

    function cancel() { finish(false); }
    const done = new Promise(res => { resolveFn = res; });
    const api = {defuse, explode, cancel, done, get state() { return state; }, get outcome() { return outcome; }};
    current = api;
    return api;
  }
  FX.bomb = {start, preload};
  FX.bombStop = () => { if (current) current.cancel(); };
  FX.BOMB_DEFAULTS = DEF;
})(typeof window !== 'undefined' ? window : globalThis);
