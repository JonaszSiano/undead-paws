// Undead Paws - efekt "przywołanie" (karta Wskrzeszenie).
// Scena z Twojego GIF-a gra na całym ekranie z miękko rozpływającymi się brzegami (bez prostokąta),
// na niej leży wycięta poświata (przezroczysty film), do tego słup światła, spory, karta, baner, fala i drżenie.
// FX.summon({name, by, img, speed, shake, particles, useScene, useGlow, usePillar, feather, shakeTarget}) -> Promise
(function (g) {
  const FX = g.FX = g.FX || {};
  const DEF = {name: 'Wskrzeszenie', by: 'Gracz', img: '/assets/cards/zombie.jpg', speed: 1, shake: 14, particles: 110,
               useScene: false, useGlow: false, usePillar: true, feather: 51,
               scene: '/assets/fx/scene.gif', video: '/assets/fx/burst.webm', shakeTarget: null,
               // animowana karta: stopklatka podczas wynurzania, GIF rusza po pełnym pokazaniu, końcówka zwalnia i znika
               useFrames: true, frames: '/assets/fx/zombie-card/f', slowFrom: 79, endSlowMs: 1400};
  // obszar wyciętej poświaty względem GIF-a 640x360 (x 83..557, y 178..360)
  const GLOW = {left: 12.97, top: 49.44, width: 74.06, height: 50.56};
  let current = null, cardFrames = null;
  // czasy klatek animowanej karty (ms), z GIF-a przyciętego do 5:7
  const CARD_DURS = [50,50,50,50,50,50,50,50,50,50,50,50,50,50,50,70,70,70,80,70,70,70,70,70,70,70,80,70,70,70];
  const loadFrames = o => cardFrames || (cardFrames = CARD_DURS.map((_, i) => { const im = new Image(); im.src = `${o.frames}${String(i).padStart(3, '0')}.jpg`; return im; }));

  const mk = (tag, css, parent) => { const e = document.createElement(tag); e.style.cssText = css; if (parent) parent.appendChild(e); return e; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  function preload(o) {
    const opt = Object.assign({}, DEF, o || {});
    if (opt.useScene) { const im = new Image(); im.src = opt.scene; }
    if (opt.useFrames) loadFrames(opt);
    if (opt.useGlow) { const v = document.createElement('video'); v.preload = 'auto'; v.src = opt.video; }
  }

  function summon(opts) {
    const o = Object.assign({}, DEF, opts || {});
    if (current) current.cancel();
    const k = 1 / Math.max(0.2, o.speed), T = ms => ms * k;
    const layer = mk('div', 'position:fixed;inset:0;z-index:70;pointer-events:none;overflow:hidden;font-family:Segoe UI,Arial,sans-serif');
    document.body.appendChild(layer);
    const timers = [], anims = []; let raf = 0, cardRaf = 0, stopped = false, resolveFn;
    const A = (el, frames, opt) => { const a = el.animate(frames, Object.assign({fill: 'forwards'}, opt)); anims.push(a); return a; };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn(); }, T(ms)));

    // 1) przyciemnienie + zielona winieta
    const dim = mk('div', 'position:absolute;inset:0;background:rgba(8,4,18,.8);opacity:0', layer);
    const vig = mk('div', 'position:absolute;inset:0;background:radial-gradient(ellipse at 50% 78%,rgba(120,255,60,.10) 0%,rgba(0,0,0,0) 35%,rgba(10,50,0,.55) 100%);opacity:0', layer);
    A(dim, [{opacity: 0}, {opacity: 1}], {duration: T(450), easing: 'ease-out'});
    A(vig, [{opacity: 0}, {opacity: 1}], {duration: T(700)});

    // 2) scena z GIF-a, miękkie brzegi zamiast prostokąta; na niej poświata dokładnie na wybuchu
    const mask = `radial-gradient(ellipse 74% 78% at 50% 54%, #000 ${o.feather}%, transparent 100%)`;
    const scene = mk('div', 'position:absolute;left:50%;top:50%;width:max(100vw,177.78vh);aspect-ratio:16/9;transform:translate(-50%,-50%);opacity:0;' +
      `-webkit-mask-image:${mask};mask-image:${mask}`, layer);
    let vid = null;
    if (o.useScene) {
      at(550, () => {
        const gif = mk('img', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover', scene);
        gif.alt = ''; gif.src = o.scene + '?r=' + Date.now();          // nowy adres => animacja GIF-a startuje od początku
        scene.style.opacity = 1;
      });
      A(scene, [{opacity: 0}, {opacity: 1}], {duration: T(500), delay: T(500), easing: 'ease-out'});
    }
    if (o.useGlow) {
      const host = o.useScene ? scene : layer;
      const pos = o.useScene ? `left:${GLOW.left}%;top:${GLOW.top}%;width:${GLOW.width}%;height:${GLOW.height}%;`
                             : 'left:50%;bottom:3vh;width:78vw;transform:translateX(-50%);';
      vid = mk('video', `position:absolute;${pos}mix-blend-mode:screen;opacity:0`, host);
      vid.muted = true; vid.playsInline = true; vid.preload = 'auto'; vid.src = o.video;
      at(600, () => { vid.style.opacity = 1; vid.currentTime = 0; vid.playbackRate = 2.2 * o.speed; vid.play().catch(() => {}); });   // tempo dopasowane do wybuchu w GIF-ie
    }

    // 3) słup światła
    if (o.usePillar) {
      const pillar = mk('div', 'position:absolute;left:50%;bottom:9vh;width:15vw;height:78vh;transform:translateX(-50%) scaleY(0);transform-origin:50% 100%;' +
        'background:linear-gradient(to top,rgba(200,255,70,.9),rgba(160,255,40,.35) 55%,rgba(160,255,40,0));filter:blur(9px);mix-blend-mode:screen;opacity:0', layer);
      A(pillar, [{transform: 'translateX(-50%) scaleY(0)', opacity: 0}, {transform: 'translateX(-50%) scaleY(1)', opacity: .85, offset: .6}, {transform: 'translateX(-50%) scaleY(1.05)', opacity: .55}],
        {duration: T(1500), delay: T(750), easing: 'ease-out'});
    }

    // 4) spory unoszące się z ziemi
    const cv = mk('canvas', 'position:absolute;inset:0;width:100%;height:100%', layer);
    const W = cv.width = layer.clientWidth || innerWidth, H = cv.height = layer.clientHeight || innerHeight, ctx = cv.getContext('2d');
    const parts = []; let spawnUntil = 0, last = performance.now();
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

    // 5) karta wynurzająca się z ziemi
    const card = mk('div', 'position:absolute;left:50%;bottom:22vh;width:min(17vw,230px);aspect-ratio:5/7;transform:translate(-50%,60vh) scale(.5) rotate(-9deg);opacity:0;' +
      'border-radius:12px;overflow:hidden;box-shadow:0 0 30px 6px rgba(190,255,60,.75),0 0 90px 20px rgba(120,220,0,.45);background:#3b3157', layer);
    // karta: kanwa z klatkami GIF-a (stopklatka = klatka 0), a gdy klatki są wyłączone zwykły obraz
    const frames = o.useFrames ? loadFrames(o) : null; let cctx = null;
    if (frames) {
      const cvs = mk('canvas', 'width:100%;height:100%;display:block', card); cvs.width = 257; cvs.height = 360; cctx = cvs.getContext('2d');
    } else { const im = mk('img', 'width:100%;height:100%;object-fit:cover;display:block', card); im.src = o.img; im.alt = ''; }
    const drawFrame = i => { const im = frames && frames[Math.max(0, Math.min(frames.length - 1, i))]; if (cctx && im && im.complete && im.naturalWidth) cctx.drawImage(im, 0, 0, 257, 360); };
    if (frames) { if (frames[0].complete && frames[0].naturalWidth) drawFrame(0); else frames[0].addEventListener('load', () => drawFrame(0)); }
    const NAT = CARD_DURS.reduce((a, b) => a + b, 0), E1 = NAT * o.slowFrom / 100, R = NAT - E1, D2 = o.endSlowMs, RISE_END = 2150;
    const nativeAt = e => e <= E1 ? e : E1 + R * (1 - Math.pow(1 - Math.min(1, (e - E1) / D2), 2.2));   // po slowFrom klatki zwalniają do zatrzymania
    const frameAt = nat => { let acc = 0; for (let i = 0; i < CARD_DURS.length; i++) { acc += CARD_DURS[i]; if (nat < acc) return i; } return CARD_DURS.length - 1; };
    A(card, [{transform: 'translate(-50%,60vh) scale(.5) rotate(-9deg)', opacity: 0},
             {transform: 'translate(-50%,-4vh) scale(1.08) rotate(2deg)', opacity: 1, offset: .75},
             {transform: 'translate(-50%,0) scale(1) rotate(0deg)', opacity: 1}], {duration: T(1000), delay: T(1150), easing: 'cubic-bezier(.2,.8,.3,1)'});
    A(card, [{filter: 'brightness(1)'}, {filter: 'brightness(2.6)', offset: .25}, {filter: 'brightness(1)'}], {duration: T(500), delay: T(2000)});
    // dopiero gdy karta jest cała pokazana, rusza animacja z klatek; końcówka zwalnia, a w tej samej chwili zaczyna się znikanie karty
    if (frames) at(RISE_END, () => {
      const t0 = performance.now();
      const step = now => { if (stopped) return; const e = (now - t0) * o.speed; drawFrame(frameAt(nativeAt(e))); if (e < E1 + D2) cardRaf = requestAnimationFrame(step); };
      cardRaf = requestAnimationFrame(step);
    });
    const FLY = o.flyTo ? 750 : 0;
    at(RISE_END + E1, () => {
      if (o.flyTo) {                           // karta nie rozplywa sie: leci na stos odrzuconych i w locie zmienia sie na oryginalna grafike
        const tr = o.flyTo.getBoundingClientRect(), cr = card.getBoundingClientRect();
        if (tr.width > 0) {
          const dx = tr.left + tr.width / 2 - (cr.left + cr.width / 2), dy = tr.top + tr.height / 2 - (cr.top + cr.height / 2), sc = tr.width / cr.width * 0.92;
          const ov = mk('img', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;opacity:0', card); ov.src = o.img; ov.alt = '';
          A(ov, [{opacity: 0}, {opacity: 1}], {duration: T(FLY * 0.65), delay: T(FLY * 0.2)});
          A(card, [{transform: 'translate(-50%,0) scale(1)'}, {transform: `translate(calc(-50% + ${dx}px),${dy}px) scale(${sc})`}], {duration: T(FLY), easing: 'cubic-bezier(.5,0,.2,1)'});
          Array.from(layer.children).forEach(c => { if (c !== card) A(c, [{opacity: 0}], {duration: T(450), easing: 'ease-in'}); });
          return;
        }
      }
      A(card, [{opacity: 1, transform: 'translate(-50%,0) scale(1)', filter: 'brightness(1)'},
               {opacity: 1, transform: 'translate(-50%,-2vh) scale(1.03)', filter: 'brightness(1.7)', offset: .45},
               {opacity: 0, transform: 'translate(-50%,-7vh) scale(.9)', filter: 'brightness(2.8)'}], {duration: T(D2), easing: 'ease-in'});
      A(ban, [{opacity: 1}, {opacity: 0}], {duration: T(D2 * 0.7), easing: 'ease-in'});
    });

    // 6) baner
    const ban = mk('div', 'position:absolute;left:0;right:0;bottom:9vh;display:flex;justify-content:center;transform:translateX(-120%);opacity:0', layer);
    const strip = mk('div', 'padding:1.1vh 5vw;background:linear-gradient(90deg,rgba(60,20,110,0),rgba(60,20,110,.92) 12%,rgba(60,20,110,.92) 88%,rgba(60,20,110,0));text-align:center;border-top:2px solid #c8ff5a;border-bottom:2px solid #c8ff5a', ban);
    mk('div', 'font-size:1.9vh;color:#c8ff5a;letter-spacing:.35em;text-transform:uppercase', strip).textContent = o.by + ' przywołuje';
    mk('div', 'font-size:5.6vh;font-weight:800;color:#fff;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 0 18px #b6ff3c', strip).textContent = o.name;
    A(ban, [{transform: 'translateX(-120%)', opacity: 0}, {transform: 'translateX(0)', opacity: 1}], {duration: T(450), delay: T(1700), easing: 'cubic-bezier(.2,.9,.3,1)'});

    // 7) kulminacja: fala uderzeniowa, błysk, drżenie
    const ring = mk('div', 'position:absolute;left:50%;bottom:26vh;width:10vw;aspect-ratio:1;border-radius:50%;border:.7vw solid #d8ff7a;transform:translate(-50%,50%) scale(.2);opacity:0;box-shadow:0 0 30px #b6ff3c', layer);
    A(ring, [{transform: 'translate(-50%,50%) scale(.2)', opacity: .95}, {transform: 'translate(-50%,50%) scale(11)', opacity: 0}], {duration: T(900), delay: T(2000), easing: 'ease-out'});
    const flash = mk('div', 'position:absolute;inset:0;background:radial-gradient(circle at 50% 70%,#f6ffd8 0%,#b6ff3c 38%,rgba(182,255,60,0) 72%);opacity:0', layer);
    A(flash, [{opacity: 0}, {opacity: .9, offset: .25}, {opacity: 0}], {duration: T(420), delay: T(2000)});
    const target = o.shakeTarget || document.body;
    const shakeFrames = n => Array.from({length: n}, (_, i) => { const f = 1 - i / n, a = o.shake * f; return {transform: `translate(${rnd(-a, a).toFixed(1)}px,${rnd(-a, a).toFixed(1)}px)`}; }).concat([{transform: 'none'}]);
    at(2000, () => { const a = target.animate(shakeFrames(18), {duration: T(520), easing: 'linear'}); anims.push(a); });
    at(700, () => { const a = target.animate(shakeFrames(40), {duration: T(1300), easing: 'linear'}); anims.push(a); });

    // 8) wygaszenie i sprzątanie
    const TOTAL = o.flyTo ? RISE_END + E1 + FLY + 120 : RISE_END + E1 + D2 + 350;
    if (!o.flyTo) at(TOTAL - 600, () => A(layer, [{opacity: 1}, {opacity: 0}], {duration: T(600), easing: 'ease-in'}));
    const done = new Promise(res => { resolveFn = res; });
    at(TOTAL, () => cancel(true));
    function cancel(finished) {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf); cancelAnimationFrame(cardRaf); timers.forEach(clearTimeout);
      anims.forEach(a => { try { a.cancel(); } catch (e) {} });
      if (vid) { try { vid.pause(); } catch (e) {} }
      layer.remove(); current = null; resolveFn(!!finished);
    }
    current = {cancel};
    return done;
  }
  FX.summon = summon;
  FX.summonPreload = preload;
  FX.summonStop = () => { if (current) current.cancel(); };
  FX.SUMMON_DEFAULTS = DEF;
})(typeof window !== 'undefined' ? window : globalThis);
