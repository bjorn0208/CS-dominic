/* =========================================================================
   ARMAS, EFEITOS, TIRO E GRANADAS
   ========================================================================= */

const WEAPONS = {
  m4: { name: 'M4A1', mag: 30, reserveMax: 150, dmgBody: 34, dmgHead: 150, dmgLeg: 22, rpm: 660, auto: true, spread: 0.0048, reloadTime: 0, sound: 'm4' },
  ak: { name: 'AK-47', mag: 30, reserveMax: 120, dmgBody: 36, dmgHead: 150, dmgLeg: 23, rpm: 600, auto: true, spread: 0.0055, reloadTime: 0, sound: 'm4' },
  pistol: { name: 'USP-S', mag: 20, reserveMax: 100, dmgBody: 26, dmgHead: 115, dmgLeg: 17, rpm: 900, auto: false, spread: 0.0085, reloadTime: 1.55, sound: 'pistol' }
};
const WS = {
  m4: { ammo: 30, reserve: 120, reloading: 0 },
  ak: { ammo: 30, reserve: 120, reloading: 0 },
  pistol: { ammo: 20, reserve: 80, reloading: 0 }
};
let weapon = 'm4';
let lastShot = -1, kick = 0, flashT = 0, equipT = 0, pistolDraw = 0;
let semiLatch = false;
let grenades = 2;
let shotsFired = 0, shotsHit = 0;

/* ---------------- viewmodel M4A1 (MDL convertido) ---------------- */
const gun = new THREE.Group();
gun.position.set(0.22, -0.02, -0.14);
gunRoot.add(gun);

const m4tex = [];
const NB = M4A1.parent.length;
const AN = M4A1.anims;
const BM = new Float32Array(NB * 12);
const skins = [];
WEAPONS.m4.reloadTime = AN.reload.frames.length / AN.reload.fps;

M4A1.parts.forEach(p => {
  const n = p.bone.length, geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.uv), 2));
  const ix = p.idx.slice();
  for (let i = 0; i < ix.length; i += 3) { const q = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = q; }
  geo.setIndex(ix);
  if (!m4tex[p.tex]) {
    const tx = new THREE.TextureLoader().load('data:image/png;base64,' + M4A1.tex[p.tex].png);
    tx.magFilter = THREE.NearestFilter;
    tx.encoding = THREE.sRGBEncoding;
    m4tex[p.tex] = tx;
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: m4tex[p.tex], roughness: 0.55, metalness: 0.25
  }));
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  gun.add(mesh);
  skins.push({ p, n, attr, geo });
});

function setPose(fr) {
  for (let i = 0; i < NB; i++) {
    const o = 6 * i, px = fr[o], py = fr[o + 1], pz = fr[o + 2];
    const pitch = fr[o + 4], yaw = fr[o + 5], roll = fr[o + 3];
    const sp = Math.sin(pitch), cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sr = Math.sin(roll), cr = Math.cos(roll);
    const l = [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy, px,
    cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy, py,
    -sp, sr * cp, cr * cp, pz];
    const par = M4A1.parent[i], b = 12 * i;
    if (par < 0) { for (let k = 0; k < 12; k++) BM[b + k] = l[k]; }
    else {
      const a = 12 * par;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
        BM[b + 4 * r + c] = BM[a + 4 * r] * l[c] + BM[a + 4 * r + 1] * l[4 + c] + BM[a + 4 * r + 2] * l[8 + c] + (c === 3 ? BM[a + 4 * r + 3] : 0);
    }
  }
}
function skin() {
  for (const m of skins) {
    const P0 = m.p, pos = m.attr.array;
    for (let k = 0; k < m.n; k++) {
      const b = 12 * P0.bone[k], x = P0.pos[3 * k], y = P0.pos[3 * k + 1], z = P0.pos[3 * k + 2];
      const qx = BM[b] * x + BM[b + 1] * y + BM[b + 2] * z + BM[b + 3];
      const qy = BM[b + 4] * x + BM[b + 5] * y + BM[b + 6] * z + BM[b + 7];
      const qz = BM[b + 8] * x + BM[b + 9] * y + BM[b + 10] * z + BM[b + 11];
      pos[3 * k] = -qy * S; pos[3 * k + 1] = qz * S; pos[3 * k + 2] = -qx * S;
    }
    m.attr.needsUpdate = true;
    m.geo.computeVertexNormals();
  }
}
let anim = 'draw', animT = 0, animLoop = false;
const animTmp = new Float32Array(6 * NB);
function play(name, loop) { anim = name; animT = 0; animLoop = !!loop; }
function animate(dt) {
  const A = AN[anim], n = A.frames.length;
  animT += dt; let t = animT * A.fps;
  if (animLoop) t %= n;
  else if (t >= n - 1) { if (anim !== 'idle') { play('idle', true); return animate(0); } t = n - 1; }
  const i0 = Math.floor(t), f = t - i0, i1 = animLoop ? (i0 + 1) % n : Math.min(i0 + 1, n - 1);
  const fa = A.frames[i0], fb = A.frames[i1];
  for (let k = 0; k < animTmp.length; k++) animTmp[k] = fa[k] + (fb[k] - fa[k]) * f;
  setPose(animTmp); skin();
}


/* ---------------- AK-47 (MDL convertido) ---------------- */
const akGun = new THREE.Group();
akGun.position.set(0.18, -0.05, -0.10);
akGun.rotation.set(0, 0, 0);
gunRoot.add(akGun);
akGun.visible = false;
const akTex = [];
const AK_NB = (typeof AK_MODEL!=='undefined' ? AK_MODEL.parent.length : 0);
const AK_ANIM = (typeof AK_MODEL!=='undefined' ? AK_MODEL.anims : null);
const AK_BM = new Float32Array(AK_NB * 12);
const akSkins = [];
let akAnim = 'draw', akAnimT = 0, akAnimLoop = false;
const akTmp = new Float32Array(6 * AK_NB);
if (typeof AK_MODEL !== 'undefined') {
  WEAPONS.ak.reloadTime = AK_ANIM.reload.frames.length / AK_ANIM.reload.fps;
  AK_MODEL.parts.forEach(p => {
    const akTexIdx=(p.tex>=0&&p.tex<AK_MODEL.tex.length)?p.tex:0;
    const tname=((AK_MODEL.tex[akTexIdx]&&AK_MODEL.tex[akTexIdx].name)||'').toLowerCase();
    // oculta mãos/luvas bugadas do viewmodel
    if (tname.includes('glove') || tname.includes('hand') || tname.includes('finger') || tname.includes('sleeve') || tname.includes('view_skin') || tname.includes('view_finger') || tname.includes('view_glove')) return;
    const n=p.bone.length, geo=new THREE.BufferGeometry();
    const attr=new THREE.BufferAttribute(new Float32Array(n*3),3); attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position',attr);
    geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(p.uv),2));
    const ix=p.idx.slice(); for(let i=0;i<ix.length;i+=3){const q=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=q;}
    geo.setIndex(ix);
    if(!akTex[akTexIdx]){const tx=new THREE.TextureLoader().load('data:image/png;base64,'+AK_MODEL.tex[akTexIdx].png); tx.magFilter=THREE.NearestFilter; tx.encoding=THREE.sRGBEncoding; akTex[akTexIdx]=tx;}
    const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:akTex[akTexIdx],roughness:.55,metalness:.25}));
    mesh.frustumCulled=false; mesh.castShadow=false; akGun.add(mesh); akSkins.push({p,n,attr,geo});
  });
}
function akSetPose(fr){
  for(let i=0;i<AK_NB;i++){const o=6*i,px=fr[o],py=fr[o+1],pz=fr[o+2]; const pitch=fr[o+4],yaw=fr[o+5],roll=fr[o+3];
    const sp=Math.sin(pitch),cp=Math.cos(pitch),sy=Math.sin(yaw),cy=Math.cos(yaw); const sr=Math.sin(roll),cr=Math.cos(roll);
    const l=[cp*cy,sr*sp*cy-cr*sy,cr*sp*cy+sr*sy,px, cp*sy,sr*sp*sy+cr*cy,cr*sp*sy-sr*cy,py, -sp,sr*cp,cr*cp,pz];
    const par=AK_MODEL.parent[i], b=12*i;
    if(par<0){for(let k=0;k<12;k++) AK_BM[b+k]=l[k];}
    else{const a=12*par; for(let r=0;r<3;r++) for(let c=0;c<4;c++) AK_BM[b+4*r+c]=AK_BM[a+4*r]*l[c]+AK_BM[a+4*r+1]*l[4+c]+AK_BM[a+4*r+2]*l[8+c]+(c===3?AK_BM[a+4*r+3]:0);}
  }
}
function akSkin(){for(const m of akSkins){const P0=m.p,pos=m.attr.array; for(let k=0;k<m.n;k++){const b=12*P0.bone[k],x=P0.pos[3*k],y=P0.pos[3*k+1],z=P0.pos[3*k+2]; const qx=AK_BM[b]*x+AK_BM[b+1]*y+AK_BM[b+2]*z+AK_BM[b+3]; const qy=AK_BM[b+4]*x+AK_BM[b+5]*y+AK_BM[b+6]*z+AK_BM[b+7]; const qz=AK_BM[b+8]*x+AK_BM[b+9]*y+AK_BM[b+10]*z+AK_BM[b+11]; pos[3*k]=-qy*S; pos[3*k+1]=qz*S; pos[3*k+2]=-qx*S;} m.attr.needsUpdate=true; m.geo.computeVertexNormals();}}
function akPlay(name,loop){akAnim=name; akAnimT=0; akAnimLoop=!!loop;}
function akAnimate(dt){ if(!AK_ANIM) return; const A=AK_ANIM[akAnim]||AK_ANIM.idle,n=A.frames.length; akAnimT+=dt; let t=akAnimT*A.fps; if(akAnimLoop) t%=n; else if(t>=n-1){ if(akAnim!=='idle'){akPlay('idle',true); return akAnimate(0);} t=n-1; } const i0=Math.floor(t),f=t-i0,i1=akAnimLoop?(i0+1)%n:Math.min(i0+1,n-1); const fa=A.frames[i0],fb=A.frames[i1]; for(let k=0;k<akTmp.length;k++) akTmp[k]=fa[k]+(fb[k]-fa[k])*f; akSetPose(akTmp); akSkin(); }
/* ---------------- pistola USP-S (MDL convertido) ---------------- */
const pistol = new THREE.Group();
pistol.position.set(0.2, -0.17, -0.32);
gunRoot.add(pistol);
pistol.visible = false;

const uspTex = [];
const USP_NB = (typeof USP_MODEL!=='undefined' ? USP_MODEL.parent.length : 0);
const USP_AN = (typeof USP_MODEL!=='undefined' ? USP_MODEL.anims : null);
const USP_BM = new Float32Array(USP_NB * 12);
const uspSkins = [];
let uspAnim = 'draw', uspAnimT = 0, uspAnimLoop = false;
const uspTmp = new Float32Array(6 * USP_NB);

if (typeof USP_MODEL !== 'undefined') {
  WEAPONS.pistol.reloadTime = USP_AN.reload.frames.length / USP_AN.reload.fps;
  USP_MODEL.parts.forEach(p => {
    const n = p.bone.length, geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.uv), 2));
    const ix = p.idx.slice();
    for (let i = 0; i < ix.length; i += 3) { const q = ix[i+1]; ix[i+1]=ix[i+2]; ix[i+2]=q; }
    geo.setIndex(ix);
    const uspTexIdx = (p.tex>=0 && p.tex<USP_MODEL.tex.length) ? p.tex : 0;
    if (!uspTex[uspTexIdx]) {
      const tx = new THREE.TextureLoader().load('data:image/png;base64,' + USP_MODEL.tex[uspTexIdx].png);
      tx.magFilter = THREE.NearestFilter; tx.encoding = THREE.sRGBEncoding;
      uspTex[p.tex] = tx;
    }
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: uspTex[p.tex], roughness: 0.55, metalness: 0.25 }));
    mesh.frustumCulled = false; mesh.castShadow = false;
    pistol.add(mesh);
    uspSkins.push({ p, n, attr, geo });
  });
}

function uspSetPose(fr) {
  for (let i = 0; i < USP_NB; i++) {
    const o = 6 * i, px = fr[o], py = fr[o+1], pz = fr[o+2];
    const pitch = fr[o+4], yaw = fr[o+5], roll = fr[o+3];
    const sp=Math.sin(pitch), cp=Math.cos(pitch), sy=Math.sin(yaw), cy=Math.cos(yaw);
    const sr=Math.sin(roll), cr=Math.cos(roll);
    const l=[cp*cy,sr*sp*cy-cr*sy,cr*sp*cy+sr*sy,px, cp*sy,sr*sp*sy+cr*cy,cr*sp*sy-sr*cy,py, -sp,sr*cp,cr*cp,pz];
    const par=USP_MODEL.parent[i], b=12*i;
    if (par<0) { for (let k=0;k<12;k++) USP_BM[b+k]=l[k]; }
    else {
      const a=12*par;
      for (let r=0;r<3;r++) for (let c=0;c<4;c++)
        USP_BM[b+4*r+c]=USP_BM[a+4*r]*l[c]+USP_BM[a+4*r+1]*l[4+c]+USP_BM[a+4*r+2]*l[8+c]+(c===3?USP_BM[a+4*r+3]:0);
    }
  }
}
function uspSkin() {
  for (const m of uspSkins) {
    const P0=m.p, pos=m.attr.array;
    for (let k=0;k<m.n;k++){
      const b=12*P0.bone[k], x=P0.pos[3*k], y=P0.pos[3*k+1], z=P0.pos[3*k+2];
      const qx=USP_BM[b]*x+USP_BM[b+1]*y+USP_BM[b+2]*z+USP_BM[b+3];
      const qy=USP_BM[b+4]*x+USP_BM[b+5]*y+USP_BM[b+6]*z+USP_BM[b+7];
      const qz=USP_BM[b+8]*x+USP_BM[b+9]*y+USP_BM[b+10]*z+USP_BM[b+11];
      pos[3*k]=-qy*S; pos[3*k+1]=qz*S; pos[3*k+2]=-qx*S;
    }
    m.attr.needsUpdate=true; m.geo.computeVertexNormals();
  }
}
function uspPlay(name,loop){ uspAnim=name; uspAnimT=0; uspAnimLoop=!!loop; }
function uspAnimate(dt){
  if (!USP_AN) return;
  const A=USP_AN[uspAnim]||USP_AN.idle, n=A.frames.length;
  uspAnimT+=dt; let t=uspAnimT*A.fps;
  if (uspAnimLoop) t%=n;
  else if (t>=n-1){ if (uspAnim!=='idle'){ uspPlay('idle',true); return uspAnimate(0);} t=n-1; }
  const i0=Math.floor(t), f=t-i0, i1=uspAnimLoop?(i0+1)%n:Math.min(i0+1,n-1);
  const fa=A.frames[i0], fb=A.frames[i1];
  for (let k=0;k<uspTmp.length;k++) uspTmp[k]=fa[k]+(fb[k]-fa[k])*f;
  uspSetPose(uspTmp); uspSkin();
}

/* ---------------- boca do cano / flash ---------------- */
const m4Muzzle = new THREE.Object3D();
m4Muzzle.position.set(-0.1664, -0.0968, -0.7426);
gun.add(m4Muzzle);
const pistolMuzzle = new THREE.Object3D();
pistolMuzzle.position.set(0, 0.03, -0.212);
pistol.add(pistolMuzzle);
const akMuzzle = new THREE.Object3D();
akMuzzle.position.set(-0.1664, -0.0968, -0.7426);
akGun.add(akMuzzle);

const flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({
  map: softDot, color: 0xffd28a, transparent: true, opacity: 0.95,
  blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
}));
flashSprite.scale.set(0.15, 0.15, 1);
flashSprite.visible = false;
gun.add(flashSprite);
flashSprite.position.copy(m4Muzzle.position);
const flashLight = new THREE.PointLight(0xffb35c, 0, 3.2, 1.6);
flashSprite.add(flashLight);

function setFlashWeapon() {
  if (weapon === 'm4') { gun.add(flashSprite); flashSprite.position.copy(m4Muzzle.position); }
  else if (weapon === 'ak') { akGun.add(flashSprite); flashSprite.position.copy(akMuzzle.position); }
  else { pistol.add(flashSprite); flashSprite.position.copy(pistolMuzzle.position); }
}
function muzzleWorld() {
  const o = weapon === 'm4' ? m4Muzzle : (weapon === 'ak' ? akMuzzle : pistolMuzzle);
  o.updateWorldMatrix(true, false);
  return o.getWorldPosition(new THREE.Vector3());
}

/* ---------------- efeitos ---------------- */
const tracers = [];
const tracerMatBase = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
function tracer(a, b, color, life) {
  let t = tracers.find(x => x.life <= 0);
  if (!t) {
    if (tracers.length >= 28) t = tracers[0];
    else {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial(Object.assign({ color: 0xffffff, opacity: 1 }, tracerMatBase));
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      scene.add(line);
      t = { line, mat, geo, life: 0, max: 1 };
      tracers.push(t);
    }
  }
  const arr = t.geo.attributes.position.array;
  arr[0] = a.x; arr[1] = a.y; arr[2] = a.z;
  arr[3] = b.x; arr[4] = b.y; arr[5] = b.z;
  t.geo.attributes.position.needsUpdate = true;
  t.mat.color.setHex(color);
  t.mat.opacity = 0.9;
  t.life = t.max = life;
  t.line.visible = true;
}

const particles = [];
function particle(pos, vel, color, size, life, grav) {
  if (particles.length > 150) {
    const old = particles.shift();
    scene.remove(old.s); old.s.material.dispose();
  }
  const mat = new THREE.SpriteMaterial({
    map: softDot, color, transparent: true, opacity: 1,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const s = new THREE.Sprite(mat);
  s.position.copy(pos);
  s.scale.setScalar(size);
  scene.add(s);
  particles.push({ s, mat, vel: vel.clone(), life, max: life, grav: grav === undefined ? 1 : grav, size });
}
function blood(point, n) {
  for (let i = 0; i < (n || 7); i++) {
    particle(point, new THREE.Vector3(rnd(-1.6, 1.6), rnd(0.4, 2.2), rnd(-1.6, 1.6)),
      i % 3 === 0 ? 0xff5544 : 0xb11212, rnd(0.025, 0.07), rnd(0.35, 0.7), 1.2);
  }
}
function impactAt(point, normal) {
  const d = new THREE.Mesh(impactGeo, impactMat);
  d.position.copy(point).addScaledVector(normal, 0.006);
  d.lookAt(point.clone().add(normal));
  d.rotateZ(Math.random() * Math.PI);
  d.scale.setScalar(rnd(0.7, 1.5));
  scene.add(d);
  decals.push(d);
  if (decals.length > 90) scene.remove(decals.shift());
  for (let i = 0; i < 3; i++) {
    particle(point, new THREE.Vector3(normal.x * rnd(0.5, 2) + rnd(-0.6, 0.6), normal.y * rnd(0.5, 2) + rnd(0, 1.2), normal.z * rnd(0.5, 2) + rnd(-0.6, 0.6)),
      0xc9c3b7, rnd(0.035, 0.09), rnd(0.25, 0.5), 0.6);
  }
  for (let i = 0; i < 3; i++) {
    particle(point, new THREE.Vector3(rnd(-2.5, 2.5), rnd(0.4, 3), rnd(-2.5, 2.5)), 0xffc36a, rnd(0.012, 0.03), rnd(0.15, 0.35), 1.6);
  }
}
const impactGeo = new THREE.CircleGeometry(0.021, 8);
const impactMat = new THREE.MeshBasicMaterial({
  color: 0x101010, transparent: true, opacity: 0.88, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -4
});
const decals = [];

const blasts = [];
const flashLights = [];
function explosionAt(pos, visualOnly) {
  const sphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.45, 1),
    new THREE.MeshBasicMaterial({ color: 0xffc06a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  sphere.position.copy(pos);
  scene.add(sphere);
  blasts.push({ mesh: sphere, life: 0.38, max: 0.38 });
  const light = new THREE.PointLight(0xffaa55, 3.2, 16, 1.6);
  light.position.copy(pos);
  scene.add(light);
  flashLights.push({ light, life: 0.22 });
  for (let i = 0; i < 22; i++) {
    particle(pos, new THREE.Vector3(rnd(-5, 5), rnd(0.5, 6), rnd(-5, 5)),
      i % 4 === 0 ? 0x333333 : (i % 3 === 0 ? 0xffd27a : 0xff8a3d), rnd(0.05, 0.16), rnd(0.35, 0.8), 0.8);
  }
  const sp = spatial(pos);
  AU.explosion(sp.d, sp.pan);
  if (sp.d < 18) shake = Math.max(shake, 0.9 * (1 - sp.d / 18));
  if (visualOnly) return;

  if (mode === 'solo') {
    for (const b of bots) {
      if (!b.alive) continue;
      const d = b.root.position.distanceTo(pos);
      if (d < 7.5) {
        damageBot(b, 120 * (1 - d / 8.5) + 12, 'body', b.root.position);
      }
    }
  }
  const dSelf = cam.position.distanceTo(pos);
  if (dSelf < 5.2) damagePlayer((5.2 - dSelf) * 17);
  if (mode === 'mp' && remoteAlive && remoteSeen) {
    const d = Math.hypot(remoteTarget.x - pos.x, remoteTarget.z - pos.z);
    if (d < 7.5) netSend({ t: 'hit', d: Math.round(120 * (1 - d / 8.5) + 12) });
  }
  if (mode === 'mp') netSend({ t: 'boom', x: pos.x, y: pos.y, z: pos.z });
  alertBots(pos.x, pos.z, 30);
}

function updateEffects(dt) {
  for (const t of tracers) {
    if (t.life <= 0) continue;
    t.life -= dt;
    if (t.life <= 0) { t.line.visible = false; continue; }
    t.mat.opacity = (t.life / t.max) * 0.9;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.s);
      p.mat.dispose();
      particles.splice(i, 1);
      continue;
    }
    p.s.position.addScaledVector(p.vel, dt);
    p.vel.y -= GRAV * 0.25 * p.grav * dt;
    p.mat.opacity = clamp(p.life / p.max, 0, 1);
    const k = 1 + (1 - p.life / p.max) * 0.6;
    p.s.scale.setScalar(p.size * k);
  }
  for (const b of blasts) {
    b.life -= dt;
    const k = 1 - b.life / b.max;
    b.mesh.scale.setScalar(1 + k * 7);
    b.mesh.material.opacity = (1 - k) * 0.95;
    if (b.life <= 0) { scene.remove(b.mesh); b.mesh.material.dispose(); b.mesh.geometry.dispose(); }
  }
  for (let i = blasts.length - 1; i >= 0; i--) if (blasts[i].life <= 0) blasts.splice(i, 1);
  for (const f of flashLights) {
    f.life -= dt;
    f.light.intensity = Math.max(0, f.life / 0.22) * 3.2;
    if (f.life <= 0) { scene.remove(f.light); }
  }
  for (let i = flashLights.length - 1; i >= 0; i--) if (flashLights[i].life <= 0) flashLights.splice(i, 1);
  if (flashSprite.visible) {
    flashT -= dt;
    if (flashT <= 0) flashSprite.visible = false;
  }
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 30);
}

/* ---------------- tiro do jogador ---------------- */
const ray = new THREE.Raycaster();
const shotNdc = new THREE.Vector2(0, 0);

function currentSpread() {
  const w = WEAPONS[weapon];
  let sp = w.spread;
  if (aimT > 0.01) sp *= lerp(1, 0.28, aimT);
  if (P.crouch > 0.5) sp *= 0.58;
  if (!P.onGround) sp *= 2.6;
  if (isMoving) sp *= lerp(2.1, 1.35, aimT);
  if (weapon === 'm4' && firing) sp *= 1.08;
  return sp;
}
function reload() {
  const w = WEAPONS[weapon], st = WS[weapon];
  if (st.reloading > 0 || st.ammo >= w.mag || st.reserve <= 0) return;
  st.reloading = w.reloadTime;
  aiming = false; try{document.getElementById('aimBtn').classList.remove('on')}catch(e){}
  if (weapon === 'm4') play('reload', false);
  if (weapon === 'ak') akPlay('reload', false);
  if (weapon === 'pistol' && typeof uspPlay === 'function') uspPlay('reload', false);
  AU.reload(weapon === 'm4' ? 'm4' : 'pistol');
  updateHud();
}
function finishReload() {
  const w = WEAPONS[weapon], st = WS[weapon];
  const take = Math.min(w.mag - st.ammo, st.reserve);
  st.ammo += take; st.reserve -= take;
  st.reloading = 0;
  updateHud();
}
function switchWeapon(next, force) {
  if (!WEAPONS[next]) return;
  if (!force && next === weapon) return;
  for (const k of ['m4', 'pistol']) WS[k].reloading = 0;
  weapon = next;
  gun.visible = next === 'm4';
  akGun.visible = next === 'ak';
  pistol.visible = next === 'pistol';
  setFlashWeapon();
  if (next === 'm4') play('draw', false);
  else if (next === 'ak') akPlay('draw', false);
  else { pistolDraw = 0.38; if (typeof uspPlay==='function') uspPlay('draw', false); }
  equipT = 0.3;
  AU.click();
  updateHud();
}
function primaryWeapon() { if (mode==='mp') return mySlot===1 ? 'ak' : 'm4'; return playerTeam==='terror' ? 'ak' : 'm4'; }
function toggleWeapon() { const p = primaryWeapon(); switchWeapon(weapon === 'pistol' ? p : 'pistol'); }

function tryShoot(now) {
  const w = WEAPONS[weapon], st = WS[weapon];
  if (!playing || paused || (mode === 'mp' && !mpAlive)) return;
  if (equipT > 0 || st.reloading > 0) return;
  if (!w.auto && !semiLatch) return;
  if (now - lastShot < 60 / w.rpm) return;
  if (st.ammo <= 0) {
    if (now - (tryShoot.emptyAt || 0) > 0.35) { AU.empty(); tryShoot.emptyAt = now; }
    if (st.reserve > 0) reload();
    return;
  }
  lastShot = now;
  if (!w.auto) semiLatch = false;
  st.ammo--;
  kick = 1; flashT = 0.05; equipT = 0;
  shotsFired++;

  const sp = currentSpread();
  shotNdc.set(rnd(-sp, sp), rnd(-sp, sp));
  cam.updateMatrixWorld();
  ray.setFromCamera(shotNdc, cam);
  const targets = mode === 'mp' && remoteAlive ? hit.concat(remoteMeshes) : hit;
  const h = ray.intersectObjects(targets, false)[0];
  const origin = muzzleWorld();
  let end;

  if (h) {
    end = h.point.clone();
    let part = h.object.userData.part || 'body';
    if (h.object.userData.botRef && (h.object.userData.isSkinnedBot || !h.object.userData.part)) {
      const by = h.object.userData.botRef.root.position.y;
      if (h.point.y >= by + 1.38) part = 'head';
      else if (h.point.y <= by + 0.72) part = 'leg';
      else part = 'body';
    } else if (h.object.userData.isSkinnedRemote) {
      const ry = (typeof remoteRoot !== 'undefined' && remoteRoot) ? remoteRoot.position.y : 0;
      if (h.point.y >= ry + 1.38) part = 'head';
      else if (h.point.y <= ry + 0.72) part = 'leg';
      else part = 'body';
    }
    const dmg = part === 'head' ? w.dmgHead : (part === 'leg' ? w.dmgLeg : w.dmgBody);
    if (h.object.userData.botRef) {
      shotsHit++;
      damageBot(h.object.userData.botRef, dmg, part, h.point);
      hitmarker(part === 'head');
    } else if (h.object.userData.remote) {
      shotsHit++;
      netSend({ t: 'hit', d: dmg, part });
      hitmarker(part === 'head');
    } else {
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      impactAt(h.point, n);
    }
  } else {
    end = origin.clone().add(ray.ray.direction.clone().multiplyScalar(90));
  }
  tracer(origin, end, 0xffd27a, 0.055);
  particle(origin, new THREE.Vector3(rnd(-.3, .3), rnd(0, .4), rnd(-.3, .3)), 0xd8d2c6, 0.06, 0.3, 0.2);
  flashSprite.material.rotation = Math.random() * Math.PI;
  flashSprite.scale.setScalar(rnd(0.11, 0.17));
  flashSprite.visible = true;
  flashLight.intensity = 1.8;
  AU.shot(w.sound, 0);
  if (mode === 'mp') {
    const d = ray.ray.direction;
    netSend({ t: 'shot', x: origin.x, y: origin.y, z: origin.z, dx: d.x, dy: d.y, dz: d.z });
  }

  if (weapon === 'pistol') pistolKick = 1;
  P.pitch = clamp(P.pitch + (weapon === 'm4' ? 0.004 : 0.0055), -1.5, 1.5);
  viewKick = Math.min(0.13, viewKick + (weapon === 'm4' ? 0.02 : 0.026));
  alertBots(P.x, P.z, 28);
  updateHud();
}
let pistolKick = 0;

/* ---------------- granadas ---------------- */
const grenadeMeshes = [];
const grenadeMat = new THREE.MeshStandardMaterial({ color: 0x39452a, metalness: 0.25, roughness: 0.75 });

function throwGrenade() {
  if (!playing || paused || grenades <= 0) return;
  if (mode === 'mp' && !mpAlive) return;
  grenades--;
  const dir = cam.getWorldDirection(new THREE.Vector3());
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), grenadeMat);
  const pos = cam.position.clone().addScaledVector(dir, 0.45);
  pos.y -= 0.08;
  mesh.position.copy(pos);
  mesh.castShadow = true;
  scene.add(mesh);
  grenadeMeshes.push({
    mesh, pos,
    vel: dir.clone().multiplyScalar(9.5).add(new THREE.Vector3(rnd(-0.6, 0.6), 3.6, rnd(-0.6, 0.6))),
    fuse: 2.35, bounces: 0
  });
  AU.click();
  updateHud();
}
function updateGrenades(dt) {
  for (let i = grenadeMeshes.length - 1; i >= 0; i--) {
    const g = grenadeMeshes[i];
    g.fuse -= dt;
    g.vel.y -= GRAV * 0.9 * dt;
    const y0 = g.pos.y;
    const nx = g.pos.x + g.vel.x * dt, nz = g.pos.z + g.vel.z * dt;
    if (!mapBlocked(g.pos.x, g.pos.z, g.vel.x * dt, 0, 0.12, g.pos.y)) g.pos.x = nx;
    else g.vel.x *= -0.42;
    if (!mapBlocked(g.pos.x, g.pos.z, 0, g.vel.z * dt, 0.12, g.pos.y)) g.pos.z = nz;
    else g.vel.z *= -0.42;
    g.pos.y += g.vel.y * dt;
    const gy = groundAt(g.pos.x, g.pos.z, g.pos.y + 0.4);
    if (gy !== null && g.pos.y < gy + 0.075 && g.vel.y < 0) {
      g.pos.y = gy + 0.075;
      g.vel.y *= -0.42;
      g.vel.x *= 0.72; g.vel.z *= 0.72;
      g.bounces++;
      if (Math.abs(g.vel.y) < 0.6 || g.bounces > 4) g.vel.y = 0;
    }
    if (g.pos.y < y0 - 20) g.fuse = 0;
    g.mesh.position.copy(g.pos);
    g.mesh.rotation.x += dt * 8;
    g.mesh.rotation.y += dt * 5;
    if (g.fuse <= 0) {
      scene.remove(g.mesh);
      grenadeMeshes.splice(i, 1);
      explosionAt(g.pos.clone());
    }
  }
}
function resetWeapons() {
  for (const k of ['m4', 'ak', 'pistol']) {
    const w = WEAPONS[k], st = WS[k];
    st.ammo = w.mag; st.reserve = Math.floor(w.reserveMax * 0.8); st.reloading = 0;
  }
  grenades = 2;
  weapon = primaryWeapon();
  gun.visible = weapon === 'm4'; akGun.visible = weapon === 'ak'; pistol.visible = false;
  setFlashWeapon();
  if (weapon==='ak') akPlay('draw',false); else play('draw',false);
  equipT = 0.4;
  pistolDraw = 0;
  aiming = false; aimT = 0; try{document.getElementById('aimBtn').classList.remove('on')}catch(e){}
  updateHud();
}

function updateWeaponView(dt) {
  if (equipT > 0) equipT = Math.max(0, equipT - dt);
  kick = Math.max(0, kick - dt * 9);
  pistolKick = Math.max(0, pistolKick - dt * 10);
  pistolDraw = Math.max(0, pistolDraw - dt);

  const canAim = playing && !paused && (mode === 'solo' || mpAlive) && WS[weapon].reloading <= 0 && equipT <= 0;
  const wantAim = aiming && canAim;
  aimT = lerp(aimT, wantAim ? 1 : 0, 1 - Math.exp(-dt * 14));

  const bobAmt = isMoving ? Math.sin(bobT) : Math.sin(bobT * 0.4) * 0.25;
  const hipBob = lerp(1, 0.18, aimT);
  const bob = bobAmt * hipBob;

  if (weapon === 'm4' || weapon === 'ak') {
    if (weapon === 'ak') akAnimate(dt); else animate(dt);
    const g = weapon === 'ak' ? akGun : gun;
    const hip = weapon === 'ak' ? {
      x: 0.24 + bob * 0.004,
      y: -0.045 + Math.abs(bob) * 0.005 - P.crouch * 0.015,
      z: -0.11 + kick * 0.022 + (equipT > 0 ? -0.1 * equipT : 0)
    } : {
      x: 0.22 + bob * 0.004,
      y: -0.02 + Math.abs(bob) * 0.005 - P.crouch * 0.015,
      z: -0.14 + kick * 0.022 + (equipT > 0 ? -0.1 * equipT : 0)
    };
    const ads = weapon === 'ak'
      ? { x: 0.0, y: -0.068, z: -0.10 + kick * 0.006 }
      : { x: 0.0, y: -0.058, z: -0.085 + kick * 0.008 };
    g.position.set(lerp(hip.x, ads.x, aimT), lerp(hip.y, ads.y, aimT), lerp(hip.z, ads.z, aimT));
    g.rotation.z = lerp(bob * 0.006, 0, aimT);
    g.rotation.x = lerp(0, 0, aimT);
    g.rotation.y = lerp(weapon === 'ak' ? -0.18 : 0, 0, aimT);
  } else {
    uspAnimate(dt);
    const drawK = pistolDraw > 0 ? (pistolDraw / 0.38) : 0;
    const hip = {
      x: 0.22 + bob * 0.004,
      y: -0.02 + Math.abs(bob) * 0.005 - P.crouch * 0.015 - drawK * 0.08,
      z: -0.14 + pistolKick * 0.02 + (equipT > 0 ? -0.1 * equipT : 0)
    };
    const ads = { x: 0.0, y: -0.06, z: -0.085 + pistolKick * 0.008 };
    pistol.position.set(lerp(hip.x, ads.x, aimT), lerp(hip.y, ads.y, aimT), lerp(hip.z, ads.z, aimT));
    pistol.rotation.z = lerp(bob * 0.006, 0, aimT);
    pistol.rotation.x = lerp(0, 0, aimT);
    pistol.rotation.y = lerp(0, 0, aimT);
  }

  if (WS[weapon].reloading > 0) {
    WS[weapon].reloading -= dt;
    if (WS[weapon].reloading <= 0) finishReload();
  }
}
