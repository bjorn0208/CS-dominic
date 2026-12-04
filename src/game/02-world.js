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
let currentMapId = 'cs_assault23';
let MAP_SPAWNS = [];
let SPAWN_POLICE = [[0,0,0]];
let SPAWN_TERROR = [[0,0,0]];
let MAP_PLAYER_START = [0,0,0];
let NAV_COUNT = 0;
let navAdj = [];

const MAP_DEFS = {
  cs_assault23: {
    id: 'cs_assault23',
    name: 'cs_assault23',
    get chunks() { return (typeof MAP_CHUNKS !== 'undefined') ? MAP_CHUNKS : []; },
    police: [[-23.22,0.0,-29.73],[8.45,0.2,-24.06],[-45.52,0.41,-48.77],[-54.19,0.81,-36.71]],
    terror: [[-42.27,0.0,13.0],[-5.89,0.0,5.89],[-45.88,0.0,-4.7],[-51.55,0.0,35.76]],
    start: [-23.22,0.0,-29.73],
    get navN() { return (typeof NAV_NODES !== 'undefined') ? NAV_NODES : new Float32Array(0); },
    get navE() { return (typeof NAV_EDGES !== 'undefined') ? NAV_EDGES : new Uint16Array(0); },
    get voice() { return (typeof VOICE_SRC !== 'undefined') ? VOICE_SRC : {}; },
    dust: { x:[-45,15], y:[1.5,16], z:[-50,30] }
  },
  de_talca: {
    id: 'de_talca',
    name: 'de_talca',
    get chunks() { return (window.TALCA_DATA && window.TALCA_DATA.chunks) || []; },
    get police() { return (window.TALCA_DATA && window.TALCA_DATA.police) || [[0,0.5,0]]; },
    get terror() { return (window.TALCA_DATA && window.TALCA_DATA.terror) || [[0,0.5,0]]; },
    get start() { return (window.TALCA_DATA && window.TALCA_DATA.start) || [0,0.5,0]; },
    get navN() { return (window.TALCA_NAV_N ? decodeF32(window.TALCA_NAV_N) : new Float32Array(0)); },
    get navE() { return (window.TALCA_NAV_E ? decodeU16(window.TALCA_NAV_E) : new Uint16Array(0)); },
    get voice() { return {}; },
    dust: { x:[-30,30], y:[1.5,18], z:[-30,30] }
  },
  de_city_battle2: {
    id: 'de_city_battle2',
    name: 'de_city_battle2',
    get chunks() { return (window.CITYB2_DATA && window.CITYB2_DATA.chunks) || []; },
    get police() { return (window.CITYB2_DATA && window.CITYB2_DATA.police) || [[0,0.5,0]]; },
    get terror() { return (window.CITYB2_DATA && window.CITYB2_DATA.terror) || [[0,0.5,0]]; },
    get start() { return (window.CITYB2_DATA && window.CITYB2_DATA.start) || [0,0.5,0]; },
    get navN() { return new Float32Array(0); },
    get navE() { return new Uint16Array(0); },
    get voice() { return {}; },
    dust: { x:[-40,40], y:[1.5,20], z:[-40,40] }
  }
};

let dustPts = null;
function clearMapGeometry() {
  for (let i = hit.length - 1; i >= 0; i--) {
    const m = hit[i];
    if (m && m.userData && m.userData.isMap) {
      hit.splice(i, 1);
    }
  }
  while (mapMesh.children.length) {
    const m = mapMesh.children[0];
    mapMesh.remove(m);
    if (m.geometry) m.geometry.dispose();
    if (m.material) m.material.dispose();
  }
  if (dustPts) { scene.remove(dustPts); if (dustPts.geometry) dustPts.geometry.dispose(); if (dustPts.material) dustPts.material.dispose(); dustPts = null; }
}

function buildMapGeometry(chunks, dustDef) {
  clearMapGeometry();
  for (const c of chunks) {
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
    m.userData.isMap = true;
    mapMesh.add(m);
    hit.push(m);
  }
  const d = dustDef || {x:[-20,20],y:[1.5,12],z:[-20,20]};
  const n = 90;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rnd(d.x[0], d.x[1]);
    pos[i * 3 + 1] = rnd(d.y[0], d.y[1]);
    pos[i * 3 + 2] = rnd(d.z[0], d.z[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustPts = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xe8eef2, size: 0.045, map: softDot, transparent: true, opacity: 0.18,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  }));
  dustPts.frustumCulled = false;
  scene.add(dustPts);
}

function rebuildNav(nodes, edges) {
  // copia para permitir ajuste de Y
  const n = nodes instanceof Float32Array ? new Float32Array(nodes) : Float32Array.from(nodes);
  NAV_NODES = n;
  NAV_EDGES = edges;
  NAV_COUNT = NAV_NODES.length / 3;
  // ajusta Y dos nós ao chão do mapa atual (importante para mapas convertidos)
  for (let i = 0; i < NAV_COUNT; i++) {
    const x = NAV_NODES[3 * i], z = NAV_NODES[3 * i + 2];
    const gy = groundAt(x, z, 30);
    if (gy !== null && isFinite(gy)) NAV_NODES[3 * i + 1] = gy;
  }
  navAdj = Array.from({ length: NAV_COUNT }, () => []);
  for (let i = 0; i < NAV_EDGES.length; i += 2) {
    const a = NAV_EDGES[i], b = NAV_EDGES[i + 1];
    if (a >= NAV_COUNT || b >= NAV_COUNT) continue;
    const d = Math.hypot(NAV_NODES[3 * a] - NAV_NODES[3 * b], NAV_NODES[3 * a + 1] - NAV_NODES[3 * b + 1], NAV_NODES[3 * a + 2] - NAV_NODES[3 * b + 2]);
    navAdj[a].push([b, d]);
    navAdj[b].push([a, d]);
  }
}

function generateRuntimeNav(step) {
  step = step || 4.0;
  const box = new THREE.Box3().setFromObject(mapMesh);
  if (box.isEmpty()) return { nodes: new Float32Array(0), edges: new Uint16Array(0) };
  const minX = box.min.x + 1, maxX = box.max.x - 1;
  const minZ = box.min.z + 1, maxZ = box.max.z - 1;
  const maxY = box.max.y + 5;
  const nodes = [];
  const idx = [];
  const nxCount = Math.floor((maxX - minX) / step) + 1;
  const nzCount = Math.floor((maxZ - minZ) / step) + 1;
  for (let ix = 0; ix < nxCount; ix++) {
    idx[ix] = [];
    for (let iz = 0; iz < nzCount; iz++) {
      const x = minX + ix * step, z = minZ + iz * step;
      const gy = groundAt(x, z, maxY);
      if (gy === null || !isFinite(gy)) { idx[ix][iz] = -1; continue; }
      // evita pontos dentro de paredes/fora
      const blocked = mapBlocked(x, z, 1, 0, 0.7, gy + 0.9) || mapBlocked(x, z, -1, 0, 0.7, gy + 0.9) || mapBlocked(x, z, 0, 1, 0.7, gy + 0.9) || mapBlocked(x, z, 0, -1, 0.7, gy + 0.9);
      if (blocked) { idx[ix][iz] = -1; continue; }
      idx[ix][iz] = nodes.length / 3;
      nodes.push(x, gy, z);
    }
  }
  const edges = [];
  for (let ix = 0; ix < nxCount; ix++) {
    for (let iz = 0; iz < nzCount; iz++) {
      const a = idx[ix][iz]; if (a < 0) continue;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= nxCount || jz >= nzCount) continue;
        const b = idx[jx][jz]; if (b < 0 || b <= a) continue;
        const ax = nodes[a*3], ay = nodes[a*3+1], az = nodes[a*3+2];
        const bx = nodes[b*3], by = nodes[b*3+1], bz = nodes[b*3+2];
        if (Math.abs(ay - by) > 1.8) continue;
        if (mapBlocked(ax, az, bx-ax, bz-az, Math.hypot(bx-ax,bz-az), ay+0.9)) continue;
        edges.push(a, b);
      }
    }
  }
  return { nodes: new Float32Array(nodes), edges: new Uint16Array(edges) };
}

function setCurrentMap(id) {
  const def = MAP_DEFS[id] || MAP_DEFS.cs_assault23;
  currentMapId = def.id;
  SPAWN_POLICE = def.police.map(p => p.slice());
  SPAWN_TERROR = def.terror.map(p => p.slice());
  MAP_PLAYER_START = def.start.slice();
  MAP_SPAWNS = SPAWN_POLICE.concat(SPAWN_TERROR);
  buildMapGeometry(def.chunks, def.dust);
  // ajusta spawns ao chão real
  const snapSpawns = arr => arr.forEach(sp => { const gy = groundAt(sp[0], sp[2], 80, sp[1]); if (gy !== null && isFinite(gy)) sp[1] = gy; });
  snapSpawns(SPAWN_POLICE); snapSpawns(SPAWN_TERROR);
  const gys = groundAt(MAP_PLAYER_START[0], MAP_PLAYER_START[2], 80, MAP_PLAYER_START[1]);
  if (gys !== null && isFinite(gys)) MAP_PLAYER_START[1] = gys;
  let navN = def.navN, navE = def.navE;
  if (id === 'de_talca' || id === 'de_city_battle2') {
    const gen = generateRuntimeNav(4.0);
    if (gen.nodes.length >= 12) { navN = gen.nodes; navE = gen.edges; }
  }
  rebuildNav(navN, navE);
  try { VOICE_SRC = def.voice || {}; } catch(e) { window.VOICE_SRC = def.voice || {}; }
  try { localStorage.setItem('cs_map', currentMapId); } catch(e) {}
  // reposiciona bots inativos para novos spawns
  try {
    if (typeof bots !== 'undefined' && bots && bots.length) {
      for (const b of bots) {
        if (b.alive) continue;
        const botTeam = (typeof playerTeam!=='undefined' && playerTeam==='terror') ? 'police' : 'terror';
        const arr = botTeam==='terror' ? SPAWN_TERROR : SPAWN_POLICE;
        const pick = b.index===1 ? 0 : Math.floor(arr.length/2);
        const sp = arr[pick % arr.length] || MAP_PLAYER_START;
        b.root.position.set(sp[0], sp[1], sp[2]);
        b.baseY = sp[1];
      }
    }
  } catch(e) {}
  // reposiciona pickups
  try {
    if (typeof pickups !== 'undefined' && pickups && pickups.length) {
      const pts = (MAP_SPAWNS && MAP_SPAWNS.length) ? MAP_SPAWNS : [MAP_PLAYER_START];
      const pick = i => pts[i % pts.length];
      for (let i = 0; i < pickups.length; i++) {
        const sp = pick(i);
        pickups[i].group.position.set(sp[0], sp[1] + 0.32, sp[2]);
        pickups[i].baseY = sp[1] + 0.32;
        pickups[i].active = true; pickups[i].respawn = 0; pickups[i].group.visible = true;
      }
    }
  } catch(e) {}
}

function getCurrentMapId() { return currentMapId; }

// inicializa com mapa salvo ou cs_assault23
(function initMap() {
  let id = 'cs_assault23';
  try { id = localStorage.getItem('cs_map') || id; } catch(e) {}
  if (!MAP_DEFS[id]) id = 'cs_assault23';
  setCurrentMap(id);
})();

function mapBlocked(x, z, dx, dz, dist, y) {
  const len = Math.hypot(dx, dz);
  if (len < 0.0001) return false;
  mapRay.set(new THREE.Vector3(x, y === undefined ? 0.9 : y, z), new THREE.Vector3(dx / len, 0, dz / len));
  mapRay.far = dist === undefined ? 0.65 : dist;
  return mapRay.intersectObject(mapMesh, true).length > 0;
}
function groundAt(x, z, fromY, preferY) {
  gO.set(x, fromY, z);
  gRay.set(gO, gDown);
  gRay.far = fromY + 60;
  const hits = gRay.intersectObject(mapMesh, true);
  if (!hits.length) return null;
  // se preferY definido, pega hit mais próximo desse Y (evita laje no topo)
  if (typeof preferY === 'number') {
    let best = hits[0], bd = Math.abs((fromY - best.distance) - preferY);
    for (const h of hits) { const y = fromY - h.distance; const d = Math.abs(y - preferY); if (d < bd) { bd = d; best = h; } }
    return fromY - best.distance;
  }
  return fromY - hits[0].distance;
}
function safeSpawnPoint(sp) {
  let x=sp[0], y=sp[1], z=sp[2];
  const gy = groundAt(x, z, 80, y);
  if (gy !== null && isFinite(gy)) y = gy;
  // se dentro de parede, tenta deslocar e depois nav nearest
  const blocked = () => mapBlocked(x,z,1,0,0.45,y+0.9) && mapBlocked(x,z,-1,0,0.45,y+0.9) && mapBlocked(x,z,0,1,0.45,y+0.9) && mapBlocked(x,z,0,-1,0.45,y+0.9);
  if (blocked()) {
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1],[2,0],[-2,0],[0,2],[0,-2],[3,0],[-3,0],[0,3],[0,-3]]) {
      const nx=x+dx*0.8, nz=z+dz*0.8;
      const ng = groundAt(nx,nz,80, y);
      const ny = (ng!==null&&isFinite(ng))?ng:y;
      if (!(mapBlocked(nx,nz,1,0,0.45,ny+0.9) && mapBlocked(nx,nz,-1,0,0.45,ny+0.9) && mapBlocked(nx,nz,0,1,0.45,ny+0.9) && mapBlocked(nx,nz,0,-1,0.45,ny+0.9))) {
        return [nx,ny,nz];
      }
    }
    // fallback: nearest nav node
    if (typeof navNearest === 'function' && NAV_COUNT>0) {
      const ni = navNearest(x,y,z);
      if (ni>=0) return [NAV_NODES[3*ni], NAV_NODES[3*ni+1], NAV_NODES[3*ni+2]];
    }
  }
  return [x,y,z];
}

/* ---------------- navegação ---------------- */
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

let playerTeam = 'police';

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

let soldierTpl = null, soldierAnims = null;
let soldierPoliceTpl = null, soldierPoliceAnims = null;
let soldierTerrorTpl = null, soldierTerrorAnims = null;

function attachSoldier(bot) {
  const tpl = (bot.team === 'terror' ? soldierTerrorTpl : soldierPoliceTpl) || soldierTpl;
  const anims = (bot.team === 'terror' ? soldierTerrorAnims : soldierPoliceAnims) || soldierAnims;
  if (!tpl) return;
  if (bot.model) {
    bot.root.remove(bot.model);
    bot.model.traverse(o => { if (o.isMesh) { const i = bot.meshes.indexOf(o); if (i >= 0) bot.meshes.splice(i, 1); } });
  }
  // remove procedural placeholder meshes (keep flash)
  for (let i = bot.root.children.length - 1; i >= 0; i--) {
    const c = bot.root.children[i];
    if (c !== bot.flash && c.isMesh) { bot.root.remove(c); const j = bot.meshes.indexOf(c); if (j >= 0) bot.meshes.splice(j, 1); }
  }
  bot.legs = [];

  const model = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(tpl) : tpl.clone(true);
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.userData.botRef = bot;
      o.userData.isSkinnedBot = true;
      bot.meshes.push(o);
      if (!hit.includes(o)) hit.push(o);
    }
  });
  // Preserva escala/rotação internas do GLB e só ajusta yaw.
  const wrap = new THREE.Group();
  wrap.rotation.y = 0;
  wrap.add(model);
  bot.model = wrap;
  bot.root.add(wrap);

  // arma na mão
  try {
    let hand = null;
    model.traverse(o => { if (o.isBone && /RightHand$/.test(o.name)) hand = o; });
    if (hand) {
      const gunG = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.2 });
      const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f1f, roughness: 0.85, metalness: 0.05 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.06,0.08,0.55), mat); b1.position.set(0,0,0.2); gunG.add(b1);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.05,0.12,0.18), wood); b2.position.set(0,-0.08,-0.12); gunG.add(b2);
      const b3 = new THREE.Mesh(new THREE.BoxGeometry(0.04,0.09,0.12), mat); b3.position.set(0,-0.07,0.02); gunG.add(b3);
      const b4 = new THREE.Mesh(new THREE.BoxGeometry(0.03,0.03,0.22), mat); b4.position.set(0,0.03,0.52); gunG.add(b4);
      const b5 = new THREE.Mesh(new THREE.BoxGeometry(0.035,0.14,0.05), wood); b5.position.set(0,-0.08,0.18); b5.rotation.x=0.25; gunG.add(b5);
      gunG.scale.setScalar(100); // bone space compensates model 0.01
      gunG.position.set(2, 8, 2);
      gunG.rotation.set(-Math.PI/2, Math.PI/2, 0);
      hand.add(gunG);
      bot.handGun = gunG;
    }
  } catch(e){}

  bot.mixer = new THREE.AnimationMixer(model);
  bot.actions = {};
  for (const clip of (anims || [])) {
    const a = bot.mixer.clipAction(clip);
    const n = String(clip.name||'').toLowerCase();
    if (n === 'idle') { a.setLoop(THREE.LoopRepeat); a.play(); bot.actions.idle = a; }
    if (n === 'walk') { a.setLoop(THREE.LoopRepeat); a.enabled = true; a.setEffectiveWeight(0); a.play(); bot.actions.walk = a; }
    if (n === 'run')  { a.setLoop(THREE.LoopRepeat); a.enabled = true; a.setEffectiveWeight(0); a.play(); bot.actions.run = a; }
  }
}

function loadSoldierModel() {
  if (typeof THREE.GLTFLoader === 'undefined') return;
  const loader = new THREE.GLTFLoader();
  const done = () => {
    for (const b of bots) attachSoldier(b);
    if (typeof attachSoldierRemote === 'function') attachSoldierRemote();
  };
  if (typeof SOLDIER_GLB !== 'undefined') {
    loader.load(SOLDIER_GLB, gltf => {
      soldierTpl = gltf.scene;
      soldierAnims = gltf.animations || [];
      soldierPoliceTpl = soldierTpl; soldierPoliceAnims = soldierAnims;
      soldierTpl.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // carrega modelo terrorista (Xbot) separado
      if (typeof XBOT_GLB !== 'undefined') {
        loader.load(XBOT_GLB, g2 => {
          soldierTerrorTpl = g2.scene;
          soldierTerrorAnims = g2.animations || [];
          soldierTerrorTpl.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          done();
        }, undefined, err => { console.error('Falha ao carregar Xbot GLB', err); soldierTerrorTpl = soldierPoliceTpl; soldierTerrorAnims = soldierPoliceAnims; done(); });
      } else {
        soldierTerrorTpl = soldierPoliceTpl; soldierTerrorAnims = soldierPoliceAnims; done();
      }
    }, undefined, err => { console.error('Falha ao carregar soldado GLB', err); });
  }
}
loadSoldierModel();

function makeBot(index) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const flash = new THREE.Sprite(botFlashMat);
  flash.position.set(0.15, 1.2, -0.65);
  flash.scale.set(0.13, 0.13, 1);
  flash.visible = false;
  root.add(flash);

  const botTeam = (typeof playerTeam!=='undefined' && playerTeam==='terror') ? 'police' : 'terror';
  const arr = botTeam==='terror' ? SPAWN_TERROR : SPAWN_POLICE;
  const pick = index===1 ? 0 : Math.floor(arr.length/2);
  const spawn0 = arr[pick % arr.length] || MAP_PLAYER_START;
  const spawn = (typeof safeSpawnPoint==='function') ? safeSpawnPoint(spawn0) : spawn0;
  root.position.set(spawn[0], spawn[1], spawn[2]);
  root.visible = false;
  scene.add(root);

  const bot = {
    root, legs: [], rifle: null, flash, hp: 100, maxHp: 100, alive: false, index,
    state: 'patrol', path: null, pi: 0, lastSeen: null, replanT: 0, alertT: 0, aimT: 0,
    shootT: rnd(1, 2), burst: 0, burstT: 0, flinch: 0, walkT: 0, voiceT: 0,
    deadT: 0, baseY: spawn[1], flashT: 0, losT: rnd(0, 0.12), sees: false,
    strafeDir: 1, strafeT: 0, diff: 1, meshes: [],
    model: null, mixer: null, actions: {}, walkAmt: 0, team: botTeam
  };
  if (soldierTpl) attachSoldier(bot);
  else {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.27), botMats.vest);
    torso.position.y = 0.98; torso.userData.part = 'body'; bot.root.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), botMats.head);
    head.position.y = 1.42; head.userData.part = 'head'; bot.root.add(head);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.2), botMats.body);
      leg.position.set(side * 0.13, 0.39, 0); leg.userData.part = 'leg';
      bot.root.add(leg); bot.legs.push(leg);
    }
  }
  root.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      if (!o.userData.botRef) o.userData.botRef = bot;
      if (!bot.meshes.includes(o)) bot.meshes.push(o);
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
  b.moving = true;
  b.moveSpeed = speed;
  if (b.legs.length >= 2) {
    b.legs[0].rotation.x = Math.sin(b.walkT) * 0.45;
    b.legs[1].rotation.x = -Math.sin(b.walkT) * 0.45;
  }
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
    b.moving = false;
    b.moveSpeed = 0;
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
          b.moving = true; b.moveSpeed = 1.5;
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

    if (b.mixer) {
      const run = b.moving && b.moveSpeed > 2.2;
      const walk = b.moving && !run;
      const idleW = (walk || run) ? 0 : 1;
      const walkW = walk ? 1 : 0;
      const runW = run ? 1 : 0;
      const fade = 1 - Math.exp(-dt * 10);
      if (b.actions.idle) b.actions.idle.setEffectiveWeight(lerp(b.actions.idle.getEffectiveWeight(), idleW, fade));
      if (b.actions.walk) b.actions.walk.setEffectiveWeight(lerp(b.actions.walk.getEffectiveWeight(), walkW, fade));
      if (b.actions.run) b.actions.run.setEffectiveWeight(lerp(b.actions.run.getEffectiveWeight(), runW, fade));
      b.mixer.update(dt);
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
