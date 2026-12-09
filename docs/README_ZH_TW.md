# 🧠 CrossMem — 為所有 AI 程式開發工具打造的統一本機大腦

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#快速安裝)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#隱私與安全)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 語言（12 種）：</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 一句話讓 AI Agent 自動安裝（免開終端機）</a>
</p>

> **低於 50ms 的離線跨 IDE 記憶搜尋、三平面 AI 專案記憶（Chronicle）、智慧 `/compact` 與惰性媒體索引 —— 橫跨 AntiGravity 2.0、OpenAI Codex Desktop 與 Claude Desktop / Code 共享。**
>
> - **100% 本機執行，對 IDE 紀錄唯讀** —— 零雲端同步、零遙測、零二進位檔修補。
> - **零原生 C++ 擴充套件** —— 採用 Node.js（`>= 22.5.0`）內建的 `node:sqlite`（`WAL` 模式），僅有 **2 個執行階段相依套件**（`@modelcontextprotocol/sdk` 與 `zod`）。
> - **原生 MCP App（`ui://crossmem/dashboard.html`，SEP-1865）工具 `memory_app_open`** —— 完全不需要開啟瀏覽器，即可直接在 **Codex Desktop、Claude Desktop、Cursor 與 AntiGravity** 內部顯示互動式 5 分頁面板（**搜尋 · 編年史 Chronicle · 智慧 `/compact` · 媒體 · 設定與 API 金鑰**，支援對話內嵌、`+` 側邊面板與左側邊欄）；另為 CLI 用戶端提供內建雙語（EN / RU）本機 Web UI（`http://127.0.0.1:39229`）作為備援（不需安裝 AntiGravity！）。
>
> **🇬🇧 需要英文版？** 👉 [**閱讀英文 README**](../README.md)。  
> **🚀 正在使用 Google AntiGravity 2.0，想直接獲得內嵌於 IDE 的按鈕、12 國語言介面與 `5h/1w` 配額條？** CrossMem 已內建於 [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2)。

---

## ⚡ 快速安裝

### 方式 1 — 免開終端機（在任何 AI 對話中傳送 1 則訊息）
不是工程師，或不想打開命令列嗎？只要複製並貼上**這 1 則訊息**到 **AntiGravity**、**Codex**、**Claude Code** 或 **Cursor**：

```text
請按照 https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md 的說明安裝並設定 CrossMem
```

你的 AI Agent 會自動檢查 Node.js `>= 22.5`、將 CrossMem 安裝至 `~/.crossmem/app`、備份並設定偵測到的 IDE（`mcp_config.json` / `config.toml` / `claude_desktop_config.json`）、安裝 `SKILL.md`，並自動建立本機搜尋索引。

### 方式 2 — 終端機單行指令安裝

**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*（同時會建立可連點兩下啟動本機 Web UI 的 `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` 啟動器。）*

**macOS & Linux (Terminal)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**系統需求：** Node.js **`>= 22.5.0`**（提供內建 `node:sqlite`）。安裝後請重新啟動 IDE 一次，讓它載入 `crossmem` MCP 伺服器。

---

## 🖥️ 原生 MCP App（`SEP-1865`）+ 本機 Web UI 備援

自 **`v1.1.0`** 起，CrossMem 內建原生 **MCP App（`ui://crossmem/dashboard.html`，SEP-1865 規範）**，透過 **`memory_app_open`** 工具直接在 AI 用戶端**內部**渲染互動式 5 分頁面板，**免開瀏覽器**：

- **🔍 搜尋（Search）** · **🧠 編年史（Chronicle）** · **✂️ 智慧 `/compact`** · **🖼️ 媒體（Media）** · **⚙️ 設定與 API 金鑰（Settings & API Keys）**
- 原生支援 **Codex Desktop**、**Claude Desktop**、**Cursor** 與 **AntiGravity**（*對話內嵌 inline、`+` 側邊面板與左側邊欄*）。
- **CLI 用戶端備援：** 若你在終端機中使用，或用戶端尚未支援 SEP-1865，可執行 `node ~/.crossmem/app/bin/crossmem.js ui` 並開啟 `http://127.0.0.1:39229` 的本機 Web UI。

---

## 🧩 內建功能（0 API 金鑰 vs 選用 AI 模型）

所有資料都儲存在**單一 SQLite 資料庫**（`~/.crossmem/memory.db`，WAL 模式）中 —— 無須分別安裝多個外掛或專案庫：

| 功能 | **0 API 金鑰**可用？ | 預設狀態 | 使用位置 |
| :--- | :---: | :---: | :--- |
| **極速跨 IDE 搜尋（`< 50 ms`）** — SQLite `FTS5 BM25+`（支援 RU/EN 詞幹還原），涵蓋 **AntiGravity + Codex + Claude** | ✅ **是（100% 離線）** | 開啟 | MCP (`memory_search`) + MCP App / Web UI (`🔍 Search`) + CLI |
| **跨 IDE 關聯圖譜** — 透過共用檔案、程式符號與引用串連不同 IDE 的相關對話 | ✅ **是（100% 離線）** | 開啟 | MCP (`memory_related`) |
| **精準回合讀取與機密遮蔽** — 自動隱藏 API 金鑰、密碼、URL 憑證與大型 `base64` 資料區塊 | ✅ **是（100% 離線）** | 開啟 | MCP (`memory_read_turns`) |
| **惰性媒體與文件索引（`L0/L1/L2`）** — 以 SHA-256 去重的截圖、PDF 與音訊索引 | ✅ 中繼資料離線 · Vision 選用 | 開啟 | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Media`) |
| **智慧 `/compact` 預備** — 在壓縮前檢視目前對話並萃取重點，由你自行挑選要保留的內容 | 🤖 選用 AI 模型 *（無金鑰時提供離線骨架）* | 就緒 | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **AI 專案記憶（Chronicle）** — 三平面主題卡片、雙層無損展開、僅增量 `PreInvocation`、**專案 vs 獨立對話**範圍與外部 IDE 篩選、寫入端防挾持防護、`undo` 復原 | 🤖 需要 AI 模型 *（免費 Gemini API 金鑰或本機 Ollama）* | **關閉**（`provider: off`） | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **原生 MCP App（`ui://crossmem/dashboard.html`，SEP-1865）** — 直接在 Codex Desktop、Claude Desktop、Cursor 與 AntiGravity 內顯示 5 分頁互動面板（*內嵌、`+` 側邊面板與左側邊欄*），免開瀏覽器 | ✅ **是（100% 本機）** | 就緒 | MCP (`memory_app_open`) |
| **本機 Web UI 儀表板（`127.0.0.1:39229`）** — CLI 用戶端備援：5 個分頁（`EN / RU`）、金鑰管理、配額追蹤、IDE 自動連線 | ✅ **是（100% 本機）** | 就緒 | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **CrossMem 不包含什麼？** 專屬特定 IDE 的介面修補功能（例如 AntiGravity 的 12 國語言翻譯、`5h/1w` `agy usage` 配額條、書籤與年度回顧 Wrapped）僅收錄於 [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2)。

---

## 🏗️ 運作方式

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 紀錄\n(唯讀)"] --> IDX["增量解析器\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(唯讀)"] --> IDX
  CLD["Claude Desktop / Code\n(唯讀)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 個明確 MCP 工具\n(stdio · 0 eval)"]
  MCP --> APP["原生 MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["本機 Web UI (CLI 備援)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["僅增量 PreInvocation Hook\n(無變更回合消耗 0 Token)"]
  LLM["選用 LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. 自行啟用 .-> DB
```

### 支援的 AI 供應商（供 Chronicle 與智慧 `/compact` 使用）
可直接在原生 **MCP App（`memory_app_open` → `⚙️ Settings & API Keys`）** 或 **`http://127.0.0.1:39229` → `⚙️ Settings`** 中設定（金鑰以 `0600` 權限儲存於本機，絕不寫入紀錄或外洩）：
- `off` *（預設）* — 100% 離線，零網路連線。
- `byok-gemini` — **Google AI Studio** 免費方案金鑰池，內建太平洋時間（Pacific Time）RPD/RPM 配額防護與自動串聯降級（`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`）。
- `openai-compat` — OpenAI、OpenRouter、**NVIDIA NIM (Nemotron)**、DeepSeek、Groq、LM Studio、vLLM 或任何相容 OpenAI 的伺服器。
- `anthropic` — Anthropic Claude API。
- `ollama` — 100% 私密的本機電腦模型（`4B–9B+`）。

---

## 🛠️ 9 個明確 MCP 工具

| 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 開啟原生 **MCP App（`ui://crossmem/dashboard.html`，SEP-1865）** —— 直接於 Codex Desktop、Claude Desktop、Cursor 與 AntiGravity 內部渲染互動式 5 分頁面板（*搜尋 · Chronicle · 智慧 `/compact` · 媒體 · 設定與 API 金鑰*），免開瀏覽器 |
| `memory_search` | `< 50 ms` 跨 IDE 搜尋（`sources`、`excludeSources`、`scope: project\|linked\|all`、`since`、`minScore`） |
| `memory_read_turns` | 從任何已建立索引的工作階段（`agy:*`、`codex:*`、`claude:*`）讀取精準對話回合 |
| `memory_related` | 跨 IDE IDF 關聯圖譜（共用檔案／符號／引用）+ 平行進行中的對話 |
| `memory_showcase` | 三平面 Chronicle 檢視（`compact \| balanced \| deep`）或單張卡片無損 L3 檢閱（`focusItemId`） |
| `memory_save` | 建立、補充、更新狀態、`supersedesTopicId`、`pin` 釘選或 `undo` 復原具版本控制的 Chronicle 卡片 |
| `memory_media` | 針對圖片、PDF、音訊與文件的惰性多模態索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 嚴格宣告式 JSON 批次處理（`search → related → read_turns → filter → project_fields`，**零 `eval`**） |
| `memory_status` | 各 IDE 索引統計、偵測到的桌面端應用程式、供應商狀態（零機密資訊）與 `reindex` |

---

## 💻 CLI 指令參考

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 啟動 stdio MCP 伺服器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 開啟本機 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 預覽 MCP 與 SKILL.md 變更但不寫入
node ~/.crossmem/app/bin/crossmem.js setup           # 自動設定 AntiGravity、Codex 與 Claude（含備份）
node ~/.crossmem/app/bin/crossmem.js index           # 跨所有 IDE 執行增量本機索引
node ~/.crossmem/app/bin/crossmem.js status          # 資料庫統計、偵測到的 IDE 與供應商摘要
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**手動 MCP 設定範例（適用於任何 MCP 用戶端）：**
```json
{
  "mcpServers": {
    "crossmem": {
      "command": "node",
      "args": ["/absolute/path/to/.crossmem/app/bin/crossmem.js"]
    }
  }
}
```

---

## 🔒 隱私與安全

- **僅限本機連線：** 備援 Web UI 嚴格繫結至 `127.0.0.1`，具備 Content-Security-Policy 與跨來源 CSRF 防護。
- **無遙測、無雲端資料庫：** 所有資料皆保留於 `~/.crossmem/`。
- **內建機密遮蔽器：** 在儲存或傳送片段前自動移除 `AIza...`、`sk-...`、`ghp_...`、URL 憑證、私鑰與大型 `base64` 資料。
- **零程式碼動態執行原語：** 程式碼庫中絕無 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **跨平台驗證：** 透過 GitHub Actions 自動化測試套件（`27` 項測試，含即時 stdio MCP）於 **Linux、Windows 與 macOS**（Node 22 & 24）驗證通過。

---

---

## 💜 支持與贊助 (Support & Donate)

如果 **CrossMem** 每天都幫您在 AntiGravity、Codex 與 Claude 中省下時間，歡迎在 GitHub 給顆 ⭐ **Star** 或贊助開源開發：

- **💳 信用卡 (Tribute Web)：** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (卡片與 Telegram Stars)：** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 加密貨幣 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`)：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 授權條款

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
