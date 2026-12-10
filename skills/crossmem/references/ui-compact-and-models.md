# Native UI Dashboard, Smart `/compact` & AI Providers

Read this reference when opening the CrossMem UI, running Smart `/compact`, creating a cross-IDE handoff, or helping the user configure AI models / Subscription CLIs.

## 1. Opening the Native Interactive Dashboard (`memory_app_open`)
CrossMem ships a self-contained 12-language SEP-1865 MCP App (`ui://crossmem/dashboard.html`) styled 1-in-1 with AntiGravity Features:
- Topbar controls: `[🔍 Search]` · `[📝 N Project Memory]` · `[🔖 Bookmarks]` · `[▓▓▓ N% Context / Smart Compact]` · `[◔ N% Live Quota]` · `[i Models / IDEs / Info]`.
- Always pass `cwd` (and `workspace` if known) when calling `memory_app_open`:
  ```json
  { "tab": "chronicle", "cwd": "C:/path/to/active/project" }
  ```
- Valid `tab` values: `chronicle` (default), `search`, `compact`, `media`, `settings`.
- **Unified CrossMem Core Daemon (`127.0.0.1:39229`):**
  - One shared resident background engine for AntiGravity Features, Codex Desktop, Codex++, Claude, WebUI, shared cross-IDE Bookmarks, live Codex `5h/1w` Quota, and centralized GitHub auto-updates.
  - Manage via `crossmem daemon [start|status|stop]` or `crossmem ui` (`http://127.0.0.1:39229`).
- **Native Codex Header Topbar (Zero-Patch, 100% chat width preserved):**
  - Built-in Zero-Patch launcher (never edits `WindowsApps`/`app.asar`): run `crossmem launch codex` (delegates to the single Core Daemon) or `crossmem shortcut codex` to create a Desktop/Start Menu shortcut.
  - Includes cross-IDE **Bookmarks `[🔖]`** (saved in shared SQLite `bookmarks` table, smooth scroll to saved messages) and **Live Codex Quota `[◔ N%]`** (reads local rollout `rate_limits` for `5h`/`1w` windows with zero network requests).
  - **Codex++ extension** (for users who already run Codex++): run `crossmem setup --codexpp` to install into `%APPDATA%\Codex++\user_scripts\crossmem` (routes through the Core Daemon when running, supports `titlebar` + `overlay` slots and Claude Desktop).
- **Host Isolation Guarantee:** Inside Codex or Claude, CrossMem binds strictly to the host IDE's active chat (honest `0%` on empty `/new` chats) and never leaks AntiGravity sessions.

## 2. Smart `/compact` & Cross-IDE Handoffs
- **Interactive UI flow:** Call `memory_app_open({ tab: "compact", cwd })`. The user sees live token savings (`before -> after (-%)`), AI-extracted theses categorized as **Keep / Brief / Drop**, and can copy either:
  - a `/compact` instruction prompt tailored for the host IDE, or
  - a **Handoff** brief to resume seamlessly in AntiGravity, Codex, or Claude.
- **Headless / tool flow:** Call `memory_showcase({ scope: "compact-prep", sessionUid })` to inspect must-keep decisions, 1-line anchors, and safe-to-drop chatter before compacting.
- Always update or save a `kind: "handoff"` Chronicle card via `memory_save` when handing work off between IDEs.

## 3. Supported AI Backends & Subscription CLI Tandem
- **Offline search (`<50 ms`) & media `scan` require ZERO keys.**
- **Chronicle crystallization & Smart `/compact`** support:
  1. **Google Gemini API (BYOK free tier):** multi-key failover pool in `~/.crossmem/providers.json` (`0600`, shared with AntiGravity Features) using `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`, and `gemini-decision-1` (zero-output-token radar/gate).
  2. **OpenAI-compatible / Anthropic / Ollama** named connections.
  3. **Subscription CLI Hot Pool (`agy`, `codex`, `gemini`, `claude`):** lets users without API keys run Chronicle / Compact via their existing IDE CLI subscription (Codex uses `ephemeral: true` so internal calls never clutter Recent chats).
  4. **Combo Tandem:** Pair free `gemini-decision-1` for instant radar/gating with a stronger model or Subscription CLI for Chronicle/Compact — configured in **`(i) → Models`**.
- **Security:** Never ask users to paste API keys into chat! Always open `memory_app_open({ tab: "settings" })` so keys are saved directly into `0600 ~/.crossmem/providers.json` out of model context.
