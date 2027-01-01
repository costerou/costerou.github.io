#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

usage() {
  echo 'Usage: ./studio.sh [--port N] [--no-open] [--help]
Start Blog Studio on 127.0.0.1 (default port: $PORT or 4321).
Use --no-open to skip the browser. Press Ctrl+C to stop the server.'
}

port=${PORT:-4321}
open=true
while (($#)); do
  case $1 in
    --port) (($# >= 2)) || { usage >&2; exit 2; }; port=$2; shift 2 ;;
    --no-open) open=false; shift ;;
    --help|-h) usage; exit ;;
    *) usage >&2; exit 2 ;;
  esac
done
if [[ ! $port =~ ^0*([1-9][0-9]{0,4})$ ]] || ((10#${BASH_REMATCH[1]} > 65535)); then
  echo 'Expected a decimal port from 1 to 65535.' >&2
  exit 2
fi
export PORT=${BASH_REMATCH[1]}
url=http://127.0.0.1:$PORT
command -v curl >/dev/null || { echo 'Install curl to check Studio readiness.' >&2; exit 1; }

ready() {
  local route
  for route in /api/status /api/site/status; do
    if curl -qfs --noproxy '*' --max-time 1 "$url$route" |
      grep -Eq '"version"[[:space:]]*:[[:space:]]*"1"'; then
      return 0
    fi
  done
  return 1
}

open_studio() {
  echo "Blog Studio at $url"
  if $open; then
    xdg-open "$url" >/dev/null 2>&1 &
  fi
}

if ready; then
  open_studio
  exit 0
fi

export PATH="$PATH:$HOME/.local/bin:$HOME/.blood/bin"
if [[ $(blood --version 2>/dev/null || true) != "blood 0.0.30 "* ]]; then
  echo 'Running Studio setup for Blood 0.0.30…'
  ./studio/setup.sh
  export PATH="$HOME/.blood/bin:$PATH"
fi
mkdir -p .studio
blood --frozen build --dev
(cd studio && blood --frozen build --dev -o ../.studio/server)

.studio/server --port "$PORT" &
server=$!
shutdown() {
  trap "" INT TERM HUP
  kill -TERM "$server" 2>/dev/null || true
  wait "$server" 2>/dev/null || true
}
trap shutdown EXIT
trap 'exit 0' INT TERM HUP
for ((attempt=0; attempt<100; attempt++)); do
  kill -0 "$server" 2>/dev/null || break
  if ready; then
    open_studio
    echo 'Press Ctrl+C to stop Studio.'
    wait "$server"
    trap - EXIT
    exit 0
  fi
  sleep 0.1
done
echo "Studio failed to start at $url. Check the output above or try --port 4322." >&2
exit 1
