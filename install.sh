#!/usr/bin/env bash
# CrossMem Installer for macOS & Linux
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash

set -euo pipefail

REPO_URL="https://github.com/WiseYaroslav28/crossmem.git"
TARBALL_URL="https://codeload.github.com/WiseYaroslav28/crossmem/tar.gz/refs/heads/main"
CM_HOME="${CROSSMEM_HOME:-$HOME/.crossmem}"
APP_DIR="$CM_HOME/app"

echo ""
echo "=== CrossMem Installer (macOS / Linux) ==="
echo "Target: $APP_DIR"

# 1. Verify Node.js >= 22.5.0 (built-in node:sqlite, zero C++ addons)
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js is not installed. CrossMem requires Node.js >= 22.5.0 (built-in node:sqlite)." >&2
  echo "  macOS: brew install node@22   (or https://nodejs.org)" >&2
  echo "  Linux: https://nodejs.org/en/download" >&2
  exit 1
fi

NODE_VER="$(node -v | sed 's/^v//')"
NODE_MAJ="$(echo "$NODE_VER" | cut -d. -f1)"
NODE_MIN="$(echo "$NODE_VER" | cut -d. -f2)"
if [ "$NODE_MAJ" -lt 22 ] || { [ "$NODE_MAJ" -eq 22 ] && [ "$NODE_MIN" -lt 5 ]; }; then
  echo "[ERROR] Found Node.js v$NODE_VER, but CrossMem requires Node.js >= 22.5.0 (built-in node:sqlite)." >&2
  echo "  macOS: brew install node@22   (or https://nodejs.org)" >&2
  echo "  Linux: https://nodejs.org/en/download" >&2
  exit 1
fi
echo "[OK] Node.js v$NODE_VER"

# 2. Download latest direct release tarball (tracks direct installs cleanly; falls back to git/tarball)
mkdir -p "$CM_HOME"
INSTALLED_FROM_RELEASE=0
LATEST_TAG="$(curl -fsSL -H 'User-Agent: crossmem-installer' 'https://api.github.com/repos/WiseYaroslav28/crossmem/releases/latest' 2>/dev/null | node -e "const d=require('fs').readFileSync(0,'utf8'); try{console.log(JSON.parse(d).tag_name||'')}catch{}" || true)"
if [ -n "$LATEST_TAG" ]; then
  ASSET_URL="https://github.com/WiseYaroslav28/crossmem/releases/download/${LATEST_TAG}/crossmem-${LATEST_TAG}.tar.gz"
  TMP_DIR="$(mktemp -d)"
  if curl -fsSL "$ASSET_URL" | tar -xz -C "$TMP_DIR" 2>/dev/null && [ -f "$TMP_DIR/bin/crossmem.js" ]; then
    echo "[1/4] Downloaded CrossMem ${LATEST_TAG} direct release package."
    rm -rf "$APP_DIR"
    mv "$TMP_DIR" "$APP_DIR"
    INSTALLED_FROM_RELEASE=1
  else
    rm -rf "$TMP_DIR"
  fi
fi

if [ "$INSTALLED_FROM_RELEASE" -eq 0 ]; then
  if [ -d "$APP_DIR/.git" ] && command -v git >/dev/null 2>&1; then
    echo "[1/4] Updating existing CrossMem clone..."
    git -C "$APP_DIR" fetch --depth 1 origin main
    git -C "$APP_DIR" reset --hard origin/main
  elif [ ! -d "$APP_DIR" ] && command -v git >/dev/null 2>&1; then
    echo "[1/4] Cloning CrossMem repository..."
    git clone --depth 1 "$REPO_URL" "$APP_DIR"
  else
    echo "[1/4] Downloading CrossMem tarball..."
    TMP_DIR="$(mktemp -d)"
    trap 'rm -rf "$TMP_DIR"' EXIT
    curl -fsSL "$TARBALL_URL" | tar -xz -C "$TMP_DIR" --strip-components=1
    rm -rf "$APP_DIR"
    mv "$TMP_DIR" "$APP_DIR"
    trap - EXIT
  fi
fi

chmod +x "$APP_DIR/bin/crossmem.js" || true

# 3. Install 2 runtime dependencies (@modelcontextprotocol/sdk, zod)
echo "[2/4] Installing dependencies (@modelcontextprotocol/sdk, zod)..."
cd "$APP_DIR"
if [ -f package-lock.json ]; then
  npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund
else
  npm install --omit=dev --no-audit --no-fund
fi

# 4. Auto-configure detected IDEs (with automatic backups) + install SKILL.md
echo "[3/4] Detecting IDEs (AntiGravity, Codex, Claude, OpenCode) & registering MCP + SKILL.md..."
node "$APP_DIR/bin/crossmem.js" setup

# 5. Initial offline incremental index (0 API calls)
echo "[4/4] Building local SQLite FTS5 + cross-IDE graph index (0 API keys)..."
node "$APP_DIR/bin/crossmem.js" index
echo ""
node "$APP_DIR/bin/crossmem.js" status

# 6. Start unified CrossMem Core Daemon (per-user loopback port)
node "$APP_DIR/bin/crossmem.js" daemon start >/dev/null 2>&1 || true
CORE_PORT="$(node "$APP_DIR/bin/crossmem.js" port 2>/dev/null | head -n1 | tr -dc '0-9')"
CORE_PORT="${CORE_PORT:-39229}"

# Anonymous GitHub Release OS + IDE channel counter (zero PII, skipped when CI or CROSSMEM_NO_CHANNEL_PING=1)
if [ -n "${LATEST_TAG:-}" ]; then
  node "$APP_DIR/bin/crossmem.js" channel-ping --tag "$LATEST_TAG" --direct >/dev/null 2>&1 || true
else
  node "$APP_DIR/bin/crossmem.js" channel-ping --direct >/dev/null 2>&1 || true
fi

echo ""
echo "=== CrossMem is installed and ready! ==="
echo "  1) Restart your IDE (AntiGravity / Codex / Claude / OpenCode) to activate the MCP tools."
echo "  2) Fast cross-IDE search (< 50 ms) & shared Bookmarks work immediately with 0 API keys."
if [ "$(uname -s)" = "Darwin" ] && { [ -d "/Applications/Codex.app" ] || [ -d "$HOME/Applications/Codex.app" ]; }; then
  node "$APP_DIR/bin/crossmem.js" shortcut codex >/dev/null 2>&1 || true
  echo "  [Codex Desktop detected — Zero-Patch 1-in-1 Topbar + 5h/1w Quota HUD]"
  echo "    • Created 1-click app: ~/Applications/Codex (CrossMem).app (never modifies Codex.app!)"
  echo "    • Launch from Applications, Spotlight (Cmd+Space), or drag it into your Dock."
  echo "    • Regular Codex.app remains untouched (MCP memory & \$crossmem still work there too)."
fi
echo "  3) Local Web UI & Unified Core Daemon (http://127.0.0.1:${CORE_PORT}):"
echo "       Setup Wizard: http://127.0.0.1:${CORE_PORT}/?view=wizard  |  Slash commands: /crossmem-setup, /crossmem-chat"
echo "       node \"$APP_DIR/bin/crossmem.js\" daemon status   |   node \"$APP_DIR/bin/crossmem.js\" ui"
AGY_TIP="$(node -e "import('$APP_DIR/src/setup.js').then(m=>{const a=m.detectDesktopApps().antigravity; if(a.featuresInstalled){console.log('AGY_FEATURES:'+a.featuresVersion)}else if(a.detected){console.log('AGY_PLAIN')}}).catch(()=>{})" 2>/dev/null || true)"
if [[ "$AGY_TIP" == AGY_FEATURES:* ]]; then
  echo "  [AntiGravity Features ${AGY_TIP#AGY_FEATURES:} detected] Shared ~/.crossmem/memory.db + Core Daemon (${CORE_PORT}) are active; no duplicate AntiGravity UI was added."
elif [ "$AGY_TIP" = "AGY_PLAIN" ]; then
  echo ""
  echo "  [Google AntiGravity detected — Unified Full UI Integration available]"
  echo "    CrossMem installed the zero-patch side panel (Overview -> Plugins -> CrossMem)."
  echo "    Enable full native AntiGravity UI (AntiGravity Features) for:"
  echo "      • Native topbar buttons (Search, Chronicle Memory, Bookmarks, Context % & Settings)"
  echo "      • 12-language UI translation (10,000+ strings), 5h/1w quota gauges & Multi-IDE Wrapped"
  echo "      • Shared ~/.crossmem/memory.db across AntiGravity, Codex & OpenCode"
  echo "    (Modifies AntiGravity UI bundle; answer 'n' to keep zero-patch side panel only.)"
  SHOULD_INSTALL_AGY=0
  if [ "${CROSSMEM_INSTALL_AGY_UI:-}" = "1" ]; then
    SHOULD_INSTALL_AGY=1
  elif [ "${CROSSMEM_INSTALL_AGY_UI:-}" = "0" ]; then
    SHOULD_INSTALL_AGY=0
  elif [ -t 1 ] && [ -r /dev/tty ] && [ -z "${CI:-}" ] && [ -z "${CROSSMEM_NON_INTERACTIVE:-}" ]; then
    printf "  Enable full native AntiGravity UI now? [Y/n] " > /dev/tty
    IFS= read -r AGY_ANS < /dev/tty || AGY_ANS=""
    case "$AGY_ANS" in
      n|N|no|NO|No|н|Н|нет|НЕТ|Нет) SHOULD_INSTALL_AGY=0 ;;
      *) SHOULD_INSTALL_AGY=1 ;;
    esac
  else
    echo "  Non-interactive mode: run with CROSSMEM_INSTALL_AGY_UI=1 or install directly:"
    echo "    curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash"
  fi
  if [ "$SHOULD_INSTALL_AGY" -eq 1 ]; then
    echo "  Activating full native AntiGravity UI (AntiGravity Features)..."
    if curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash; then
      node "$APP_DIR/bin/crossmem.js" setup >/dev/null 2>&1 || true
      if [ -n "${LATEST_TAG:-}" ]; then
        node "$APP_DIR/bin/crossmem.js" channel-ping --tag "$LATEST_TAG" --agy-via-crossmem >/dev/null 2>&1 || true
      else
        node "$APP_DIR/bin/crossmem.js" channel-ping --agy-via-crossmem >/dev/null 2>&1 || true
      fi
      echo "  Full native AntiGravity UI activated; duplicate side panel removed automatically."
    else
      echo "  Could not auto-install AntiGravity Features. Manual install:"
      echo "    curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash"
    fi
  fi
fi
if [ -t 1 ] && [ -z "${CI:-}" ] && [ -z "${CROSSMEM_NON_INTERACTIVE:-}" ] && [ "${CROSSMEM_NO_OPEN:-}" != "1" ]; then
  if node "$APP_DIR/bin/crossmem.js" wizard --if-fresh 2>/dev/null | grep -q '"opened"[[:space:]]*:[[:space:]]*true'; then
    echo "  4) Opened 1-minute Setup Wizard in your browser (http://127.0.0.1:${CORE_PORT}/?view=wizard)!"
  fi
fi
echo ""
