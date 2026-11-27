#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"
BONSAI_PLIST="com.rumo.bonsai.plist"
WEB_PLIST="com.rumo.web.plist"
CF_PLIST="com.rumo.cloudflared.plist"

echo "==> Rumo Trip Mode: starting services and Cloudflare Tunnel"

mkdir -p "${LAUNCH_AGENTS_DIR}" "${PROJECT_DIR}/data"

# Detect whether a cloud / remote AI provider is configured in environment or .env.local
ENV_FILE="${PROJECT_DIR}/.env.local"
HAS_REMOTE_AI=0
if [[ -n "${GEMINI_API_KEY:-}" || -n "${GOOGLE_API_KEY:-}" || -n "${DISCOVER_AI_API_KEY:-}" ]]; then
  HAS_REMOTE_AI=1
elif [[ -f "${ENV_FILE}" ]] && grep -Eq '^(GEMINI_API_KEY|GOOGLE_API_KEY|DISCOVER_AI_API_KEY)=.+|^AI_PROVIDER=(gemini|google|openai)' "${ENV_FILE}"; then
  HAS_REMOTE_AI=1
fi

# 1. Local AI server (only when no remote/cloud AI key is configured)
if [[ "${HAS_REMOTE_AI}" -eq 1 ]]; then
  launchctl bootout "gui/$(id -u)/com.rumo.bonsai" 2>/dev/null || true
  echo "==> Cloud AI credentials detected — skipping local model daemon."
elif [[ -f "${PROJECT_DIR}/deploy/${BONSAI_PLIST}" ]]; then
  cp "${PROJECT_DIR}/deploy/${BONSAI_PLIST}" "${LAUNCH_AGENTS_DIR}/${BONSAI_PLIST}"
  launchctl bootout "gui/$(id -u)/com.rumo.bonsai" 2>/dev/null || true
  if curl -fsS http://127.0.0.1:8080/health >/dev/null 2>&1; then
    echo "==> Local AI server already online on 127.0.0.1:8080."
  else
    launchctl bootstrap "gui/$(id -u)" "${LAUNCH_AGENTS_DIR}/${BONSAI_PLIST}"
    echo "==> Started com.rumo.bonsai via launchd."
  fi
fi

cp "${PROJECT_DIR}/deploy/${WEB_PLIST}" "${LAUNCH_AGENTS_DIR}/${WEB_PLIST}"
cp "${PROJECT_DIR}/deploy/${CF_PLIST}" "${LAUNCH_AGENTS_DIR}/${CF_PLIST}"

# 2. Rumo Web Server (0.0.0.0:3000)
if curl -fsS http://127.0.0.1:3000/api/trips >/dev/null 2>&1; then
  echo "==> Rumo web server already online on port 3000."
else
  launchctl bootout "gui/$(id -u)/com.rumo.web" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "${LAUNCH_AGENTS_DIR}/${WEB_PLIST}"

  WEB_READY=0
  echo "==> Waiting for Rumo web server (port 3000)..."
  for _ in $(seq 1 6); do
    if curl -fsS http://127.0.0.1:3000/api/trips >/dev/null 2>&1; then
      WEB_READY=1
      echo "    Web server ready via launchd."
      break
    fi
    sleep 1
  done

  if [[ "${WEB_READY}" -eq 0 ]]; then
    echo "    launchd blocked by macOS Documents TCC — starting Next.js directly in session..."
    launchctl bootout "gui/$(id -u)/com.rumo.web" 2>/dev/null || true
    cd "${PROJECT_DIR}"
    nohup /opt/homebrew/bin/node ./node_modules/.bin/next start -H 0.0.0.0 -p 3000 \
      >"${PROJECT_DIR}/data/web.out.log" 2>"${PROJECT_DIR}/data/web.err.log" &
    for _ in $(seq 1 15); do
      if curl -fsS http://127.0.0.1:3000/api/trips >/dev/null 2>&1; then
        echo "    Web server ready (session process)."
        break
      fi
      sleep 1
    done
  fi
fi

# 3. Cloudflare Tunnel (rumo.jsabino.pt -> http://127.0.0.1:3000)
if [[ -f "${HOME}/.cloudflared/config.yml" ]]; then
  launchctl bootout "gui/$(id -u)/com.rumo.cloudflared" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "${LAUNCH_AGENTS_DIR}/${CF_PLIST}"
  echo ""
  echo "Public HTTPS Shareable Rumo URL (Cloudflare Tunnel):"
  echo "  https://rumo.jsabino.pt/t/viena-2026"
  echo ""
fi

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
if [[ -n "${LAN_IP}" ]]; then
  echo "Local Wi-Fi URL:"
  echo "  http://${LAN_IP}:3000/t/viena-2026"
  echo ""
fi

echo "==> Preventing sleep on AC power with caffeinate -dims"
exec caffeinate -dims
