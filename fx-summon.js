// Undead Paws - efekt "przywołanie" (karta Wskrzeszenie). Własny projekt, bez prostokątnego GIF-a:
// przyciemnienie, pęknięcia w ziemi, wybuch światła (przezroczysty film), słup światła, spory,
// karta wynurzająca się z ziemi, baner, fala uderzeniowa, błysk i drżenie obrazu.
// FX.summon({name, by, img, speed, shake, particles, useVideo, shakeTarget}) -> Promise
(function (g) {
  const FX = g.FX = g.FX || {};
  const DEF = {name: 'Wskrzeszenie', by: 'Gracz', img: '/assets/cards/zombie.jpg', speed: 1, shake: 14,
               particles: 90, useVideo: true, video: '/assets/fx/burst.webm', shakeTarget: null};
  let current = null;

  const mk = (tag, css, parent) => { const e = document.createElement(tag); e.style.cssText = css; if (parent) parent.appendChild(e); return e; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // poszarpane pęknięcia rozchodzące się od środka (współrzędne viewBox 1000x300)
  function cracks() {
    const out = []; const cx = 500, cy = 40;
    for (let i = 0; i < 11; i++) {
      let a = (12 + i * (156 / 10) + rnd(-6, 6)) * Math.PI / 180, x = cx, y = cy, d = `M${x} ${y}`;
      const segs = Math.floor(rnd(5, 9)); let bx = null;
      for (let s = 0; s < segs; s++) {
        a += rnd(-0.38, 0.38); const l = rnd(34, 78);
        x += Math.cos(a) * l * 1.35; y += Math.sin(a) * l * 0.62; d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
        if (s === 2) bx = [x, y, a];
      }
      out.push(d);
      if (bx) { let [x2, y2, a2] = bx, d2 = `M${x2.toFixed(1)} ${y2.toFixed(1)}`; a2 += rnd(-0.9, 0.9);
        for (let s = 0; s < 3; s++) { a2 += rnd(-0.3, 0.3); x2 += Math.cos(a2) * 40; y2 += Math.sin(a2) * 24; d2 += ` L${x2.toFixed(1)} ${y2.toFixed(1)}`; }
        out.push(d2); }
    }
    return out;
  }

  function summon(opts) {
    const o = Object.assign({}, DEF, opts || {});
    if (current) current.cancel();
    const k = 1 / Math.max(0.2, o.speed), T = ms => ms * k;
    const layer = mk('div', 'position:fixed;inset:0;z-index:50;pointer-events:none;overflow:hidden;font-family:Segoe UI,Arial,sans-serif');
    document.body.appendChild(layer);
    const timers = [], anims = []; let raf = 0, stopped = false, resolveFn;
    const A = (el, frames, opt) => { const a = el.animate(frames, Object.assign({fill: 'forwards'}, opt)); anims.push(a); return a; };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn(); }, T(ms)));

    // 1) przyciemnienie + zielona winieta
    const dim = mk('div', 'position:absolute;inset:0;background:rgba(8,4,18,.8);opacity:0', layer);
    const vig = mk('div', 'position:absolute;inset:0;background:radial-gradient(ellipse at 50% 78%,rgba(120,255,60,.10) 0%,rgba(0,0,0,0) 35%,rgba(10,50,0,.55) 100%);opacity:0', layer);
    A(dim, [{opacity: 0}, {opacity: 1}], {duration: T(450), easing: 'ease-out'});
    A(vig, [{opacity: 0}, {opacity: 1}], {duration: T(700)});

    // 2) pęknięcia
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 300');
    svg.style.cssText = 'position:absolute;left:50%;bottom:4vh;width:86vw;transform:translateX(-50%);filter:drop-shadow(0 0 8px #b6ff3c) drop-shadow(0 0 22px #6bd400);overflow:visible';
    layer.appendChild(svg);
    cracks().forEach((d, i) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d); p.setAttribute('pathLength', '1'); p.setAttribute('fill', 'none');
      p.setAttribute('stroke', i % 3 ? '#c8ff5a' : '#f2ffc4'); p.setAttribute('stroke-width', i % 2 ? '3' : '5'); p.setAttribute('stroke-linecap', 'round');
      p.style.strokeDasharray = '1'; p.style.strokeDashoffset = '1'; svg.appendChild(p);
      A(p, [{strokeDashoffset: 1}, {strokeDashoffset: 0}], {duration: T(rnd(450, 800)), delay: T(250 + i * 45), easing: 'ease-out'});
    });

    // 3) przezroczysty film z wybuchem (wycięty z Twojego GIF-a)
    let vid = null;
    if (o.useVideo) {
      vid = mk('video', 'position:absolute;left:50%;bottom:3vh;width:78vw;transform:translateX(-50%);mix-blend-mode:screen;opacity:0', layer);
      vid.muted = true; vid.playsInline = true; vid.preload = 'auto'; vid.src = o.video;
      vid.addEventListener('timeupdate', () => { if (vid.duration && vid.currentTime > vid.duration / 2) vid.playbackRate = 0.7 * o.speed; });
      at(650, () => { vid.style.opacity = 1; vid.currentTime = 0; vid.playbackRate = o.speed; vid.play().catch(() => {}); });
    }

    // 4) słup światła
    const pillar = mk('div', 'position:absolute;left:50%;bottom:9vh;width:15vw;height:78vh;transform:translateX(-50%) scaleY(0);transform-origin:50% 100%;' +
      'background:linear-gradient(to top,rgba(200,255,70,.9),rgba(160,255,40,.35) 55%,rgba(160,255,40,0));filter:blur(9px);mix-blend-mode:screen;opacity:0', layer);
    A(pillar, [{transform: 'translateX(-50%) scaleY(0)', opacity: 0}, {transform: 'translateX(-50%) scaleY(1)', opacity: .85, offset: .6}, {transform: 'translateX(-50%) scaleY(1.05)', opacity: .55}],
      {duration: T(1500), delay: T(750), easing: 'ease-out'});

    // 5) spory unoszące się z ziemi
    const cv = mk('canvas', 'position:absolute;inset:0;width:100%;height:100%', layer);
    const W = cv.width = layer.clientWidth || innerWidth, H = cv.height = layer.clientHeight || innerHeight, ctx = cv.getContext('2d');
    const parts = []; let spawnUntil = 0, t0 = performance.now(), last = t0;
    const spawn = () => parts.push({x: W * 0.5 + rnd(-0.14, 0.14) * W, y: H * 0.88, vx: rnd(-25, 25), vy: -rnd(70, 260), r: rnd(1.5, 4.5), life: 0, max: rnd(1.3, 2.8), c: Math.random() < 0.3 ? '240,255,200' : '190,255,60'});
    at(850, () => { spawnUntil = performance.now() + T(2300); });
    (function loop(now) {
      if (stopped) return; raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (now < spawnUntil) for (let i = 0; i < o.particles * dt * 0.9; i++) spawn();
      ctx.clearRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.life += dt; if (p.life > p.max) { parts.splice(i, 1); continue; }
        p.x += (p.vx + Math.sin(p.life * 4 + i) * 18) * dt; p.y += p.vy * dt; p.vy *= 0.995;
        const al = Math.sin(Math.PI * (p.life / p.max)) * 0.9;
        const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3);
        gr.addColorStop(0, `rgba(${p.c},${al})`); gr.addColorStop(1, `rgba(${p.c},0)`);
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3, 0, 6.3); ctx.fill();
      }
    })(performance.now());

    // 6) karta wynurzająca się z ziemi
    const card = mk('div', 'position:absolute;left:50%;bottom:22vh;width:min(17vw,230px);aspect-ratio:5/7;transform:translate(-50%,60vh) scale(.5) rotate(-9deg);opacity:0;' +
      'border-radius:12px;overflow:hidden;box-shadow:0 0 30px 6px rgba(190,255,60,.75),0 0 90px 20px rgba(120,220,0,.45);background:#3b3157', layer);
    const im = mk('img', 'width:100%;height:100%;object-fit:cover;display:block', card); im.src = o.img; im.alt = '';
    A(card, [{transform: 'translate(-50%,60vh) scale(.5) rotate(-9deg)', opacity: 0},
             {transform: 'translate(-50%,-4vh) scale(1.08) rotate(2deg)', opacity: 1, offset: .75},
             {transform: 'translate(-50%,0) scale(1) rotate(0deg)', opacity: 1}], {duration: T(1000), delay: T(1150), easing: 'cubic-bezier(.2,.8,.3,1)'});
    A(card, [{filter: 'brightness(1)'}, {filter: 'brightness(2.6)', offset: .25}, {filter: 'brightness(1)'}], {duration: T(500), delay: T(2000)});

    // 7) baner
    const ban = mk('div', 'position:absolute;left:0;right:0;bottom:9vh;display:flex;justify-content:center;transform:translateX(-120%);opacity:0', layer);
    const strip = mk('div', 'padding:1.1vh 5vw;background:linear-gradient(90deg,rgba(60,20,110,.0),rgba(60,20,110,.92) 12%,rgba(60,20,110,.92) 88%,rgba(60,20,110,0));text-align:center;border-top:2px solid #c8ff5a;border-bottom:2px solid #c8ff5a', ban);
    mk('div', 'font-size:1.9vh;color:#c8ff5a;letter-spacing:.35em;text-transform:uppercase', strip).textContent = o.by + ' przywołuje';
    mk('div', 'font-size:5.6vh;font-weight:800;color:#fff;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 0 18px #b6ff3c', strip).textContent = o.name;
    A(ban, [{transform: 'translateX(-120%)', opacity: 0}, {transform: 'translateX(0)', opacity: 1}], {duration: T(450), delay: T(1700), easing: 'cubic-bezier(.2,.9,.3,1)'});

    // 8) kulminacja: fala uderzeniowa, błysk, drżenie
    const ring = mk('div', 'position:absolute;left:50%;bottom:26vh;width:10vw;aspect-ratio:1;border-radius:50%;border:.7vw solid #d8ff7a;transform:translate(-50%,50%) scale(.2);opacity:0;box-shadow:0 0 30px #b6ff3c', layer);
    A(ring, [{transform: 'translate(-50%,50%) scale(.2)', opacity: .95}, {transform: 'translate(-50%,50%) scale(11)', opacity: 0}], {duration: T(900), delay: T(2000), easing: 'ease-out'});
    const flash = mk('div', 'position:absolute;inset:0;background:radial-gradient(circle at 50% 70%,#f6ffd8 0%,#b6ff3c 38%,rgba(182,255,60,0) 72%);opacity:0', layer);
    A(flash, [{opacity: 0}, {opacity: .9, offset: .25}, {opacity: 0}], {duration: T(420), delay: T(2000)});
    const target = o.shakeTarget || document.body;
    const shakeFrames = n => Array.from({length: n}, (_, i) => { const f = 1 - i / n, a = o.shake * f; return {transform: `translate(${rnd(-a, a).toFixed(1)}px,${rnd(-a, a).toFixed(1)}px)`}; }).concat([{transform: 'none'}]);
    at(2000, () => { const a = target.animate(shakeFrames(18), {duration: T(520), easing: 'linear'}); anims.push(a); });
    at(700, () => { const a = target.animate(shakeFrames(40).map(f => ({transform: f.transform})), {duration: T(1300), easing: 'linear'}); anims.push(a); });   // lekkie drżenie podczas wybuchu

    // 9) wygaszenie i sprzątanie
    const TOTAL = 4300;
    at(TOTAL - 800, () => A(layer, [{opacity: 1}, {opacity: 0}], {duration: T(800), easing: 'ease-in'}));
    const done = new Promise(res => { resolveFn = res; });
    at(TOTAL, () => cancel(true));
    function cancel(finished) {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
      anims.forEach(a => { try { a.cancel(); } catch (e) {} });
      if (vid) { try { vid.pause(); } catch (e) {} }
      layer.remove(); current = null; resolveFn(!!finished);
    }
    current = {cancel};
    return done;
  }
  FX.summon = summon;
  FX.summonStop = () => { if (current) current.cancel(); };
  FX.SUMMON_DEFAULTS = DEF;
})(typeof window !== 'undefined' ? window : globalThis);
