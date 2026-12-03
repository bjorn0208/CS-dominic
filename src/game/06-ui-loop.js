/* =========================================================================
   UI, CONTROLES E LOOP PRINCIPAL
   ========================================================================= */

function pauseGame(title) {
  if (!playing) return;
  paused = true;
  firing = false;
  aiming = false; try{$('aimBtn').classList.remove('on')}catch(e){}
  semiLatch = false;
  joy.id = -1; joy.dx = joy.dy = 0;
  $('joyBase').style.display = 'none';
  $('menuTitle').textContent = title || 'PAUSADO';
  $('menuHint').textContent = '';
  $('menu').classList.remove('hidden');
  $('bQuit').classList.remove('hidden');
  updateHud();
}
function resumeGame() {
  if (!playing) return;
  paused = false;
  firing = false;
  $('menu').classList.add('hidden');
  updateHud();
  if (!IS_TOUCH) {
    try { canvas.requestPointerLock(); } catch (e) { }
  }
}

/* ---------------- botões do menu / lobby ---------------- */
function setTeamUI() {
  const p = $('bTeamPolice'), t = $('bTeamTerror');
  if (p) { p.style.borderColor = playerTeam==='police' ? '#7CFC00' : '#555'; p.style.background = playerTeam==='police' ? '#1f3b24' : '#222'; }
  if (t) { t.style.borderColor = playerTeam==='terror' ? '#7CFC00' : '#555'; t.style.background = playerTeam==='terror' ? '#3b241f' : '#222'; }
}
function setMapUI() {
  const a = $('bMapAssault'), t = $('bMapTalca'), c = $('bMapCity2');
  const id = (typeof getCurrentMapId === 'function') ? getCurrentMapId() : 'cs_assault23';
  if (a) { a.style.borderColor = id==='cs_assault23' ? '#7CFC00' : '#555'; a.style.background = id==='cs_assault23' ? '#1f3b24' : '#222'; }
  if (t) { t.style.borderColor = id==='de_talca' ? '#7CFC00' : '#555'; t.style.background = id==='de_talca' ? '#1f3b24' : '#222'; }
  if (c) { c.style.borderColor = id==='de_city_battle2' ? '#7CFC00' : '#555'; c.style.background = id==='de_city_battle2' ? '#1f3b24' : '#222'; }
}
$('bTeamPolice').addEventListener('click', () => { playerTeam='police'; setTeamUI(); });
$('bTeamTerror').addEventListener('click', () => { playerTeam='terror'; setTeamUI(); });
$('bMapAssault').addEventListener('click', () => { if (playing) return; if (typeof setCurrentMap==='function') setCurrentMap('cs_assault23'); setMapUI(); });
$('bMapTalca').addEventListener('click', () => { if (playing) return; if (typeof setCurrentMap==='function') setCurrentMap('de_talca'); setMapUI(); });
$('bMapCity2').addEventListener('click', () => { if (playing) return; if (typeof setCurrentMap==='function') setCurrentMap('de_city_battle2'); setMapUI(); });
setTeamUI();
setMapUI();
$('bSolo').addEventListener('click', () => { setLobbyStatus(''); startSolo(); });
$('bOnline').addEventListener('click', () => {
  showOnlinePanel();
  setLobbyStatus('Crie uma sala e envie o convite, ou entre com um código.');
});
$('bOnlineBack').addEventListener('click', () => {
  closeWs(true);
  netConnected = false;
  showMainPanel();
  setLobbyStatus('');
});
$('bCreate').addEventListener('click', () => {
  setLobbyStatus('');
  showOnlinePanel();
  openWs('create');
});
function joinRoom(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (code.length !== 4) { setLobbyStatus('Digite o código da sala (4 caracteres).'); return; }
  $('joinCode').value = code;
  openWs('join', code);
}
$('bJoin').addEventListener('click', () => joinRoom($('joinCode').value));
$('joinCode').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(e.target.value); });
$('bReady').addEventListener('click', pressReady);
$('bLeave').addEventListener('click', () => backToLobby('Você saiu da sala.'));
$('copyLink').addEventListener('click', () => {
  const el = $('inviteLink');
  const text = el.value;
  const ok = () => setRoomStatus('Link copiado! Envie para seu parceiro.');
  const fail = () => { el.focus(); el.select(); setRoomStatus('Selecione o link e copie manualmente.'); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(ok, () => {
      try { el.focus(); el.select(); document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); }
    });
  } else {
    try { el.focus(); el.select(); document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); }
  }
});
$('menu').addEventListener('click', e => {
  if (e.target.closest('#bQuit')) return;
  if (mpAwaitLaunch) { beginMp(); return; }
  if (playing) resumeGame();
});
$('bQuit').addEventListener('click', e => {
  e.stopPropagation();
  backToLobby('Você saiu da partida.');
});
$('endAgain').addEventListener('click', () => {
  $('end').classList.remove('show');
  if (mode === 'solo') startSolo();
  else backToLobby('');
});
$('endLobby').addEventListener('click', () => backToLobby(''));
$('inviteLink').addEventListener('click', e => e.target.select());

/* ---------------- pointer lock ---------------- */
document.addEventListener('pointerlockchange', () => {
  if (IS_TOUCH) return;
  if (document.pointerLockElement) {
    if (playing) { paused = false; $('menu').classList.add('hidden'); updateHud(); }
  } else if (playing && !mpAwaitLaunch && !$('end').classList.contains('show')) {
    pauseGame('PAUSADO');
  }
});
document.addEventListener('pointerlockerror', () => {
  if (IS_TOUCH || !playing) return;
  paused = true;
  $('menu').classList.remove('hidden');
  $('menuTitle').textContent = 'PAUSADO';
  $('menuHint').textContent = 'O navegador bloqueou o mouse. Clique para tentar de novo.';
});

/* ---------------- teclado / mouse ---------------- */
addEventListener('keydown', e => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    if (playing && !paused && P.onGround && (mode === 'solo' || mpAlive)) {
      P.vy = 5.4; P.onGround = false; AU.jump();
    }
  }
  if (e.repeat) return;
  if (!playing) return;
  if (e.code === 'KeyR') reload();
  else if (e.code === 'KeyG') throwGrenade();
  else if (e.code === 'Digit1') switchWeapon('m4');
  else if (e.code === 'Digit2') switchWeapon('pistol');
  else if (e.code === 'KeyQ') toggleWeapon();
  else if (e.code === 'KeyM') {
    const m = AU.toggleMute();
    feed(m ? 'SOM <span style="color:#ff8a8a">DESLIGADO</span>' : 'SOM <span style="color:#9bff5a">LIGADO</span>');
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousemove', e => {
  if (!document.pointerLockElement || !playing || paused) return;
  const sens = 0.0022 * (1 - aimT * 0.45);
  P.yaw -= e.movementX * sens;
  P.pitch = clamp(P.pitch - e.movementY * sens, -1.5, 1.5);
});
addEventListener('mousedown', e => {
  if (e.button === 2) {
    if (document.pointerLockElement && playing && !paused) aiming = !aiming;
    return;
  }
  if (e.button !== 0) return;
  if (!document.pointerLockElement || !playing || paused) return;
  if (mode === 'mp' && !mpAlive) return;
  firing = true; semiLatch = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) firing = false;
});
addEventListener('wheel', e => {
  if (!playing || paused) return;
  e.preventDefault();
  toggleWeapon();
}, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { firing = false; aiming = false; for (const k in keys) keys[k] = false; });

/* ---------------- toque ---------------- */
const joyBase = $('joyBase'), joyKnob = $('joyKnob');
const JMAX = 58;
const inside = (el, x, y) => {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};
function bindTap(id, fn) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('touchstart', e => {
    e.preventDefault(); e.stopPropagation();
    if (!playing || paused) return;
    fn();
  }, { passive: false });
  el.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
}
function bindHold(id, down, up) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('touchstart', e => {
    e.preventDefault(); e.stopPropagation();
    if (!playing || paused) return;
    if (down) down();
  }, { passive: false });
  const stop = e => {
    e.preventDefault(); e.stopPropagation();
    if (up) up();
  };
  el.addEventListener('touchend', stop, { passive: false });
  el.addEventListener('touchcancel', stop, { passive: false });
}
// disparo + arrastar mira (estilo CoD Mobile)
const fireTouch = { id: -1, x: 0, y: 0 };
(function bindFireDrag(){
  const el = $('fire');
  if (!el) return;
  el.addEventListener('touchstart', e => {
    e.preventDefault(); e.stopPropagation();
    if (!playing || paused) return;
    const t = e.changedTouches[0];
    fireTouch.id = t.identifier; fireTouch.x = t.clientX; fireTouch.y = t.clientY;
    firing = true; semiLatch = true;
  }, { passive: false });
  el.addEventListener('touchmove', e => {
    e.preventDefault(); e.stopPropagation();
    if (!playing || paused) return;
    for (const t of e.changedTouches) {
      if (t.identifier !== fireTouch.id) continue;
      const dx = t.clientX - fireTouch.x, dy = t.clientY - fireTouch.y;
      fireTouch.x = t.clientX; fireTouch.y = t.clientY;
      const sens = 0.0032 * (1 - aimT * 0.35);
      P.yaw -= dx * sens;
      P.pitch = clamp(P.pitch - dy * sens, -1.5, 1.5);
    }
  }, { passive: false });
  const stop = e => { e.preventDefault(); e.stopPropagation(); firing = false; fireTouch.id = -1; };
  el.addEventListener('touchend', stop, { passive: false });
  el.addEventListener('touchcancel', stop, { passive: false });
})();
bindTap('aimBtn', () => { aiming = !aiming; $('aimBtn').classList.toggle('on', aiming); });
bindTap('reload', () => reload());
bindTap('nadeBtn', () => throwGrenade());
bindTap('swapBtn', () => toggleWeapon());
bindTap('crouchBtn', () => {
  touchCrouch = !touchCrouch;
  $('crouchBtn').classList.toggle('on', touchCrouch);
});
bindTap('pauseBtn', () => pauseGame('PAUSADO'));

function touchStart(e) {
  if (!playing || paused) return;
  let used = false;
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.42 && joy.id < 0) {
      joy.id = t.identifier;
      joy.x0 = t.clientX; joy.y0 = t.clientY; joy.dx = joy.dy = 0;
      joyBase.style.display = 'block';
      joyBase.style.left = (t.clientX - 70) + 'px';
      joyBase.style.top = (t.clientY - 70) + 'px';
      joyKnob.style.transform = '';
      used = true;
    } else if (look.id < 0) {
      look.id = t.identifier; look.x = t.clientX; look.y = t.clientY;
      used = true;
    }
  }
  if (used) e.preventDefault();
}
function touchMove(e) {
  if (!playing) return;
  let handled = false;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      let dx = t.clientX - joy.x0, dy = t.clientY - joy.y0;
      const len = Math.hypot(dx, dy);
      if (len > JMAX) { dx *= JMAX / len; dy *= JMAX / len; }
      joy.dx = dx / JMAX; joy.dy = dy / JMAX;
      joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      handled = true;
    } else if (t.identifier === look.id) {
      P.yaw -= (t.clientX - look.x) * 0.0055;
      P.pitch = clamp(P.pitch - (t.clientY - look.y) * 0.0055, -1.5, 1.5);
      look.x = t.clientX; look.y = t.clientY;
      handled = true;
    }
  }
  if (handled) e.preventDefault();
}
function touchEnd(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { joy.id = -1; joy.dx = joy.dy = 0; joyBase.style.display = 'none'; }
    if (t.identifier === look.id) look.id = -1;
  }
}
const look = { id: -1, x: 0, y: 0 };
addEventListener('touchstart', touchStart, { passive: false });
addEventListener('touchmove', touchMove, { passive: false });
addEventListener('touchend', touchEnd);
addEventListener('touchcancel', touchEnd);

/* ---------------- auto-entrada por link (?sala=XXXX) ---------------- */
(function autoJoin() {
  let code = '';
  try { code = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); } catch (e) { }
  if (!code) return;
  showOnlinePanel();
  $('joinCode').value = code;
  if (location.protocol === 'file:') {
    setLobbyStatus('Para entrar em uma sala, abra o jogo pelo servidor (npm start), não pelo arquivo .html.');
    return;
  }
  setLobbyStatus('Entrando na sala ' + code + '...');
  setTimeout(() => joinRoom(code), 450);
})();

/* ---------------- loop ---------------- */
let prev = performance.now() / 1000;
let fpsAcc = 0, fpsN = 0;

function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, Math.max(0, now - prev));
  prev = now;
  const active = playing && !paused && (mode !== 'mp' || mpAlive);

  if (mode === 'mp') updateMp(dt);

  if (active) {
    updateMovement(dt);
    groundStep(dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    updatePlayerView(dt);
    updateWeaponView(dt);
    if (firing) tryShoot(now);
    if (mode === 'solo') {
      updateBots(dt);
      updateRound(dt);
      updatePickups(dt);
    }
    updateGrenades(dt);
  } else {
    updatePlayerView(0);
  }
  if (mode === 'solo') updateCorpses(dt);
  updateEffects(dt);
  updateUi(dt);

  R.autoClear = true;
  R.render(scene, cam);
  R.autoClear = false;
  R.clearDepth();
  R.render(gunScene, cam);
  R.autoClear = true;

  if (active) {
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 4) {
      const fps = fpsN / fpsAcc;
      if (fps < 42 && curPR > 1) {
        curPR = Math.max(1, curPR - 0.25);
        R.setPixelRatio(curPR);
      }
      fpsAcc = 0; fpsN = 0;
    }
  }
  requestAnimationFrame(frame);
}

updateHud();
frame();
