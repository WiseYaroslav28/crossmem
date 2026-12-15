# 🧠 CrossMem v1.8 — 專為所有 AI 開發工具打造的統一本機大腦

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-平台與-ide-支援誠實狀態)
[![Languages](https://img.shields.io/badge/介面語言-12-8b5cf6.svg)](#-4-對話書籤零修補-codex-頂欄5h1w-額度條與-12-種語言)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20程式檔-唯讀%20(零修補)-8b5cf6.svg)](#-隱私與安全)
[![Donate Tribute](https://img.shields.io/badge/💜_贊助支持-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 一則訊息 AI 代理安裝指南（免終端機）</a>
</p>

> **為 AntiGravity 2.0、OpenAI Codex 與 Claude Code 提供共用的極速本機記憶（`~/.crossmem/memory.db`）—— `<50 ms` 跨 IDE 搜尋、結構化專案記憶（「Chronicle」）、互動式智慧 `/compact` 與本機對話書籤，全部整合在單一 12 語言介面中。零雲端同步、零遙測、零二進位檔修補。**

---

## 🧭 AntiGravity Features 還是 CrossMem —— 我該安裝哪一個？

- **主要都在 Google AntiGravity 2.0 開發？** 請安裝 [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) —— **內部已完整內建 CrossMem v1.8**，外加 AntiGravity 12 語言介面翻譯、雙 `5h/1w` 額度條、對話寬度預設、Wrapped 2026 與免重啟熱切換後端。
- **使用 OpenAI Codex Desktop / CLI、Claude Code / Desktop 或 Cursor** *（或希望在它們與 AntiGravity 之間共用記憶）*？請依照下方步驟安裝 **CrossMem v1.8**。兩款工具讀寫完全相同的本機資料庫（`~/.crossmem/memory.db`），並提供 1:1 一致的介面體驗。

## 🖥️ 平台與 IDE 支援（誠實狀態）

| 目標平台 / IDE | 狀態 | 說明 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **實機驗證** | 每日實際使用測試：Core Daemon、MCP、WebUI，以及 `Codex (CrossMem)` 零修補吸頂欄與 `5h/1w` 額度 HUD。 |
| **macOS** | 🧪 **CI 測試通過** | 自動化測試套件在 `macos-latest`（Node 22/24）全數通過。Codex Desktop 頂欄透過 `crossmem launch codex` CLI 啟動*（歡迎實機 Mac 使用者回報介面操作體驗！）*。 |
| **Linux** | 🧪 **CI 測試通過** | 自動化測試套件在 `ubuntu-latest`（Node 22/24）全數通過。MCP、CLI 與 WebUI 原生運作*（OpenAI Codex Desktop 應用程式僅支援 Windows/macOS）*。 |
| **Google AntiGravity 2.0** | ✅ **實機驗證** | 原生專案 ID、Sidecar UI、Hooks 與搜尋皆已實機驗證（亦內建於 AntiGravity Features）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **實機驗證** | 原生專案 ID、`$crossmem` 技能、零修補吸頂欄與 `5h/1w` 額度 HUD 皆已實機驗證。 |
| **Claude Desktop / Claude Code** | 🧪 **Beta —— 歡迎社群測試！** | JSONL 工作階段解析器、MCP 伺服器（`memory_*`）與 `/crossmem` 技能已完成實作並通過單元測試，**但尚未在付費 Claude 訂閱環境完成實機測試**。若您使用 Claude Code / Desktop，歡迎[建立 Issue](https://github.com/WiseYaroslav28/crossmem/issues) 分享任何回饋！ |

---

## ⚡ 快速安裝

### 方式 1 —— 免終端機（在任意 AI 對話貼上 1 則訊息）
將這段文字貼到 **Codex**、**Claude Code**、**Cursor** 或 **AntiGravity**：
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方式 2 —— 終端機單行指令安裝
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 與 Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**系統需求：** Node.js **`>= 22.5.0`**（採用內建 `node:sqlite`，零 C++ 原生編譯外掛，僅 2 個執行期相依套件：`@modelcontextprotocol/sdk` 與 `zod`）。安裝完成後請重新啟動一次 IDE。

<details>
<summary>⚡ 一鍵啟動捷徑（Codex Desktop、CLI、Claude 與 WebUI）</summary>

- **Codex Desktop（Windows 零修補頂欄）：** `install.ps1` 會在桌面與開始功能表建立一個**獨立**的 **`Codex (CrossMem)`** 捷徑 —— 您原本的 Codex 捷徑與 `WindowsApps` 檔案**絕不會被修改**。開啟它即會以 1:1 頂欄（`[🔍][📝][🔖][██%][i]`）與底部 `5h/1w` 額度 HUD 啟動官方 Codex（完整保留 `100%` 對話寬度）。*（手動指令：`crossmem shortcut codex`、`crossmem launch codex`，Codex++ 使用者可執行 `crossmem setup --codexpp`。）*
- **Codex CLI / 對話面板：** 點擊 **`$crossmem`** 技能卡片、執行 `/prompts:crossmem`，或直接說*「開啟 CrossMem」*。
- **Claude Code / Desktop *(Beta)*：** 輸入 **`/crossmem`** 或選擇 `crossmem` MCP 提示。
- **共用 Core Daemon 與 WebUI：** `node ~/.crossmem/app/bin/crossmem.js daemon start`（或 `ui`）→ `http://127.0.0.1:39229`。

</details>

---

## 🔍 1. 彈性跨 IDE 搜尋（`<50 ms`）—— 不燒額度找回過往決策

**為何勝過內建搜尋：** IDE 內建搜尋只能檢視單一程式，而讓 AI 代理手動 grep 原始對話紀錄既消耗訂閱額度，又會把大量雜訊塞爆上下文視窗。CrossMem 將本機紀錄一次索引進 SQLite，並在 **`<50 ms`** 內回傳乾淨且已完成機密遮罩的結果。更棒的是，內建的 **Narrow-First `SKILL.md`** 會引導代理優先搜尋 **目前對話 → 目前專案 → 已勾選的外部 IDE**，確保結果始終精準聚焦。

![CrossMem v1.8 搜尋 (zh-TW)](../assets/previews/zh-TW/search.webp)
*`<50 ms` 即時搜尋：支援 `全部對話 / 目前專案 / 目前對話` 範圍、`AGY · Codex · Claude` 多選、發言者篩選（`你 / AI`）與子代理開關。*

### 自由強化並組合多層搜尋引擎
- **開箱即用（`0` 金鑰、`100%` 離線）：** **SQLite `FTS5 BM25+`**（詞幹還原比對）+ **關聯圖譜（`~3 ms`）**，自動串聯修改過相同檔案、觸及相同程式碼符號或彼此引用的歷史對話。
- **加入語意與同義詞召回（語意向量）：** 啟用整台電腦所有 IDE **共用的單一向量索引**（透過跨行程鎖定，零重複模型與記憶體暴衝）：
  - **100% 離線 CPU：** `ONNX`（`EmbeddingGemma 2` `180 MB` 快速，或 `BGE-M3 1024d` `545 MB` 更高精準度）
  - **100% 離線 GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）
  - **雲端 API：** `Gemini API`（`gemini-embedding-001`，768 維）
- **加入前 12 筆精準度強化（Precision Rerank）：** 透過 **免費 `Gemini Decision`（`~0.3 s`、`0` 輸出 token）**、**100% 離線 `Ollama`** 或高速 **`API LLM`** 重新排序最佳結果。重排**絕不**消耗您的 `5h/1w` CLI 訂閱額度。
- **依 IDE 獨立控管隱私與邊界：** 為每個應用程式獨立開關各搜尋層（`profiles.agy | codex | claude`），或點選 **`套用到所有 IDE`**。偏好嚴格隔離？只要在搜尋設定中取消勾選外部 IDE，即可讓每個應用程式留在各自的沙箱內。

![CrossMem v1.8 搜尋設定 (zh-TW)](../assets/previews/zh-TW/search-settings.webp)
*依 IDE 分開設定的搜尋開關（`BM25+`、`關聯圖`、`AI 向量`、`重排`）、可抽換的 `ONNX / Ollama / Gemini` 本機共用向量索引與嚴格專案隔離控制。*

---

## 🧠 2. 專案記憶「Chronicle」—— 跨對話與 IDE 不再重複說明脈絡

**為何勝過每次從頭開新對話：** 新對話會忘記昨天的限制條件，而超長對話會把關鍵規則淹沒在數千行工具紀錄中。**Chronicle** 將專案的進行中目標、決策、Bug 與已否決方案井然有序地收整於 **3 個精簡層面**：
- **`焦點`** —— 完整的 L3 核心事實、限制與檔案路徑，清楚傳遞給代理。
- **`背景`** —— 1–2 行精簡摘要，提供周邊背景脈絡。
- **`稍後` 與 `封存`** —— 僅保留標題（`~0` token）或 `0` token，只要您再次提到舊主題，**就會在送出提示詞前自動喚回**。

增量 Hook（`PreInvocation` + `Stop`）在沒有變動的輪次注入 **0 額外 token**，並在最終回覆後於背景更新卡片（自動化結晶器絕不會自行釘選暫時性任務）。

![CrossMem v1.8 統一專案記憶介面 (zh-TW)](../assets/previews/zh-TW/unified.webp)
*Codex Desktop 內的 1:1 吸頂工具列專案記憶 —— 原生專案、焦點/背景/稍後層面、隔離的對話分支與白話易懂的 `?` 提示。*

### 專為真實多專案與多 IDE 工作流程設計
- **原生 IDE 專案實體（依 Project ID）：** 直接讀取 AntiGravity（`agy:<uuid>`）與 Codex（`codex:<uuid>`）的真實專案。原生支援 **0 資料夾專案**、**多資料夾專案**，以及**共用同一目錄的多個獨立專案**，絕不誤將無關工作混在一起。
- **嚴格獨立對話隔離（`🔒 獨立對話`）：** 不屬於專案的對話彼此嚴格隔離 —— 零跨對話外洩。隨時可將任意獨立對話綁定至真實專案或 0 資料夾專案（`manual_project_lock = 1`）。
- **對話分支與 `↗ 合併分支 (N)`：** 將專案內的任意對話切換成私有的**對話分支**，大膽實驗高風險點子而不污染共用記憶。準備將成果帶回專案時，點擊 **`↗ 合併分支`** 即可檢視衝突並逐卡決定處理方式（`取代專案卡片`、`兩者保留`、`保留專案卡片`、`略過`），保留完整修訂紀錄與 `supersedes` 連結。
- **跨 IDE 共用或嚴格單一 IDE 隔離：** 自動連結 `AntiGravity ↔ Codex ↔ Claude` 中的相同儲存庫（支援手動連結／取消連結），亦可隨時關閉跨 IDE 連結，讓專案嚴格留在單一 IDE 中。

### 如何驅動 Chronicle（自由權衡成本、隱私與品質）
- **免費且 `0%` IDE 額度：** 連接免費的 Google Gemini API 金鑰池（`gemini-decision-1` 極速雷達 + SSE 即時心跳串流 + `408/503` 自動模型冷卻）。
- **100% 隱私／完全離線：** 將 Chronicle 指向本機 **`Ollama` / `LM Studio`** —— 沒有任何提示詞會離開您的電腦。
- **免 API 金鑰（最高推理品質）：** 直接使用現有的 **訂閱 CLI（`agy`、`codex`、`claude`、`gemini`）**，支援即時動態模型自動探索（無過時的寫死模型清單）。
- **組合串聯 *（最佳平衡）*：** 讓免費的 `gemini-decision-1` 在 `~0.4 s` 內過濾日常寒暄（`0%` IDE 額度），只在出現關鍵決策時才喚醒強力的 CLI 或雲端 API 模型。

---

## ✂️ 3. 智慧 `/compact` 與脈絡 X 光 —— 壓縮長對話不再盲目失憶

**為何勝過預設 `/compact`：** IDE 內建壓縮宛如黑盒子 —— 按下去之後只能祈禱它沒有把五分鐘後要用到的 API 邊界條件、檔案路徑或已否決方案一併刪掉。
- **即時脈絡 X 光：** 吸頂頂欄常駐脈絡使用率條（`██%`），在 IDE 觸發自動壓縮前即時掌握精確佔用比例。
- **互動式要點篩選：** 智慧 `/compact` 會萃取出原子化要點**與延遲載入媒體 `L0` 描述**（截圖、PDF、音訊皆依 SHA-256 去重），由**您逐項決定 `完整保留 / 1 行 / 略過`**，並即時預覽 token 節省幅度（可縮減 **`75–89%`**）。
- **無損交接（Handoff）選項：** 偏好開啟全新的乾淨工作階段？一鍵複製包含所選要點的結構化 Handoff 交接摘要。
- **相容任意已連線 AI 引擎：** 免費 Gemini API（`0%` IDE 額度）、100% 離線 Ollama、OpenAI/Anthropic API 或訂閱 CLI 皆可使用。

---

## 🔖 4. 對話書籤、零修補 Codex 頂欄、`5h/1w` 額度條與 12 種語言

- **本機單一對話書籤（`🔖`）：** 直接在對話中標記關鍵提問或代理回覆，游標旁立即顯示行內標籤輸入 —— 一鍵跳回重要程式碼或決策，免去無止盡捲動。書籤嚴格限定於各別對話本機保存。
- **全平台 1:1 吸頂頂欄（`12` 種語言）：** 單一共用 UI 引擎（`src/unified_ui.js`）驅動 **Codex Desktop 零修補頂欄**、**MCP App (SEP-1865)**、**AntiGravity Sidecar** 與 **本機 WebUI**（`127.0.0.1:39229`），嚴格綁定目前使用中的對話，且每個控制項皆附詳細 `?` 說明 —— 即時切換 **12 種語言**（`EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO`）。
- **常駐 `5h / 1w` 額度 HUD（Codex Desktop）：** 直接在對話輸入框旁檢視真實的 5 小時與每週 Codex 使用率條，不必進設定頁面翻找。

![CrossMem v1.8 模型中心與即時 CLI 探索 (zh-TW)](../assets/previews/zh-TW/models.webp)
*模型中心：免費 Gemini API 金鑰池、100% 離線 Ollama、即時訂閱 CLI 自動探索、SSE 心跳串流與白話 `?` 提示。*

---

## ⚡ 4 組開箱即用引擎預設（快速選擇）

| 預設組合 | 連接項目 | IDE 額度消耗 | 獲得功能 |
| :--- | :--- | :---: | :--- |
| **1. 零金鑰離線** *（預設）* | 無需設定 | `0%` | `<50 ms` FTS5 + 關聯圖搜尋、ONNX 語意向量（選配）、脈絡 X 光、書籤、媒體中繼資料、12 語言介面。 |
| **2. 免費雲端（`0%` IDE 額度）** | 免費 Google Gemini API 金鑰（可多組） | **`0%`** | 以上全部 + Chronicle 專案記憶、智慧 `/compact`、`~0.3 s` Decision 重排、SSE 即時心跳與多金鑰池。 |
| **3. 100% 私有本機 PC** | 本機 `Ollama` / `LM Studio` | `0%` | 完整 AI 記憶、GPU 語意向量（`bge-m3`/`qwen3-embedding`）、離線重排與智慧 `/compact` —— **0 位元組離開本機**。 |
| **4. 組合串聯 *（推薦）*** | 免費 `Gemini Decision` + 訂閱 CLI 或 API | 極低 | 免費 `0.4 s` 雷達負責過濾雜訊與重排；最強的 CLI/API 模型僅在關鍵架構決策輪次啟動。 |

---

## 🏗️ 架構、9 個 MCP 工具與 CLI 參考

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 紀錄與專案\n（唯讀）"] --> IDX["增量解析器\n（原生 ID + 機密遮罩）"]
  CDX["Codex Desktop SQLite 與狀態\n（唯讀）"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n（唯讀）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 關聯圖 · Chronicle · 媒體")]
  DB --> MCP["9 個明確 MCP 工具 + SEP-1865 UI\n（嚴格宿主 IDE 隔離）"]
  DB --> WEB["1:1 統一介面\nCodex 頂欄 · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["增量 PreInvocation 與 Stop Hooks\n（無變動輪次 0 token）"]
  LLM["選配 AI 引擎\nGemini SSE · CLI 池 · Ollama · OpenAI · Claude"] -. 選配啟用 .-> DB
```

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 開啟原生 1:1 CrossMem MCP App 介面（`ui://crossmem/dashboard.html`），嚴格綁定至目前 IDE 與對話 |
| `memory_search` | `<50 ms` 跨 IDE 搜尋（`sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 依嚴格總字元上限 `maxChars` 讀取精確對話輪次（預設 `12,000` 字元，避免 MCP 輸出溢位） |
| `memory_related` | 跨 IDE IDF 關聯圖譜（共用檔案／程式碼符號／引用）+ 平行進行中的對話 |
| `memory_showcase` | 3 層 Chronicle 展示（`compact \| balanced \| deep`）或透過 `focusItemId` 取得單張卡片無損 L3 詳情 |
| `memory_save` | 建立、補充、更新狀態、`supersedesTopicId`、`pin` 或 `undo` 具備版本紀錄的 Chronicle 卡片 |
| `memory_media` | 延遲載入多模態索引（`search`、`get_l1`、`register`），支援截圖、PDF、音訊與文件 |
| `memory_pipeline` | 嚴格宣告式 JSON 批次管線（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引統計、偵測到的桌面應用程式、模型提供者狀態（零機密外洩）與 `reindex` |

<details>
<summary>💻 CLI 參考與手動 MCP 設定</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 啟動 stdio MCP 伺服器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 開啟本機 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 預覽 MCP 與 SKILL.md 變更
node ~/.crossmem/app/bin/crossmem.js setup           # 自動設定 AntiGravity、Codex 與 OpenCode（含備份）
node ~/.crossmem/app/bin/crossmem.js index           # 對所有 IDE 執行本機增量索引
node ~/.crossmem/app/bin/crossmem.js status          # 檢視資料庫統計、已偵測 IDE 與提供者摘要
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

- **僅限本機回環（Localhost-only）：** WebUI 與 Core Daemon 嚴格綁定至 `127.0.0.1`，具備 Content-Security-Policy 與跨來源 CSRF 檢查。
- **無遙測、無雲端資料庫：** 所有資料皆保存在 `~/.crossmem/`（API 金鑰儲存於 `0600` 權限的 `providers.json`，絕不回傳顯示）。
- **內建機密遮罩器：** 自動遮蔽 `AIza...`、`sk-...`、`ghp_...`、URL 認證資訊、私密金鑰與超大 `base64` 內容。
- **零動態程式碼執行原語：** 不使用 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **CI 持續驗證：** `55+` 項自動化單元測試 + Headless Chromium UI E2E + 資源洩漏稽核，涵蓋 **Linux、Windows 與 macOS**（Node 22 & 24）。

---

## 🤝 貢獻者與社群

特別感謝 **[@Vldmrkh](https://github.com/Vldmrkh)**（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)、[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）、**[@DiMaSta16](https://github.com/DiMaSta16)**（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）、`@Soodoqie`、`Varim`、`Nilesh Sharma`、`@KvantMiloserdiya`、`ArkadiyShuvaev`、`Rub_paul`、`Kernell`、`Del137` 與 **Arseniy** 的程式碼貢獻與實戰回饋。

---

## 💜 支持與贊助

如果 **CrossMem** 每天都在 AntiGravity、Codex 與 Claude 中為您省下寶貴時間，歡迎幫專案按一顆 ⭐ **GitHub Star** 或贊助支持開發：

[![透過 Tribute Web 贊助](https://img.shields.io/badge/💳_銀行卡_(全球)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![透過 Telegram 贊助](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_與卡片-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 銀行卡（Web）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（銀行卡與 Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 加密貨幣（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 授權條款

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
