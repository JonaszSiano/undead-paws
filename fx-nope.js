// Undead Paws - pieczątka "NOPE" (karta Veto): wielka czerwona pieczątka w kole uderza w ostatnio zagraną kartę.
// Własny projekt: podwójne koło + napis, zużyty tusz (filtr SVG), uderzenie z drżeniem karty i odpryskami tuszu.
// FX.nope.stamp(cardEl, opts) -> {el, landed:Promise, gone:Promise, remove(ms)};  FX.nope.clear(cardEl)
(function (g) {
  const FX = g.FX = g.FX || {};
  const NS = 'http://www.w3.org/2000/svg';
  // ustawienia zatwierdzone przez Michała (z laboratorium fx-nope.html)
  const DEF = {text: 'NOPE', color: '#d31a1a', size: 96, rot: -14, startScale: 3.1, slamMs: 390, cardShake: 12, screenShake: 10,
               ringW: 25, rough: 0, grain: 41, opacity: 92, hold: 0, blend: 'normal', splatter: 33, shakeTarget: null, shakeEl: null};
  let uidN = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  function stampSvg(o, id) {
    const T = (6.4 - o.grain * 0.018).toFixed(2);                 // próg ubytków tuszu: większy grain = więcej wyszczerbień
    const w = Math.max(2, o.ringW);
    return `<svg viewBox="0 0 300 300" xmlns="${NS}" style="display:block;width:100%;height:100%;overflow:visible">
 <defs>
  <filter id="ubInk${id}" x="-15%" y="-15%" width="130%" height="130%">
   <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${3 + (id % 7)}" result="warp"/>
   <feDisplacementMap in="SourceGraphic" in2="warp" scale="${o.rough}" xChannelSelector="R" yChannelSelector="G" result="rough"/>
   <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="${8 + (id % 5)}" result="speck"/>
   <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  9 0 0 0 -${T}" result="holes"/>
   <feComposite in="rough" in2="holes" operator="out"/>
  </filter>
 </defs>
 <g filter="url(#ubInk${id})" fill="none" stroke="${o.color}">
  <circle cx="150" cy="150" r="134" stroke-width="${w}"/>
  <circle cx="150" cy="150" r="${(134 - w / 2 - 9).toFixed(1)}" stroke-width="${Math.max(1.5, w / 3).toFixed(1)}"/>
  <text x="150" y="187" text-anchor="middle" font-family="Impact,'Arial Black',Arial,sans-serif" font-weight="900" font-size="96"
        textLength="${o.text.length > 5 ? 200 : 188}" lengthAdjust="spacingAndGlyphs" fill="${o.color}" stroke="none">${esc(o.text)}</text>
 </g>
</svg>`;
  }

  function stamp(cardEl, opts) {
    const o = Object.assign({}, DEF, opts || {});
    const id = ++uidN;
    clear(cardEl);
    if (g.getComputedStyle && g.getComputedStyle(cardEl).position === 'static') cardEl.style.position = 'relative';
    const wrap = document.createElement('div');
    wrap.className = 'ub-nope';
    wrap.style.cssText = `position:absolute;left:50%;top:50%;width:${o.size}%;aspect-ratio:1;pointer-events:none;z-index:5;` +
      `transform:translate(-50%,-50%) rotate(${o.rot}deg) scale(${o.startScale});opacity:0;mix-blend-mode:${o.blend};will-change:transform,opacity,filter`;
    wrap.innerHTML = stampSvg(o, id);
    cardEl.appendChild(wrap);
    const timers = [], extras = []; let gone = false, resolveLanded, resolveGone;
    const landed = new Promise(r => { resolveLanded = r; }), goneP = new Promise(r => { resolveGone = r; });
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const S = o.startScale, R = o.rot, op = o.opacity / 100;
    // uderzenie: od ogromnej, rozmytej i obróconej do przyciśnięcia karty (lekkie ściśnięcie i odbicie)
    wrap.animate([
      {transform: `translate(-50%,-50%) rotate(${R + 28}deg) scale(${S})`, opacity: 0, filter: 'blur(8px)', offset: 0},
      {transform: `translate(-50%,-50%) rotate(${R + 6}deg) scale(${((S + 1) / 2).toFixed(2)})`, opacity: Math.min(1, op), filter: 'blur(3px)', offset: 0.35},
      {transform: `translate(-50%,-50%) rotate(${R}deg) scale(0.9)`, opacity: op, filter: 'blur(0px)', offset: 0.6},
      {transform: `translate(-50%,-50%) rotate(${R - 1.5}deg) scale(1.07)`, opacity: op, filter: 'blur(0px)', offset: 0.8},
      {transform: `translate(-50%,-50%) rotate(${R}deg) scale(1)`, opacity: op, filter: 'blur(0px)', offset: 1}
    ], {duration: o.slamMs, fill: 'forwards', easing: 'cubic-bezier(.3,.7,.3,1)'});

    const shakeFrames = (n, amp) => Array.from({length: n}, (_, i) => { const a = amp * (1 - i / n); return {transform: `translate(${rnd(-a, a).toFixed(1)}px,${rnd(-a, a).toFixed(1)}px)`}; }).concat([{transform: 'none'}]);
    const impactAt = o.slamMs * 0.6;
    at(impactAt, () => {
      const shEl = o.shakeEl || cardEl;
      if (o.cardShake > 0) shEl.animate(shakeFrames(14, o.cardShake), {duration: 380, easing: 'linear'});
      if (o.screenShake > 0 && o.shakeTarget) o.shakeTarget.animate(shakeFrames(16, o.screenShake), {duration: 420, easing: 'linear'});
      // pierścień uderzenia
      const ring = document.createElement('div');
      ring.style.cssText = `position:absolute;left:50%;top:50%;width:${o.size}%;aspect-ratio:1;border-radius:50%;border:${Math.max(3, o.ringW / 2)}px solid ${o.color};transform:translate(-50%,-50%) scale(.6);opacity:.75;pointer-events:none;z-index:4`;
      cardEl.appendChild(ring); extras.push(ring);
      ring.animate([{transform: 'translate(-50%,-50%) scale(.6)', opacity: 0.75}, {transform: 'translate(-50%,-50%) scale(1.9)', opacity: 0}], {duration: 520, fill: 'forwards', easing: 'ease-out'});
      // odpryski tuszu
      const cw = cardEl.getBoundingClientRect ? (cardEl.getBoundingClientRect().width || 200) : 200, reach = cw * (o.size / 100);
      for (let i = 0; i < o.splatter; i++) {
        const d = document.createElement('div'), sz = rnd(3, 11), a = rnd(0, 6.283), dist = rnd(0.55, 1.05) * reach * 0.62;
        d.style.cssText = `position:absolute;left:50%;top:50%;width:${sz}px;height:${sz}px;margin:${-sz / 2}px 0 0 ${-sz / 2}px;border-radius:50%;background:${o.color};opacity:.9;pointer-events:none;z-index:4`;
        cardEl.appendChild(d); extras.push(d);
        d.animate([{transform: 'translate(0,0) scale(1)', opacity: 0.9},
                   {transform: `translate(${(Math.cos(a) * dist).toFixed(1)}px,${(Math.sin(a) * dist).toFixed(1)}px) scale(${rnd(0.6, 1.3).toFixed(2)})`, opacity: 0.8, offset: 0.55},
                   {transform: `translate(${(Math.cos(a) * dist * 1.1).toFixed(1)}px,${(Math.sin(a) * dist * 1.1 + rnd(4, 18)).toFixed(1)}px) scale(.4)`, opacity: 0}],
                  {duration: rnd(480, 800), fill: 'forwards', easing: 'cubic-bezier(.2,.7,.3,1)'});
      }
      at(900, () => extras.forEach(e => e.remove()));
    });
    at(o.slamMs, () => resolveLanded(true));

    function remove(ms) {
      if (gone) return goneP; gone = true; timers.forEach(clearTimeout);
      const fade = Math.max(0, ms == null ? 250 : ms);
      const finish = () => { wrap.remove(); extras.forEach(e => e.remove()); resolveLanded(false); resolveGone(true); };
      if (fade > 0) { wrap.animate([{opacity: op}, {opacity: 0}], {duration: fade, fill: 'forwards'}); setTimeout(finish, fade); } else finish();
      return goneP;
    }
    if (o.hold > 0) at(o.slamMs + o.hold, () => remove(350));
    return {el: wrap, landed, gone: goneP, remove};
  }
  function clear(cardEl) { if (cardEl && cardEl.querySelectorAll) cardEl.querySelectorAll('.ub-nope').forEach(e => e.remove()); }

  FX.nope = {stamp, clear};
  FX.NOPE_DEFAULTS = DEF;
})(typeof window !== 'undefined' ? window : globalThis);
