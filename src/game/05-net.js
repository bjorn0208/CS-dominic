/* =========================================================================
   MULTIJOGADOR (WebSocket + salas), avatar remoto e sincronização
   ========================================================================= */

const remoteMeshes = [];
const remoteRoot = new THREE.Group();
remoteRoot.rotation.order = 'YXZ';
let remoteLegs = [];
let remoteModel = null, remoteMixer = null, remoteActions = {}, remoteMoving = false;

function buildProceduralRemote() {
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.27), botMats.vest);
  torso.position.y = 0.98; torso.userData.part = 'body'; remoteRoot.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), botMats.head);
  head.position.y = 1.42; head.userData.part = 'head'; remoteRoot.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), botMats.body);
  helmet.position.y = 1.49; helmet.userData.part = 'head'; remoteRoot.add(helmet);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.2), botMats.body);
    leg.position.set(side * 0.13, 0.39, 0); leg.userData.part = 'leg';
    remoteRoot.add(leg); remoteLegs.push(leg);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.15), botMats.body);
    arm.position.set(side * 0.31, 1.0, 0.03); arm.rotation.z = side * 0.18;
    arm.userData.part = 'body'; remoteRoot.add(arm);
  }
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.68), botMats.gun);
  rifle.position.set(0.18, 0.93, -0.36); rifle.userData.part = 'body';
  remoteRoot.add(rifle);
}

function attachSoldierRemote() {
  if (typeof soldierTpl === 'undefined' || !soldierTpl) return;
  if (remoteModel) { remoteRoot.remove(remoteModel); remoteModel = null; }
  remoteMeshes.length = 0;
  remoteLegs = [];
  for (let i = remoteRoot.children.length - 1; i >= 0; i--) remoteRoot.remove(remoteRoot.children[i]);
  const model = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(soldierTpl) : soldierTpl.clone(true);
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.frustumCulled = false;
      o.userData.remote = true; o.userData.isSkinnedRemote = true;
      remoteMeshes.push(o);
    }
  });
  const wrap = new THREE.Group();
  wrap.rotation.y = 0;
  wrap.add(model);
  remoteModel = wrap;
  remoteRoot.add(wrap);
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
      gunG.scale.setScalar(100);
      gunG.position.set(2, 8, 2);
      gunG.rotation.set(-Math.PI/2, Math.PI/2, 0);
      hand.add(gunG);
    }
  } catch(e){}
  remoteMixer = new THREE.AnimationMixer(model);
  remoteActions = {};
  for (const clip of (typeof soldierAnims !== 'undefined' ? soldierAnims : []) || []) {
    const a = remoteMixer.clipAction(clip);
    if (clip.name === 'Idle') { a.setLoop(THREE.LoopRepeat); a.play(); remoteActions.idle = a; }
    if (clip.name === 'Walk') { a.setLoop(THREE.LoopRepeat); a.enabled = true; a.setEffectiveWeight(0); a.play(); remoteActions.walk = a; }
    if (clip.name === 'Run') { a.setLoop(THREE.LoopRepeat); a.enabled = true; a.setEffectiveWeight(0); a.play(); remoteActions.run = a; }
  }
}

(function makeRemoteAvatar() {
  if (typeof soldierTpl !== 'undefined' && soldierTpl) attachSoldierRemote();
  else buildProceduralRemote();
  remoteRoot.traverse(o => { if (o.isMesh) { o.userData.remote = true; if (!remoteMeshes.includes(o)) remoteMeshes.push(o); } });
  remoteRoot.visible = false;
  scene.add(remoteRoot);
})();

let ws = null, wsGen = 0, wsIntentional = false;
let roomCode = '', mySlot = 0, netConnected = false;
let localReady = false, remoteReady = false;
let sendT = 0, pingT = 0;
let remoteKills = 0, remoteDeaths = 0;
const mpMsgEl = () => $('roomStatus');

function setLobbyStatus(t) { $('lobbyStatus').textContent = t || ''; }
function setRoomStatus(html) { $('roomStatus').innerHTML = html; }

function showMainPanel() {
  $('lobby').classList.remove('hidden');
  $('lobbyMain').classList.remove('hidden');
  $('lobbyOnline').classList.add('hidden');
  $('onlineConnect').classList.remove('hidden');
  $('roomPanel').classList.add('hidden');
}
function showOnlinePanel() {
  $('lobby').classList.remove('hidden');
  $('lobbyMain').classList.add('hidden');
  $('lobbyOnline').classList.remove('hidden');
  $('onlineConnect').classList.remove('hidden');
  $('roomPanel').classList.add('hidden');
}
function showRoomPanel() {
  $('onlineConnect').classList.add('hidden');
  $('roomPanel').classList.remove('hidden');
  $('roomCode').textContent = roomCode;
  const link = inviteLink();
  $('inviteLink').value = link || 'Abra o jogo pelo servidor para gerar o link.';
  $('hostQr').innerHTML = '';
  if (window.QRCode && link) {
    try {
      new QRCode($('hostQr'), { text: link, width: 190, height: 190, correctLevel: QRCode.CorrectLevel.M });
    } catch (e) { }
  }
}
function inviteLink() {
  if (location.protocol === 'file:') return '';
  try {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('sala', roomCode);
    return u.toString();
  } catch (e) { return ''; }
}
function wsUrl() {
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
}
function closeWs(intentional) {
  wsGen++;
  if (ws) {
    if (intentional) wsIntentional = true;
    try { ws.close(); } catch (e) { }
  }
  ws = null;
  sendT = 0; pingT = 0;
}
function openWs(action, code) {
  if (location.protocol === 'file:') {
    setLobbyStatus('Online precisa do servidor. Rode "npm start" e abra pelo endereço dele.');
    return;
  }
  closeWs(true);
  wsIntentional = false;
  const gen = ++wsGen;
  setLobbyStatus(action === 'create' ? 'Criando sala...' : 'Entrando na sala...');
  let sock;
  try { sock = new WebSocket(wsUrl()); }
  catch (e) { setLobbyStatus('Não consegui abrir a conexão.'); return; }
  ws = sock;
  sock.onopen = () => {
    if (gen !== wsGen) return;
    try {
      sock.send(JSON.stringify(action === 'create' ? { t: 'create' } : { t: 'join', code }));
    } catch (e) { }
  };
  sock.onmessage = e => {
    if (gen !== wsGen) return;
    let m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    handleWs(m);
  };
  sock.onclose = () => {
    if (gen !== wsGen) return;
    ws = null;
    if (wsIntentional) { wsIntentional = false; return; }
    onWsLost();
  };
  sock.onerror = () => {
    if (gen !== wsGen) return;
    if (!netConnected) setLobbyStatus('Falha ao conectar. O servidor está rodando?');
  };
}
function handleWs(m) {
  if (!m || !m.t) return;
  if (m.t === 'room') {
    roomCode = String(m.code || '');
    mySlot = m.slot === 1 ? 1 : 0;
    showRoomPanel();
    if (m.peer) onPeerJoin();
    else {
      netConnected = false;
      localReady = remoteReady = false;
      $('bReady').classList.add('hidden');
      setRoomStatus('Aguardando o outro jogador entrar...');
    }
    return;
  }
  if (m.t === 'peer') {
    if (m.event === 'join') onPeerJoin();
    else if (m.event === 'leave') onPeerLeave();
    return;
  }
  if (m.t === 'pong') {
    if (typeof m.ts === 'number') pingMs = Math.max(1, Math.round(performance.now() - m.ts));
    $('ping').textContent = pingMs + ' ms';
    return;
  }
  if (m.t === 'error') {
    setLobbyStatus(m.msg || 'Erro na sala.');
    netConnected = false;
    $('bReady').classList.add('hidden');
    if (roomCode) {
      closeWs(true);
      showOnlinePanel();
      roomCode = '';
    }
    return;
  }
  onNet(m);
}
function onPeerJoin() {
  if (netConnected) return;
  netConnected = true;
  localReady = remoteReady = false;
  $('bReady').classList.remove('hidden');
  $('bReady').disabled = false;
  $('bReady').textContent = 'COMEÇAR PARTIDA';
  $('bReady').style.borderColor = '#7CFC00';
  setRoomStatus('<b>Parceiro conectado!</b><br>Os dois precisam apertar COMEÇAR. A partida inicia quando ambos estiverem prontos.');
  setLobbyStatus('');
  AU.resume();
}
function onPeerLeave() {
  netConnected = false;
  localReady = remoteReady = false;
  $('bReady').classList.add('hidden');
  if (playing || mpAwaitLaunch) {
    disconnectMatch('O parceiro saiu da sala.');
    return;
  }
  setRoomStatus('O parceiro saiu. Aguardando outro jogador...');
}
function onWsLost() {
  netConnected = false;
  localReady = remoteReady = false;
  if (playing || mpAwaitLaunch) {
    disconnectMatch('Conexão com o servidor perdida.');
    return;
  }
  setLobbyStatus('Conexão com o servidor perdida.');
  $('bReady').classList.add('hidden');
}
function disconnectMatch(msg) {
  playing = false; paused = true; firing = false;
  mpWaitLaunchReset();
  netConnected = false;
  if (document.exitPointerLock) document.exitPointerLock();
  closeWs(true);
  $('menu').classList.add('hidden');
  $('bQuit').classList.add('hidden');
  showEnd('CONEXÃO PERDIDA', msg || '', '', 'Volte ao menu para criar outra sala.', false);
  updateHud();
}
function mpWaitLaunchReset() {
  mpAwaitLaunch = false;
  mpStarted = false;
  mpAlive = false;
  remoteRoot.visible = false;
  remoteSeen = false; remoteAlive = false; remoteHp = 100;
}
function pressReady() {
  if (!netConnected || localReady) return;
  localReady = true;
  netSend({ t: 'ready' });
  $('bReady').disabled = true;
  $('bReady').textContent = 'PRONTO — AGUARDANDO...';
  setRoomStatus('Você está pronto. Aguardando o parceiro...');
  if (remoteReady) prepareLaunch();
}
function onRemoteReady() {
  remoteReady = true;
  if (localReady) prepareLaunch();
  else setRoomStatus('<b>O parceiro está pronto.</b> Aperte COMEÇAR PARTIDA.');
}
function prepareLaunch() {
  if (mpAwaitLaunch) return;
  mpAwaitLaunch = true;
  playing = false; paused = true;
  $('lobby').classList.add('hidden');
  $('end').classList.remove('show');
  $('menu').classList.remove('hidden');
  $('menuTitle').textContent = 'PARTIDA PRONTA';
  $('menuHint').textContent = 'Clique para entrar na partida';
  $('bQuit').classList.remove('hidden');
  if (document.exitPointerLock) document.exitPointerLock();
}
function beginMp() {
  if (!netConnected) { disconnectMatch('Sem conexão com o parceiro.'); return; }
  AU.resume();
  mode = 'mp';
  mpAwaitLaunch = false;
  localReady = remoteReady = false;
  $('lobby').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('end').classList.remove('show');
  $('bQuit').classList.remove('hidden');
  playing = true; paused = false;
  if (!mpStarted) {
    mpStarted = true;
    resetMpMatch();
    mpRespawn(true);
  }
  if (!IS_TOUCH) canvas.requestPointerLock();
  updateHud();
}
function resetMpMatch() {
  myKills = 0; myDeaths = 0;
  playerHP = 100; mpAlive = true; mpRespawnT = 0; invuln = 2.5;
  remoteSeen = false; remoteAlive = false; remoteHp = 100;
  remoteRoot.visible = false;
  for (const b of bots) { b.alive = false; b.root.visible = false; removeBotHit(b); }
  setPickupsVisible(false);
  resetWeapons();
  grenades = 2;
  $('killfeed').innerHTML = '';
  $('netinfo').textContent = 'ONLINE · SALA ' + roomCode;
  $('ping').textContent = '';
  updateHud();
}
function mpRespawn(initial) {
  const team = (mySlot === 1) ? 'terror' : 'police';
  const teamSpawns = team === 'terror' ? SPAWN_TERROR : SPAWN_POLICE;
  let s = teamSpawns[0] || MAP_PLAYER_START;
  if (initial) {
    s = teamSpawns[Math.floor(Math.random()*teamSpawns.length)] || s;
  } else {
    let bd = -1;
    for (const sp of teamSpawns) {
      const d = remoteSeen ? dist2(sp[0], sp[2], remoteTarget.x, remoteTarget.z) : Math.random() * 40;
      if (d > bd) { bd = d; s = sp; }
    }
  }
  P.x = s[0]; P.z = s[2];
  const g = groundAt(P.x, P.z, s[1] + 2);
  P.y = g === null ? s[1] : g;
  P.vy = 0; P.onGround = true; P.crouch = 0; P.pitch = 0;
  if (remoteSeen) P.yaw = Math.atan2(-(remoteTarget.x - P.x), -(remoteTarget.z - P.z));
  else P.yaw = Math.atan2(P.x, P.z);
  playerHP = 100; mpAlive = true; mpRespawnT = 0; invuln = 2.5;
  firing = false; semiLatch = false;
  for (const k of ['m4', 'ak', 'pistol']) {
    const w = WEAPONS[k], st = WS[k];
    st.ammo = w.mag; st.reserve = w.reserveMax; st.reloading = 0;
  }
  grenades = 2;
  switchWeapon(primaryWeapon(), true);
  $('lowhp').classList.remove('on');
  if (typeof hideDeathFx === 'function') hideDeathFx();
  showBanner(initial ? 'ONLINE' : 'REAPARECEU', initial ? 'BOA SORTE' : '', initial ? 1300 : 800);
  updateHud();
  netSend(pState());
}
function mpDie() {
  if (!mpAlive) return;
  mpAlive = false; mpRespawnT = 3; myDeaths++;
  playerHP = 0; firing = false; semiLatch = false; aiming = false;
  if (typeof showDeathFx === 'function') showDeathFx();
  netSend({ t: 'dead' });
  netSend({ t: 'score', k: myKills, d: myDeaths });
  netSend(pState());
  feed('AMIGO <span style="opacity:.5">›</span> VOCÊ', true);
  showBanner('VOCÊ FOI ELIMINADO', 'reaparece em 3s', 2800);
  updateHud();
}
function pState() {
  return { t: 'p', x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: playerHP, alive: mpAlive, w: weapon };
}
function netSend(o) {
  if (!ws || ws.readyState !== 1) return false;
  try { ws.send(JSON.stringify(o)); return true; } catch (e) { return false; }
}
function onNet(m) {
  if (m.t === 'ready') { onRemoteReady(); return; }
  if (m.t === 'p') {
    const x = Number(m.x), y = Number(m.y), z = Number(m.z);
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return;
    const was = remoteSeen;
    remoteSeen = true;
    remoteAlive = !!m.alive;
    remoteHp = Number(m.hp) || 0;
    remoteTarget.set(x, y, z);
    remoteYaw = Number(m.yaw) || 0;
    remotePitch = clamp(Number(m.pitch) || 0, -1.5, 1.5);
    if (!was) remoteRoot.position.copy(remoteTarget);
    updateHud();
    return;
  }
  if (m.t === 'hit') {
    if (mpAlive && invuln <= 0) {
      const d = clamp(Number(m.d) || 0, 0, 160);
      if (d > 0) damagePlayer(d);
    }
    return;
  }
  if (m.t === 'dead') {
    myKills++;
    AU.kill();
    feed('VOCÊ <span style="opacity:.5">›</span> AMIGO <span style="color:#9bff5a">+1</span>');
    netSend({ t: 'score', k: myKills, d: myDeaths });
    showBanner('ELIMINAÇÃO', '+1 ABATE', 1000);
    updateHud();
    return;
  }
  if (m.t === 'score') {
    remoteKills = Number(m.k) || 0;
    remoteDeaths = Number(m.d) || 0;
    return;
  }
  if (m.t === 'shot') {
    const x = Number(m.x), y = Number(m.y), z = Number(m.z);
    const dx = Number(m.dx), dy = Number(m.dy), dz = Number(m.dz);
    if (![x, y, z, dx, dy, dz].every(isFinite)) return;
    const a = new THREE.Vector3(x, y, z);
    const b = a.clone().add(new THREE.Vector3(dx, dy, dz).normalize().multiplyScalar(55));
    tracer(a, b, 0xffa070, 0.08);
    const sp = spatial(a);
    AU.botShot(sp.d, sp.pan);
    return;
  }
  if (m.t === 'boom') {
    const x = Number(m.x), y = Number(m.y), z = Number(m.z);
    if (![x, y, z].every(isFinite)) return;
    explosionAt(new THREE.Vector3(x, y, z), true);
  }
}
function updateMp(dt) {
  if (!mpStarted) return;
  if (!mpAlive) {
    mpRespawnT -= dt;
    if (mpRespawnT <= 0) mpRespawn(false);
  }
  sendT -= dt;
  if (sendT <= 0) {
    sendT = 1 / 20;
    if (netConnected) netSend(pState());
  }
  pingT -= dt;
  if (pingT <= 0) {
    pingT = 2;
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ t: 'ping', ts: performance.now() })); } catch (e) { }
    }
  }
  if (netConnected && remoteSeen && remoteAlive) {
    remoteRoot.visible = true;
    const before = remoteRoot.position.clone();
    remoteRoot.position.lerp(remoteTarget, Math.min(1, dt * 12));
    const moved = before.distanceTo(remoteRoot.position);
    remoteRoot.userData.walk = (remoteRoot.userData.walk || 0) + moved * 7;
    remoteMoving = moved > 0.001;
    if (remoteLegs.length >= 2) {
      remoteLegs[0].rotation.x = Math.sin(remoteRoot.userData.walk) * 0.45;
      remoteLegs[1].rotation.x = -Math.sin(remoteRoot.userData.walk) * 0.45;
    }
    if (remoteMixer) {
      const run = remoteMoving && moved > 0.03;
      const walk = remoteMoving && !run;
      const fade = 1 - Math.exp(-dt * 10);
      if (remoteActions.idle) remoteActions.idle.setEffectiveWeight(lerp(remoteActions.idle.getEffectiveWeight(), (walk||run)?0:1, fade));
      if (remoteActions.walk) remoteActions.walk.setEffectiveWeight(lerp(remoteActions.walk.getEffectiveWeight(), walk?1:0, fade));
      if (remoteActions.run) remoteActions.run.setEffectiveWeight(lerp(remoteActions.run.getEffectiveWeight(), run?1:0, fade));
      remoteMixer.update(dt);
    }
    let dy = remoteYaw - remoteRoot.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    remoteRoot.rotation.y += dy * Math.min(1, dt * 12);
    remoteRoot.rotation.x = 0;
  } else {
    remoteRoot.visible = false;
  }
}
function backToLobby(status) {
  playing = false; paused = true; firing = false; aiming = false; aimT = 0; semiLatch = false; try{document.getElementById('aimBtn').classList.remove('on')}catch(e){}
  mpWaitLaunchReset();
  netConnected = false;
  localReady = remoteReady = false;
  if (document.exitPointerLock) document.exitPointerLock();
  closeWs(true);
  roomCode = '';
  mode = 'solo';
  $('menu').classList.add('hidden');
  $('end').classList.remove('show');
  if (typeof hideDeathFx==='function') hideDeathFx();
  $('bQuit').classList.add('hidden');
  $('netinfo').textContent = '';
  $('ping').textContent = '';
  $('bReady').classList.add('hidden');
  showMainPanel();
  setLobbyStatus(status || '');
  setPickupsVisible(true);
  updateHud();
}
