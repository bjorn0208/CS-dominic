#!/usr/bin/env node
/* Testes de fumaça do servidor HTTP + salas WebSocket. */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 18000 + Math.floor(Math.random() * 1500);
const BASE = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}/ws`;

let failed = 0;
const ok = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg);
  else { failed++; console.log('  FAIL ' + msg); }
};

const server = spawn(process.execPath, ['server/server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', d => { serverLog += d; });
server.stderr.on('data', d => { serverLog += d; });

async function waitHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + '/health');
      if (r.ok) return await r.json();
    } catch (e) { }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('servidor não subiu:\n' + serverLog);
}

const connect = () => new Promise((res, rej) => {
  const ws = new WebSocket(WS_URL);
  ws.once('open', () => res(ws));
  ws.once('error', rej);
});
const next = (ws, filter = () => true, timeout = 3000) => new Promise((res, rej) => {
  const timer = setTimeout(() => { ws.off('message', on); rej(new Error('timeout esperando mensagem')); }, timeout);
  function on(raw) {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!filter(m)) return;
    clearTimeout(timer); ws.off('message', on); res(m);
  }
  ws.on('message', on);
});
const send = (ws, o) => ws.send(JSON.stringify(o));

let a, b, c;
try {
  console.log('\nHTTP');
  const health = await waitHealth();
  ok(health.ok === true, 'GET /health ok');
  const index = await fetch(BASE + '/');
  const html = await index.text();
  ok(index.status === 200 && /<title>CS - Assault 23<\/title>/.test(html), 'GET / serve o jogo');
  const etag = index.headers.get('etag');
  ok(!!etag, 'GET / envia ETag');
  const again = await fetch(BASE + '/', { headers: { 'if-none-match': etag } });
  ok(again.status === 304, 'GET / revalida com 304', again.status);
  const gz = await fetch(BASE + '/', { headers: { 'accept-encoding': 'gzip' } });
  const gzhtml = await gz.text();
  ok(gz.headers.get('content-encoding') === 'gzip' && gzhtml === html, 'GET / com gzip');
  ok((await fetch(BASE + '/nada')).status === 404, 'rota desconhecida responde 404');

  console.log('\nSalas e relay');
  a = await connect();
  b = await connect();
  c = await connect();

  send(a, { t: 'create' });
  const roomA = await next(a, m => m.t === 'room');
  ok(/^[A-Z2-9]{4}$/.test(roomA.code), 'código de sala válido: ' + roomA.code);
  ok(roomA.slot === 0 && roomA.peer === false, 'criador recebe slot 0');
  const code = roomA.code;

  send(b, { t: 'join', code });
  const [roomB] = await Promise.all([
    next(b, m => m.t === 'room'),
    next(a, m => m.t === 'peer' && m.event === 'join')
  ]);
  ok(roomB.code === code && roomB.slot === 1 && roomB.peer === true, 'segundo jogador recebe slot 1');

  send(c, { t: 'join', code });
  ok((await next(c, m => m.t === 'error')).code === 'full', 'terceiro jogador: sala cheia');
  send(c, { t: 'join', code: 'ZZZZ' });
  ok((await next(c, m => m.t === 'error')).code === 'notfound', 'sala inexistente: notfound');

  send(b, { t: 'ready' });
  ok((await next(a, m => m.t === 'ready')).t === 'ready', 'ready relay');
  send(a, { t: 'p', x: 1, y: 2, z: 3, yaw: 0.5, pitch: 0, hp: 100, alive: true, w: 'm4' });
  const p = await next(b, m => m.t === 'p');
  ok(p.x === 1 && p.z === 3, 'posição relay');
  send(a, { t: 'shot', x: 0, y: 1, z: 0, dx: 0, dy: 0, dz: -1 });
  ok((await next(b, m => m.t === 'shot')).t === 'shot', 'tiro relay');
  send(b, { t: 'hit', d: 34, part: 'head' });
  ok((await next(a, m => m.t === 'hit')).d === 34, 'dano relay');
  send(a, { t: 'boom', x: 5, y: 1, z: 5 });
  ok((await next(b, m => m.t === 'boom')).x === 5, 'explosão relay');
  send(a, { t: 'score', k: 2, d: 1 });
  ok((await next(b, m => m.t === 'score')).k === 2, 'placar relay');

  const t0 = Date.now();
  send(a, { t: 'ping', ts: t0 });
  ok((await next(a, m => m.t === 'pong')).ts === t0, 'pong devolve timestamp');

  send(b, { t: 'leave' });
  ok((await next(a, m => m.t === 'peer' && m.event === 'leave')).event === 'leave', 'saída do parceiro notificada');
  ok((await (await fetch(BASE + '/health')).json()).rooms.length === 1, 'sala restante listada no /health');
} catch (e) {
  failed++;
  console.error('\nERRO:', e.message);
  if (serverLog) console.error(serverLog);
} finally {
  for (const ws of [a, b, c]) { try { ws && ws.close(); } catch (e) { } }
  await new Promise(r => setTimeout(r, 250));
  let after = null;
  try { after = await (await fetch(BASE + '/health')).json(); } catch (e) { }
  if (after) ok(after.rooms.length === 0, 'salas vazias são removidas');
  server.kill('SIGTERM');
  await new Promise(r => setTimeout(r, 250));
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTODOS OS TESTES PASSARAM');
  process.exit(failed ? 1 : 0);
}
