#!/usr/bin/env bash
# Runs the app locally for development. Extra arguments are passed straight to Vite.
#
#   ./start_dev.sh            -> http://localhost:5173
#   ./start_dev.sh --host     -> also reachable from your phone on the same Wi-Fi
#   ./start_dev.sh --port 5180
#
# For the installable PWA (service worker, offline, "Add to Home screen") use:
#   npm run build && npm run preview
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v npm >/dev/null 2>&1; then
  echo "npm was not found. Install Node.js (npm ships with it) and run this again." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "==> node_modules is missing, installing dependencies"
  npm install
fi

if [ ! -f public/engine/stockfish-19-lite-single.wasm ]; then
  echo "!! public/engine/stockfish-19-lite-single.wasm is missing - analysis will not work." >&2
fi

echo "==> node $(node --version), npm $(npm --version)"

for arg in "$@"; do
  case "$arg" in
    --host|--host=true|--host=0.0.0.0)
      ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
      if [ -n "${ip}" ]; then
        echo "==> Phone on the same Wi-Fi: http://${ip}:5173"
      fi
      ;;
  esac
done

echo "==> Starting the dev server, press Ctrl+C to stop"
exec npm run dev -- "$@"
