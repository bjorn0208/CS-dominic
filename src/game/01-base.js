'use strict';
/* global THREE, M4A1, MAP_CHUNKS, NAV_NODES, NAV_EDGES, VOICE_SRC, QRCode */

/* =========================================================================
   CS - ASSAULT 23 · DOMINIC EDITION
   Fonte modular: o build gera um index.html único com todos os assets.
   ========================================================================= */

const $ = id => document.getElementById(id);
const IS_TOUCH = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
if (IS_TOUCH) document.body.classList.add('touch');

const S = 0.0254;                 // polegadas GoldSrc -> metros
const EYE = 1.65;
const GRAV = 20;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/* ---------------- render ---------------- */
const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const MAX_PR = IS_TOUCH ? 1.5 : 2;
let curPR = MAX_PR;
R.setPixelRatio(curPR);
R.setSize(innerWidth, innerHeight);
R.outputEncoding = THREE.sRGBEncoding;
R.shadowMap.enabled = !IS_TOUCH;
R.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.insertBefore(R.domElement, document.body.firstChild);
const canvas = R.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8b969e);
scene.fog = new THREE.Fog(0x8b969e, 62, 165);

const cam = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.02, 400);
cam.rotation.order = 'YXZ';
scene.add(cam);

addEventListener('resize', () => {
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  R.setSize(innerWidth, innerHeight);
});

/* ---------------- céu ---------------- */
(function sky() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#3b5f86');
  gr.addColorStop(0.45, '#7f98ab');
  gr.addColorStop(0.73, '#c9c9be');
  gr.addColorStop(1, '#8d918d');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(280, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  sky.renderOrder = -10;
  scene.add(sky);
})();

/* ---------------- luzes ---------------- */
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a352b, 1.05));
const sun = new THREE.DirectionalLight(0xffe2bd, 1.45);
sun.position.set(-42, 68, 26);
sun.castShadow = !IS_TOUCH;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(new THREE.AmbientLight(0xffffff, 0.12));

/* ---------------- cena da arma (render separado, sem clipping na parede) ---------------- */
const gunScene = new THREE.Scene();
const gunRoot = new THREE.Group();
gunScene.add(gunRoot);
gunScene.add(new THREE.HemisphereLight(0xffffff, 0x39424a, 1.35));
const gunKey = new THREE.PointLight(0xfff2df, 1.5, 9);
gunKey.position.set(1.2, 1.7, 1.5);
gunRoot.add(gunKey);
const gunFill = new THREE.PointLight(0xffe7cf, 0.55, 7);
gunFill.position.set(-1.2, 0.2, 1.0);
gunRoot.add(gunFill);

/* ---------------- materiais procedurais ---------------- */
function noiseTex(base, rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.28, 'rgba(255,240,180,.95)');
  gr.addColorStop(0.62, 'rgba(255,160,60,.5)');
  gr.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const softDot = glowTex();

/* ---------------- áudio procedural (sem arquivos extras) ---------------- */
const AU = (() => {
  let ctx = null, master = null, noiseBuf = null, muted = false;
  try { muted = localStorage.getItem('cs23_mute') === '1'; } catch (e) { }

  function init() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      const n = Math.floor(ctx.sampleRate * 0.6);
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) { return false; }
  }
  function resume() {
    if (!init()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => { });
  }
  function now() { return ctx.currentTime; }
  function panNode(pan) {
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      p.connect(master);
      return p;
    }
    return master;
  }
  function burst(dur, vol, freq, pan, delay, type) {
    if (!ctx || vol <= 0.0005) return;
    const t0 = now() + (delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(panNode(pan));
    src.start(t0); src.stop(t0 + dur + 0.03);
  }
  function tone(freq, dur, vol, type, pan, delay, slideTo) {
    if (!ctx || vol <= 0.0005) return;
    const t0 = now() + (delay || 0);
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(panNode(pan));
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function shot(kind, pan) {
    if (!ctx) return;
    const p = pan || 0;
    if (kind === 'pistol') {
      burst(0.09, 0.44, 2300, p, 0, 'lowpass');
      tone(150, 0.09, 0.26, 'square', p, 0, 70);
      burst(0.025, 0.18, 4200, p, 0, 'highpass');
    } else {
      burst(0.16, 0.5, 1500, p, 0, 'lowpass');
      tone(100, 0.14, 0.38, 'sine', p, 0, 42);
      burst(0.04, 0.22, 3600, p, 0, 'highpass');
    }
  }
  function botShot(dist, pan) {
    const v = clamp(1 - dist / 60, 0.02, 1);
    const p = pan || 0;
    burst(0.16, 0.4 * v, 1100, p);
    tone(85, 0.14, 0.28 * v, 'sine', p, 0, 40);
  }
  function whiz(pan) {
    if (!ctx) return;
    burst(0.06, 0.12, 2600, pan || 0, 0, 'bandpass');
    tone(2200, 0.05, 0.05, 'sine', pan || 0, 0, 1300);
  }
  function reload(kind) {
    if (!ctx) return;
    const p = 0;
    const times = kind === 'pistol' ? [0.18, 0.7, 1.15] : [0.28, 1.35, 2.0];
    for (const t of times) {
      burst(0.035, 0.16, 2400, p, t, 'highpass');
      tone(430, 0.03, 0.08, 'square', p, t, 240);
    }
  }
  function empty() { burst(0.028, 0.14, 3200, 0, 0, 'highpass'); tone(620, 0.025, 0.07, 'square'); }
  function hit(head) {
    tone(head ? 1700 : 1150, 0.045, 0.12, 'square');
    if (head) tone(2350, 0.06, 0.08, 'sine');
  }
  function kill() { tone(520, 0.09, 0.13, 'square'); tone(780, 0.09, 0.1, 'sine', 0, 0.06); }
  function churchBell() {
    init();
    const freqs = [220, 277.18, 329.63, 440, 554.37];
    for (let i = 0; i < freqs.length; i++) {
      tone(freqs[i], 1.8, 0.06 / (1 + i * 0.25), 'sine', 0, i * 0.02, freqs[i] * 0.997);
    }
    tone(110, 2.2, 0.08, 'sine', 0, 0, 108);
    burst(0.08, 0.04, 1200, 0, 0, 'bandpass');
  }
  function hurt() { burst(0.13, 0.22, 480, 0); tone(95, 0.14, 0.2, 'sine', 0, 0, 60); }
  function step(run) {
    burst(0.055, run ? 0.13 : 0.09, 300 + Math.random() * 120, rnd(-0.25, 0.25));
  }
  function explosion(dist, pan) {
    const v = clamp(1 - (dist || 0) / 45, 0.05, 1);
    burst(0.7, 0.85 * v, 420, pan || 0);
    tone(48, 0.65, 0.7 * v, 'sine', pan || 0, 0, 26);
    burst(0.12, 0.35 * v, 2800, pan || 0, 0, 'highpass');
  }
  function pickup(health) {
    tone(health ? 520 : 440, 0.09, 0.12, 'sine');
    tone(health ? 780 : 660, 0.12, 0.12, 'sine', 0, 0.08);
  }
  function click() { tone(760, 0.035, 0.08, 'square'); }
  function jump() { burst(0.05, 0.08, 500, 0); }
  function toggleMute() {
    init();
    muted = !muted;
    try { localStorage.setItem('cs23_mute', muted ? '1' : '0'); } catch (e) { }
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }
  function isMuted() { return muted; }
  return { resume, shot, botShot, whiz, reload, empty, hit, kill, churchBell, hurt, step, explosion, pickup, click, jump, toggleMute, isMuted };
})();

/* posição/volume/pan de um som no mundo */
function spatial(pos) {
  const dx = pos.x - cam.position.x, dz = pos.z - cam.position.z;
  const d = Math.hypot(dx, dz);
  const rightX = Math.cos(P.yaw), rightZ = -Math.sin(P.yaw);
  const pan = clamp((dx * rightX + dz * rightZ) / Math.max(5, d), -1, 1) * 0.75;
  return { d, pan };
}
