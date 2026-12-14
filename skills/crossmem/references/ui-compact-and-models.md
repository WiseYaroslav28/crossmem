# Interactive UI, Onboarding Wizard, Smart `/compact` & Model Routing

Read this reference when opening the CrossMem UI (`memory_app_open`), onboarding a user in Claude Code or any IDE, running Smart `/compact`, checking Self-Diagnostics, or explaining AI provider routing.

## 1. Interactive CrossMem UI (`memory_app_open`) Across All 5 IDEs
- **When to call:** User types `$crossmem`, `/crossmem`, `/crossmem-setup`, `/crossmem-chat`, `/crossmem-compact`, `/crossmem-search`, or asks in natural language to open CrossMem, enable auto-memory, configure Gemini/CLI/Ollama models, inspect diagnostics, or manage per-chat isolation.
- **Arguments:**
  - `tab`: `"chronicle"` (default) | `"search"` | `"compact"` | `"media"` | `"settings"` | `"wizard"` | `"chat-settings"`
  - `cwd`: Always pass the active workspace directory so CrossMem binds to the exact project and active chat.
  - `sessionUid`: Pass when known (especially for `"chat-settings"` and `"compact"`).
  - `query`: Optional initial search string for `tab: "search"`.
  - `openBrowser`: Optional boolean (`true` forces opening `http://127.0.0.1:39229` in the default browser).
- **Host-aware UI delivery (works everywhere without Electron patches):**
  - **MCP App GUI hosts (`Claude Desktop`, `Codex Desktop`, `AntiGravity`):** Renders the interactive `SEP-1865` panel inline (or via native topbar buttons `[🔍][📝][🔖][Context %][⚙]` in AntiGravity Features, `Codex (CrossMem)`, and `OpenCode`).
  - **Terminal / non-iframe hosts (`Claude Code`, `Kiro CLI`):** `memory_app_open` automatically starts `coreDaemon` (`127.0.0.1:39229`) and **opens the exact requested tab (`?view=wizard&host=claude&session=...`) in the user's browser**, so Claude Code users can configure Gemini keys, enable Auto-Memory (`every_turn`), pick CLI/Ollama engines, and tune chat settings in 1 click.
  - **Direct CLI commands:** `crossmem wizard`, `crossmem ui`, `crossmem chat-settings`, `crossmem status`.

## 2. Per-IDE Independent Profiles & Self-Diagnostics
- **Independent per-IDE profiles (`agy`, `codex`, `claude`, `opencode`, `kiro`):** Each IDE maintains its own UI toggles, injection mode (`every_turn` | `session_start` | `on_demand`), and preferred model routing while sharing `~/.crossmem/memory.db`, the FTS5/Vector search index, and the Gemini API key pool.
- **Self-Diagnostics (`Settings -> Diagnostics`):** Runs 6 live health checks (Core Daemon, SQLite DB & FTS5, IDE MCP + hooks integration, AI provider readiness, vector index, and background turn queue) with 1-click self-repair and anonymized bug report export.

## 3. Smart `/compact` (`/smartcompact`, `memory_showcase(scope="compact-prep")`, or `tab: "compact"`)
- **Zero-token chat command (`/smartcompact` / `/smartcompact auto`):** In AntiGravity, Codex Desktop, and OpenCode Desktop, typing `/smartcompact` directly in the chat input intercepts locally in `0 ms` (0 LLM tokens sent) and opens the Smart Compact review popover; `/smartcompact auto` analyzes and immediately delivers the IDE's native compaction flow (saving the verified `CompactCheckpoint` + triggering native `/compact` in Codex, or inserting and submitting the `/compact` priority map pill in AntiGravity). In Claude Code / CLI terminals, `/smartcompact` runs the synced slash prompt to open `tab: "compact"`.
- **Interactive UI flow (recommended):** Call `memory_app_open({ tab: "compact", cwd, sessionUid })` so the user can toggle extracted theses (`Keep` / `Brief` / `Drop`), attach custom notes, save a verified Handoff Checkpoint (`HND-*`), or transfer context cleanly.
- **Headless / agent-driven flow:** Call `memory_showcase({ scope: "compact-prep", workspace, sessionUid, fullSession: false, autoDescribeMedia: true, mediaEnrichLimit: 6 })` to receive structured theses of the active window after the latest checkpoint + compact L0 media summaries + clickable `file://` links.

## 4. AI Providers & Per-Task Model Routing (`0` Secrets Exposed to LLM)
- **0 API keys required** for `<50 ms` FTS5 BM25+ search, Relation Graph (`memory_related`), manual `memory_save`, cross-IDE bookmarks, local ONNX (`e5-small` / `gemma-300m`) vector search, and `knowledge` `.md` indexing.
- **Optional AI engines** (for automatic background Chronicle crystallization, Semantic Pre-Turn Radar, Smart `/compact`, and Vision/PDF/Audio L0/L1):
  1. **Subscription CLIs (`cli:agy`, `cli:codex`, `cli:claude`, `cli:gemini`):** Uses existing flat-rate IDE/CLI logins via the warm Hot CLI Broker.
  2. **Free Google AI Studio (`byok-gemini`):** Unlocks `gemini-decision-1` (`0` output tokens, up to 10,000 free RPD per Google Cloud project; supports multi-key rotation/failover).
  3. **Named Local & Custom Endpoints (`ollama`, `openai-compat`, `anthropic`, `openrouter`):** Supports multiple named servers (`providers.json`, `0600` local permissions, never exposed to MCP output) with per-task pinning (`connectionByTask` for `radar`, `chronicle`, `compact`, and `historySync`).
