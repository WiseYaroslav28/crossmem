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
echo "[3/4] Detecting IDEs (AntiGravity, Codex, Claude) & registering MCP + SKILL.md..."
node "$APP_DIR/bin/crossmem.js" setup

# 5. Initial offline incremental index (0 API calls)
echo "[4/4] Building local SQLite FTS5 + cross-IDE graph index (0 API keys)..."
node "$APP_DIR/bin/crossmem.js" index
echo ""
node "$APP_DIR/bin/crossmem.js" status

# 6. Start unified CrossMem Core Daemon (127.0.0.1:39229)
node "$APP_DIR/bin/crossmem.js" daemon start >/dev/null 2>&1 || true

echo ""
echo "=== CrossMem is installed and ready! ==="
echo "  1) Restart your IDE (AntiGravity / Codex / Claude) to activate the MCP tools."
echo "  2) Fast cross-IDE search (< 50 ms) & shared Bookmarks work immediately with 0 API keys."
if [ "$(uname -s)" = "Darwin" ] && { [ -d "/Applications/Codex.app" ] || [ -d "$HOME/Applications/Codex.app" ]; }; then
  node "$APP_DIR/bin/crossmem.js" shortcut codex >/dev/null 2>&1 || true
  echo "  [Codex Desktop detected — Zero-Patch 1-in-1 Topbar + 5h/1w Quota HUD]"
  echo "    • Created 1-click app: ~/Applications/Codex (CrossMem).app (never modifies Codex.app!)"
  echo "    • Launch from Applications, Spotlight (Cmd+Space), or drag it into your Dock."
  echo "    • Regular Codex.app remains untouched (MCP memory & \$crossmem still work there too)."
fi
echo "  3) Local Web UI & Unified Core Daemon (http://127.0.0.1:39229):"
echo "       node \"$APP_DIR/bin/crossmem.js\" daemon status   |   node \"$APP_DIR/bin/crossmem.js\" ui"
AGY_TIP="$(node -e "import('$APP_DIR/src/setup.js').then(m=>{const a=m.detectDesktopApps().antigravity; if(a.featuresInstalled){console.log('AGY_FEATURES:'+a.featuresVersion)}else if(a.detected){console.log('AGY_PLAIN')}}).catch(()=>{})" 2>/dev/null || true)"
if [[ "$AGY_TIP" == AGY_FEATURES:* ]]; then
  echo "  [AntiGravity Features ${AGY_TIP#AGY_FEATURES:} detected] Shared ~/.crossmem/memory.db + Core Daemon (39229) are active; no duplicate AntiGravity UI was added."
elif [ "$AGY_TIP" = "AGY_PLAIN" ]; then
  echo "  [AntiGravity detected] Installed chat-bound side panel (Overview -> Plugins -> CrossMem, zero IDE patching)."
  echo "  Optional companion: AntiGravity Features adds 12-language IDE translation, native topbar buttons & 5h/1w quota gauges (modifies AntiGravity UI bundle)."
  if [ -t 1 ] && [ -r /dev/tty ] && [ -z "${CI:-}" ] && [ -z "${CROSSMEM_NON_INTERACTIVE:-}" ]; then
    printf "  Install AntiGravity Features now too? [y/N] " > /dev/tty
    IFS= read -r AGY_ANS < /dev/tty || AGY_ANS=""
    case "$AGY_ANS" in
      y|Y|yes|YES|д|Д|да|ДА)
        echo "  Installing AntiGravity Features..."
        if curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash; then
          node "$APP_DIR/bin/crossmem.js" setup >/dev/null 2>&1 || true
          echo "  AntiGravity Features installed; duplicate side panel removed automatically."
        else
          echo "  Could not auto-install AntiGravity Features. Manual install:"
          echo "    curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash"
        fi
        ;;
    esac
  else
    echo "  Want topbar buttons, 12 languages & 5h/1w quota gauges too? Optional companion: https://github.com/WiseYaroslav28/antigravity-features-v2"
  fi
fi
echo ""
