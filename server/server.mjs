#!/usr/bin/env node
/* Servidor do CS - Assault 23: serve o index.html e faz o relay das salas (2 jogadores). */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'index.html');
const PORT = Number(process.env.PORT || 8080);
const FIXED_PORT = Boolean(process.env.PORT);
const HOST = process.env.HOST || '0.0.0.0';
const PORT_FILE = path.join(ROOT, '.tools', 'port');
let activePort = PORT;
const startedAt = Date.now();

if (!fs.existsSync(INDEX)) {
  console.error('index.html não encontrado. Rode: npm run build');
  process.exit(1);
}

let cachedHtml = null, cachedMtime = 0, cachedGzip = null, cachedEtag = '';
function indexHtml(gzip) {
  const st = fs.statSync(INDEX);
  if (!cachedHtml || st.mtimeMs !== cachedMtime) {
    cachedHtml = fs.readFileSync(INDEX);
    cachedMtime = st.mtimeMs;
    cachedGzip = null;
    cachedEtag = `"${Math.round(st.mtimeMs).toString(36)}-${st.size.toString(36)}"`;
  }
  if (!gzip) return cachedHtml;
  if (!cachedGzip) cachedGzip = zlib.gzipSync(cachedHtml, { level: 9 });
  return cachedGzip;
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*'
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://local'); } catch (e) { res.writeHead(400); res.end('bad request'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }); res.end('method not allowed'); return;
  }
  if (url.pathname === '/health') {
    json(res, 200, {
      ok: true,
      uptime: Math.round((Date.now() - startedAt) / 1000),
      rooms: [...rooms.values()].map(r => ({ code: r.code, players: r.clients.length })),
      players: wss ? wss.clients.size : 0
    });
    return;
  }
  if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (url.pathname !== '/' && url.pathname !== '/index.html') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404');
    return;
  }
  try {
    const wantsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
    const html = indexHtml(wantsGzip);
    const etag = cachedEtag;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { etag, 'cache-control': 'no-cache', vary: 'accept-encoding' });
      res.end();
      return;
    }
    const headers = {
      'content-type': 'text/html; charset=utf-8',
      'content-length': html.length,
      'cache-control': 'no-cache',
      etag,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'vary': 'accept-encoding'
    };
    if (wantsGzip) headers['content-encoding'] = 'gzip';
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : html);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Erro ao ler index.html');
  }
});

/* ---------------- salas ---------------- */
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
const RELAY = new Set(['p', 'hit', 'dead', 'shot', 'boom', 'ready', 'score']);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('error', err => {
  /* EADDRINUSE é tratado pelo servidor HTTP (que tenta a próxima porta). */
  if (err.code !== 'EADDRINUSE') console.error('  WebSocket:', err.message);
});
let nextClientId = 1;

function send(ws, obj) {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { }
  }
}
function makeCode() {
  for (let tries = 0; tries < 200; tries++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    if (!rooms.has(code)) return code;
  }
  return null;
}
function peerOf(client) {
  if (!client.room) return null;
  return client.room.clients.find(c => c !== client) || null;
}
function leaveRoom(client, notify) {
  const room = client.room;
  if (!room) return;
  room.clients = room.clients.filter(c => c !== client);
  client.room = null;
  client.slot = -1;
  if (room.clients.length === 0) {
    rooms.delete(room.code);
    log(`sala ${room.code} encerrada`);
  } else if (notify) {
    for (const c of room.clients) send(c.ws, { t: 'peer', event: 'leave' });
  }
}
function log(msg) {
  const d = new Date().toISOString().slice(11, 19);
  console.log(`[${d}] ${msg}`);
}

wss.on('connection', (ws, req) => {
  const client = {
    id: nextClientId++,
    ws,
    room: null,
    slot: -1,
    alive: true,
    windowStart: Date.now(),
    windowCount: 0
  };
  ws.client = client;
  const ip = (req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?').toString();
  log(`cliente #${client.id} conectado (${ip})`);

  ws.on('pong', () => { client.alive = true; });
  ws.on('error', () => { });
  ws.on('close', () => {
    leaveRoom(client, true);
    log(`cliente #${client.id} saiu`);
  });

  ws.on('message', raw => {
    const now = Date.now();
    if (now - client.windowStart > 1000) { client.windowStart = now; client.windowCount = 0; }
    client.windowCount++;
    if (client.windowCount > 120) { try { ws.close(1008, 'rate'); } catch (e) { } return; }
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'ping') { send(ws, { t: 'pong', ts: m.ts }); return; }

    if (m.t === 'create') {
      if (client.room) leaveRoom(client, true);
      const code = makeCode();
      if (!code) { send(ws, { t: 'error', code: 'busy', msg: 'Não consegui criar a sala. Tente de novo.' }); return; }
      const room = { code, clients: [client], createdAt: Date.now() };
      rooms.set(code, room);
      client.room = room; client.slot = 0;
      send(ws, { t: 'room', code, slot: 0, peer: false });
      log(`sala ${code} criada pelo cliente #${client.id}`);
      return;
    }

    if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      const room = rooms.get(code);
      if (!room) { send(ws, { t: 'error', code: 'notfound', msg: 'Sala não encontrada. Confira o código.' }); return; }
      if (room.clients.length >= 2) { send(ws, { t: 'error', code: 'full', msg: 'Essa sala já está cheia (2 jogadores).' }); return; }
      if (client.room) leaveRoom(client, true);
      client.room = room;
      client.slot = room.clients.length;
      room.clients.push(client);
      send(ws, { t: 'room', code, slot: client.slot, peer: true });
      for (const c of room.clients) if (c !== client) send(c.ws, { t: 'peer', event: 'join' });
      log(`cliente #${client.id} entrou na sala ${code} (slot ${client.slot})`);
      return;
    }

    if (m.t === 'leave') { leaveRoom(client, true); return; }

    if (!RELAY.has(m.t)) return;
    const peer = peerOf(client);
    if (peer) send(peer.ws, m);
  });
});

/* heartbeat */
setInterval(() => {
  for (const ws of wss.clients) {
    const c = ws.client;
    if (!c) continue;
    if (!c.alive) { try { ws.terminate(); } catch (e) { } continue; }
    c.alive = false;
    try { ws.ping(); } catch (e) { }
  }
}, 30000);

/* limpeza de salas antigas (2h) */
setInterval(() => {
  const cut = Date.now() - 2 * 60 * 60 * 1000;
  for (const [code, room] of rooms) {
    if (room.clients.length === 0 || room.createdAt < cut) {
      rooms.delete(code);
      log(`sala ${code} expirada`);
    }
  }
}, 10 * 60 * 1000);

function lanUrls() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${activePort}`);
    }
  }
  return out;
}

function cleanupPortFile() {
  try {
    if (fs.readFileSync(PORT_FILE, 'utf8').trim() === String(activePort)) fs.unlinkSync(PORT_FILE);
  } catch (e) { }
}

function onListening() {
  activePort = server.address().port;
  try {
    fs.mkdirSync(path.dirname(PORT_FILE), { recursive: true });
    fs.writeFileSync(PORT_FILE, String(activePort));
  } catch (e) { }
  console.log('');
  console.log('  CS · ASSAULT 23 — servidor online');
  console.log('  ---------------------------------');
  console.log(`  Local:  http://localhost:${activePort}`);
  for (const u of lanUrls()) console.log(`  Rede:   ${u}`);
  console.log('');
  console.log('  Para jogar com alguém fora da sua rede, use: npm run share');
  console.log('  (cria um link público com Cloudflare Tunnel)');
  console.log('');
}
server.on('listening', onListening);

function startServer(port, tries) {
  activePort = port;
  const onError = err => {
    if (err.code === 'EADDRINUSE' && !FIXED_PORT && tries > 0) {
      server.removeListener('error', onError);
      console.log(`  porta ${port} ocupada, tentando ${port + 1}...`);
      startServer(port + 1, tries - 1);
      return;
    }
    console.error(`\n  Não consegui abrir a porta ${port}: ${err.message}`);
    console.error(FIXED_PORT ? '  Escolha outra porta com PORT=xxxx npm start' : '  Verifique se outro programa está usando as portas.');
    process.exit(1);
  };
  server.once('error', onError);
  server.listen(port, HOST);
}

startServer(PORT, FIXED_PORT ? 0 : 20);
process.on('exit', cleanupPortFile);

process.on('SIGINT', () => { console.log('\nEncerrando...'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500); });
process.on('SIGTERM', () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500); });
