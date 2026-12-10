# 🧠 CrossMem v1.8 — 適用於所有 AI 程式開發應用的統一本地大腦

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-快速安裝)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-v18-核心功能)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-隱私與安全)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 語言 (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 一句話代理安裝（零終端機操作）</a>
</p>

> **低於 50 ms 的離線跨 IDE 搜尋、三平面 AI 專案記憶（Chronicle）、原生專案實體、支援衝突合併的對話分支、智慧 `/compact` 與惰性媒體索引 — 在 AntiGravity 2.0、OpenAI Codex Desktop 與 Claude Desktop / Code 之間共享。**
>
> - **100% 本地執行且僅唯讀存取 IDE 日誌** — 無雲端同步、無遙測回報、零二進位檔修補。
> - **跨 IDE 一對一統一介面** — 與 [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) 完全一致的置頂導覽列介面，原生內嵌於 **Codex Desktop**、**Claude Desktop**、**Cursor**（SEP-1865 MCP App `ui://`）、**AntiGravity Sidecar** 及本地 WebUI（`127.0.0.1:39229`），支援 **12 種語言**。
> - **嚴格繫結目前作用中對話** — 在 Codex 或 Claude 中開啟 CrossMem 時，嚴格繫結至該 IDE 目前開啟的對話與專案（絕不外洩 AntiGravity 工作階段）。
>
> **🚀 正在使用 Google AntiGravity 2.0，還想要 12 種語言 IDE 介面翻譯 + `5h/1w` 配額進度條？** CrossMem v1.8 已內建於 [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) 中。

---

## 🖼️ 一對一統一介面預覽 (v1.8)

*(於乾淨的合成示範工作區即時算繪 — 零個人資料。)*

### 置頂導覽列 + 專案記憶、原生專案與對話分支（Codex 內部）
![CrossMem v1.7 統一介面](../assets/previews/zh-TW/unified.webp)

### 靈活跨 IDE 搜尋（`全部 / 目前專案 / 目前對話` + `AGY · Codex · Claude`）
![CrossMem v1.8 Search (zh-TW)](../assets/previews/zh-TW/search.webp)

### 模型中心、即時 CLI 探索、Gemini API 金鑰池與詳細 `?` 提示
<table><tr><td width="50%"><img src="../assets/previews/zh-TW/search-settings.webp" alt="CrossMem v1.8 Search Settings (zh-TW)" /></td><td width="50%"><img src="../assets/previews/zh-TW/models.webp" alt="CrossMem v1.7 模型與 CLI 提示" /></td></tr></table>

---

## ⚡ 快速安裝

### 選項 1 — 零終端機操作（在任意 AI 聊天中傳送 1 則訊息）
將以下內容貼上至 **Codex**、**Claude Code**、**Cursor** 或 **AntiGravity**：
```text
請依照以下說明安裝並設定 CrossMem：https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 選項 2 — 終端機單行安裝
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 與 Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**系統需求：** Node.js **`>= 22.5.0`**（採用內建 `node:sqlite`，零 C++ 原生外掛，僅 2 個執行期相依套件：`@modelcontextprotocol/sdk` 與 `zod`）。安裝完成後請重新啟動一次 IDE。

### ⚡ 在 IDE 內一鍵啟動
- **Codex Desktop / CLI：** 點擊 **`$crossmem`** 技能卡片、輸入 `/prompts:crossmem`，或直接說 *「開啟 CrossMem」*。
- **Claude Code / Desktop：** 輸入 **`/crossmem`** 或選取 `crossmem` MCP 提示詞。
- **瀏覽器備用入口（任何用戶端）：** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`。

---

## 🧩 內建功能（0 API 金鑰 vs 選用 AI 引擎）

所有資料皆儲存在單一本地 SQLite 資料庫中（`~/.crossmem/memory.db`，WAL 模式）：

| 功能 | **0 API 金鑰**可用？ | 預設狀態 | 使用方式 |
| :--- | :---: | :---: | :--- |
| **彈性跨 IDE 搜尋（`<50 ms`）** — `全部 / 專案 / 目前對話` + 多選 `AGY · Codex · Claude` + `你 / AI` + 子代理 + **Narrow-First** `SKILL.md` | ✅ **支援（100% 離線）** | 開啟 | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **語意向量與精準重排（Rerank）** — 本機共用索引（**ONNX CPU / Ollama GPU / Gemini API**）+ 依 IDE 獨立重排（**Gemini Decision / Ollama 離線 / API LLM**） | ✅ **ONNX / Ollama 100% 離線** | 按需啟用 | 設定 (`🔍 搜尋`) · MCP · UI |
| **跨 IDE 關聯圖譜** — 透過共同編輯的檔案、程式碼符號與引用連結不同工作階段 | ✅ **支援（100% 離線）** | 開啟 | MCP (`memory_related`) |
| **精確對話輪次讀取與機密遮罩** — 自動遮罩金鑰、密碼、URL 憑證與大型 base64 區塊 | ✅ **支援（100% 離線）** | 開啟 | MCP (`memory_read_turns`) |
| **惰性媒體與文件索引（`L0/L1/L2`）** — 以 SHA-256 去重複的截圖、PDF 與音訊 | ✅ 中繼資料離線 · Vision 選用 | 開啟 | MCP (`memory_media`) · UI (`🖼️`) |
| **一對一統一介面（12 種語言）** — 置頂導覽列、嚴格 IDE 對話繫結、詳細 `?` 提示 | ✅ **支援（100% 本地）** | 開啟 | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **AI 專案記憶「Chronicle」（BETA）** — 原生 AGY/Codex 專案、獨立隔離、**對話分支與「↗ 合併分支」**、增量鉤子 | 🤖 免費 Gemini API（`0%` IDE 配額）、CLI 或 Ollama | **關閉** *（按需啟用）* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · 鉤子 |
| **智慧 `/compact`（BETA）** — 提取原子要點 + 媒體 `L0`，讓你選擇 `完整保留 / 1 行 / 略過` | 🤖 免費 Gemini API、CLI、Ollama、OpenAI 或 Claude | 就緒 | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 `v1.8` 核心功能

### 1. 彈性多 IDE 搜尋、依 IDE 獨立設定檔與可插拔向量／重排引擎
- **在搜尋介面即時篩選範圍與多 IDE 組合：** 立即切換 **`全部對話 | 專案 | 目前對話`**、自由複選任意 IDE 組合（**`AGY · Codex · Claude`**），並依發言者（**`全部 | 你 | AI`**）或 **`☑ 子代理`** 精確縮小範圍。
- **由窄而寬的代理技能（Narrow-First `SKILL.md`）：** 代理會自動由窄到寬檢索（`sessionUid` → `scope: "project"` + 目標 `sources` → `scope: "all"`），避免無關對話造成雜訊。
- **依 IDE 獨立的搜尋設定檔 + 本機共用向量索引：** 針對各 IDE 獨立開關 `BM25+`、`圖譜`、`AI 向量` 與 `Rerank`（`profiles.agy | codex | claude`），附一鍵 **`套用至所有 IDE`** 按鈕；全機共用單一實體向量索引，透過跨程序鎖定避免模型重複載入或記憶體飆升。
- **3 種向量提供者與 3 種重排引擎：** 可選 **`ONNX · CPU`**（`e5-small` / `EmbeddingGemma 300M`）、**`Ollama · GPU`**（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）或 **`Gemini API`**（`gemini-embedding-001`，768 維）；透過 **`Gemini Decision (~0.3s)`**、**100% 離線 `Ollama`** 或高速 **`API LLM`** 對前 12 筆命中結果重新排序（絕不消耗 `5h/1w` CLI 配額）。

### 2. 原生專案實體與跨 IDE 自動連結
- 依據原生 ID 讀取來自 **AntiGravity**（透過 `~/.gemini/config/projects/*.json` 的 `agy:<uuid>`）與 **Codex**（透過 `.codex-global-state.json` 的 `codex:<uuid>`）的真實專案實體。
- 支援 **0 資料夾專案**、**多資料夾專案**，以及**共用同一資料夾的不同專案**（絕不合併同一 IDE 內的兩個獨立專案）。
- 自動隱藏 Codex 暫時草稿目錄（`new-chat-*`、純 UUID），並將舊版重複路徑收斂為乾淨的原生專案項目。
- 嚴格僅在**不同 IDE 之間**（`AGY ↔ Codex ↔ Claude`）依據重疊路徑或 Git remote 自動連結相符專案 — 並在 UI 中提供手動**連結 / 取消連結**控制項。

### 3. 嚴格獨立隔離、對話分支與「↗ 合併分支」
- **無專案對話（`🔒 獨立對話`）** 預設依對話嚴格隔離 — 零跨對話外洩。你可以將任何獨立對話繫結至真實專案或自訂 0 資料夾專案（`manual_project_lock = 1`），或透過無損交接摘要（Handoff）遷移。
- **對話分支**讓你在任何真實專案內私密實驗而不污染共享記憶；準備完成後點擊 **「↗ 合併分支 (N)」** 檢視衝突，並逐卡片選擇處理方式（`取代專案卡片`、`兩者保留`、`保留專案卡片`、`略過`），完整保留修訂歷史與 `supersedes` 關聯。

### 4. 置頂導覽列與 12 種語言的一對一統一介面
- 單一共用 UI 引擎（`src/unified_ui.js`）驅動 **MCP App（Codex/Claude/Cursor）**、**AntiGravity Sidecar** 與 **本地 WebUI** — 與 AntiGravity Features 保持 1:1 一致。
- 置頂導覽列捲動時永不消失（`🔍 搜尋 · 📝 記憶 · ✂️ /compact · 🖼️ 媒體 · ⚙️ 選單 (搜尋 / 模型 / IDE / 資訊) · ✨ · 12 種語言`）。
- 每項 Chronicle 與 CLI 選項都附帶懸停/聚焦 **`?` 提示**，說明其用途、配額影響與必要條件。

### 5. 彈性 AI 引擎、即時 CLI 模型探索與 SSE 心跳
- **免費 Google Gemini API（`0%` IDE 配額）：** 多金鑰池、Pacific Time RPD/RPM 追蹤、`:streamGenerateContent?alt=sse` 即時心跳串流、`408/503` 自動模型冷卻，以及零輸出 token 的 `gemini-decision-1` 雷達。
- **OpenAI 相容 / Ollama / Anthropic：** 支援 OpenRouter、NVIDIA NIM、DeepSeek、本地 Ollama / LM Studio 與 Claude API。
- **訂閱制 CLI（`agy`、`codex`、`claude`、`gemini`）：** 即時動態模型探索 + 常駐預熱代理池 + **組合協同（Combo Tandem）**（免費 Gemini Decision 雷達 + 僅在關鍵輪次呼叫強效 CLI/API）。

---

## 🏗️ 架構與 MCP 工具

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 日誌與專案\n（唯讀）"] --> IDX["增量剖析器\n（原生 ID + 機密遮罩）"]
  CDX["Codex Desktop SQLite 與狀態\n（唯讀）"] --> IDX
  CLD["Claude Desktop / Code\n（唯讀）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 圖譜 · Chronicle · 媒體")]
  DB --> MCP["9 個明確 MCP 工具 + SEP-1865 UI\n（嚴格 IDE 主機隔離）"]
  DB --> WEB["一對一統一介面\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["僅增量 PreInvocation 與 Stop 鉤子\n（未變更輪次消耗 0 token）"]
  LLM["選用 AI 引擎\nGemini SSE · CLI 池 · Ollama · OpenAI · Claude"] -. 按需啟用 .-> DB
```

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 開啟原生一對一 CrossMem MCP App 介面（`ui://crossmem/dashboard.html`），嚴格繫結至目前的 IDE 與對話 |
| `memory_search` | `<50 ms` 跨 IDE 搜尋（`sources`、`excludeSources`、`scope: project\|linked\|all`、`since`、`minScore`） |
| `memory_read_turns` | 讀取任意已索引工作階段（`agy:*`、`codex:*`、`claude:*`）的精確對話輪次 |
| `memory_related` | 跨 IDE IDF 關聯圖譜（共用檔案/符號/引用）+ 平行作用中對話 |
| `memory_showcase` | 三平面 Chronicle 展板（`compact \| balanced \| deep`）或依 `focusItemId` 檢視單張卡片的無損 L3 全文 |
| `memory_save` | 建立、豐富、更新狀態、`supersedesTopicId`、`pin` 或 `undo` 版本化 Chronicle 卡片 |
| `memory_media` | 針對截圖、PDF、音訊與文件的惰性多模態索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 嚴格宣告式 JSON 批次管線（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引統計、已偵測桌面應用程式、提供者狀態（零機密資訊）與 `reindex` |

<details>
<summary>💻 CLI 參考與手動 MCP 設定</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 啟動 stdio MCP 伺服器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 開啟本地 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 預覽 MCP 與 SKILL.md 變更
node ~/.crossmem/app/bin/crossmem.js setup           # 自動設定 AntiGravity、Codex 與 Claude（含備份）
node ~/.crossmem/app/bin/crossmem.js index           # 跨所有 IDE 執行增量本地索引
node ~/.crossmem/app/bin/crossmem.js status          # 資料庫統計、已偵測 IDE 與提供者摘要
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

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

</details>

---

## 🔒 隱私與安全

- **僅限本機回環：** WebUI 嚴格繫結至 `127.0.0.1`，具備 Content-Security-Policy 與跨來源 CSRF 防護。
- **無遙測、無雲端資料庫：** 所有資料均保留在 `~/.crossmem/`（API 金鑰儲存於權限為 `0600` 的 `providers.json`，絕不回傳顯示）。
- **內建機密遮罩器：** 自動遮罩 `AIza...`、`sk-...`、`ghp_...`、URL 憑證、私鑰與大型 `base64` 酬載。
- **零程式碼執行原語：** 不使用 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **跨平台驗證：** 於 **Linux、Windows 與 macOS**（Node 22 與 24）通過 `55+` 項自動化單元測試、無頭 Chromium UI E2E 測試與資源洩漏稽核。

---

## 💜 支持與贊助

如果 **CrossMem** 每天都在 AntiGravity、Codex 與 Claude 中為你節省時間，請為本專案點一顆 ⭐ **GitHub Star** 或贊助開發：

[![透過 Tribute Web 贊助](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![透過 Telegram 贊助](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 銀行卡（Web）：** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram（銀行卡與 Telegram Stars）：** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 加密貨幣（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 授權條款

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
