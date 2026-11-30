#!/usr/bin/env bash
# Preview the working tree in a browser without building an image or tagging.
#
#   scripts/dev-preview.sh start          # next dev + quick cloudflared tunnel
#   scripts/dev-preview.sh start --seed   # same, after seeding the preview DB from
#                                         # the production snapshot (first run only)
#   scripts/dev-preview.sh status
#   scripts/dev-preview.sh stop
#
# The preview never touches the running container: its own port, its own DATA_DIR,
# and DISABLE_BACKGROUND_TOKEN_REFRESH=1 so a seeded copy cannot rotate live tokens.
#
# Processes are tracked by port and by a unique cloudflared config path, not by pid:
# "npx next dev" forks, so a recorded pid goes stale while the server keeps serving.
set -uo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BASE=${PREVIEW_HOME:-$HOME/.hermes/preview}
DATA=$BASE/9r-data
PORT=${PREVIEW_PORT:-20127}
PROD_DATA=${PROD_DATA:-$HOME/pydev-9router/data}
CF_CONF=$BASE/cloudflared-empty.yml

mkdir -p "$BASE" "$DATA"

url() { cat "$BASE/url.txt" 2>/dev/null; }
port_up() { ss -ltn 2>/dev/null | grep -q ":$PORT "; }
tunnel_up() { pgrep -f "cloudflared tunnel --config $CF_CONF" >/dev/null 2>&1; }

seed() {
  [ -f "$DATA/db/data.sqlite" ] && { echo "data preview sudah ada, seed dilewati"; return 0; }
  echo "menyalin snapshot DB produksi (salinan read-only, refresh token dimatikan)"
  mkdir -p "$DATA/db"
  sudo -n cp "$PROD_DATA/db/data.sqlite" "$DATA/db/data.sqlite" || { echo "gagal copy (butuh sudo -n)"; return 1; }
  for x in -wal -shm; do
    sudo -n cp "$PROD_DATA/db/data.sqlite$x" "$DATA/db/data.sqlite$x" 2>/dev/null || true
  done
  for f in jwt-secret model-catalog.json; do
    [ -f "$PROD_DATA/$f" ] && sudo -n cp "$PROD_DATA/$f" "$DATA/$f" 2>/dev/null
  done
  sudo -n chown -R "$(id -u):$(id -g)" "$DATA"
  # Buang hash password produksi: tanpa ini INITIAL_PASSWORD preview diabaikan
  # dan login hanya bisa memakai password dashboard asli.
  /usr/bin/python3 - "$DATA/db/data.sqlite" <<'PY'
import json, sqlite3, sys
c = sqlite3.connect(sys.argv[1])
row = c.execute("select id, data from settings limit 1").fetchone()
if row:
    d = json.loads(row[1] or "{}")
    d.pop("password", None)
    c.execute("update settings set data=? where id=?", (json.dumps(d), row[0]))
    c.commit()
PY
  return 0
}

start() {
  if port_up; then
    echo "port $PORT sudah dipakai — jalankan '$0 stop' dulu"; return 1
  fi
  [ "${1:-}" = "--seed" ] && { seed || return 1; }

  if [ ! -f "$BASE/password.txt" ]; then
    head -c 18 /dev/urandom | base64 | tr -d '/+=\n' | cut -c1-16 > "$BASE/password.txt"
    chmod 600 "$BASE/password.txt"
  fi
  PW=$(cat "$BASE/password.txt")

  echo "menyalakan next dev di :$PORT ..."
  ( cd "$ROOT" && DATA_DIR="$DATA" INITIAL_PASSWORD="$PW" DISABLE_BACKGROUND_TOKEN_REFRESH=1 \
      exec node node_modules/next/dist/bin/next dev --port "$PORT" ) \
      > "$BASE/dev.log" 2>&1 < /dev/null &
  disown 2>/dev/null || true

  code=""
  for i in $(seq 1 90); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 2 "http://127.0.0.1:$PORT/login" 2>/dev/null)
    [ "$code" = "200" ] && { echo "dev siap dalam ${i}s"; break; }
    sleep 1
  done
  if [ "$code" != "200" ]; then echo "dev gagal siap; lihat $BASE/dev.log"; stop; return 1; fi

  echo "membuka quick tunnel ..."
  # --config kosong: tanpa ini cloudflared memuat ~/.cloudflared/config.yml (tunnel
  # bernama "n8n"), quick tunnel didaftarkan dengan kredensial yang salah dan edge
  # Cloudflare menjawab 404 untuk hostname trycloudflare-nya.
  : > "$CF_CONF"
  ( exec cloudflared tunnel --config "$CF_CONF" --no-autoupdate --url "http://127.0.0.1:$PORT" ) \
      > "$BASE/tunnel.log" 2>&1 < /dev/null &
  disown 2>/dev/null || true

  u=""
  for i in $(seq 1 45); do
    u=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$BASE/tunnel.log" 2>/dev/null | head -1)
    [ -n "$u" ] && break
    sleep 1
  done
  if [ -z "$u" ]; then echo "tunnel gagal; lihat $BASE/tunnel.log"; stop; return 1; fi
  echo "$u" > "$BASE/url.txt"
  sleep 8   # edge Cloudflare butuh beberapa detik sebelum hostname melayani

  echo
  echo "URL      : $u"
  echo "password : cat $BASE/password.txt"
  echo "berhenti : $0 stop"
}

stop() {
  pkill -f "cloudflared tunnel --config $CF_CONF" 2>/dev/null
  # Kill by listening port, then by process group: the listener is the
  # "next-server" child, and its parents ("node ... next dev", "npm exec")
  # would otherwise keep the port bound. The pattern carries the preview port,
  # so the production container on :20128 is never matched.
  pids=$(ss -ltnp 2>/dev/null | grep ":$PORT " | grep -oP 'pid=\K[0-9]+' | sort -u)
  for p in $pids; do
    pg=$(ps -o pgid= -p "$p" 2>/dev/null | tr -d ' ')
    [ -n "${pg:-}" ] && kill -TERM -- "-$pg" 2>/dev/null
    kill -TERM "$p" 2>/dev/null
  done
  pkill -f "next dev --port $PORT" 2>/dev/null
  sleep 2
  for p in $pids; do
    pg=$(ps -o pgid= -p "$p" 2>/dev/null | tr -d ' ')
    [ -n "${pg:-}" ] && kill -KILL -- "-$pg" 2>/dev/null
    kill -KILL "$p" 2>/dev/null
  done
  pkill -KILL -f "next dev --port $PORT" 2>/dev/null
  rm -f "$BASE/url.txt"
  echo "preview dimatikan"
}

status() {
  if port_up; then echo "dev: jalan di :$PORT"; else echo "dev: mati"; fi
  if tunnel_up; then echo "tunnel: jalan — $(url)"; else echo "tunnel: mati"; fi
  ps -eo rss,cmd | grep "next dev --port $PORT" | grep -v grep | awk '{printf "memori dev: %.0f MB\n",$1/1024}'
}

case "${1:-start}" in
  start) shift; start "${1:-}" ;;
  stop) stop ;;
  status) status ;;
  *) echo "pakai: $0 {start [--seed]|stop|status}"; exit 2 ;;
esac
