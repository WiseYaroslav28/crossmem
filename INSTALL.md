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
2. **Connected IDEs & Skills:** list which apps were configured (AntiGravity, Codex Desktop, Claude Desktop / Code) and confirm `SKILL.md` was installed.
3. **Indexed stats:** how many sessions and messages were indexed across each IDE.
4. **What works RIGHT NOW (0 API keys, 100% offline):**
   - Restart the IDE once so it loads the new `crossmem` MCP server.
   - Instant `< 50 ms` cross-IDE search across AntiGravity, Codex & Claude (`memory_search`, `memory_related`, `memory_read_turns`, `memory_media`).
5. **How to optionally enable AI Project Memory (Chronicle) & Smart `/compact`:**
   - Start the local bilingual (EN/RU) Web UI (`http://127.0.0.1:39229`):
     - Command: `node ~/.crossmem/app/bin/crossmem.js ui`
     - On Windows, the user can also double-click `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd`.
   - Open the **Settings / Настройки** tab to paste a free **Google Gemini API** key (https://aistudio.google.com/apikey), or connect **Ollama** (local), **OpenAI-compatible** (OpenRouter / NVIDIA NIM / DeepSeek / LM Studio), or **Anthropic Claude**.
6. Ask if the user wants you to start the local Web UI (`http://127.0.0.1:39229`) right now so they can inspect search results or add an API key.

---

## Uninstall (1 step)

Remove the `crossmem` entry from your IDE's MCP config (backups `*.crossmem-bak-*` sit next to each config file) and delete `~/.crossmem/app` (or the entire `~/.crossmem` folder to also erase `memory.db` and saved settings).
