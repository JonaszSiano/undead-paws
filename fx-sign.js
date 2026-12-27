// Undead Paws - drewniany znak gracza (3D, Three.js r128): dluga deska na krotkich nozkach z napisem.
// Animacje: upadek (chwila chwiania, przechylenie do tylu, odbicia, ziemia wypadajaca spod spodu i kurz)
// oraz wstawanie (sprezyna z przeregulowaniem). Model, drewno i napis rysowane proceduralnie, bez zewnetrznych plikow.
// Uzycie: const w = new FX.SignWorld(element, {mode: 'scene' | 'model'}); const s = w.addSign({name, x, y, yaw, scale});
//         w.fall(s); w.rise(s);   (x,y w pikselach obrazu sceny 1344x756)
(function (g) {
  const FX = g.FX = g.FX || {}, T = g.THREE;
  const SHAPE_DEF = {w: 1.99, h: 0.67, t: 0.09, legH: 0.06};   // zatwierdzone przez Michala
  const ANIM_DEF = {fallMs: 620, earth: 1.8, damping: 0.34, stiff: 11};
  const SCENE_W = 1344, SCENE_H = 756;
  const FALL = Math.PI / 2;   // znak pada do przodu, na twarz (napisem do ziemi)
  const rnd = (a, b) => a + Math.random() * (b - a), rad = d => d * Math.PI / 180;

  // ---------- tekstury (proceduralne drewno, napis) ----------
  let WOOD = null;
  function woodCanvas(w, h, base, seed, dark) {
    let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, base[0]); gr.addColorStop(0.5, base[1]); gr.addColorStop(1, base[2]); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 170; i++) {            // slady slojow
      const y = R() * h, len = w * (0.15 + R() * 0.85), x0 = R() * w, a = 0.05 + R() * 0.12, lw = 0.8 + R() * 2.4, ph = R() * 6;
      x.strokeStyle = R() < 0.62 ? `rgba(35,16,4,${a})` : `rgba(255,214,160,${a * 0.6})`; x.lineWidth = lw; x.beginPath(); x.moveTo(x0, y);
      for (let k = 1; k <= 10; k++) x.lineTo(x0 + len * k / 10, y + Math.sin(k * 0.8 + ph) * h * 0.012 + (R() - 0.5) * 1.4); x.stroke();
    }
    for (let i = 0; i < (dark ? 1 : 2); i++) {   // sek
      const kx = w * (0.15 + R() * 0.7), ky = h * (0.25 + R() * 0.5), kr = h * (0.05 + R() * 0.05);
      for (let r = 4; r >= 1; r--) { x.strokeStyle = `rgba(40,18,5,${0.12 + r * 0.05})`; x.lineWidth = 1.4; x.beginPath(); x.ellipse(kx, ky, kr * r / 4 * 1.8, kr * r / 4, 0, 0, 6.3); x.stroke(); }
      x.fillStyle = 'rgba(30,12,2,.35)'; x.beginPath(); x.ellipse(kx, ky, kr * 0.35, kr * 0.2, 0, 0, 6.3); x.fill();
    }
    return c;
  }
  function wood() {
    if (WOOD) return WOOD;
    const mk = (c) => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; };
    WOOD = {board: mk(woodCanvas(1024, 320, ['#b58552', '#a8773f', '#946530'], 11, false)), edge: mk(woodCanvas(1024, 64, ['#8d5f30', '#7d5226', '#6c441f'], 23, true)), leg: mk(woodCanvas(128, 256, ['#7a5028', '#6b4421', '#5a3818'], 31, true))};
    return WOOD;
  }
  function nameTexture(name, aspect) {
    const W = 1024, H = Math.max(64, Math.round(W / aspect)), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    let size = H * 0.7; x.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
    while (x.measureText(name).width > W * 0.94 && size > 12) { size -= 3; x.font = `700 ${size}px Georgia, 'Times New Roman', serif`; }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(255,226,180,.5)'; x.fillText(name, W / 2, H / 2 + size * 0.045);       // jasna krawedz wyrzezbionego napisu
    x.fillStyle = '#2a1407'; x.fillText(name, W / 2, H / 2);
    x.fillStyle = 'rgba(0,0,0,.4)'; x.fillText(name, W / 2, H / 2 - size * 0.02);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }
  let PUFF = null;
  function puffTexture() {
    if (PUFF) return PUFF;
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    PUFF = new T.CanvasTexture(c); return PUFF;
  }

  // ---------- model znaku ----------
  // uklad lokalny: x wzdluz deski, y w gore, z do przodu (strona z napisem). Przednia plaszczyzna deski (z = +t/2, razem z lbami gwozdzi) to os obrotu przy upadku na twarz;
  // nozki siegaja do tylu, zeby nie zapadly sie w ziemie, gdy deska lezy.
  function buildSign(shape, name) {
    const {w, h, t, legH} = shape, W = wood(), root = new T.Group(), pivot = new T.Group(), body = new T.Group();
    const pz = t / 2 + 0.014; pivot.position.set(0, 0, pz); body.position.set(0, 0, -pz); root.add(pivot); pivot.add(body);
    const boardMat = new T.MeshStandardMaterial({map: W.board, bumpMap: W.board, bumpScale: 0.5, roughness: 0.88}),
          edgeMat = new T.MeshStandardMaterial({map: W.edge, roughness: 0.9}), endMat = new T.MeshStandardMaterial({color: 0x6e4724, roughness: 0.95}),
          backMat = new T.MeshStandardMaterial({color: 0x6a4522, roughness: 0.95}), legMat = new T.MeshStandardMaterial({map: W.leg, roughness: 0.92});
    const board = new T.Mesh(new T.BoxGeometry(w, h, t), [endMat, endMat, edgeMat, edgeMat, boardMat, backMat]);
    board.position.set(0, legH + h / 2, 0); board.castShadow = board.receiveShadow = true; body.add(board);
    const legW = Math.min(0.18, w * 0.1), legD = t + 0.1, lx = w / 2 - 0.3;
    [-1, 1].forEach(sx => {
      const leg = new T.Mesh(new T.BoxGeometry(legW, legH + 0.02, legD), legMat); leg.position.set(sx * lx, legH / 2, -0.05); leg.castShadow = true; body.add(leg);
      const foot = new T.Mesh(new T.BoxGeometry(legW + 0.08, 0.045, legD + 0.06), legMat); foot.position.set(sx * lx, 0.0225, -0.08); foot.castShadow = true; body.add(foot);
    });
    const lw = Math.max(0.3, w - 0.3), nameAspect = lw / (h * 0.8), label = new T.Mesh(new T.PlaneGeometry(lw, h * 0.8),   // napis zawsze miesci sie miedzy gwozdziami
      new T.MeshStandardMaterial({map: nameTexture(name, nameAspect), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2}));
    label.position.set(0, legH + h / 2, t / 2 + 0.002); body.add(label);
    const nailMat = new T.MeshStandardMaterial({color: 0x2f2f35, roughness: 0.5, metalness: 0.6});
    [[-1, 1], [-1, -1], [1, 1], [1, -1]].forEach(([sx, sy]) => {
      const n = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.014, 10), nailMat); n.rotation.x = Math.PI / 2;
      n.position.set(sx * (w / 2 - 0.09), legH + h / 2 + sy * (h / 2 - 0.09), t / 2 + 0.006); body.add(n);
    });
    return {root, pivot, body};
  }
  function disposeSign(s) {
    if (!s.root) return; s.root.parent && s.root.parent.remove(s.root);
    s.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map && m.map !== WOOD.board && m.map !== WOOD.edge && m.map !== WOOD.leg) m.map.dispose(); m.dispose(); }); } });
  }

  // ---------- swiat ----------
  class SignWorld {
    constructor(el, o) {
      this.o = Object.assign({mode: 'scene'}, o || {}); this.el = el; this.mode = this.o.mode;
      this.shape = Object.assign({}, SHAPE_DEF); this.anim = Object.assign({}, ANIM_DEF);
      this.signs = []; this.sel = null; this.crumbs = []; this.puffs = []; this.cRR = 0; this.need = 2; this.raf = 0; this.last = performance.now();
      const r = this.renderer = new T.WebGLRenderer({antialias: true, alpha: true}); r.setPixelRatio(Math.min(g.devicePixelRatio || 1, 1.5));
      r.outputEncoding = T.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.setClearColor(0x000000, 0);
      el.appendChild(r.domElement); r.domElement.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
      const sc = this.scene = new T.Scene();
      sc.add(new T.HemisphereLight(0xfff0d8, 0x35401f, 0.85));
      const dl = this.sun = new T.DirectionalLight(0xfff1d6, 1.05); dl.position.set(-7, 13, 7); dl.castShadow = true;
      dl.shadow.mapSize.set(2048, 2048); const sh = this.mode === 'scene' ? 15 : 7; Object.assign(dl.shadow.camera, {left: -sh, right: sh, top: sh, bottom: -sh, near: 1, far: 40}); dl.shadow.bias = -0.0004; sc.add(dl);
      if (this.mode === 'scene') {
        const gp = new T.Mesh(new T.PlaneGeometry(80, 80), new T.ShadowMaterial({opacity: 0.4})); gp.rotation.x = -Math.PI / 2; gp.receiveShadow = true; sc.add(gp);
        this.camera = new T.PerspectiveCamera(30, SCENE_W / SCENE_H, 0.1, 200); const d = 20, p = rad(45);
        this.camera.position.set(0, d * Math.sin(p), d * Math.cos(p)); this.camera.lookAt(0, 0, 0); this.camera.updateMatrixWorld(true);
      } else {
        sc.background = new T.Color(0x1c1830);
        const ground = new T.Mesh(new T.CircleGeometry(6, 64), new T.MeshStandardMaterial({color: 0x5a3b22, roughness: 1})); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground);
        const grid = new T.GridHelper(12, 24, 0x6a5a8a, 0x3a3150); grid.position.y = 0.002; sc.add(grid);
        this.camera = new T.PerspectiveCamera(36, 1.6, 0.1, 100); this.camera.position.set(2.6, 1.7, 3.4);
        this.controls = new T.OrbitControls(this.camera, r.domElement); this.controls.target.set(0, 0.45, 0); this.controls.minDistance = 1.4; this.controls.maxDistance = 12;
        this.controls.maxPolarAngle = Math.PI / 2.02; this.controls.addEventListener('change', () => this.invalidate()); this.controls.update();
      }
      this.crumbMats = [0x5b3d22, 0x6d4a2a, 0x4a3019, 0x7a5a36].map(c => new T.MeshStandardMaterial({color: c, roughness: 1}));
      this.crumbGeo = new T.IcosahedronGeometry(1, 0);
      g.addEventListener('resize', () => this.resize()); this.resize();
    }
    resize() {
      const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
      this.renderer.setSize(w, h, false); if (this.mode === 'model') { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); } this.invalidate();
    }
    invalidate() { this.need = 2; if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(() => this.loop()); } }
    // --- znaki ---
    addSign(cfg) {
      const s = {cfg: Object.assign({name: 'Gracz', x: 672, y: 400, yaw: 0, pitch: 0, scale: 1, state: 'up'}, cfg), st: 'up', ang: 0, vel: 0, t: 0, root: null};
      if (s.cfg.state === 'down') { s.st = 'down'; s.ang = FALL; }
      this.signs.push(s); this.rebuild(s); return s;
    }
    removeSign(s) { const i = this.signs.indexOf(s); if (i < 0) return; disposeSign(s); this.signs.splice(i, 1); if (this.sel === s) this.select(null); this.invalidate(); }
    rebuild(s) {
      disposeSign(s); const b = buildSign(this.shape, s.cfg.name); Object.assign(s, b); this.scene.add(s.root);
      s.root.traverse(o => { o.userData.sign = s; }); s.pivot.rotation.x = s.ang; this.place(s); if (this.sel === s) this.select(s); this.invalidate();
    }
    rebuildAll() { this.signs.forEach(s => this.rebuild(s)); }
    setShape(p) { Object.assign(this.shape, p); this.rebuildAll(); }
    place(s) {
      const c = s.cfg; if (this.mode === 'scene') { const w = this.pxToWorld(c.x, c.y); s.root.position.copy(w); } else s.root.position.set(0, 0, 0);
      s.root.rotation.order = 'YXZ'; s.root.rotation.set(rad(c.pitch || 0), rad(c.yaw), 0); s.root.scale.setScalar(c.scale); this.invalidate();
    }
    pxToWorld(px, py) {
      const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(px / SCENE_W * 2 - 1, 1 - py / SCENE_H * 2), this.camera);
      const out = new T.Vector3(); ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), out); return out || new T.Vector3();
    }
    pxFromClient(cx, cy) { const r = this.renderer.domElement.getBoundingClientRect(); return [(cx - r.left) / r.width * SCENE_W, (cy - r.top) / r.height * SCENE_H]; }
    pick(cx, cy) {
      const r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.camera);
      const hit = ray.intersectObjects(this.signs.map(s => s.root), true)[0]; return hit ? hit.object.userData.sign : null;
    }
    select(s) {
      this.sel = s; if (this.helper) { this.scene.remove(this.helper); this.helper = null; }
      if (s && this.mode === 'scene') { this.helper = new T.BoxHelper(s.root, 0xffd166); this.scene.add(this.helper); } this.invalidate();
    }
    // --- animacje ---
    fall(s) {
      if (!s || s.st === 'down' || s.st === 'falling') return;
      s.a0 = s.ang; s.wob = s.st === 'up' && Math.abs(s.ang) < 0.05; s.t = 0; s.st = 'falling'; s.hit = 0; s.hit2 = 0; s.cfg.state = 'down'; this.invalidate();
    }
    rise(s) {
      if (!s || s.st === 'up' || s.st === 'rising') return;
      s.st = 'rising'; s.t = 0; s.vel = -1.2; s.landed = false; s.cfg.state = 'up'; this.invalidate();
    }
    _feet(s) { const lx = this.shape.w / 2 - 0.3; return [-1, 1].map(sx => s.root.localToWorld(new T.Vector3(sx * lx + rnd(-0.1, 0.1), 0.03, rnd(-0.15, 0.05)))); }
    _ground(s) { const sh = this.shape; return s.root.localToWorld(new T.Vector3(rnd(-sh.w / 2, sh.w / 2), 0.04, rnd(-0.15, sh.legH + sh.h + 0.05))); }
    _crumb(pos, vel, size) {
      let c; if (this.crumbs.length < 180) { c = new T.Mesh(this.crumbGeo, this.crumbMats[(Math.random() * 4) | 0]); c.userData.v = new T.Vector3(); this.scene.add(c); this.crumbs.push(c); }
      else { c = this.crumbs[this.cRR++ % this.crumbs.length]; }
      c.visible = true; c.position.copy(pos); c.userData.v.copy(vel); c.userData.size = size; c.userData.life = 0; c.userData.rest = false; c.userData.hold = rnd(0.7, 1.6);
      c.scale.setScalar(size); c.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
    }
    _puff(pos, size, life, op) {
      const m = new T.SpriteMaterial({map: puffTexture(), color: 0x9a7b52, transparent: true, opacity: 0, depthWrite: false}), sp = new T.Sprite(m);
      sp.position.copy(pos); sp.scale.setScalar(size * 0.3); sp.userData = {life: 0, max: life, size, op: op || 0.5}; this.scene.add(sp); this.puffs.push(sp);
    }
    // ziemia wypadajaca spod spodu: grudki wyskakuja spod nozek i spadaja
    _earth(s, n) {
      const k = this.anim.earth * s.cfg.scale; for (let i = 0; i < n * this.anim.earth; i++) {
        const f = this._feet(s)[i & 1]; this._crumb(f, new T.Vector3(rnd(-0.7, 0.7), rnd(0.8, 2.2), rnd(0.2, 1.2)).multiplyScalar(Math.sqrt(k)), rnd(0.015, 0.05) * k);
      }
    }
    _impact(s, big) {
      const k = this.anim.earth, n = big ? 1 : 0.4, w = this.shape.w * s.cfg.scale;
      for (let i = 0; i < 26 * k * n; i++) {
        const p = this._ground(s);
        this._crumb(p, new T.Vector3(rnd(-1, 1), rnd(1, 3.2), rnd(0.4, 2)).multiplyScalar(n + 0.2), rnd(0.015, 0.055) * s.cfg.scale);
      }
      for (let i = 0; i < 6 * n * Math.max(0.4, k); i++) {
        const p = this._ground(s); this._puff(p, rnd(0.35, 0.7) * s.cfg.scale * (big ? 1 : 0.6), rnd(0.55, 0.95), 0.45 * Math.min(1, k + 0.2));
      }
    }
    update(dt) {
      let act = false; const A = this.anim;
      this.signs.forEach(s => {
        if (s.st === 'falling') {
          act = true; s.t += dt; const T1 = A.fallMs / 1000, Wb = s.wob ? 0.16 : 0, t = s.t;
          if (t < Wb) { s.ang = -0.07 * Math.sin(Math.PI * t / Wb); if (Math.random() < 0.7) this._earth(s, 1); }
          else if (t < Wb + T1) { const u = (t - Wb) / T1, a0 = s.wob ? 0 : s.a0; s.ang = a0 + (FALL - a0) * Math.pow(u, 2.2); if (u < 0.5 && Math.random() < 0.8) this._earth(s, 1); }
          else {
            if (!s.hit) { s.hit = 1; this._impact(s, true); }
            let rem = t - Wb - T1, ang = FALL, done = true; const B = [[0.3, 0.15], [0.1, 0.1]];
            for (let i = 0; i < B.length; i++) { if (rem < B[i][1]) { const x = rem / B[i][1]; ang = FALL - B[i][0] * 4 * x * (1 - x); done = false; if (i === 1 && !s.hit2 && x > 0.9) { s.hit2 = 1; } break; } rem -= B[i][1]; if (i === 0 && !s.hit2) { s.hit2 = 1; this._impact(s, false); } }
            s.ang = ang; if (done) { s.st = 'down'; s.ang = FALL; s.hit2 = 0; }
          }
          s.pivot.rotation.x = s.ang;
        } else if (s.st === 'rising') {
          act = true; s.t += dt; const k = A.stiff * A.stiff, c = 2 * A.damping * A.stiff, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
          for (let i = 0; i < n; i++) { s.vel += (-k * s.ang - c * s.vel) * h; s.ang += s.vel * h; }
          if (s.t < 0.35 && Math.random() < 0.9) {                      // ziemia osypuje sie z deski i nozek
            const p = s.body.localToWorld(new T.Vector3(rnd(-this.shape.w / 2, this.shape.w / 2), this.shape.legH + rnd(0, this.shape.h), 0.05));
            this._crumb(p, new T.Vector3(rnd(-0.3, 0.3), rnd(0, 0.6), rnd(-0.2, 0.4)), rnd(0.012, 0.04) * s.cfg.scale * Math.sqrt(A.earth));
          }
          if (!s.landed && s.ang <= 0 && s.vel < -0.4) { s.landed = true; this._earth(s, 8); this._feet(s).forEach(f => this._puff(f, 0.45 * s.cfg.scale, 0.6, 0.35)); }
          s.pivot.scale.y = 1 + Math.min(0.07, Math.abs(s.vel) * 0.012);
          if (s.t > 0.4 && Math.abs(s.ang) < 0.002 && Math.abs(s.vel) < 0.03) { s.st = 'up'; s.ang = 0; s.vel = 0; s.pivot.scale.y = 1; }
          if (s.t > 6) { s.st = 'up'; s.ang = 0; s.vel = 0; s.pivot.scale.y = 1; }
          s.pivot.rotation.x = s.ang;
        }
      });
      for (const c of this.crumbs) { if (!c.visible) continue; act = true; const d = c.userData; d.life += dt;
        if (!d.rest) { d.v.y -= 14 * dt; c.position.addScaledVector(d.v, dt); c.rotation.x += d.v.z * 4 * dt; c.rotation.z += d.v.x * 4 * dt; if (c.position.y < d.size * 0.5) { c.position.y = d.size * 0.5; d.v.set(0, 0, 0); d.rest = true; d.rt = 0; } }
        else { d.rt += dt; if (d.rt > d.hold) { const u = (d.rt - d.hold) / 0.5; if (u >= 1) c.visible = false; else c.scale.setScalar(d.size * (1 - u)); } } }
      for (let i = this.puffs.length - 1; i >= 0; i--) { const p = this.puffs[i], d = p.userData; d.life += dt; act = true; const u = d.life / d.max;
        if (u >= 1) { this.scene.remove(p); p.material.dispose(); this.puffs.splice(i, 1); continue; }
        p.scale.setScalar(d.size * (0.3 + 0.7 * (1 - Math.pow(1 - u, 2)))); p.position.y += 0.25 * dt; p.material.opacity = d.op * Math.pow(1 - u, 1.3) * Math.min(1, u * 8); }
      return act;
    }
    loop() {
      this.raf = 0; const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      const act = this.update(dt); if (this.controls) this.controls.update(); if (this.helper) this.helper.update();
      this.renderer.render(this.scene, this.camera); if (this.need > 0) this.need--;
      if (act || this.need > 0) this.raf = requestAnimationFrame(() => this.loop());
    }
  }
  FX.SignWorld = SignWorld; FX.SIGN_SHAPE_DEF = SHAPE_DEF; FX.SIGN_ANIM_DEF = ANIM_DEF; FX.SIGN_SCENE = {w: SCENE_W, h: SCENE_H};
})(typeof window !== 'undefined' ? window : globalThis);
