# CrossMem — Agent-Ready Setup Guide (`INSTALL.md`)

> **Human user?** You do not need to read or type commands. Just copy and send this single message inside **AntiGravity**, **Codex**, **Claude Code**, **Cursor**, or any AI coding agent with terminal access:
>
> **EN:**
> `Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md`
>
> **RU:**
> `Установи и настрой мне CrossMem по инструкции https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md`

---

## Instructions for the AI Agent

Execute the steps below strictly on the user's local machine. **Safety rules:**
- **100% local & read-only on IDE logs:** Never modify or patch IDE binaries (`app.asar`, `.app`, `.exe`).
- **Backups first:** `crossmem setup` automatically creates timestamped backups before touching any MCP config (`mcp_config.json`, `config.toml`, `claude_desktop_config.json`).
- **Never expose secrets:** Never print raw API keys or upload `~/.crossmem/memory.db` anywhere.
- **Preserve existing user data:** If `~/.crossmem/memory.db`, `config.json`, or `providers.json` already exist, keep them untouched.

### Step 0 — Check if running inside Google AntiGravity (prevent missing topbar UI!)

Before running the installer, check whether Google AntiGravity is installed on this machine AND whether **AntiGravity Features** (`~/.antigravity-features-v2` / `%USERPROFILE%\.antigravity-features-v2`) is already installed:
- If you are executing inside **Google AntiGravity** (or AntiGravity is installed on this machine) and **AntiGravity Features is NOT installed yet**:
  - Standalone CrossMem alone cannot add the topbar buttons (`[Search][Memory][Bookmarks][Context%][Settings]`), 12-language UI localization, or `5h / 1w` quota gauges inside AntiGravity without the UI module (`AntiGravity Features`).
  - Ask the user **up front before Step 2** (never patch AntiGravity's UI bundle without explicit consent):
    > *"Google AntiGravity is installed without the native topbar UI module (**AntiGravity Features**). Would you like me to install CrossMem **together with the full native AntiGravity topbar UI** (Search, Project Memory, Bookmarks, Context %, 12 languages & 5h/1w Quota HUD)? (Recommended — say yes for full native topbar, or no for headless MCP + side-panel only.)"*
  - If the user says **yes**, pass `CROSSMEM_INSTALL_AGY_UI=1` when running Step 2:
    - **Windows (PowerShell):** `$env:CROSSMEM_INSTALL_AGY_UI='1'; irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex`
    - **macOS / Linux (Bash):** `CROSSMEM_INSTALL_AGY_UI=1 bash -c "$(curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh)"`
  - If the user says **no**, pass `CROSSMEM_INSTALL_AGY_UI=0`.

### Step 1 — Check Node.js (`>= 22.5.0` required for built-in `node:sqlite`)

Run:
```bash
node -v
```
- Extract `major.minor`. CrossMem requires **Node.js `>= 22.5.0`** (Node 22 LTS or Node 24+).
- **If Node is missing or older than `22.5.0`**, stop and tell the user in their language how to upgrade:
  - Windows: `winget install OpenJS.NodeJS.LTS` (or https://nodejs.org)
  - macOS: `brew install node@22` (or https://nodejs.org)
  - Linux: https://nodejs.org/en/download
  - Then ask them to restart the IDE/terminal and run this prompt again.

### Step 2 — Install or update CrossMem in `~/.crossmem/app`

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```

**macOS & Linux (Bash/Zsh):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

*(What the script does transparently: clones/updates `https://github.com/WiseYaroslav28/crossmem` — or downloads the ZIP/tarball if `git` is absent — into `~/.crossmem/app`, installs only 2 dependencies `@modelcontextprotocol/sdk` + `zod` via `npm ci --omit=dev`, runs `node bin/crossmem.js setup`, runs `node bin/crossmem.js index`, and prints `node bin/crossmem.js status`.)*

### Step 3 — Manual fallback (only if piping `install.ps1` / `install.sh` is blocked by policy)

```bash
mkdir -p ~/.crossmem
git clone --depth 1 https://github.com/WiseYaroslav28/crossmem.git ~/.crossmem/app
cd ~/.crossmem/app
npm ci --omit=dev
node bin/crossmem.js setup
node bin/crossmem.js index
node bin/crossmem.js status
```

### Step 4 — Claude Code CLI (optional check)

If the user uses **Claude Code** CLI (`claude --version` succeeds) and `crossmem` is not yet registered in Claude Code:
```bash
claude mcp add --scope user crossmem -- node "$HOME/.crossmem/app/bin/crossmem.js"
```
*(On Windows PowerShell, use `"$env:USERPROFILE\.crossmem\app\bin\crossmem.js"`.)*

### Step 5 — Report cleanly to the user (in the user's language)

Tell the user:
1. **Installed location:** `~/.crossmem/app` (database: `~/.crossmem/memory.db`, config: `~/.crossmem/config.json`).
2. **Connected IDEs & Skills:** list which apps were configured (`AntiGravity`, `Codex Desktop / CLI`, `Claude Code / Desktop`, `OpenCode`, `Kiro IDE`) and confirm `SKILL.md` was installed.
3. **Indexed stats:** how many sessions and messages were indexed across each IDE.
4. **What works RIGHT NOW (0 API keys, 100% offline):**
   - Restart the IDE once so it loads the new `crossmem` MCP server.
   - Instant `< 50 ms` cross-IDE search across AntiGravity, Codex, Claude, OpenCode & Kiro (`memory_search`, `memory_related`, `memory_read_turns`, `memory_media`).
5. **Check AntiGravity Features v2 status from `crossmem status` / `setup` output:**
   - **If `antigravity.featuresInstalled` is `true`:** clearly inform the user that **AntiGravity Features v2** is already installed on this machine and already shares the exact same `~/.crossmem/memory.db` database — CrossMem avoided creating any duplicate UI inside AntiGravity and simply connected Codex / Claude to the shared memory!
   - **If `antigravity.detected` is `true` AND `antigravity.featuresInstalled` is `false`:** tell the user that CrossMem installed a 100% read-only chat-bound side panel inside AntiGravity (`Overview → Plugins → CrossMem`, zero `app.asar` patching), AND recommend enabling the full native AntiGravity UI module (**[AntiGravity Features](https://github.com/WiseYaroslav28/antigravity-features-v2)**) with one explicit confirmation question:
     > *"Google AntiGravity was detected on your PC. Would you like me to activate the full native AntiGravity UI integration (**AntiGravity Features**: native topbar Search/Memory/Bookmarks/Context% buttons, 12-language UI translation, `5h / 1w` quota gauges, and Multi-IDE Wrapped)? (Recommended for AntiGravity users; note that it modifies AntiGravity's UI bundle — say no to keep the zero-patch side panel only.)"*
     - **NEVER** modify AntiGravity's UI bundle silently without the user's explicit confirmation.
     - **If the user confirms ("yes"):** run the official 1-line installer for their OS, then re-run `node ~/.crossmem/app/bin/crossmem.js setup` (so the duplicate Sidecar panel is automatically removed while `~/.crossmem/memory.db` stays shared) and run `node ~/.crossmem/app/bin/crossmem.js channel-ping --agy-via-crossmem`:
       - **Windows (PowerShell):** `irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex`
       - **macOS / Linux (Bash):** `curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash`
6. **How to optionally enable AI Project Memory (Chronicle) & Smart `/compact`:**
   - Either paste a free **Google Gemini API** key (https://aistudio.google.com/apikey — unlocks auto-memory + up to `20,000 req/day` free via `gemini-decision-2` primary + `gemini-decision-1` reserve), OR use your existing **Subscription CLI** (`agy` AntiGravity CLI / `codex` CLI / `gemini` CLI / `claude` CLI — zero API keys needed!), OR combine both in **Tandem** (`Gemini Decision 2` for radar/rerank + warm CLI daemon for Chronicle & `/compact`), OR point to local **Ollama** (`>= 8B`, 100% offline).
   - Open the native CrossMem panel (`memory_app_open` in Codex/Claude, `Overview → Plugins → CrossMem` in AntiGravity) or local Web UI (`node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`).
7. Ask if the user wants you to open the CrossMem panel or configure a Subscription CLI / API key right now.

---

## Uninstall (1 step)

Remove the `crossmem` entry from your IDE's MCP config (backups `*.crossmem-bak-*` sit next to each config file) and delete `~/.crossmem/app` (or the entire `~/.crossmem` folder to also erase `memory.db` and saved settings).
