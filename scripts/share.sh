#!/usr/bin/env bash
# Sobe o jogo + servidor de salas e cria um link público (Cloudflare Tunnel).
# Uso:  npm run share          (porta automática: 8080 ou a próxima livre)
#       PORT=3000 npm run share
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
TOOLS="$ROOT/.tools"
mkdir -p "$TOOLS"
WANT_PORT="${PORT:-}"

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
warn() { printf '\n\033[1;33m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "Faltou o comando '$1'."; }
need node
need curl

SETSID=()
command -v setsid >/dev/null 2>&1 && SETSID=(setsid)

# ---------- dependências ----------
if [ ! -d node_modules/ws ]; then
  say "Instalando dependências..."
  npm install --omit=dev --no-audit --no-fund
fi

# ---------- build ----------
say "Gerando index.html..."
node build.mjs

# ---------- servidor ----------
health() { curl -fsS --max-time 2 "http://127.0.0.1:${1}/health" >/dev/null 2>&1; }
port_from_file() { [ -f "$TOOLS/port" ] && tr -dc '0-9' <"$TOOLS/port" || true; }

SERVER_PORT=""
if [ -n "$WANT_PORT" ] && health "$WANT_PORT"; then
  SERVER_PORT="$WANT_PORT"
elif [ -z "$WANT_PORT" ]; then
  p="$(port_from_file)"
  if [ -n "$p" ] && health "$p"; then SERVER_PORT="$p"; fi
fi

if [ -n "$SERVER_PORT" ]; then
  say "Servidor já está rodando em http://127.0.0.1:$SERVER_PORT"
else
  say "Iniciando servidor..."
  if command -v termux-wake-lock >/dev/null 2>&1; then termux-wake-lock 2>/dev/null || true; fi
  "${SETSID[@]}" nohup node server/server.mjs >>"$TOOLS/server.log" 2>&1 </dev/null &
  echo $! >"$TOOLS/server.pid"
  for _ in $(seq 1 50); do
    sleep 0.3
    p="$(port_from_file)"
    if [ -n "$p" ] && health "$p"; then SERVER_PORT="$p"; break; fi
  done
  [ -n "$SERVER_PORT" ] || { tail -n 20 "$TOOLS/server.log" 2>/dev/null || true; die "O servidor não respondeu. Veja $TOOLS/server.log"; }
  say "Servidor no ar na porta $SERVER_PORT. Log: $TOOLS/server.log"
fi

# ---------- cloudflared ----------
find_cloudflared() {
  if [ -x "$TOOLS/cloudflared" ]; then echo "$TOOLS/cloudflared"; return; fi
  if command -v cloudflared >/dev/null 2>&1; then command -v cloudflared; return; fi
  if [ -x "$HOME/cs-assault23/tools/cloudflared" ]; then echo "$HOME/cs-assault23/tools/cloudflared"; return; fi
  echo ""
}

download_cloudflared() {
  local bin="$TOOLS/cloudflared" arch
  case "$(uname -m)" in
    aarch64|arm64) arch="arm64" ;;
    x86_64|amd64)  arch="amd64" ;;
    armv7*|armv8l) arch="arm" ;;
    *) die "Arquitetura não suportada para o cloudflared: $(uname -m)." ;;
  esac
  say "Baixando cloudflared ($arch)..."
  curl -fL --retry 3 --connect-timeout 15 -o "$bin" \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$arch"
  chmod +x "$bin"
  echo "$bin"
}

TUNNEL_PID_FILE="$TOOLS/tunnel.pid"
TUNNEL_LOG="$TOOLS/tunnel.log"
CF="$(find_cloudflared)"
[ -n "$CF" ] || CF="$(download_cloudflared)"

url_from_log() {
  grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null \
    | grep -v '^https://api\.' | tail -n 1 || true
}
lan_ip() {
  node -e "const os=require('os');for(const l of Object.values(os.networkInterfaces()))for(const a of l||[])if(a.family==='IPv4'&&!a.internal){console.log(a.address);process.exit(0)}" 2>/dev/null || true
}

# Reaproveita um túnel ativo se o link ainda responder
if [ -f "$TUNNEL_PID_FILE" ] && kill -0 "$(cat "$TUNNEL_PID_FILE")" 2>/dev/null; then
  URL="$(url_from_log)"
  if [ -n "$URL" ] && curl -fsS --max-time 8 -o /dev/null "$URL/health" 2>/dev/null; then
    LAN_IP="$(lan_ip)"
    say "Tudo pronto! (túnel já estava ativo)"
    echo ""
    echo "  Jogue online em:  $URL"
    [ -n "$LAN_IP" ] && echo "  Mesma rede local: http://$LAN_IP:$SERVER_PORT"
    echo ""
    exit 0
  fi
  kill "$(cat "$TUNNEL_PID_FILE")" 2>/dev/null || true
  sleep 0.5
fi

: >"$TUNNEL_LOG"
say "Criando túnel público com Cloudflare..."

# Em Termux/Android o /etc/resolv.conf costuma não existir e o Go (cloudflared)
# não resolve nomes. Usa proot para injetar um resolv.conf e o CA do Termux.
CF_CMD=("$CF" tunnel --url "http://127.0.0.1:$SERVER_PORT" --no-autoupdate)
PREFIX="${PREFIX:-}"
if [ ! -r /etc/resolv.conf ] && command -v proot >/dev/null 2>&1 && [ -n "$PREFIX" ] && [ -f "$PREFIX/etc/tls/cert.pem" ]; then
  printf 'nameserver 1.1.1.1\nnameserver 8.8.8.8\n' >"$TOOLS/resolv.conf"
  export SSL_CERT_FILE="${SSL_CERT_FILE:-$PREFIX/etc/tls/cert.pem}"
  CF_CMD=(proot -b "$TOOLS/resolv.conf:/etc/resolv.conf" "${CF_CMD[@]}")
fi

"${SETSID[@]}" nohup "${CF_CMD[@]}" >>"$TUNNEL_LOG" 2>&1 </dev/null &
echo $! >"$TUNNEL_PID_FILE"

URL=""
for _ in $(seq 1 90); do
  sleep 0.5
  URL="$(url_from_log)"
  [ -n "$URL" ] && break
  kill -0 "$(cat "$TUNNEL_PID_FILE")" 2>/dev/null || break
done

if [ -z "$URL" ]; then
  warn "Cloudflare não respondeu. Tentando fallback via localhost.run (mais lento)..."
  : >"$TUNNEL_LOG"
  "${SETSID[@]}" nohup ssh -o StrictHostKeyChecking=no -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
    -R "80:127.0.0.1:$SERVER_PORT" nokey@localhost.run >>"$TUNNEL_LOG" 2>&1 </dev/null &
  echo $! >"$TUNNEL_PID_FILE"
  for _ in $(seq 1 45); do
    sleep 1
    URL="$(grep -Eo 'https://[a-z0-9-]+\.app\.lhr\.life' "$TUNNEL_LOG" 2>/dev/null | tail -n 1 || true)"
    [ -n "$URL" ] && break
  done
fi

if [ -z "$URL" ]; then
  tail -n 20 "$TUNNEL_LOG" 2>/dev/null || true
  die "Não consegui criar o link público. Veja $TUNNEL_LOG"
fi

# Confere se o link realmente serve o jogo (pode levar alguns segundos)
OK=0
for _ in $(seq 1 15); do
  if curl -fsS --max-time 5 -o /dev/null "$URL/health" 2>/dev/null; then OK=1; break; fi
  sleep 1
done
[ "$OK" = 1 ] || warn "O link foi criado, mas o teste /health ainda não passou. Aguarde alguns segundos e recarregue."

LAN_IP="$(lan_ip)"
say "Tudo pronto!"
echo ""
echo "  Jogue online em:  $URL"
[ -n "$LAN_IP" ] && echo "  Mesma rede local: http://$LAN_IP:$SERVER_PORT"
echo ""
echo "  Sala: crie dentro do jogo e envie o link/código ao seu parceiro."
echo "  Logs: $TOOLS/server.log  ·  $TUNNEL_LOG"
echo "  Parar: kill \$(cat $TOOLS/tunnel.pid) \$(cat $TOOLS/server.pid 2>/dev/null)"
echo ""
