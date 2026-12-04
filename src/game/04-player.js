/* =========================================================================
   JOGADOR, MOVIMENTO, COMBATE SOLO, RODADAS, HUD E PICKUPS
   ========================================================================= */

let mode = 'solo';
let playing = false, paused = true;
let playerHP = 100, invuln = 0;
let firing = false, aiming = false, aimT = 0, isMoving = false;
let viewKick = 0, shake = 0;
let bobT = 0, stepAcc = 0, stepSide = 0;
let roundNo = 1, score = 0, kills = 0, headshots = 0;
let waveActive = false, intermission = 0;
let bannerT = 0;
let pingMs = 0;

/* estado multijogador compartilhado com o módulo de rede */
let mpAlive = true, mpStarted = false, mpRespawnT = 0;
let myKills = 0, myDeaths = 0;
let remoteSeen = false, remoteAlive = false, remoteHp = 100;
let remoteYaw = 0, remotePitch = 0;
const remoteTarget = new THREE.Vector3();
let mpAwaitLaunch = false;

const P = { x: MAP_PLAYER_START[0], y: MAP_PLAYER_START[1], z: MAP_PLAYER_START[2], yaw: 0, pitch: 0, vy: 0, onGround: true, crouch: 0 };
let eyeH = EYE;
const keys = {};
const joy = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
let touchCrouch = false;

/* ---------------- spawn / movimento ---------------- */
function pickSpawn(team, slot) {
  const arr = team === 'terror' ? SPAWN_TERROR : SPAWN_POLICE;
  const i = Math.abs((slot || 0)) % arr.length;
  const sp = arr[i] || MAP_PLAYER_START;
  return (typeof safeSpawnPoint==='function') ? safeSpawnPoint(sp) : sp;
}
function spawnPlayer(team, slot) {
  const sp = pickSpawn(team || (mode === 'mp' ? (mySlot === 1 ? 'terror' : 'police') : playerTeam), slot || 0);
  P.x = sp[0]; P.z = sp[2];
  const g = groundAt(P.x, P.z, sp[1] + 1.5);
  P.y = g === null ? sp[1] : g;
  P.vy = 0; P.onGround = true; P.crouch = 0;
  const center = team === 'terror' ? SPAWN_POLICE[0] : SPAWN_TERROR[0];
  P.yaw = Math.atan2(center[0] - P.x, center[2] - P.z);
  P.pitch = 0;
}
function collide() {
  P.x = Math.max(-88, Math.min(18, P.x));
  P.z = Math.max(-51, Math.min(35, P.z));
}
function updateMovement(dt) {
  if (!playing || paused) return;
  if (mode === 'mp' && !mpAlive) return;

  let f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joy.dy;
  let s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.dx;
  const wantCr = IS_TOUCH ? touchCrouch : !!(keys.ControlLeft || keys.ControlRight || keys.KeyC);
  P.crouch = lerp(P.crouch, wantCr ? 1 : 0, Math.min(1, dt * 10));

  if (!f && !s) {
    isMoving = false;
    return;
  }
  const len = Math.hypot(f, s);
  if (len < 0.001) { isMoving = false; return; }
  const k = Math.min(1, len);
  f = f / len * k; s = s / len * k;

  const sprint = !wantCr && f > 0.25 && (keys.ShiftLeft || keys.ShiftRight || (IS_TOUCH && Math.hypot(joy.dx, joy.dy) > 0.82));
  const speed = wantCr ? 1.55 : (sprint ? 4.9 : 3.35);
  const sp = speed * dt;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  const dx = (-sy * f + cy * s) * sp;
  const dz = (-cy * f - sy * s) * sp;
  let moved = false;
  if (!mapBlocked(P.x, P.z, dx, 0, 0.42, P.y + 0.45)) { P.x += dx; moved = true; }
  if (!mapBlocked(P.x, P.z, 0, dz, 0.42, P.y + 0.45)) { P.z += dz; moved = true; }
  collide();
  isMoving = moved;
  if (moved && P.onGround) {
    stepAcc += sp;
    const lim = sprint ? 2.15 : (wantCr ? 1.15 : 1.75);
    if (stepAcc > lim) {
      stepAcc = 0;
      stepSide = (stepSide + 1) % 2;
      AU.step(sprint);
    }
  }
}
function groundStep(dt) {
  const g = groundAt(P.x, P.z, P.y + 1.45);
  if (g === null) { P.y = Math.max(-5, P.y - dt * 4); return; }
  if (P.onGround && g >= P.y - 0.06 && g <= P.y + 0.48) {
    P.y = g; P.vy = 0;
    return;
  }
  P.vy -= GRAV * dt;
  P.y += P.vy * dt;
  if (P.y <= g) {
    if (!P.onGround && P.vy < -4) AU.step(true);
    P.y = g; P.vy = 0; P.onGround = true;
  } else {
    P.onGround = false;
  }
}
function updatePlayerView(dt) {
  const targetEye = P.crouch > 0.5 ? 1.16 : EYE;
  eyeH = lerp(eyeH, targetEye, Math.min(1, dt * 11));
  const speedBob = isMoving ? (P.crouch > 0.5 ? 5 : 9) : 2.2;
  bobT += dt * speedBob;
  const bobY = isMoving && P.onGround ? Math.abs(Math.sin(bobT)) * 0.018 : 0;
  const bobX = isMoving && P.onGround ? Math.sin(bobT) * 0.012 : 0;

  viewKick = lerp(viewKick, 0, Math.min(1, dt * 9));
  shake = Math.max(0, shake - dt * 2.2);

  const targetFov = 72 - aimT * 20;
  if (Math.abs(cam.fov - targetFov) > 0.01) { cam.fov = targetFov; cam.updateProjectionMatrix(); }
  document.body.classList.toggle('aiming', aimT > 0.35);

  cam.position.set(P.x, P.y + eyeH + bobY, P.z);
  cam.rotation.y = P.yaw + (shake > 0 ? rnd(-1, 1) * shake * 0.012 : 0);
  cam.rotation.x = clamp(P.pitch + viewKick, -1.55, 1.55) + (shake > 0 ? rnd(-1, 1) * shake * 0.01 : 0);
  cam.rotation.z = bobX * 0.15 + (shake > 0 ? rnd(-0.5, 0.5) * shake * 0.01 : 0);

  gunRoot.position.copy(cam.position);
  gunRoot.quaternion.copy(cam.quaternion);
  gunRoot.updateMatrixWorld(true);
}

/* ---------------- dano / morte ---------------- */
function flashHurt() {
  const h = $('hurt');
  h.style.opacity = '1';
  clearTimeout(flashHurt.t);
  flashHurt.t = setTimeout(() => { h.style.opacity = '0'; }, 170);
}
function showDeathFx() {
  const el = $('deathFx');
  if (!el) return;
  el.classList.remove('show');
  // reflow para reiniciar animação
  void el.offsetWidth;
  el.classList.add('show');
  try { AU.churchBell(); } catch (e) { }
}
function hideDeathFx() { const el = $('deathFx'); if (el) el.classList.remove('show'); }
function damagePlayer(amount) {
  if (!playing || invuln > 0) return;
  if (paused && mode !== 'mp') return;
  if (mode === 'mp' && !mpAlive) return;
  playerHP = Math.max(0, playerHP - amount);
  flashHurt();
  AU.hurt();
  shake = Math.max(shake, 0.35);
  updateHud();
  if (playerHP <= 0) {
    if (mode === 'solo') soloDeath();
    else mpDie();
  }
}
function damageBot(bot, amount, part, point) {
  if (!bot || !bot.alive) return;
  bot.hp -= amount;
  bot.flinch = 0.3;
  bot.alertT = 8;
  bot.sees = true;
  bot.lastSeen = { x: P.x, y: P.y, z: P.z };
  bot.state = 'attack';
  bot.aimT = Math.max(bot.aimT, 0.2);
  blood(point || bot.root.position, part === 'head' ? 13 : 7);
  if (bot.hp <= 0) {
    killBot(bot, part);
  } else if (bot.voiceT <= 0 && Math.random() < 0.22) {
    playBotVoice(bot, 'attacking_enemies');
    bot.voiceT = rnd(6, 10);
  }
}
function killBot(bot, part) {
  bot.alive = false;
  bot.state = 'dead';
  bot.deadT = 0;
  bot.baseY = bot.root.position.y;
  bot.root.rotation.x = 0;
  bot.root.rotation.z = 0;
  bot.flash.visible = false;
  removeBotHit(bot);
  const hs = part === 'head';
  kills++;
  if (hs) headshots++;
  const pts = 100 + (hs ? 50 : 0) + (roundNo - 1) * 10;
  score += pts;
  feed('VOCÊ <span style="opacity:.5">›</span> BOT ' + bot.index + (hs ? ' <span class="hs">HS</span>' : '') + ' <span style="color:#ffe08a">+' + pts + '</span>');
  playBotVoice(bot, 'enemy_down');
  AU.kill();
  updateHud();
  if (bots.every(b => !b.alive)) waveCleared();
}
function soloDeath() {
  playing = false; paused = true; firing = false; aiming = false; aimT = 0;
  playerHP = 0;
  $('lowhp').classList.remove('on');
  updateHud();
  showDeathFx();
  if (document.exitPointerLock) document.exitPointerLock();
  let best = 0;
  try { best = parseInt(localStorage.getItem('cs23_best') || '0', 10) || 0; } catch (e) { }
  let record = false;
  if (score > best) { best = score; record = true; try { localStorage.setItem('cs23_best', String(score)); } catch (e) { } }
  setTimeout(() => {
    showEnd('VOCÊ FOI ELIMINADO', 'ROUND ' + roundNo + (record ? ' · NOVO RECORDE!' : ''), score,
      'Abates: ' + kills + ' · Headshots: ' + headshots + '<br>Precisão: ' + (shotsFired ? Math.round(shotsHit / shotsFired * 100) : 0) + '% · Recorde: ' + best,
      true);
  }, 2200);
}
function showEnd(title, sub, big, stats, retry) {
  $('menu').classList.add('hidden');
  $('endTitle').textContent = title;
  $('endSub').innerHTML = sub || '';
  $('endScore').textContent = big || '';
  $('endStats').innerHTML = stats || '';
  $('endAgain').style.display = retry ? 'block' : 'none';
  $('end').classList.add('show');
}

/* ---------------- rodadas ---------------- */
function resetBot(b, index) {
  const botTeam = (typeof playerTeam!=='undefined' && playerTeam==='terror') ? 'police' : 'terror';
  const arr = botTeam==='terror' ? SPAWN_TERROR : SPAWN_POLICE;
  const pick = index===1 ? 0 : Math.floor(arr.length/2);
  const sp0 = arr[pick % arr.length] || MAP_PLAYER_START;
  const sp = (typeof safeSpawnPoint==='function') ? safeSpawnPoint(sp0) : sp0;
  if (b.team !== botTeam) { b.team = botTeam; if (typeof attachSoldier==='function' && soldierTpl) attachSoldier(b); }
  b.hp = 100 + Math.min(30, (roundNo - 1) * 5);
  b.maxHp = b.hp;
  b.diff = 1 + (roundNo - 1) * 0.1;
  b.alive = true;
  b.state = 'patrol';
  b.path = null; b.pi = 0; b.lastSeen = null; b.replanT = 0;
  b.alertT = 0; b.aimT = 0; b.shootT = rnd(0.8, 2); b.burst = 0; b.burstT = 0;
  b.flinch = 0; b.walkT = rnd(0, 6); b.voiceT = 0; b.deadT = 0;
  b.baseY = sp[1]; b.flashT = 0; b.flash.visible = false;
  b.losT = rnd(0, 0.13); b.sees = false;
  b.strafeDir = Math.random() < 0.5 ? -1 : 1; b.strafeT = rnd(0.5, 1.5);
  b.root.position.set(sp[0], sp[1], sp[2]);
  b.root.rotation.set(0, rnd(0, Math.PI * 2), 0);
  b.root.visible = true;
  if (b.legs.length >= 2) { b.legs[0].rotation.x = 0; b.legs[1].rotation.x = 0; }
  addBotHit(b);
}
function spawnWave() {
  const count = 2;
  for (const b of bots) {
    if (b.index <= count) resetBot(b, b.index);
    else { b.alive = false; b.root.visible = false; removeBotHit(b); }
  }
  waveActive = true;
  updateHud();
}
function waveCleared() {
  if (!waveActive) return;
  waveActive = false;
  const bonus = 200 * roundNo;
  score += bonus;
  playerHP = Math.min(100, playerHP + 25);
  for (const k of ['m4', 'pistol']) {
    const w = WEAPONS[k], st = WS[k];
    st.reserve = Math.min(w.reserveMax, st.reserve + 60);
  }
  grenades = Math.min(3, grenades + 1);
  intermission = 4.5;
  showBanner('ROUND ' + roundNo + ' LIMPO', '+' + bonus + ' PTS · PRÓXIMO EM 4s', 2300);
  updateHud();
}
function updateRound(dt) {
  if (intermission > 0) {
    intermission -= dt;
    if (intermission <= 0) {
      roundNo++;
      spawnWave();
      showBanner('ROUND ' + roundNo, Math.min(MAX_BOTS, 6 + (roundNo - 1) * 2) + ' INIMIGOS', 1500);
    }
  }
}
function startSolo() {
  AU.resume();
  mode = 'solo'; mpStarted = false;
  playing = true; paused = false; firing = false;
  roundNo = 1; score = 0; kills = 0; headshots = 0;
  shotsFired = 0; shotsHit = 0;
  playerHP = 100; invuln = 1.5; waveActive = false; intermission = 0;
  shake = 0; viewKick = 0;
  spawnPlayer();
  resetWeapons();
  spawnWave();
  setPickupsVisible(true);
  if (typeof hideDeathFx==='function') hideDeathFx();
  $('lobby').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('end').classList.remove('show');
  $('bQuit').classList.remove('hidden');
  $('netinfo').textContent = '';
  $('ping').textContent = '';
  $('killfeed').innerHTML = '';
  updateHud();
  showBanner('ROUND 1', '2 INIMIGOS', 1500);
  if (!IS_TOUCH) canvas.requestPointerLock();
  lastShot = -1;
  prev = performance.now() / 1000;
}

/* ---------------- pickups ---------------- */
const pickups = [];
function makePickup(type, x, y, z) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.3, 0.42),
    new THREE.MeshStandardMaterial({ color: type === 'ammo' ? 0x34402a : 0x4a2222, roughness: 0.7, metalness: 0.15 })
  );
  group.add(base);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.07, 0.44),
    new THREE.MeshBasicMaterial({ color: type === 'ammo' ? 0x9bff5a : 0xff5a5a })
  );
  stripe.position.y = 0.06;
  group.add(stripe);
  const glyph = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.17),
    new THREE.MeshBasicMaterial({ color: type === 'ammo' ? 0xd6ffb0 : 0xffc0c0, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  glyph.position.set(0, 0.17, 0);
  glyph.rotation.x = -Math.PI / 2;
  group.add(glyph);
  group.position.set(x, y + 0.32, z);
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  scene.add(group);
  const p = { type, group, baseY: y + 0.32, active: true, respawn: 0 };
  pickups.push(p);
  return p;
}
(function initPickups() {
  const pts = (typeof MAP_SPAWNS !== 'undefined' && MAP_SPAWNS.length) ? MAP_SPAWNS : [MAP_PLAYER_START];
  const pick = i => pts[i % pts.length];
  makePickup('ammo', pick(0)[0], pick(0)[1], pick(0)[2]);
  makePickup('med',  pick(1)[0], pick(1)[1], pick(1)[2]);
  makePickup('ammo', pick(2)[0], pick(2)[1], pick(2)[2]);
  makePickup('med',  pick(3)[0], pick(3)[1], pick(3)[2]);
})();
function updatePickups(dt) {
  for (const p of pickups) {
    if (!p.active) {
      p.respawn -= dt;
      if (p.respawn <= 0) { p.active = true; p.group.visible = true; }
      continue;
    }
    p.group.rotation.y += dt * 1.2;
    p.group.position.y = p.baseY + Math.sin(performance.now() / 500 + p.baseY) * 0.045;
    const d = Math.hypot(P.x - p.group.position.x, P.z - p.group.position.z);
    if (d > 1.05) continue;
    if (p.type === 'ammo') {
      let took = false;
      for (const k of ['m4', 'pistol']) {
        const w = WEAPONS[k], st = WS[k];
        if (st.reserve < w.reserveMax) { st.reserve = Math.min(w.reserveMax, st.reserve + 50); took = true; }
      }
      if (took) {
        p.active = false; p.group.visible = false; p.respawn = 26;
        feed('MUNIÇÃO <span style="color:#9bff5a">+50</span>');
        AU.pickup(false);
        updateHud();
      }
    } else if (playerHP < 100) {
      playerHP = Math.min(100, playerHP + 40);
      p.active = false; p.group.visible = false; p.respawn = 26;
      feed('VIDA <span style="color:#ff8a8a">+40</span>');
      AU.pickup(true);
      updateHud();
    }
  }
}
function setPickupsVisible(v) { for (const p of pickups) p.group.visible = v && p.active; }

/* ---------------- HUD / feedback ---------------- */
function updateHud() {
  const w = WEAPONS[weapon], st = WS[weapon];
  $('ammo').innerHTML = st.ammo + '<small>/ ' + st.reserve + '</small>';
  $('wname').textContent = w.name + (st.reloading > 0 ? ' · RECARREGANDO' : '');
  $('nadeHud').textContent = 'HE × ' + grenades;
  $('hpNum').textContent = Math.max(0, Math.ceil(playerHP));
  const pct = clamp(playerHP, 0, 100);
  const fill = $('hpFill');
  fill.style.width = pct + '%';
  fill.classList.toggle('low', playerHP <= 35);
  $('lowhp').classList.toggle('on', playerHP <= 30 && playing && (mode === 'solo' || mpAlive));
  if (mode === 'solo') {
    $('roundLabel').textContent = roundNo;
    $('enemyCount').textContent = bots.filter(b => b.alive).length;
    $('scoreLabel').textContent = score + ' pts';
  } else {
    $('roundLabel').textContent = 'ON';
    $('enemyCount').textContent = remoteSeen ? (remoteAlive ? Math.max(0, Math.ceil(remoteHp)) : '0') : '—';
    $('scoreLabel').textContent = 'K ' + myKills + ' / D ' + myDeaths;
  }
  $('ping').textContent = mode === 'mp' && pingMs ? pingMs + ' ms' : '';
  $('cross').style.opacity = (playing && !paused) ? '1' : '0.25';
}
function feed(html) {
  const d = document.createElement('div');
  d.className = 'kf';
  d.innerHTML = html;
  const kf = $('killfeed');
  kf.appendChild(d);
  while (kf.children.length > 5) kf.removeChild(kf.firstChild);
  setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .4s'; setTimeout(() => d.remove(), 450); }, 4200);
}
function hitmarker(head) {
  const h = $('hitmarker');
  h.classList.add('show');
  h.classList.toggle('head', !!head);
  clearTimeout(hitmarker.t);
  hitmarker.t = setTimeout(() => h.classList.remove('show'), 95);
  AU.hit(!!head);
}
function showBanner(title, sub, ms) {
  const b = $('banner');
  b.innerHTML = title + (sub ? '<small>' + sub + '</small>' : '');
  b.classList.add('show');
  bannerT = (ms || 1600) / 1000;
}
function updateUi(dt) {
  if (bannerT > 0) {
    bannerT -= dt;
    if (bannerT <= 0) $('banner').classList.remove('show');
  }
  const gap = 4 + currentSpread() * 1250;
  const c = $('cross');
  const cur = parseFloat(c.style.getPropertyValue('--gap')) || 0;
  if (Math.abs(cur - gap) > 0.3) c.style.setProperty('--gap', gap.toFixed(1) + 'px');
}
