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

# 2. Clone / update repository (preserves memory.db, config.json, providers.json)
mkdir -p "$CM_HOME"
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

echo ""
echo "=== CrossMem is installed and ready! ==="
echo "  1) Restart your IDE (AntiGravity / Codex / Claude) to activate the 8 MCP tools."
echo "  2) Fast cross-IDE search (< 50 ms) works immediately with 0 API keys."
echo "  3) Optional Web UI (search, Smart /compact, Chronicle, API keys):"
echo "       node \"$APP_DIR/bin/crossmem.js\" ui   -> http://127.0.0.1:39229"
echo ""
