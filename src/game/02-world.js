/* =========================================================================
   MAPA (cs_assault23 convertido do BSP) + navegação + bots
   ========================================================================= */

const hit = [];              // tudo que o tiro pode acertar
const mapMesh = new THREE.Group();
scene.add(mapMesh);
const mapRay = new THREE.Raycaster();
const gRay = new THREE.Raycaster(), gDown = new THREE.Vector3(0, -1, 0), gO = new THREE.Vector3();

function decodeF32(b64) {
  const raw = atob(b64);
  const u = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
  return new Float32Array(u.buffer);
}
function decodeU16(b64) {
  const raw = atob(b64);
  const u = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
  return new Uint16Array(u.buffer);
}

const mapTexCache = Object.create(null);
const MAX_ANISO = Math.min(4, R.capabilities.getMaxAnisotropy());
for (const c of MAP_CHUNKS) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(decodeF32(c.pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(decodeF32(c.uv), 2));
  geo.computeVertexNormals();
  let tx = mapTexCache[c.tex];
  if (!tx) {
    tx = new THREE.TextureLoader().load(c.tex);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.magFilter = THREE.LinearFilter;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.anisotropy = MAX_ANISO;
    tx.encoding = THREE.sRGBEncoding;
    mapTexCache[c.tex] = tx;
  }
  const material = IS_TOUCH
    ? new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide, alphaTest: c.alpha ? 0.5 : 0 })
    : new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9, metalness: 0.03, side: THREE.DoubleSide, alphaTest: c.alpha ? 0.5 : 0 });
  const m = new THREE.Mesh(geo, material);
  m.castShadow = !IS_TOUCH;
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  mapMesh.add(m);
  hit.push(m);
}

/* poeira suspensa */
(function dust() {
  const n = 90;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rnd(-45, 15);
    pos[i * 3 + 1] = rnd(1.5, 16);
    pos[i * 3 + 2] = rnd(-50, 30);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xe8eef2, size: 0.045, map: softDot, transparent: true, opacity: 0.18,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  }));
  p.frustumCulled = false;
  scene.add(p);
})();

const MAP_SPAWNS = [[4.8768,1.2192,-30.8864],[4.8768,1.2192,-27.6352],[8.128,1.2192,-27.6352],[8.128,1.2192,-30.8864],[11.3792,1.2192,-27.6352],[11.3792,1.2192,-30.8864],[1.6256,1.2192,-27.6352],[1.6256,1.2192,-30.8864],[1.6256,1.2192,-24.384],[4.8768,1.2192,-24.384],[1.6256,1.2192,-21.1328],[4.8768,1.2192,-21.1328],[1.6256,1.6256,-17.8816],[4.8768,1.6256,-17.8816]];
const MAP_PLAYER_START = MAP_SPAWNS[0];
const DM_SPAWNS = [[-56.896,4.1656,-21.9456],[-59.3344,4.1656,-19.5072],[-60.96,4.1656,-21.9456],[-63.3984,4.1656,-25.1968],[-66.6496,4.1656,-21.1328],[-69.088,4.1656,-21.1328],[-53.6448,1.7272,-30.8864],[-50.3936,1.7272,-30.8864],[-63.3984,8.2296,-17.8816],[-63.3984,8.2296,-21.1328],[-37.7952,8.2296,-32.512],[-37.7952,8.2296,-29.2608],[-63.3984,8.2296,-27.6352],[-63.3984,8.2296,-24.384],[-37.7952,8.2296,-20.32],[-37.7952,8.2296,-17.0688]];

function mapBlocked(x, z, dx, dz, dist, y) {
  const len = Math.hypot(dx, dz);
  if (len < 0.0001) return false;
  mapRay.set(new THREE.Vector3(x, y === undefined ? 0.9 : y, z), new THREE.Vector3(dx / len, 0, dz / len));
  mapRay.far = dist === undefined ? 0.65 : dist;
  return mapRay.intersectObject(mapMesh, true).length > 0;
}
function groundAt(x, z, fromY) {
  gO.set(x, fromY, z);
  gRay.set(gO, gDown);
  gRay.far = fromY + 2;
  const h = gRay.intersectObject(mapMesh, true)[0];
  return h ? fromY - h.distance : null;
}

/* ---------------- navegação ---------------- */
const NAV_COUNT = NAV_NODES.length / 3;
const navAdj = Array.from({ length: NAV_COUNT }, () => []);
for (let i = 0; i < NAV_EDGES.length; i += 2) {
  const a = NAV_EDGES[i], b = NAV_EDGES[i + 1];
  const d = Math.hypot(NAV_NODES[3 * a] - NAV_NODES[3 * b], NAV_NODES[3 * a + 1] - NAV_NODES[3 * b + 1], NAV_NODES[3 * a + 2] - NAV_NODES[3 * b + 2]);
  navAdj[a].push([b, d]);
  navAdj[b].push([a, d]);
}
function navNearest(x, y, z) {
  let best = -1, bd = 1e9;
  for (let i = 0; i < NAV_COUNT; i++) {
    const dx = NAV_NODES[3 * i] - x, dz = NAV_NODES[3 * i + 2] - z, dy = (NAV_NODES[3 * i + 1] - y) * 2;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function navPath(s, g) {
  if (s < 0 || g < 0) return null;
  const dist = new Float32Array(NAV_COUNT).fill(1e9);
  const prev = new Int32Array(NAV_COUNT).fill(-1);
  const closed = new Uint8Array(NAV_COUNT);
  const h = i => Math.hypot(NAV_NODES[3 * i] - NAV_NODES[3 * g], NAV_NODES[3 * i + 1] - NAV_NODES[3 * g + 1], NAV_NODES[3 * i + 2] - NAV_NODES[3 * g + 2]);
  const open = [[h(s), s]];
  dist[s] = 0;
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const u = open[bi][1];
    open[bi] = open[open.length - 1]; open.pop();
    if (u === g) break;
    if (closed[u]) continue;
    closed[u] = 1;
    for (const [v, w] of navAdj[u]) {
      const nd = dist[u] + w;
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; open.push([nd + h(v), v]); }
    }
  }
  if (dist[g] >= 1e9) return null;
  const path = [];
  for (let c = g; c !== -1; c = prev[c]) path.push(c);
  return path.reverse();
}

/* ---------------- vozes dos bots ---------------- */
const voices = {};
function playVoice(name, volume, pan) {
  try {
    if (!voices[name]) voices[name] = new Audio(VOICE_SRC[name]);
    const a = voices[name].cloneNode();
    a.volume = clamp(volume, 0, 1);
    a.play().catch(() => { });
  } catch (e) { }
}
function playBotVoice(b, name) {
  const sp = spatial(b.root.position);
  playVoice(name, clamp(1 - sp.d / 48, 0, 1) * 0.85);
}

/* ---------------- bots ---------------- */
const bots = [];
const MAX_BOTS = 13;
const botMats = {
  body: IS_TOUCH ? new THREE.MeshLambertMaterial({ color: 0x4c5946 }) : new THREE.MeshStandardMaterial({ color: 0x4c5946, roughness: 0.9 }),
  vest: IS_TOUCH ? new THREE.MeshLambertMaterial({ color: 0x252c29 }) : new THREE.MeshStandardMaterial({ color: 0x252c29, roughness: 0.85 }),
  head: IS_TOUCH ? new THREE.MeshLambertMaterial({ color: 0xc59a75 }) : new THREE.MeshStandardMaterial({ color: 0xc59a75, roughness: 0.9 }),
  gun: IS_TOUCH ? new THREE.MeshLambertMaterial({ color: 0x171a1c }) : new THREE.MeshStandardMaterial({ color: 0x171a1c, metalness: 0.45, roughness: 0.55 })
};
const botFlashMat = new THREE.SpriteMaterial({
  map: softDot, color: 0xffd08a, transparent: true, opacity: 0.95,
  blending: THREE.AdditiveBlending, depthWrite: false
});

function makeBot(index) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.27), botMats.vest);
  torso.position.y = 0.98; torso.userData.part = 'body'; root.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), botMats.head);
  head.position.y = 1.42; head.userData.part = 'head'; root.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), botMats.body);
  helmet.position.y = 1.49; helmet.userData.part = 'head'; root.add(helmet);
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.2), botMats.body);
    leg.position.set(side * 0.13, 0.39, 0); leg.userData.part = 'leg';
    root.add(leg); legs.push(leg);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.15), botMats.body);
    arm.position.set(side * 0.31, 1.0, 0.03); arm.rotation.z = side * 0.18;
    arm.userData.part = 'body'; root.add(arm);
  }
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.68), botMats.gun);
  rifle.position.set(0.18, 0.93, -0.36); rifle.userData.part = 'body';
  root.add(rifle);

  const flash = new THREE.Sprite(botFlashMat);
  flash.position.set(0.18, 0.95, -0.73);
  flash.scale.set(0.13, 0.13, 1);
  flash.visible = false;
  root.add(flash);

  const spawn = MAP_SPAWNS[index] || MAP_PLAYER_START;
  root.position.set(spawn[0], spawn[1], spawn[2]);
  root.visible = false;
  scene.add(root);

  const bot = {
    root, legs, rifle, flash, hp: 100, maxHp: 100, alive: false, index,
    state: 'patrol', path: null, pi: 0, lastSeen: null, replanT: 0, alertT: 0, aimT: 0,
    shootT: rnd(1, 2), burst: 0, burstT: 0, flinch: 0, walkT: 0, voiceT: 0,
    deadT: 0, baseY: spawn[1], flashT: 0, losT: rnd(0, 0.12), sees: false,
    strafeDir: 1, strafeT: 0, diff: 1, meshes: []
  };
  root.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.userData.botRef = bot;
      bot.meshes.push(o);
    }
  });
  bots.push(bot);
  return bot;
}
for (let i = 1; i <= MAX_BOTS; i++) makeBot(i);

function addBotHit(b) {
  for (const m of b.meshes) if (!hit.includes(m)) hit.push(m);
}
function removeBotHit(b) {
  for (const m of b.meshes) {
    const i = hit.indexOf(m);
    if (i >= 0) hit.splice(i, 1);
  }
}

/* ---------------- IA ---------------- */
function playerEye() {
  return P.y + (P.crouch > 0.5 ? 1.15 : EYE) - 0.14;
}
function botSeesPlayer(b) {
  const bp = b.root.position;
  const ox = bp.x, oy = bp.y + 1.35, oz = bp.z;
  const dx = P.x - ox, dy = playerEye() - oy, dz = P.z - oz;
  const d = Math.hypot(dx, dy, dz);
  if (d > 30) return false;
  if (d > 2.2 && b.alertT <= 0) {
    const fx = -Math.sin(b.root.rotation.y), fz = -Math.cos(b.root.rotation.y);
    const hl = Math.hypot(dx, dz) || 1;
    if ((fx * dx + fz * dz) / hl < 0.12) return false;
  }
  mapRay.set(new THREE.Vector3(ox, oy, oz), new THREE.Vector3(dx / d, dy / d, dz / d));
  mapRay.far = d;
  const w = mapRay.intersectObject(mapMesh, true)[0];
  return !w || w.distance > d - 0.15;
}
function faceYawTo(px, pz, x, z) {
  return Math.atan2(-(x - px), -(z - pz));
}
function botWalk(b, tx, tz, speed, dt) {
  const bp = b.root.position;
  const dx = tx - bp.x, dz = tz - bp.z, dist = Math.hypot(dx, dz);
  if (dist < 0.32) return true;
  const vx = dx / dist, vz = dz / dist, step = Math.min(dist, speed * dt);
  if (!mapBlocked(bp.x, bp.z, vx * step, vz * step, 0.5, bp.y + 0.55)) {
    bp.x += vx * step; bp.z += vz * step;
  }
  b.root.rotation.y = Math.atan2(-vx, -vz);
  b.legs[0].rotation.x = Math.sin(b.walkT) * 0.45;
  b.legs[1].rotation.x = -Math.sin(b.walkT) * 0.45;
  return false;
}
function botFollow(b, dt, speed) {
  if (!b.path || b.pi >= b.path.length) return true;
  const n = b.path[b.pi];
  if (botWalk(b, NAV_NODES[3 * n], NAV_NODES[3 * n + 2], speed, dt)) b.pi++;
  return !b.path || b.pi >= b.path.length;
}
function botSetPath(b, x, y, z) {
  const bp = b.root.position;
  const s = navNearest(bp.x, bp.y, bp.z), g = navNearest(x, y, z);
  b.path = navPath(s, g); b.pi = 0;
  if (b.path && b.path.length > 1) b.pi = 1;
}
function botRandomGoal(b) {
  const n = Math.floor(Math.random() * NAV_COUNT);
  const bp = b.root.position;
  const s = navNearest(bp.x, bp.y, bp.z);
  const p = navPath(s, n);
  if (!p) { b.path = null; return; }
  b.path = p; b.pi = p.length > 1 ? 1 : 0;
}
function alertBots(x, z, radius) {
  for (const b of bots) {
    if (!b.alive) continue;
    const d = dist2(b.root.position.x, b.root.position.z, x, z);
    if (d > radius) continue;
    if (b.state === 'patrol' || !b.lastSeen) {
      b.state = 'search';
      b.lastSeen = { x: x + rnd(-2.5, 2.5), y: P.y, z: z + rnd(-2.5, 2.5) };
      b.replanT = 0;
    }
    b.alertT = Math.max(b.alertT, 6);
  }
}
function fireBotShot(b, dist) {
  b.root.updateMatrixWorld(true);
  const muzzle = b.root.localToWorld(new THREE.Vector3(0.18, 0.95, -0.72));
  const target = new THREE.Vector3(P.x, P.y + (P.crouch > 0.5 ? 0.95 : 1.22), P.z);
  let acc = 0.62 - dist * 0.014 + (b.diff - 1) * 0.05;
  if (P.crouch > 0.5) acc -= 0.07;
  if (!P.onGround) acc -= 0.05;
  if (isMoving) acc -= 0.06;
  acc = clamp(acc, 0.12, 0.8);
  const willHit = Math.random() < acc;
  const to = target.clone();
  if (!willHit) {
    to.x += rnd(-1.6, 1.6); to.z += rnd(-1.6, 1.6); to.y += rnd(-0.7, 0.8);
  }
  tracer(muzzle, to, 0xff9060, 0.09);
  b.flash.visible = true; b.flashT = 0.055;
  const sp = spatial(b.root.position);
  AU.botShot(sp.d, sp.pan);
  if (willHit) {
    damagePlayer(rnd(5, 9) * (0.85 + b.diff * 0.15));
  } else if (dist < 26 && Math.random() < 0.45) {
    AU.whiz(sp.pan);
  }
}
function updateBots(dt) {
  for (const b of bots) {
    if (!b.alive) continue;
    const bp = b.root.position;
    b.shootT -= dt;
    b.walkT += dt * 7;
    b.alertT = Math.max(0, b.alertT - dt);
    b.voiceT -= dt;
    b.flinch = Math.max(0, b.flinch - dt);
    if (b.flashT > 0) { b.flashT -= dt; if (b.flashT <= 0) b.flash.visible = false; }
    const gy = groundAt(bp.x, bp.z, bp.y + 0.55);
    if (gy !== null) bp.y = gy;

    b.losT -= dt;
    if (b.losT <= 0) {
      b.sees = botSeesPlayer(b);
      b.losT = 0.13 + Math.random() * 0.06;
    }
    const see = b.sees;
    const dist = Math.hypot(P.x - bp.x, P.z - bp.z);

    if (see) {
      if (b.state !== 'attack') {
        b.state = 'attack';
        if (b.voiceT <= 0) { playBotVoice(b, 'target_spotted'); b.voiceT = rnd(5, 9); }
      }
      b.lastSeen = { x: P.x, y: P.y, z: P.z };
      b.aimT += dt;
      if (Math.random() < 0.002 && b.voiceT <= 0) { playBotVoice(b, 'attacking_enemies'); b.voiceT = rnd(7, 12); }
    } else {
      b.aimT = 0;
      if (b.state === 'attack') { b.state = 'search'; b.replanT = 0; b.burst = 0; }
    }

    if (see) {
      if (dist > 8.5) {
        if (b.replanT <= 0) {
          botSetPath(b, P.x, P.y, P.z);
          b.replanT = 0.7 + Math.random() * 0.25;
        }
        if (!botFollow(b, dt, 2.75 + (b.diff - 1) * 0.35)) { /* seguindo */ }
        else if (b.path === null) botWalk(b, P.x, P.z, 2.5, dt);
      } else {
        b.root.rotation.y = faceYawTo(bp.x, bp.z, P.x, P.z);
        b.strafeT -= dt;
        if (b.strafeT <= 0) { b.strafeDir = Math.random() < 0.5 ? -1 : 1; b.strafeT = rnd(0.7, 1.5); }
        const rx = Math.cos(b.root.rotation.y), rz = -Math.sin(b.root.rotation.y);
        const step = 1.5 * dt * b.strafeDir;
        if (!mapBlocked(bp.x, bp.z, rx * step, rz * step, 0.45, bp.y + 0.55)) {
          bp.x += rx * step; bp.z += rz * step;
        }
      }
      if (dist < 28 && b.aimT > 0.45) {
        if (b.burst > 0) {
          b.burstT -= dt;
          if (b.burstT <= 0) {
            fireBotShot(b, dist);
            b.burst--;
            b.burstT = 0.11 + Math.random() * 0.06;
            if (b.burst <= 0) b.shootT = 1.0 + Math.random() * 1.2;
          }
        } else if (b.shootT <= 0) {
          b.burst = rndi(2, 4);
          b.burstT = 0;
          b.aimT = 0.45;
        }
      }
    } else if (b.state === 'search' && b.lastSeen) {
      if (b.replanT <= 0) { botSetPath(b, b.lastSeen.x, b.lastSeen.y, b.lastSeen.z); b.replanT = 1.5; }
      if (botFollow(b, dt, 2.2)) { b.state = 'patrol'; b.lastSeen = null; }
    } else {
      if (b.state !== 'patrol') { b.state = 'patrol'; b.path = null; }
      if (!b.path || b.pi >= b.path.length) botRandomGoal(b);
      if (b.path) botFollow(b, dt, 1.45);
    }

    if (b.flinch > 0) {
      b.root.rotation.z = Math.sin(b.flinch * 42) * 0.05;
    } else {
      b.root.rotation.z = 0;
    }
  }
}
function updateCorpses(dt) {
  for (const b of bots) {
    if (b.alive || !b.root.visible) continue;
    b.deadT += dt;
    const t = b.deadT;
    b.root.rotation.x = -Math.min(1, Math.max(0, (t - 0.12) / 0.55)) * Math.PI / 2;
    if (t > 2.0) b.root.position.y = b.baseY - (t - 2.0) * 0.55;
    if (t > 3.4) b.root.visible = false;
  }
}
