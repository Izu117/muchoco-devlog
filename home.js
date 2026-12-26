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

  // Every line here is already published in the Day 06 entry; the links go to the entry that explains each kit.
  const HEROES = [
    { id: 'bunny', name: 'Bunny', line: 'Kick someone into a pit, kick off a wall, or land on their head and bounce.', move: 'Jump', more: 'vs82-tho', color: '#ff7a3d', bits: ['#ffffff', '#1f86e0', '#ffd0b5'], yaw: -0.3, size: 1 },
    { id: 'fox', name: 'Fox', line: 'Splits in two. The copy runs, jumps, and shoots when you do.', move: 'Split in two', more: 'vs10-cao', color: '#45aeea', bits: ['#ff6b1f', '#ffffff', '#ffb02e'], yaw: -0.5, size: 1.12 },
    { id: 'tiger', name: 'Tiger', line: 'Six rockets in a row, and they follow your crosshair.', move: 'Fire six rockets', more: 'vs10-ho', color: '#25bfae', bits: ['#ffd23e', '#ff7a1a', '#ffffff'], yaw: -0.5, size: 1 },
    { id: 'croc', name: 'Croc', line: 'Winds up for a moment before throwing the hook, so you can dodge it.', move: 'Throw the hook', more: 'vs9-ca-sau', color: '#ffc42e', bits: ['#37a052', '#ffffff', '#c3d968'], yaw: -0.38, size: 0.94 },
  ];
  const DAY = '#2026-12-25/';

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
    uniform vec4 uBones[66]; uniform vec4 uPlace; uniform vec4 uTurn; uniform mat4 uView; uniform vec4 uProj; uniform vec2 uShift; uniform float uInk;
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
      vec4 e = uView * vec4(p, 1.0);
      float w = -e.z;
      vec4 c = vec4(e.xy * uProj.xy + uShift * w, w * uProj.z + uProj.w, w);
      if (uInk > 0.0) {
        vec2 n = (uView * vec4(turn(skin(vec4(aSoft.xyz, 0.0))), 0.0)).xy;
        n = n / max(length(n), 0.001);
        c.xy += n * vec2(uProj.x / uProj.y, 1.0) * uInk * w;
        c.z += 0.002 * w;
      }
      gl_Position = c;
    }`;
  const HERO_FS = `
    precision mediump float;
    varying vec3 vCol; varying vec3 vNor; uniform highp float uInk; uniform vec4 uGlow; uniform vec3 uShade;
    void main() {
      if (uInk > 0.0) { gl_FragColor = vec4(0.04, 0.09, 0.18, 1.0); return; }
      vec3 n = normalize(vNor);
      float key = dot(n, normalize(vec3(-0.62, 0.62, 0.48)));
      vec3 light = mix(uShade, vec3(1.0, 0.995, 0.98), smoothstep(-0.12, 0.42, key)) + vec3(0.1, 0.085, 0.05) * smoothstep(0.55, 1.0, key);
      float rim = smoothstep(0.6, 0.95, dot(n, normalize(vec3(0.85, 0.35, -0.45))));
      vec3 c = vCol * light + rim * vec3(0.26, 0.24, 0.2);
      gl_FragColor = vec4(mix(c, uGlow.rgb, uGlow.a), 1.0);
    }`;
  const BIT_VS = `
    attribute vec3 aPos; attribute vec3 aNor; uniform mat4 uModel; uniform mat4 uView; uniform vec4 uProj; uniform vec2 uShift; varying float vLight;
    void main() {
      vec3 p = (uModel * vec4(aPos, 1.0)).xyz;
      vLight = 0.8 + 0.25 * dot(normalize((uModel * vec4(aNor, 0.0)).xyz), normalize(vec3(-0.62, 0.62, 0.48)));
      vec4 e = uView * vec4(p, 1.0);
      gl_Position = vec4(e.xy * uProj.xy - uShift * e.z, uProj.w - e.z * uProj.z, -e.z);
    }`;
  const BIT_FS = `
    precision mediump float; varying float vLight; uniform vec4 uColor; uniform float uFlat;
    void main() { gl_FragColor = vec4(uColor.rgb * mix(vLight, 1.0, uFlat) * uColor.a, uColor.a); }`;

  // The harbour: pieces rise out of the sea, the sun casts real shadows, distance fades into the sky colour.
  const SET_MOVE = `
    attribute vec4 aPos; attribute vec4 aNor; uniform float uRise; uniform float uTime; uniform vec4 uBlast;
    vec3 place() {
      vec3 p = aPos.xyz / 200.0;
      float t = clamp((uRise - aPos.w / 255.0) / 0.42, 0.0, 1.0) - 1.0;
      float up = 1.0 + 2.2 * t * t * t + 1.2 * t * t;
      if (aPos.w < 0.5) up = 1.0 + t * t * t; // the quay itself must not swing up through the fighter
      float kind = floor(aNor.w * 127.0 + 0.5);
      if (kind < 1.5) {
        p.y += (up - 1.0) * (p.y > -0.9 || p.z < -4.0 ? 9.0 : 3.0);
        // Anything loose on the quay hops when something lands or blows up near it.
        if (kind < 0.5 && p.y > 0.03 && p.z > -4.0) p.y += uBlast.w * exp(-dot(p.xz - uBlast.xz, p.xz - uBlast.xz) * 0.16) * min(1.0, p.y * 2.0 + 0.4);
        if (kind > 0.5) p.y += sin(uTime * 1.5 + floor(p.x / 9.0) * 2.1 + p.x * 0.09) * 0.11;
      } else if (kind < 2.5) p.x += mod(uTime * 0.35 + 200.0, 400.0) - 200.0;
      else { p.y += (up - 1.0) * 9.0; p.x += sin(uTime * 0.9 + floor(p.x / 12.0)) * 0.045 * (15.0 - p.y); }
      return p;
    }`;
  const SHADOW_FN = `
    uniform sampler2D uMap; uniform float uMapOn; uniform float uTexel; varying vec3 vSun;
    float tap(vec2 q, float d) { vec4 s = texture2D(uMap, q); return step(d, dot(s, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 0.0))); }
    float corner(vec2 q, float d) {
      vec2 f = fract(q / uTexel - 0.5), b = (floor(q / uTexel - 0.5) + 0.5) * uTexel;
      return mix(mix(tap(b, d), tap(b + vec2(uTexel, 0.0), d), f.x), mix(tap(b + vec2(0.0, uTexel), d), tap(b + uTexel, d), f.x), f.y);
    }
    float sunlit(float bias) {
      if (uMapOn < 0.5 || abs(vSun.x - 0.5) > 0.49 || abs(vSun.y - 0.5) > 0.49 || vSun.z > 0.99) return 1.0;
      float d = vSun.z - bias;
      if (uMapOn < 1.5) return corner(vSun.xy, d);
      vec2 e = vec2(uTexel * 1.6, uTexel * 0.55);
      return 0.25 * (corner(vSun.xy + e.xy, d) + corner(vSun.xy - e.xy, d) + corner(vSun.xy + vec2(-e.y, e.x), d) + corner(vSun.xy + vec2(e.y, -e.x), d));
    }`;
  const SET_VS = `${SET_MOVE}
    attribute vec4 aSoft; attribute vec4 aCol; uniform mat4 uView; uniform vec4 uProj; uniform vec2 uShift; uniform mat4 uSunView; uniform float uInk;
    varying vec4 vCol; varying vec3 vNor; varying vec3 vSun; varying float vFar; varying float vWhite;
    void main() {
      vec3 p = place();
      vec4 e = uView * vec4(p, 1.0);
      float w = -e.z;
      vec4 c = vec4(e.xy * uProj.xy + uShift * w, w * uProj.z + uProj.w, w);
      if (uInk > 0.0) {
        if (aSoft.w < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec2 n = (uView * vec4(aSoft.xyz, 0.0)).xy;
        c.xy += n / max(length(n), 0.25) * vec2(uProj.x / uProj.y, 1.0) * uInk * min(w, 9.0 + w * 0.1);
      }
      vCol = aCol; vNor = aNor.xyz; vFar = w; vWhite = floor(aNor.w * 127.0 + 0.5) == 2.0 ? 1.0 : 0.0;
      vSun = (uSunView * vec4(p + aNor.xyz * 0.03, 1.0)).xyz;
      gl_Position = c;
    }`;
  const SET_FS = `
    precision highp float;
    varying vec4 vCol; varying vec3 vNor; varying float vFar; varying float vWhite; uniform float uInk; uniform vec3 uFog; uniform vec3 uDusk;
    ${SHADOW_FN}
    void main() {
      float fog = smoothstep(16.0, 125.0, vFar);
      fog = 1.0 - (1.0 - fog) * (1.0 - fog);
      if (uInk > 0.0) { gl_FragColor = vec4(mix(vec3(0.04, 0.09, 0.18), uFog, fog), 1.0); return; }
      if (vWhite > 0.5) { gl_FragColor = vec4(mix(uFog, vec3(1.0), 0.42 + 0.4 * smoothstep(-0.3, 0.6, vNor.y - vNor.x * 0.5)), 1.0); return; }
      vec3 n = normalize(vNor);
      float key = dot(n, normalize(vec3(-0.62, 0.62, 0.48)));
      float lit = smoothstep(0.02, 0.3, key) * sunlit(0.0035);
      vec3 cool = mix(vec3(0.40, 0.42, 0.74), uDusk, 0.3) * (0.92 + 0.22 * n.y);
      vec3 warm = vec3(1.09, 1.02, 0.9) * (0.84 + 0.2 * key);
      float ao = vCol.a * vCol.a;
      vec3 c = vCol.rgb * mix(cool, warm, lit) * mix(mix(vec3(0.45, 0.42, 0.72), vec3(1.0), 0.25), vec3(1.0), ao);
      gl_FragColor = vec4(mix(c, uFog, fog), 1.0);
    }`;
  // Sea: flat bands of colour, cut-paper ripples, foam that breathes along the quay.
  const SEA_VS = `
    attribute vec3 aPos; uniform mat4 uView; uniform vec4 uProj; uniform vec2 uShift; uniform mat4 uSunView; uniform vec4 uSea;
    varying vec2 vAt; varying float vFar; varying vec3 vSun;
    void main() {
      vec3 p = vec3(aPos.x * 260.0 + uSea.x, uSea.y, -aPos.z * 210.0 + uSea.z);
      vec4 e = uView * vec4(p, 1.0);
      vAt = p.xz; vFar = -e.z; vSun = (uSunView * vec4(p, 1.0)).xyz;
      gl_Position = vec4(e.xy * uProj.xy - uShift * e.z, uProj.w - e.z * uProj.z, -e.z);
    }`;
  const SEA_FS = `
    precision highp float;
    varying vec2 vAt; varying float vFar; uniform float uTime; uniform vec3 uFog; uniform vec3 uDeep; uniform vec4 uSea;
    ${SHADOW_FN}
    float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.117)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    void main() {
      float out_ = uSea.z - vAt.y;
      float fog = smoothstep(14.0, 118.0, vFar);
      fog = 1.0 - (1.0 - fog) * (1.0 - fog);
      vec3 c = mix(uDeep, mix(uDeep, vec3(0.45, 0.95, 0.9), 0.5), 1.0 - smoothstep(0.0, 5.0, out_));
      vec2 q = vec2(vAt.x + sin(uTime * 0.35 + vAt.y * 0.7) * 0.35, vAt.y + uTime * 0.12);
      vec2 cell = vec2(q.x / 3.4, q.y / 1.15);
      cell.x += floor(cell.y) * 0.43;
      vec2 id = floor(cell), g = fract(cell) - 0.5;
      float r = hash(id);
      float len = 0.42 * smoothstep(0.35, 0.8, r) * (0.65 + 0.35 * sin(uTime * 0.9 + r * 20.0));
      float line = smoothstep(0.075, 0.045, abs(g.y + 0.09 * cos(g.x * 9.0))) * smoothstep(0.0, 0.03, len - abs(g.x));
      c = mix(c, vec3(1.0), line * 0.62 * (1.0 - smoothstep(25.0, 60.0, vFar)));
      float wave = sin(vAt.x * 1.7 + uTime * 0.8) * 0.07 + sin(vAt.x * 0.6 - uTime * 0.5) * 0.12;
      float f1 = out_ - 0.5 - wave - 0.16 * sin(uTime * 0.9);
      float f2 = out_ - 1.25 - wave * 1.6 - 0.22 * sin(uTime * 0.9 - 0.9);
      c = mix(c, vec3(1.0), max(step(f1, 0.0), step(abs(f2), 0.055 + wave * 0.12)) * 0.9);
      c *= mix(vec3(0.62, 0.66, 0.86), vec3(1.0), sunlit(0.002));
      gl_FragColor = vec4(mix(c, uFog, fog), 1.0);
    }`;
  const SKY_VS = `attribute vec3 aPos; varying vec2 vAt; void main() { vAt = vec2(aPos.x, aPos.z * 2.0 - 1.0); gl_Position = vec4(vAt, 0.999, 1.0); }`;
  // From the fighter's colour down to the haze at the horizon, with printed dots up high.
  const SKY_FS = `
    precision highp float; varying vec2 vAt; uniform vec3 uFog; uniform vec3 uTop; uniform vec3 uSky;
    void main() {
      float h = clamp((vAt.y - uSky.x) / max(0.2, 1.0 - uSky.x), 0.0, 1.0);
      vec3 c = mix(uFog, uTop, smoothstep(0.0, 0.9, h));
      vec2 g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / uSky.y;
      float d = length(fract(g) - 0.5);
      float size = 0.42 * smoothstep(0.35, 1.25, h + vAt.x * 0.18);
      c = mix(c, c * 0.9 + uTop * uTop * 0.06, (1.0 - smoothstep(size - 0.06, size + 0.06, d)) * step(0.02, size));
      gl_FragColor = vec4(c, 1.0);
    }`;
  const DEPTH_FS = `
    precision highp float; varying float vDepth;
    void main() { vec4 e = fract(vDepth * vec4(1.0, 255.0, 65025.0, 1.0)); e.xy -= e.yz / 255.0; gl_FragColor = vec4(e.xyz, 1.0); }`;
  const SET_DEPTH_VS = `${SET_MOVE}
    uniform mat4 uSunView; varying float vDepth;
    void main() { vec3 q = (uSunView * vec4(place(), 1.0)).xyz; vDepth = clamp(q.z, 0.0, 0.999); gl_Position = vec4(q * 2.0 - 1.0, 1.0); }`;
  const HERO_DEPTH_VS = HERO_VS
    .replace('varying vec3 vCol;', 'uniform mat4 uSunView; varying float vDepth; varying vec3 vCol;')
    .replace(/vec4 e = uView[\s\S]*gl_Position = c;/, 'vec3 q = (uSunView * vec4(p, 1.0)).xyz; vDepth = clamp(q.z, 0.0, 0.999); gl_Position = vec4(q * 2.0 - 1.0, 1.0);');

  function start(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    return p;
  }
  // Asking for the result waits for the compiler, so big programs are started early and read later.
  function build(vs, fs, p = start(vs, fs)) {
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

  /* ---------- loading bar ---------- */
  // Follows the bytes that really arrived. It stands where the fighter will land and never covers the links.
  const loader = {
    el: $('home-load'), on: false, seen: 0, parts: { set: 0, build: 0 },
    set(part, v) { this.parts[part] = Math.max(this.parts[part] || 0, Math.min(1, v)); },
    open() {
      if (!this.el || lite()) return Promise.resolve();
      this.on = true;
      this.el.hidden = false;
      return new Promise((done) => {
        this.done = done;
        let last = 0;
        const tick = (now) => {
          if (!this.on) return;
          const goal = (this.parts[HEROES[current].id] || 0) * 0.4 + this.parts.set * 0.45 + this.parts.build * 0.15;
          // Bytes come in lumps; the bar catches up smoothly, a full run takes at least 0.6 s.
          // Switching fighters mid-load never makes it run backwards.
          this.seen = Math.max(this.seen, Math.min(goal, this.seen + (last ? Math.min(0.05, (now - last) / 1000) : 0) * 1.7));
          last = now;
          this.draw();
          if (this.seen > 0.999) this.close(); else window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      });
    },
    draw() {
      const n = Math.round(this.seen * 100);
      if (n === this.last) return;
      this.last = n;
      this.el.setAttribute('aria-valuenow', n);
      this.el.children[1].textContent = `${n}%`;
      [...this.el.children[2].children].forEach((s, i) => { s.style.scale = `${clamp(this.seen * 5 - i, 0, 1)} 1`; });
    },
    close() {
      if (!this.on) return;
      this.on = false;
      this.done();
      const gone = () => { this.el.hidden = true; };
      if (!this.el.animate) { gone(); return; }
      this.el.animate([{ opacity: 1, scale: 1 }, { opacity: 1, scale: 1.08, offset: 0.35 }, { opacity: 0, scale: 0.7 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.then(gone, gone);
    },
  };
  // A compressed reply reports a length that does not match what we read, so the known size steps in.
  async function pull(r, part, size) {
    if (!r.body || !loader.on) return r.arrayBuffer();
    const total = (!r.headers.get('content-encoding') && +r.headers.get('content-length')) || size;
    const reader = r.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      loader.set(part, (got / total) * 0.99);
    }
    loader.set(part, 1);
    return new Blob(chunks).arrayBuffer();
  }

  /* ---------- models ---------- */
  const models = {};
  function load(id) {
    if (!models[id]) {
      models[id] = fetch(`./home-${id}.bin?v=11`).then((r) => {
        if (!r.ok) throw new Error('model');
        return pull(r, id, 330700);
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

  /* ---------- the harbour ---------- */
  const world = { on: false, rise: 0, t: 0 };
  let opening = null;
  async function loadWorld() {
    if (world.asked || !gl || lite() || !('DecompressionStream' in window) || /[?&]world=0/.test(window.location.search)) return;
    world.asked = true;
    try {
      const src = { prog: [SET_VS, SET_FS], depth: [SET_DEPTH_VS, DEPTH_FS], hero: [HERO_DEPTH_VS, DEPTH_FS], sea: [SEA_VS, SEA_FS], sky: [SKY_VS, SKY_FS] };
      const made = Object.entries(src).map(([k, v]) => [k, v, start(...v)]);
      const par = gl.getExtension('KHR_parallel_shader_compile');
      const breath = (ms) => new Promise((done) => { window.setTimeout(done, ms); });
      const r = await fetch('./home-world.bin?v=7');
      if (!r.ok) return;
      const packed = new Blob([await pull(r, 'set', 397017)]);
      const buf = await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const set = {};
      for (const [k, v, p] of made) {
        // Reading a program before it is ready would freeze the page.
        while (gl && par && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) await breath(8);
        if (!gl) return;
        set[k] = build(...v, p);
        loader.set('build', Object.keys(set).length / made.length);
        await breath(0);
      }
      if (!gl) return;
      const size = new DataView(buf).getUint32(4, true);
      const m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, size)));
      const at = 8 + size;
      set.vb = buffer(gl.ARRAY_BUFFER, new Uint8Array(buf, at, m.verts * 20));
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      set.ib = buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, at + m.verts * 20, m.tris * 3));
      set.quad = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 0, 1, 0, 1, -1, 0, 1]));
      set.map = shadowMap(view.phone ? 1024 : 2048);
      Object.assign(world, m, set, { on: true, sea_: m.sea, sea: set.sea });
      // Everyone moves to their spot on the quay; the camera is already there.
      cam.x = cam.lag = cam.to = m.spots[HEROES[current].id];
      cam.v = 0;
      for (const a of actors) { a.x += cam.x; a.tx += cam.x; }
      for (const b of bits) b.p[0] += cam.x;
      for (const s of shots) s.p[0] += cam.x;
      home.dataset.world = 'true';
    } catch (e) { /* the plain stage stays */ }
  }
  function shadowMap(size) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok ? { tex, fb, size } : null;
  }
  const base = () => (world.on && current >= 0 ? world.spots[HEROES[current].id] : 0);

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
    const cap = [2, 1.25, 1][slow];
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
  // One camera for everything: it looks at the fighter's chest, sways with the pointer, flies between spots and lifts off on scroll.
  const cam = { x: 0, lag: 0, to: 0, v: 0, up: 0, side: 0, intro: 1, eye: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1], oy: 0, cx: 0, m: new Float32Array(16), sun: new Float32Array(16) };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  function aimCamera() {
    const s = smooth(scrollShare);
    const live = world.on ? 1 : 0;
    const open = cam.intro * cam.intro;
    const t = world.t;
    const tilt = (0.13 + s * 0.42 + cam.up * 0.17 + open * 0.2) * live;
    const d = view.dist * (1 - s * 0.16 * (1 - live) + live * (s * 0.7 + cam.up * 1.05 + open * 0.75));
    const turn = (aim.x * 0.085 + cam.side * -0.13 + open * -0.35 + Math.sin(t * 0.31) * 0.011) * live;
    const at = [cam.x, view.cam, 0];
    const lift = tilt - aim.y * 0.03 * live + Math.sin(t * 0.43) * 0.005 * live;
    cam.b = [Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift)];
    cam.r = unit(cross([0, 1, 0], cam.b));
    cam.u = cross(cam.b, cam.r);
    cam.eye = at.map((v, i) => v + cam.b[i] * d);
    // Keep the feet where the layout wants them, whatever the tilt.
    const feet = [cam.x, 0, 0].map((v, i) => v - cam.eye[i]);
    cam.oy = view.feetY + (dot(cam.u, feet) * FOV) / dot(cam.b, feet);
    cam.cx = view.cx;
    const { r, u, b, eye } = cam;
    cam.m.set([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -dot(r, eye), -dot(u, eye), -dot(b, eye), 1]);
  }
  function project(p) {
    const q = p.map((v, i) => v - cam.eye[i]);
    const w = -dot(cam.b, q);
    return [(dot(cam.r, q) * FOV) / view.aspect / w + cam.cx, (dot(cam.u, q) * FOV) / w + cam.oy];
  }
  function camera(p) {
    const near = 2;
    const far = 260;
    gl.uniformMatrix4fv(p.u.uView, false, cam.m);
    gl.uniform2f(p.u.uShift, cam.cx + (shake ? rand(-shake, shake) : 0), cam.oy + (shake ? rand(-shake, shake) : 0));
    gl.uniform4f(p.u.uProj, FOV / view.aspect, FOV, (far + near) / (far - near), (-2 * far * near) / (far - near));
  }
  // Pointer position on the plane where rockets and the hook fly.
  function target() {
    const nx = aim.seen ? aim.px : view.phone ? -0.7 : -0.3;
    const ny = aim.seen ? aim.py : view.phone ? 0.5 : 0.3;
    const kx = ((nx - cam.cx) * view.aspect) / FOV;
    const ky = (ny - cam.oy) / FOV;
    const dir = [0, 1, 2].map((i) => cam.r[i] * kx + cam.u[i] * ky - cam.b[i]);
    const t = (1.1 - cam.eye[2]) / dir[2];
    return dir.map((v, i) => cam.eye[i] + v * t);
  }
  function screenX(actor) { return (project([actor.x, 1, 0])[0] + 1) * 0.5 * W; }

  // Hits land on the name too: letters near the blast are knocked away and drop back.
  function knock(p, power) {
    if (lite()) return;
    const at = project(p);
    const r = home.getBoundingClientRect();
    const px = r.left + ((at[0] + 1) / 2) * W;
    const py = r.top + ((1 - at[1]) / 2) * H;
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
  const hop = (x, power) => { if (world.on) world.hop = { x, z: -1.6, power, t: world.t }; };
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
    if (world.on) {
      world.t += dt;
      if (home.dataset.live) {
        world.rise = Math.min(1.45, world.rise + dt * 0.78);
        cam.intro *= Math.exp(-dt * 2.1);
      }
      // A spring chasing a target that itself eases off: soft start, soft stop, and a new choice only bends the path.
      const n = Math.max(1, Math.ceil(dt / 0.006));
      for (let i = 0; i < n; i++) {
        const h = dt / n;
        cam.lag += (cam.to - cam.lag) * (1 - Math.exp(-h * 8.5));
        cam.v += ((cam.lag - cam.x) * 30 - cam.v * 11) * h;
        cam.x += cam.v * h;
      }
      const k3 = 1 - Math.exp(-dt * 5.5);
      cam.up += (Math.min(1, Math.abs(cam.v) / 17) - cam.up) * k3;
      cam.side += (clamp(cam.v / 17, -1, 1) - cam.side) * k3;
      const k2 = 1 - Math.exp(-dt * 5);
      for (let i = 0; i < 3; i++) { sky.now[i] += (sky.goal[i] - sky.now[i]) * k2; sky.top[i] += (sky.topGoal[i] - sky.top[i]) * k2; }
    }
    for (const a of actors) {
      a.wait = Math.max(0, (a.wait || 0) - dt);
      if (a.wait) continue;
      a.step(dt);
      if (a.leaving && world.on) {
        // The camera leaves; the fighter stays on the quay until out of sight.
        if (Math.abs(cam.to - cam.x) < 0.4 && Math.abs(a.x - cam.x) > 2) a.dead = true;
      } else if (a.leaving) {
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
      a.look(clamp((a.leaving ? 0 : aim.x * 0.55) - a.hero.yaw * a.mirror * 0.35, -0.8, 0.8), clamp(-aim.y * 0.4, -0.35, 0.35));
      if (a.landing && a.clip === 'enter' && a.t > a.landing) {
        a.landing = 0;
        burst([a.x, 0.05, 0.2], ['#ffffff', a.hero.color, '#0a1b33'], 16, 2.2, 0.055);
        shake = 0.012;
        hop(a.x, 0.16);
      }
      if (a.hopEnd && (a.clip !== 'move' || a.t > a.hopEnd)) {
        a.hopEnd = 0;
        burst([a.x, 0.05, 0.2], ['#ffffff', ...a.hero.bits], 26, 3, 0.06);
        shake = 0.02;
        hop(a.x, 0.34);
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
        hop(s.p[0], 0.22);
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
        if (f >= 1 && !hook.hit) { hook.hit = true; burst(hook.goal, ['#ffffff', '#c9d6e6', '#ffc42e'], 14, 2.6, 0.06); shake = 0.022; freeze = 0.07; knock(hook.goal, 1.5); hop(hook.goal[0], 0.26); }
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
  const sky = { now: [0.6, 0.8, 0.95], goal: [0.6, 0.8, 0.95], top: [0.3, 0.7, 0.9], topGoal: [0.3, 0.7, 0.9] };
  const pale = (hex) => rgb(hex).map((v, i) => mix(v, [1, 0.97, 0.9][i], 0.6));
  // Orthographic view from the sun, moved in whole texels so shadow edges do not crawl.
  function aimSun() {
    const b = unit([-0.62, 0.62, 0.48]);
    const r = unit(cross([0, 1, 0], b));
    const u = cross(b, r);
    const half = view.phone ? 7 : 10.5;
    const depth = 40;
    const at = [cam.x + 0.5, 0.6, -1.5];
    const step2 = (half * 2) / (world.map ? world.map.size : 1024);
    const ox = Math.round(dot(r, at) / step2) * step2;
    const oy = Math.round(dot(u, at) / step2) * step2;
    const s = 0.5 / half;
    const z = 1 / depth;
    cam.sun.set([r[0] * s, u[0] * s, -b[0] * z, 0, r[1] * s, u[1] * s, -b[1] * z, 0, r[2] * s, u[2] * s, -b[2] * z, 0, 0.5 - ox * s, 0.5 - oy * s, 0.5 + dot(b, at) * z, 1]);
  }
  function bindSet(p) {
    gl.bindBuffer(gl.ARRAY_BUFFER, world.vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, world.ib);
    gl.vertexAttribPointer(p.a.aPos, 4, gl.SHORT, false, 20, 0);
    gl.vertexAttribPointer(p.a.aNor, 4, gl.BYTE, true, 20, 8);
    if (p.a.aSoft !== undefined) gl.vertexAttribPointer(p.a.aSoft, 4, gl.BYTE, true, 20, 12);
    if (p.a.aCol !== undefined) gl.vertexAttribPointer(p.a.aCol, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    gl.uniform1f(p.u.uRise, world.rise);
    gl.uniform1f(p.u.uTime, world.t);
    const h = world.hop ? clamp((world.t - world.hop.t) / 0.42, 0, 1) : 1;
    gl.uniform4f(p.u.uBlast, world.hop ? world.hop.x : 0, 0, world.hop ? world.hop.z : 0, h < 1 ? Math.sin(Math.PI * h) * world.hop.power : 0);
  }
  function bindHero(p, a) {
    const m = a.m;
    const at = p.a;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    gl.vertexAttribPointer(at.aPos, 4, gl.SHORT, false, 28, 0);
    if (at.aNor !== undefined) gl.vertexAttribPointer(at.aNor, 4, gl.BYTE, true, 28, 8);
    if (at.aSoft !== undefined) gl.vertexAttribPointer(at.aSoft, 4, gl.BYTE, true, 28, 12);
    if (at.aCol !== undefined) gl.vertexAttribPointer(at.aCol, 4, gl.UNSIGNED_BYTE, true, 28, 16);
    gl.vertexAttribPointer(at.aJoint, 4, gl.UNSIGNED_BYTE, false, 28, 20);
    gl.vertexAttribPointer(at.aWeight, 4, gl.UNSIGNED_BYTE, true, 28, 24);
    gl.uniform4fv(p.u.uBones, a.b);
    gl.uniform4f(p.u.uPlace, a.x, a.y, a.z, a.scale * a.hero.size);
    gl.uniform4f(p.u.uTurn, Math.cos(a.yaw), Math.sin(a.yaw), Math.cos(a.lean), Math.sin(a.lean));
  }
  function drawShadows() {
    aimSun();
    if (!world.map) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, world.map.fb);
    gl.viewport(0, 0, world.map.size, world.map.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    let p = world.depth;
    gl.useProgram(p.p);
    attribs(p.a, true);
    gl.uniformMatrix4fv(p.u.uSunView, false, cam.sun);
    bindSet(p);
    gl.drawElements(gl.TRIANGLES, world.tris * 3, gl.UNSIGNED_SHORT, 0);
    attribs(p.a, false);
    p = world.hero;
    gl.useProgram(p.p);
    attribs(p.a, true);
    gl.uniformMatrix4fv(p.u.uSunView, false, cam.sun);
    for (const a of actors) {
      if (a.wait || !a.m) continue;
      bindHero(p, a);
      gl.drawElements(gl.TRIANGLES, a.m.tris * 3, gl.UNSIGNED_SHORT, 0);
    }
    attribs(p.a, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function drawWorld() {
    gl.activeTexture(gl.TEXTURE0);
    if (world.map) gl.bindTexture(gl.TEXTURE_2D, world.map.tex);
    const lightUp = (p) => {
      camera(p);
      gl.uniformMatrix4fv(p.u.uSunView, false, cam.sun);
      gl.uniform1i(p.u.uMap, 0);
      gl.uniform1f(p.u.uMapOn, world.map ? (view.phone || slow ? 1 : 2) : 0);
      gl.uniform1f(p.u.uTexel, world.map ? 1 / world.map.size : 1);
      gl.uniform3fv(p.u.uFog, sky.now);
    };
    let p = world.sky;
    gl.useProgram(p.p);
    attribs(p.a, true);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform3fv(p.u.uFog, sky.now);
    gl.uniform3fv(p.u.uTop, sky.top);
    gl.uniform3f(p.u.uSky, project([cam.eye[0] - cam.b[0] * 400, 4, cam.eye[2] - cam.b[2] * 400])[1], 9 * dpr, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.quad);
    gl.vertexAttribPointer(p.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    attribs(p.a, false);
    gl.enable(gl.DEPTH_TEST);
    p = world.prog;
    gl.useProgram(p.p);
    attribs(p.a, true);
    lightUp(p);
    bindSet(p);
    gl.uniform3fv(p.u.uDusk, sky.now);
    gl.enable(gl.CULL_FACE);
    gl.uniform1f(p.u.uInk, 0);
    gl.cullFace(gl.BACK);
    gl.drawElements(gl.TRIANGLES, world.tris * 3, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(p.u.uInk, clamp(5.5 / H, 0.006, 0.01));
    gl.cullFace(gl.FRONT);
    gl.drawElements(gl.TRIANGLES, world.tris * 3, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);
    attribs(p.a, false);
    p = world.sea;
    gl.useProgram(p.p);
    attribs(p.a, true);
    lightUp(p);
    gl.uniform1f(p.u.uTime, world.t);
    gl.uniform4f(p.u.uSea, cam.x, world.sea_ + Math.min(0, world.rise * 8 - 3), world.edge, 0);
    gl.uniform3fv(p.u.uDeep, [0.07, 0.62, 0.72].map((v, i) => mix(v, sky.now[i], 0.14)));
    gl.bindBuffer(gl.ARRAY_BUFFER, world.quad);
    gl.vertexAttribPointer(p.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    attribs(p.a, false);
  }
  function draw() {
    aimCamera();
    if (world.on) drawShadows();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.stencilMask(0xff);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (world.on) drawWorld();

    // Ground shadows, softer once the sun casts real ones
    gl.useProgram(bitProg.p);
    attribs(bitProg.a, true);
    camera(bitProg);
    use(disc);
    gl.disable(gl.DEPTH_TEST);
    for (const a of actors) {
      if (a.wait) continue;
      const up = clamp(a.raw[12 + 7] + a.y, 0, 2.5);
      const s = (0.85 - up * 0.22) * a.scale;
      if (s > 0.05) { part([a.x, 0.02, 0], [s * (world.map ? 0.6 : 1), 1, s * (world.map ? 0.5 : 0.8)], 0, [0.04, 0.1, 0.2], (world.map ? 0.16 : 0.3) - up * 0.08, null, 1); gl.drawArrays(gl.TRIANGLES, 0, disc.n); }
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
      if (a.wait) return;
      const m = a.m;
      bindHero(prog, a);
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
    if (bits.length || shots.length || hook || world.on) {
      gl.useProgram(bitProg.p);
      attribs(bitProg.a, true);
      use(cube);
      if (world.on && world.rise > 0.8) {
        // Gulls: a body and two beating wings.
        for (let i = 0; i < 5; i++) {
          const t = world.t * (0.16 + i * 0.012) + i * 1.9;
          const x = cam.x - 3 + Math.sin(t) * (7 + i * 1.6);
          const y = 4.6 + i * 0.55 + Math.sin(t * 2.3) * 0.4;
          const z = -13 - i * 3.4 + Math.cos(t) * 3;
          const beat = Math.sin(world.t * 7 + i * 2) * 0.55 * (0.5 + 0.5 * Math.sin(world.t * 0.8 + i));
          const c = [1, 1, 1];
          part([x, y, z], [0.09, 0.06, 0.2], 0, c, 1, [Math.cos(t), 0, -Math.sin(t) * 0.4]);
          gl.drawArrays(gl.TRIANGLES, 0, cube.n);
          for (const side of [-1, 1]) {
            const a = side * (0.25 + beat);
            part([x + side * Math.cos(a) * 0.27, y + Math.abs(Math.sin(a)) * Math.sign(a * side) * 0.27, z], [0.26, 0.018, 0.08], a, c);
            gl.drawArrays(gl.TRIANGLES, 0, cube.n);
          }
        }
      }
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
    if (seen++ > 40 && slow < 2 && gap < 200) {
      late = gap > 19 ? late + 1 : Math.max(0, late - 0.5);
      if (late > 24) { slow += 1; late = 0; if (slow > 1) world.map = null; layout(); }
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
    $('home-more-label').textContent = `How ${h.name} plays`;
    say.textContent = '';
    setName(h.name, dir);
    layout();
    if (!gl) still();

    const [under, over] = sheets;
    over.style.setProperty('--c', h.color);
    sky.goal = pale(h.color);
    sky.topGoal = rgb(h.color);
    if (first) { sky.now = [...sky.goal]; sky.top = [...sky.topGoal]; }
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
    if (world.on) {
      cam.to = base();
    }
    const back = world.on && actors.find((a) => a.hero === h && !a.fake && !a.shrink);
    if (back) { back.leaving = false; back.vx = 0; back.tx = base(); return; } // still standing there
    if (first) {
      const full = loader.open();
      // Whatever the harbour does, the bar can finish: without it the plain stage stays.
      const ready = loadWorld().then(() => { loader.set('set', 1); loader.set('build', 1); return full; });
      // On a slow line the fighter stops waiting; the harbour rises when it arrives.
      opening = Promise.race([ready, new Promise((done) => { window.setTimeout(done, 7000); })]);
    }
    if (loader.on) loader.el.children[0].src = `./home-face-${h.id}.webp`;
    Promise.all([load(h.id), opening]).then(([m]) => {
      if (!gl || mine !== token) return;
      loader.close();
      const a = new Actor(m, h);
      a.play('enter', first ? 0 : 0.12, 1.35);
      a.landing = 0.62;
      a.x = a.tx = base();
      // Drop in as the camera arrives.
      if (world.on) { a.wait = Math.min(0.55, Math.abs(cam.to - cam.x) * 0.034); actors = actors.filter((o) => o.hero !== h); }
      a.step(0);
      a.look(0, 0);
      actors.push(a);
      delete home.dataset.still;
      home.dataset.live = 'true';
      wake();
    }).catch(() => { if (mine === token) still(); });
  }

  /* ---------- moves ---------- */
  // No WebGL, a lost context, or effects off: a still picture stands in.
  function still() {
    loader.close();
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
    const mid = base() + (view.phone ? 0 : -0.55);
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
    a.tx = base();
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
    if (split) { split.b.shrink = true; split.a.tx = base(); split.a.scale = 1; }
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
