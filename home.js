/* Muchoco devlog home: pick a fighter. The four duel heroes run as live 3D models.
   app.js decides when the section is shown; without this file or its markup the devlog works as before. */
(() => {
  'use strict';
  const root = document.documentElement;
  const home = document.getElementById('home');
  if (!home) return;
  const $ = (id) => document.getElementById(id);
  const canvas = $('home-canvas');
  const sheets = [$('home-sheet-a'), $('home-sheet-b')];
  const nameEl = $('home-name');
  const lineEl = $('home-line');
  const moveBtn = $('home-move');
  const moreLink = $('home-more');
  const pick = $('home-pick');
  const say = $('home-say');
  const poster = $('home-poster');
  const slots = [...home.querySelectorAll('.home-slot')];
  const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const lite = () => root.dataset.fx !== 'full';

  // Every line here is already published in the Day 06 entry.
  const HEROES = [
    { id: 'bunny', name: 'Bunny', line: 'Kick someone into a pit, kick off a wall, or land on their head and bounce.', move: 'Jump', more: 'vs7-tho', color: '#ff7a3d', bits: ['#ffffff', '#1f86e0', '#ffd0b5'], yaw: -0.3, size: 1 },
    { id: 'fox', name: 'Fox', line: 'Splits in two. The copy runs, jumps, and shoots when you do.', move: 'Split in two', more: 'vs8-cao', color: '#45aeea', bits: ['#ff6b1f', '#ffffff', '#ffb02e'], yaw: -0.5, size: 1.12 },
    { id: 'tiger', name: 'Tiger', line: 'Six rockets in a row, and they follow your crosshair.', move: 'Fire six rockets', more: 'vs6-ho', color: '#25bfae', bits: ['#ffd23e', '#ff7a1a', '#ffffff'], yaw: -0.5, size: 1 },
    { id: 'croc', name: 'Croc', line: 'Winds up for a moment before throwing the hook, so you can dodge it.', move: 'Throw the hook', more: 'vs7-chon-tuong', color: '#ffc42e', bits: ['#37a052', '#ffffff', '#c3d968'], yaw: -0.38, size: 0.94 },
  ];
  const DAY = '#2026-12-23/';

  /* ---------- small maths ---------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rand = (a, b) => a + Math.random() * (b - a);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  /* ---------- renderer ---------- */
  let gl = null;
  let prog = null;
  let bitProg = null;
  let cube = null;
  let disc = null;
  const FOV = 1 / Math.tan((24 * Math.PI) / 360);
  const HERO_VS = `
    attribute vec4 aPos; attribute vec4 aNor; attribute vec4 aSoft; attribute vec4 aCol; attribute vec4 aJoint; attribute vec4 aWeight;
    uniform vec4 uBones[66]; uniform vec4 uPlace; uniform vec4 uTurn; uniform vec4 uView; uniform vec4 uProj; uniform float uInk;
    varying vec3 vCol; varying vec3 vNor;
    vec3 bend(vec4 p, float j) { int i = int(j + 0.5) * 3; return vec3(dot(uBones[i], p), dot(uBones[i + 1], p), dot(uBones[i + 2], p)); }
    vec3 skin(vec4 p) { return bend(p, aJoint.x) * aWeight.x + bend(p, aJoint.y) * aWeight.y + bend(p, aJoint.z) * aWeight.z + bend(p, aJoint.w) * aWeight.w; }
    vec3 turn(vec3 v) {
      v.xy = vec2(v.x * uTurn.z - v.y * uTurn.w, v.x * uTurn.w + v.y * uTurn.z);
      return vec3(v.x * uTurn.x + v.z * uTurn.y, v.y, v.z * uTurn.x - v.x * uTurn.y);
    }
    void main() {
      vec3 p = turn(skin(vec4(aPos.xyz / 8192.0, 1.0)) * uPlace.w) + uPlace.xyz;
      vNor = turn(skin(vec4(aNor.xyz, 0.0)));
      vCol = aCol.rgb;
      float w = uView.z - p.z;
      vec4 c = vec4((p.x * uProj.x) + uView.x * w, (p.y - uView.w) * uProj.y + uView.y * w, (w * uProj.z + uProj.w), w);
      if (uInk > 0.0) {
        vec2 n = turn(skin(vec4(aSoft.xyz, 0.0))).xy;
        n = n / max(length(n), 0.001);
        c.xy += n * vec2(uProj.x / uProj.y, 1.0) * uInk * w;
        c.z += 0.004 * w;
      }
      gl_Position = c;
    }`;
  const HERO_FS = `
    precision mediump float;
    varying vec3 vCol; varying vec3 vNor; uniform highp float uInk; uniform vec4 uGlow; uniform vec3 uShade;
    void main() {
      if (uInk > 0.0) { gl_FragColor = vec4(0.04, 0.09, 0.18, 1.0); return; }
      vec3 n = normalize(vNor);
      float key = dot(n, normalize(vec3(-0.55, 0.62, 0.6)));
      vec3 light = mix(uShade, vec3(1.0, 0.995, 0.98), smoothstep(-0.12, 0.42, key)) + vec3(0.1, 0.085, 0.05) * smoothstep(0.55, 1.0, key);
      float rim = smoothstep(0.6, 0.95, dot(n, normalize(vec3(0.85, 0.35, -0.45))));
      vec3 c = vCol * light + rim * vec3(0.26, 0.24, 0.2);
      gl_FragColor = vec4(mix(c, uGlow.rgb, uGlow.a), 1.0);
    }`;
  const BIT_VS = `
    attribute vec3 aPos; attribute vec3 aNor; uniform mat4 uModel; uniform vec4 uView; uniform vec4 uProj; varying float vLight;
    void main() {
      vec3 p = (uModel * vec4(aPos, 1.0)).xyz;
      vLight = 0.8 + 0.25 * dot(normalize((uModel * vec4(aNor, 0.0)).xyz), normalize(vec3(-0.55, 0.62, 0.6)));
      float w = uView.z - p.z;
      gl_Position = vec4(p.x * uProj.x + uView.x * w, (p.y - uView.w) * uProj.y + uView.y * w, w * uProj.z + uProj.w, w);
    }`;
  const BIT_FS = `
    precision mediump float; varying float vLight; uniform vec4 uColor; uniform float uFlat;
    void main() { gl_FragColor = vec4(uColor.rgb * mix(vLight, 1.0, uFlat) * uColor.a, uColor.a); }`;

  function build(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('home shader');
    const out = { p, a: {}, u: {} };
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
      const n = gl.getActiveAttrib(p, i).name;
      out.a[n] = gl.getAttribLocation(p, n);
    }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace('[0]', '');
      out.u[n] = gl.getUniformLocation(p, n);
    }
    return out;
  }
  function buffer(type, data) {
    const b = gl.createBuffer();
    gl.bindBuffer(type, b);
    gl.bufferData(type, data, gl.STATIC_DRAW);
    return b;
  }
  function solid(faces) {
    const out = [];
    for (const f of faces) {
      const [a, b, c] = f;
      const u = [0, 1, 2].map((i) => b[i] - a[i]);
      const v = [0, 1, 2].map((i) => c[i] - a[i]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      for (let i = 1; i < f.length - 1; i++) for (const p of [a, f[i], f[i + 1]]) out.push(...p, n[0] / l, n[1] / l, n[2] / l);
    }
    return { buf: buffer(gl.ARRAY_BUFFER, new Float32Array(out)), n: out.length / 6 };
  }
  function startGl() {
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
      if (!gl) return false;
      prog = build(HERO_VS, HERO_FS);
      bitProg = build(BIT_VS, BIT_FS);
      const q = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
      cube = solid([[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]].map((f) => f.map((i) => q[i])));
      disc = solid([Array.from({ length: 28 }, (_, i) => [Math.cos((-i / 14) * Math.PI), 0, Math.sin((-i / 14) * Math.PI)])]);
      return true;
    } catch (e) {
      gl = null;
      return false;
    }
  }

  /* ---------- models ---------- */
  const models = {};
  function load(id) {
    if (!models[id]) {
      models[id] = fetch(`./home-${id}.bin?v=4`).then((r) => {
        if (!r.ok) throw new Error('model');
        return r.arrayBuffer();
      }).then((buf) => {
        const size = new DataView(buf).getUint32(4, true);
        const m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, size)));
        const at = 8 + size;
        const idx = at + m.verts * 28;
        m.vb = buffer(gl.ARRAY_BUFFER, new Uint8Array(buf, at, m.verts * 28));
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        m.ib = buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, idx, m.tris * 3));
        m.pose = new Int16Array(buf, idx + Math.ceil((m.tris * 3) / 2) * 4);
        m.stride = m.bones * 12;
        return m;
      });
      models[id].catch(() => { delete models[id]; });
    }
    return models[id];
  }

  /* An actor is one hero on stage. Clips blend into each other, so any input can interrupt any pose. */
  class Actor {
    constructor(m, hero) {
      Object.assign(this, { m, hero, x: 0, y: 0, z: 0, vx: 0, tx: 0, scale: 1, lean: 0, spin: 0, glow: [1, 1, 1, 0], clip: 'idle', t: 0, rate: 1, from: null, blend: 1, dead: false, leaving: false, mirror: 1 });
      this.b = new Float32Array(m.stride);
      this.prev = new Float32Array(m.stride);
    }
    play(clip, at = 0, rate = 1, blend = 0.18) {
      if (this.posed) { this.prev.set(this.raw); this.blend = 0; this.blendTime = blend; }
      this.clip = clip;
      this.t = at;
      this.rate = rate;
    }
    step(dt) {
      const c = this.m.clips[this.clip];
      this.t += dt * this.rate;
      const len = (c.count - 1) / c.fps;
      if (this.t >= len) {
        if (this.clip === 'idle') this.t %= len;
        else { this.play('idle', 0, 1, 0.3); return this.step(0); }
      }
      const f = this.t * c.fps;
      const i = Math.floor(f);
      const k = f - i;
      const cc = this.m.clips[this.clip];
      const a = (cc.from + i) * this.m.stride;
      const b = (cc.from + Math.min(i + 1, cc.count - 1)) * this.m.stride;
      const { pose } = this.m;
      if (!this.raw) this.raw = new Float32Array(this.m.stride);
      if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / this.blendTime);
      const w = smooth(this.blend);
      for (let j = 0; j < this.m.stride; j++) {
        let v = mix(pose[a + j], pose[b + j], k) / ((j & 3) === 3 ? 4096 : 8192);
        if (w < 1) v = mix(this.prev[j], v, w);
        this.raw[j] = v;
      }
      this.posed = true;
      return undefined;
    }
    point(bone, p) {
      const o = bone * 12;
      const v = [0, 1, 2].map((r) => this.raw[o + r * 4] * p[0] + this.raw[o + r * 4 + 1] * p[1] + this.raw[o + r * 4 + 2] * p[2] + this.raw[o + r * 4 + 3]);
      return this.world(v);
    }
    world(v) {
      const s = this.scale * this.hero.size;
      const c = Math.cos(this.yaw);
      const n = Math.sin(this.yaw);
      return [(v[0] * c + v[2] * n) * s + this.x, v[1] * s + this.y, (v[2] * c - v[0] * n) * s + this.z];
    }
    // The head follows the pointer; the body only leans into it.
    look(yaw, pitch) {
      this.b.set(this.raw);
      const h = this.m.head * 12;
      const r = this.raw;
      const p = this.m.pivot;
      const c = [0, 1, 2].map((i) => r[h + i * 4] * p[0] + r[h + i * 4 + 1] * p[1] + r[h + i * 4 + 2] * p[2] + r[h + i * 4 + 3]);
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
      const R = [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 4; j++) {
          let v = 0;
          for (let k = 0; k < 3; k++) v += R[i * 3 + k] * (r[h + k * 4 + j] - (j === 3 ? c[k] : 0));
          this.b[h + i * 4 + j] = v + (j === 3 ? c[i] : 0);
        }
      }
    }
  }

  /* ---------- stage ---------- */
  let W = 0;
  let H = 0;
  let dpr = 1;
  let view = null;
  let actors = [];
  let bits = [];
  let shots = [];
  let hook = null;
  let current = -1;
  let raf = 0;
  let last = 0;
  let token = 0;
  let shake = 0;
  let spin = 0;
  let spinV = 0;
  let drag = null;
  let split = null;
  let slow = 0;
  const aim = { x: 0, y: 0, tx: 0, ty: 0, seen: false };

  function layout() {
    const r = home.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    const phone = W < 760;
    const cap = slow > 1 ? 1 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(5e6 / (W * H)));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    // Share of the section one hero (2.5 units tall) should fill, and where the feet stand.
    let fill = Math.min(0.79, (W / H) * 0.62);
    let feet = W < 1200 ? 0.85 : 0.9;
    if (phone) {
      // On phones the fighter gets exactly the gap between the words and the buttons.
      const top = lineEl.getBoundingClientRect().bottom - r.top;
      const bottom = moveBtn.parentNode.getBoundingClientRect().top - r.top - 26;
      feet = bottom / H;
      fill = clamp((bottom - top) / H, 0.2, 0.52) * 1.04;
    }
    const units = Math.max(2.5 / fill, phone ? (3.1 * H) / W : 0);
    const dist = (units / 2) * FOV;
    view = { phone, units, dist, cx: phone ? 0 : 0.42, feetY: 1 - 2 * feet, cam: 1.1, aspect: W / H };
  }
  function camera(p) {
    const near = 1;
    const far = 60;
    const s = scrollShare;
    const jx = shake ? rand(-shake, shake) : 0;
    const jy = shake ? rand(-shake, shake) : 0;
    const d = view.dist * (1 - s * 0.16);
    // A camera at chest height keeps the feet planted where the layout wants them.
    const oy = view.feetY + (view.cam * FOV) / d;
    gl.uniform4f(p.u.uView, view.cx + jx, oy + jy, d, view.cam);
    gl.uniform4f(p.u.uProj, FOV / view.aspect, FOV, (far + near) / (far - near), (-2 * far * near) / (far - near));
  }
  // Pointer position on the plane where rockets and the hook fly.
  function target() {
    const z = 1.1;
    const w = view.dist - z;
    const nx = aim.seen ? aim.px : view.phone ? -0.7 : -0.3;
    const ny = aim.seen ? aim.py : view.phone ? 0.5 : 0.3;
    const oy = view.feetY + (view.cam * FOV) / view.dist;
    return [((nx - view.cx) * w * view.aspect) / FOV, ((ny - oy) * w) / FOV + view.cam, z];
  }
  function screenX(actor) {
    return ((actor.x * FOV) / view.aspect / view.dist + view.cx + 1) * 0.5 * W;
  }

  // Hits land on the name too: letters near the blast are knocked away and drop back.
  function knock(p, power) {
    if (lite()) return;
    const w = view.dist - p[2];
    const oy = view.feetY + (view.cam * FOV) / view.dist;
    const r = home.getBoundingClientRect();
    const px = r.left + (((p[0] * FOV) / view.aspect / w + view.cx + 1) / 2) * W;
    const py = r.top + ((1 - (((p[1] - view.cam) * FOV) / w + oy)) / 2) * H;
    for (const l of nameEl.children) {
      const b = l.getBoundingClientRect();
      const dx = b.left + b.width / 2 - px;
      const dy = b.top + b.height / 2 - py;
      const near = 1 - Math.hypot(dx, dy) / (H * 0.42);
      if (near <= 0) continue;
      const f = near * power;
      const side = Math.sign(dx) || 1;
      const from = getComputedStyle(l).transform;
      l.getAnimations().forEach((a) => a.cancel());
      l.animate([
        { transform: from === 'none' ? 'translate(0, 0)' : from, easing: 'cubic-bezier(0, 0.6, 0.3, 1)' },
        { transform: `translate(${side * f * 46}px, ${-f * 74}px) rotate(${side * f * 24}deg)`, offset: 0.24, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
        { transform: `translate(${side * f * 10}px, ${f * 9}px) rotate(${side * f * -6}deg)`, offset: 0.62, easing: 'ease-out' },
        { transform: 'none' },
      ], { duration: 780 });
    }
  }
  let freeze = 0; // a held breath on impact
  function burst(p, colors, n, power, size = 0.07) {
    for (let i = 0; i < n && bits.length < 220; i++) {
      const a = rand(0, Math.PI * 2);
      const e = rand(-0.4, 1);
      const v = rand(0.3, 1) * power;
      bits.push({ p: [...p], v: [Math.cos(a) * v, e * v + power * 0.25, Math.sin(a) * v * 0.6], r: rand(0, 6), w: rand(-9, 9), s: rand(0.5, 1.2) * size, c: rgb(colors[i % colors.length]), t: 0, life: rand(0.5, 1) });
    }
  }

  function step(dt) {
    shake = shake > 0.0004 ? shake * Math.exp(-dt * 11) : 0;
    const k = 1 - Math.exp(-dt * 9);
    aim.x += (aim.tx - aim.x) * k;
    aim.y += (aim.ty - aim.y) * k;
    if (!drag) {
      spinV *= Math.exp(-dt * 2.6);
      spin += spinV * dt;
      // Settle facing the reader again.
      const near = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(spinV) < 2.4) spin += (near - spin) * (1 - Math.exp(-dt * 2.4));
    }
    for (const a of actors) {
      a.step(dt);
      if (a.leaving) {
        a.vx += dt * 46;
        a.x += a.vx * dt;
        a.lean -= dt * 2.4;
        if (a.x > view.units * view.aspect) a.dead = true;
      } else {
        a.x += (a.tx - a.x) * (1 - Math.exp(-dt * 8));
      }
      // The jump clip is animated on the spot; the arc is added here.
      const air = a.clip === 'move' && a.hero.id === 'bunny' ? clamp((a.t - 0.42) / 1.22, 0, 1) : 0;
      a.y = 4 * air * (1 - air) * 0.62;
      if (a.glow[3] > 0) a.glow[3] = Math.max(0, a.glow[3] - dt * 3.2);
      if (a.shrink) { a.scale -= dt * 7; if (a.scale <= 0.05) a.dead = true; }
      a.yaw = a.hero.yaw * a.mirror + aim.x * 0.18 + spin + (a.spin || 0);
      a.look(clamp(aim.x * 0.55 - a.hero.yaw * a.mirror * 0.35, -0.8, 0.8), clamp(-aim.y * 0.4, -0.35, 0.35));
      if (a.landing && a.clip === 'enter' && a.t > a.landing) {
        a.landing = 0;
        burst([a.x, 0.05, 0.2], ['#ffffff', a.hero.color, '#0a1b33'], 16, 2.2, 0.055);
        shake = 0.012;
      }
      if (a.hopEnd && (a.clip !== 'move' || a.t > a.hopEnd)) {
        a.hopEnd = 0;
        burst([a.x, 0.05, 0.2], ['#ffffff', ...a.hero.bits], 26, 3, 0.06);
        shake = 0.02;
      }
    }
    actors = actors.filter((a) => !a.dead);

    for (const b of bits) {
      b.t += dt;
      b.v[1] -= 9 * dt;
      for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
      if (b.p[1] < 0.04 && b.v[1] < 0) { b.p[1] = 0.04; b.v[1] *= -0.4; b.v[0] *= 0.7; b.w *= 0.5; }
      b.r += b.w * dt;
    }
    bits = bits.filter((b) => b.t < b.life);

    for (const s of shots) {
      s.t += dt;
      if (s.t < 0) continue;
      if (!s.live) {
        s.live = true;
        const a = actors.find((x) => !x.leaving);
        if (a) { s.p = a.world([s.side * 0.55, 1.75, 0.1]); a.play('move', 0, 1.7, 0.05); shake = Math.max(shake, 0.008); }
        burst(s.p, ['#ffffff', '#ffd23e'], 5, 1.4, 0.05);
      }
      const goal = target();
      const g = clamp(s.t / 0.62, 0, 1);
      const steer = 2 + g * 26;
      const d = goal.map((v, i) => v - s.p[i]);
      const len = Math.hypot(...d) || 1;
      for (let i = 0; i < 3; i++) s.v[i] += ((d[i] / len) * (5 + g * 9) - s.v[i]) * Math.min(1, steer * dt * 0.5);
      for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt;
      s.smoke += dt;
      if (s.smoke > 0.022) {
        s.smoke = 0;
        bits.push({ p: [...s.p], v: [rand(-0.2, 0.2), 0.2, 0], r: rand(0, 6), w: 3, s: 0.05, c: rgb(Math.random() < 0.4 ? '#ffd23e' : '#ffffff'), t: 0, life: 0.34 });
      }
      if (len < 0.35 || s.t > 1.8) {
        s.done = true;
        burst(s.p, ['#ffd23e', '#ff7a1a', '#ffffff', '#0a1b33'], 16, 3.6, 0.075);
        shake = 0.016;
        freeze = 0.028;
        knock(s.p, 0.8);
      }
    }
    shots = shots.filter((s) => !s.done);

    if (hook) {
      hook.t += dt;
      const a = hook.actor;
      const hand = a.point(a.m.handR, a.m.restR);
      if (hook.t > hook.wind && !hook.goal) { hook.goal = target(); shake = 0.008; }
      if (hook.goal) {
        const f = (hook.t - hook.wind) / 0.24;
        const back = (hook.t - hook.wind - 0.36) / 0.5;
        const reach = back > 0 ? 1 - smooth(back) : 1 - (1 - clamp(f, 0, 1)) ** 3;
        if (f >= 1 && !hook.hit) { hook.hit = true; burst(hook.goal, ['#ffffff', '#c9d6e6', '#ffc42e'], 14, 2.6, 0.06); shake = 0.022; freeze = 0.07; knock(hook.goal, 1.5); }
        hook.p = hook.goal.map((v, i) => mix(hand[i], v, reach));
        hook.hand = hand;
        if (back >= 1) hook = null;
      }
      if (hook && (a.dead || a.leaving)) hook = null;
    }
  }

  const M = new Float32Array(16);
  function part(p, s, r, color, alpha = 1, dir = null, flat = 0) {
    const [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s];
    let x, y, z;
    if (dir) {
      const l = Math.hypot(...dir) || 1;
      z = dir.map((v) => v / l);
      const q = Math.hypot(z[0], z[2]) || 1;
      x = [z[2] / q, 0, -z[0] / q];
      y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]];
      const c = Math.cos(r), n = Math.sin(r);
      [x, y] = [x.map((v, i) => v * c + y[i] * n), y.map((v, i) => v * c - x[i] * n)];
    } else {
      const c = Math.cos(r), n = Math.sin(r);
      x = [c, n, 0]; y = [-n * c, c * c, n]; z = [n * n, -c * n, c];
    }
    M.set([x[0] * sx, x[1] * sx, x[2] * sx, 0, y[0] * sy, y[1] * sy, y[2] * sy, 0, z[0] * sz, z[1] * sz, z[2] * sz, 0, p[0], p[1], p[2], 1]);
    gl.uniformMatrix4fv(bitProg.u.uModel, false, M);
    gl.uniform4f(bitProg.u.uColor, color[0], color[1], color[2], alpha);
    gl.uniform1f(bitProg.u.uFlat, flat);
  }
  function use(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(bitProg.a.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(bitProg.a.aNor, 3, gl.FLOAT, false, 24, 12);
  }
  function attribs(set, on) {
    for (const k in set) if (on) gl.enableVertexAttribArray(set[k]); else gl.disableVertexAttribArray(set[k]);
  }

  const shade = [0.62, 0.66, 0.84];
  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.stencilMask(0xff);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Ground shadows
    gl.useProgram(bitProg.p);
    attribs(bitProg.a, true);
    camera(bitProg);
    use(disc);
    gl.disable(gl.DEPTH_TEST);
    for (const a of actors) {
      const up = clamp(a.raw[12 + 7] + a.y, 0, 2.5);
      const s = (0.85 - up * 0.22) * a.scale;
      if (s > 0.05) { part([a.x, 0, 0], [s, 1, s * 0.8], 0, [0.04, 0.1, 0.2], 0.3 - up * 0.08, null, 1); gl.drawArrays(gl.TRIANGLES, 0, disc.n); }
    }
    gl.enable(gl.DEPTH_TEST);
    attribs(bitProg.a, false);

    // Heroes: body marks the stencil, then the ink hull fills only outside it.
    gl.useProgram(prog.p);
    attribs(prog.a, true);
    camera(prog);
    gl.uniform3fv(prog.u.uShade, shade);
    gl.enable(gl.STENCIL_TEST);
    actors.forEach((a, i) => {
      const m = a.m;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      const at = prog.a;
      gl.vertexAttribPointer(at.aPos, 4, gl.SHORT, false, 28, 0);
      gl.vertexAttribPointer(at.aNor, 4, gl.BYTE, true, 28, 8);
      gl.vertexAttribPointer(at.aSoft, 4, gl.BYTE, true, 28, 12);
      gl.vertexAttribPointer(at.aCol, 4, gl.UNSIGNED_BYTE, true, 28, 16);
      gl.vertexAttribPointer(at.aJoint, 4, gl.UNSIGNED_BYTE, false, 28, 20);
      gl.vertexAttribPointer(at.aWeight, 4, gl.UNSIGNED_BYTE, true, 28, 24);
      gl.uniform4fv(prog.u.uBones, a.b);
      gl.uniform4f(prog.u.uPlace, a.x, a.y, a.z, a.scale * a.hero.size);
      gl.uniform4f(prog.u.uTurn, Math.cos(a.yaw), Math.sin(a.yaw), Math.cos(a.lean), Math.sin(a.lean));
      gl.uniform4fv(prog.u.uGlow, a.glow);
      gl.stencilFunc(gl.ALWAYS, i + 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.uniform1f(prog.u.uInk, 0);
      gl.drawElements(gl.TRIANGLES, m.tris * 3, gl.UNSIGNED_SHORT, 0);
      gl.stencilFunc(gl.NOTEQUAL, i + 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.uniform1f(prog.u.uInk, clamp(9 / H, 0.0105, 0.017) * a.scale);
      gl.drawElements(gl.TRIANGLES, m.tris * 3, gl.UNSIGNED_SHORT, 0);
    });
    gl.disable(gl.STENCIL_TEST);
    attribs(prog.a, false);

    // Debris, rockets, hook
    if (bits.length || shots.length || hook) {
      gl.useProgram(bitProg.p);
      attribs(bitProg.a, true);
      use(cube);
      for (const b of bits) {
        part(b.p, b.s * (1 - (b.t / b.life) ** 3), b.r, b.c);
        gl.drawArrays(gl.TRIANGLES, 0, cube.n);
      }
      for (const s of shots) {
        if (!s.live) continue;
        for (const [off, size, col] of [[0, [0.075, 0.075, 0.17], [0.96, 0.97, 1]], [0.2, [0.05, 0.05, 0.06], [1, 0.42, 0.12]], [-0.17, [0.13, 0.022, 0.05], [0.12, 0.45, 0.85]], [-0.17, [0.022, 0.13, 0.05], [0.12, 0.45, 0.85]]]) {
          const l = Math.hypot(...s.v) || 1;
          part(s.p.map((v, i) => v + (s.v[i] / l) * off), size, s.t * 7, col, 1, s.v);
          gl.drawArrays(gl.TRIANGLES, 0, cube.n);
        }
      }
      if (hook?.p) {
        const d = hook.p.map((v, i) => v - hook.hand[i]);
        const len = Math.hypot(...d);
        const n = Math.min(60, Math.floor(len / 0.13));
        for (let i = 0; i < n; i++) {
          part(hook.hand.map((v, j) => v + (d[j] * i) / Math.max(1, n)), [0.06, 0.024, 0.07], i & 1 ? 1.57 : 0, i & 1 ? [0.36, 0.43, 0.55] : [0.6, 0.67, 0.78], 1, d);
          gl.drawArrays(gl.TRIANGLES, 0, cube.n);
        }
        if (len > 0.1) {
          for (const [ox, oz, size, r] of [[0, 0.05, [0.07, 0.07, 0.14], 0], [0.12, 0.2, [0.12, 0.05, 0.05], 0], [0.22, 0.1, [0.045, 0.05, 0.12], 0], [-0.12, 0.2, [0.12, 0.05, 0.05], 0], [-0.22, 0.1, [0.045, 0.05, 0.12], 0]]) {
            const l = len;
            const z = d.map((v) => v / l);
            const q = Math.hypot(z[0], z[2]) || 1;
            const x = [z[2] / q, 0, -z[0] / q];
            const up = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]];
            part(hook.p.map((v, j) => v + up[j] * ox + z[j] * oz), [size[1], size[0], size[2]], r, [0.88, 0.92, 0.98], 1, d);
            gl.drawArrays(gl.TRIANGLES, 0, cube.n);
          }
        }
      }
      attribs(bitProg.a, false);
    }
  }

  let scrollShare = 0;
  let late = 0;
  let seen = 0;
  function tick(now) {
    raf = window.requestAnimationFrame(tick);
    const gap = now - last;
    last = now;
    const dt = clamp(gap / 1000, 0, 0.05);
    // A screen that keeps missing frames gets fewer pixels, once.
    if (seen++ > 20 && slow < 2 && gap < 200) {
      late = gap > 26 ? late + 1 : Math.max(0, late - 0.5);
      if (late > 24) { slow = 2; layout(); }
    }
    scrollShare = clamp(window.scrollY / H, 0, 1);
    freeze = Math.max(0, freeze - dt);
    step(freeze ? dt * 0.08 : dt);
    draw();
  }

  /* ---------- choosing ---------- */
  function setName(text, dir) {
    nameEl.setAttribute('aria-label', text);
    const letters = [...text].map((ch) => {
      const clip = document.createElement('span');
      clip.className = 'home-letter';
      clip.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.textContent = ch;
      clip.appendChild(inner);
      return clip;
    });
    nameEl.replaceChildren(...letters);
    if (lite()) return;
    letters.forEach((l, i) => l.firstChild.animate(
      [{ transform: `translateY(${dir > 0 ? 105 : -105}%) skewX(-14deg)` }, { transform: 'none' }],
      { duration: 700, delay: 90 + i * 38, easing: EASE, fill: 'backwards' }));
  }
  function choose(i, opts = {}) {
    i = (i + HEROES.length) % HEROES.length;
    if (i === current) return;
    const dir = opts.dir || (i > current ? 1 : -1);
    const first = current < 0;
    current = i;
    const mine = ++token;
    const h = HEROES[i];
    endSplit();
    shots = [];
    slots.forEach((s, k) => s.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
    lineEl.textContent = h.line;
    $('home-move-label').textContent = h.move;
    moreLink.href = DAY + h.more;
    $('home-more-label').textContent = h.id === 'croc' ? 'See who can duel' : `How ${h.name} plays`;
    say.textContent = '';
    setName(h.name, dir);
    layout();
    if (!gl) still();

    const [under, over] = sheets;
    over.style.setProperty('--c', h.color);
    home.style.setProperty('--hero', h.color);
    if (first || lite() || !over.animate) under.style.setProperty('--c', h.color);
    else {
      over.getAnimations().forEach((a) => a.cancel());
      over.hidden = false;
      const off = dir > 0
        ? ['polygon(118% 0, 118% 0, 100% 100%, 100% 100%)', 'polygon(-18% 0, 118% 0, 100% 100%, -36% 100%)']
        : ['polygon(0 0, 0 0, -18% 100%, -18% 100%)', 'polygon(0 0, 136% 0, 118% 100%, -18% 100%)'];
      const wipe = over.animate([{ clipPath: off[0] }, { clipPath: off[1] }], { duration: 620, easing: 'cubic-bezier(0.7, 0, 0.2, 1)', fill: 'both' });
      wipe.finished.then(() => {
        if (mine !== token) return;
        under.style.setProperty('--c', h.color);
        over.hidden = true;
        wipe.cancel();
      }, () => {});
    }
    if (!first && !lite()) {
      for (const n of [lineEl, moreLink]) n.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 170, easing: EASE, fill: 'backwards' });
    }
    if (!gl) return;
    for (const a of actors) if (!a.leaving) { a.leaving = true; a.vx = 2; }
    load(h.id).then((m) => {
      if (!gl || mine !== token) return;
      const a = new Actor(m, h);
      a.play('enter', first ? 0 : 0.12, 1.35);
      a.landing = 0.62;
      a.step(0);
      actors.push(a);
      delete home.dataset.still;
      home.dataset.live = 'true';
      wake();
    }).catch(() => { if (mine === token) still(); });
  }

  /* ---------- moves ---------- */
  // No WebGL, a lost context, or effects off: a still picture stands in.
  function still() {
    delete home.dataset.live;
    home.dataset.still = 'true';
    poster.src = `./home-${HEROES[current].id}.webp`;
  }
  const lead = () => actors.find((a) => !a.leaving && !a.fake);
  function act() {
    const h = HEROES[current];
    const a = lead();
    if (!a) return;
    if (h.id === 'fox') { startSplit(a); return; }
    if (h.id === 'bunny') {
      if (a.clip === 'move') return;
      a.play('move', 0.1, 1.15, 0.1);
      a.hopEnd = 1.64;
      burst([a.x, 0.05, 0.2], ['#ffffff'], 8, 1.4, 0.05);
    } else if (h.id === 'tiger') {
      if (shots.length) return;
      for (let i = 0; i < 6; i++) shots.push({ t: -i * 0.13, side: i & 1 ? 1 : -1, p: [0, 0, 0], v: [(i & 1 ? 1 : -1) * rand(1.5, 3), rand(3.5, 5.5), 1], smoke: 0 });
    } else if (!hook) {
      a.play('move', 0, 1.1, 0.12);
      hook = { t: 0, wind: 0.62, actor: a };
    }
  }
  function startSplit(a) {
    if (split) return;
    const b = new Actor(a.m, a.hero);
    b.raw = Float32Array.from(a.raw);
    b.posed = true;
    b.x = a.x;
    b.yaw = a.yaw;
    b.fake = true;
    // Half the time the real fox is the one that moves right.
    const side = Math.random() < 0.5 ? -1 : 1;
    // Wide screens have room on the left of the hero only.
    const gap = view.phone ? 0.72 : 0.92;
    const mid = view.phone ? 0 : -0.55;
    a.tx = mid + side * gap;
    b.tx = mid - side * gap;
    for (const f of [a, b]) { f.play('move', 0, 0.9, 0.08); f.glow = [1, 1, 1, 0.95]; }
    b.t = a.t;
    if (view.phone) { a.scale = 0.86; b.scale = 0.86; }
    burst([a.x, 1.1, 0.3], ['#ffffff', '#45aeea', '#ff6b1f'], 22, 3, 0.06);
    actors.push(b);
    split = { a, b };
    pick.hidden = false;
    moveBtn.hidden = true;
    moreLink.hidden = true;
    say.textContent = 'Which fox is real? Shoot one.';
  }
  function shoot(which) {
    if (!split) return;
    const { a, b } = split;
    const left = a.tx < b.tx ? a : b;
    const hit = which === 'left' ? left : left === a ? b : a;
    split = null;
    pick.hidden = true;
    moveBtn.hidden = false;
    moreLink.hidden = false;
    if (document.activeElement === document.body && pick.dataset.keys) moveBtn.focus({ preventScroll: true });
    hit.glow = [1, 1, 1, 1];
    burst([hit.x, 1.15, 0.4], ['#ffffff', '#ff6b1f', '#ffb02e'], 34, 4, 0.08);
    shake = 0.02;
    freeze = 0.07;
    knock([hit.x, 1.15, 0.4], 1);
    b.shrink = true;
    a.tx = 0;
    a.scale = 1;
    if (hit === b) {
      say.textContent = 'That was the fake. Now Fox can see where you are.';
      a.play('move', 0, 1, 0.1);
    } else {
      say.textContent = 'You got the real one!';
      a.spin = 0;
    }
  }
  function endSplit() {
    if (split) { split.b.shrink = true; split.a.tx = 0; split.a.scale = 1; }
    split = null;
    pick.hidden = true;
    moveBtn.hidden = false;
    moreLink.hidden = false;
  }

  /* ---------- running only while it can be seen ---------- */
  function covered() { return window.scrollY >= home.offsetHeight - 2; }
  function wake() {
    const on = gl && !home.hidden && !document.hidden && !covered() && !lite();
    home.classList.toggle('is-covered', !home.hidden && covered());
    if (on && !raf) { last = performance.now(); seen = 0; raf = window.requestAnimationFrame(tick); }
    else if (!on && raf) { window.cancelAnimationFrame(raf); raf = 0; }
  }
  function open() {
    if (home.hidden) { wake(); return; }
    if (gl === null && !lite()) startGl();
    layout();
    if (current < 0) {
      choose(1);
      if (!lite()) {
        [...home.querySelectorAll('[data-in]')].forEach((n, i) => n.animate(
          [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }],
          { duration: 700, delay: 260 + i * 70, easing: EASE, fill: 'backwards' }));
        // The other three arrive once the first one is on stage.
        if (gl) window.setTimeout(() => HEROES.forEach((h) => load(h.id).catch(() => {})), 1600);
      }
    }
    wake();
  }

  /* ---------- input ---------- */
  slots.forEach((s, i) => s.addEventListener('click', () => choose(i)));
  moveBtn.addEventListener('click', act);
  pick.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b) shoot(b.dataset.side);
  });
  home.addEventListener('pointermove', (ev) => {
    if (!W) return;
    const r = home.getBoundingClientRect();
    aim.px = ((ev.clientX - r.left) / W) * 2 - 1;
    aim.py = 1 - ((ev.clientY - r.top) / H) * 2;
    aim.seen = true;
    if (ev.pointerType === 'mouse' || drag) {
      aim.tx = clamp(aim.px - (view ? view.cx : 0), -1, 1);
      aim.ty = clamp(aim.py - 0.2, -1, 1);
    }
    if (drag && ev.pointerId === drag.id) {
      const dx = ev.clientX - drag.x;
      if (!drag.on && Math.abs(ev.clientX - drag.from) > 7) { drag.on = true; home.classList.add('is-turning'); }
      if (drag.on) { spin += dx * 0.011; spinV = mix(spinV, (dx * 11) / Math.max(4, ev.timeStamp - drag.at), 0.4); }
      drag.x = ev.clientX;
      drag.at = ev.timeStamp;
    }
  }, { passive: true });
  home.addEventListener('pointerleave', () => { aim.tx = 0; aim.ty = 0; });
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button || !view) return;
    drag = { id: ev.pointerId, x: ev.clientX, from: ev.clientX, at: ev.timeStamp, on: false };
    spinV = 0;
    if (ev.pointerType === 'mouse') canvas.setPointerCapture(ev.pointerId);
  });
  const drop = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const tap = !drag.on && ev.type === 'pointerup';
    drag = null;
    home.classList.remove('is-turning');
    if (!tap) return;
    const a = lead();
    if (!a) return;
    const x = ev.clientX - home.getBoundingClientRect().left;
    if (split) shoot(x < (screenX(split.a) + screenX(split.b)) / 2 ? 'left' : 'right');
    else if (shots.length === 0 && Math.abs(x - screenX(a)) < H * 0.3) act();
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  document.addEventListener('keydown', (ev) => {
    if (home.hidden || window.scrollY > H * 0.5 || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.repeat) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName || '')) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      const d = ev.key === 'ArrowRight' ? 1 : -1;
      if (split) shoot(d > 0 ? 'right' : 'left');
      else choose(current + d, { dir: d });
    } else if (ev.key.toLowerCase() === 'e') act();
  });

  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    if (current >= 0) still();
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    gl = undefined; // stay on the still picture for the rest of the visit
  });
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', () => { if (!home.hidden) layout(); });
  document.addEventListener('visibilitychange', wake);
  new MutationObserver(open).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  open();
})();
