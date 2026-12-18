# 🧠 CrossMem — 專為所有 AI 開發工具打造的統一本機大腦

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-平台與-ide-支援真實狀態)
[![Languages](https://img.shields.io/badge/UI%20語言-12-8b5cf6.svg)](#-5-書籤零修補-codex-頂欄5h1w-額度與自我診斷)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20程式檔-唯讀%20(零修補)-8b5cf6.svg)](#-隱私與安全)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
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

> **為 Google AntiGravity 2.0、OpenAI Codex、Claude Code / Desktop、OpenCode 與 Kiro IDE 提供共用的極速本機記憶庫（`~/.crossmem/memory.db`）—— `<50 ms` 跨 IDE 搜尋（涵蓋對話、記憶卡片與本機 PDF/DOCX/XLSX/Markdown 文件）、結構化專案記憶（「Chronicle」）、互動式智慧 `/compact`、本機對話書籤與自我診斷，全部整合在單一 12 語系介面中。零雲端資料庫、零遙測、零供應商鎖定。**

---

## 🧭 AntiGravity Features 還是 CrossMem —— 我該安裝哪一個？

- **主要都在 Google AntiGravity 2.0 開發？** 請安裝 [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) —— **內部已完整內建 CrossMem**，外加 AntiGravity 12 語系介面、全部 **127 款 Marketplace 外掛與 71 份外掛 README**（`11,196` 個詞條 + 11 個離線延遲載入語系包）、即時「原生 IDE 主題 / CrossMem 預設」切換器、雙 `5h/1w` 額度條、對話寬度預設、Wrapped 2026 以及免重啟 Hot Backend Handoff。
- **使用 OpenAI Codex Desktop / CLI、Claude Code / Desktop、OpenCode Desktop / CLI、Kiro IDE 或 Cursor** *(或需要在它們與 AntiGravity 之間共享記憶)*？請安裝下方的 **CrossMem**。兩款工具共用完全相同的 `~/.crossmem/memory.db` 大腦與 1-in-1 整合介面。

### ✨ 最新亮點 *(完整更新日誌請見 [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 首發支援 `Gemini Decision 2` + 雙模型 20K 免費每日額度與依 IDE 獨立控制：** 將雷達（`When2Call`）、搜尋重排（Top-24）、智慧 `/compact`（`choice` + 校準後的 `confidence`）、多模態 **Media Gate** 與睡眠整合中的矛盾/過期缺陷稽核全面升級至 **`gemini-decision-2`**（實測 106 張卡片耗時 `665 ms` 對比 `1,175 ms`，加速 `1.77x`），並支援自動備援回退至 **`gemini-decision-1`**（每組金鑰每日最高 **20,000 次免費請求**）；新增依 IDE 獨立的模組開關及支援 12 語系的依任務 **`關閉（Off）`** 選項（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12)）、再次點擊捷徑從系統匣還原視窗，以及 `vectors.db` 自動修復。
- **macOS `ChatGPT.app` Codex 偵測與原生快速鍵（[@MrRay57](https://github.com/MrRay57) 提交的 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）：** 自動偵測並啟動打包在 `ChatGPT.app` 內的新版 macOS OpenAI Codex，強化 AppleScript 應用程式名稱跳脫處理，在 macOS 全部 5 款 IDE 中顯示原生 `⌘⇧F` 搜尋快速鍵，並新增與 AntiGravity Features 同步的 12 語系小工具主題偏好設定（`IDE 主題 / CrossMem 預設`）。
- **本機 ONNX 推論代理、串流 CLI 看門狗與 100% 統一 12 語系介面：** 來自全部 5 款 IDE 的平行語意搜尋請求在 Core Daemon（`127.0.0.1:39229`，上限 64 筆，排隊期間暫停計時器以確保排隊查詢永不逾時）中共用同一條 FIFO 佇列；CLI 提供者改採串流活動心跳取代死板的掛鐘逾時；Claude Code/Desktop 從 Beta 正式升格為主力支援；CI 檢查器確保全部 12 種介面語言達到 100% 覆蓋率。
- **60 秒快速啟用、睡眠整合（「Tidy Memory」）、矛盾防護與離線 PDF/Office 搜尋：** 在任一位置貼上免費的 Gemini API 金鑰即可自動啟用 `every_turn` 記憶與 `gemini-decision-2` 重排；空白的「專案記憶」會顯示快速入門卡片並支援一鍵 **「從最近 5 則對話建立（約 20 秒）」**；**Tidy Memory** 可安全封存過時計畫、合併重複卡片、稽核矛盾與過期缺陷、標記遺失的 `linked_files` 並支援**一鍵復原**；**矛盾防護**可即時偵測與已釘選規則相衝突的決策（精準度約 `98–99%`）；純離線 CPU 解析器不需任何 API 金鑰即可索引 **PDF、DOCX、XLSX、HTML、CSV 與 Markdown/Obsidian** 檔案。
- **實測真實成效（盲測 A/B 基準）：** 在真實的多 IDE 專案中，CrossMem 專案記憶將準確事實召回率從 **0%**（無輔助時的幻覺）提升至 **~90%**，Smart `/compact` 相較預設 `/compact` 取得了 **38.5/40 vs 14/40** 的成績，同時搜尋延遲維持在 **`<50 ms`** 以內。

<details>
<summary>📜 早期里程碑</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) 與 BGE-M3 1024d：** 將預設離線 CPU 語意搜尋升級為 `EmbeddingGemma 2`（`~180 MB` `q4`，`768d`，`8,192` tokens，背景自動備妥）與 `BGE-M3 568M`（`~545 MB` `q8`，`1,024d`），正式汰換 `e5-small`。
- **完整脈絡 Smart `/compact` 與即時 `/smartcompact` 斜線選單：** 不經截斷完整送出 AI 精選的 `KEEP / BRIEF / SILENTLY OMIT` 提示詞，自動將過大的 Codex 交接摘要溢位寫入 `.crossmem/compact-handoff.md`，並支援透過 Ollama GPU 對 Chronicle 卡片進行向量搜尋（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **自願式自我診斷與雙向匿名回覆：** 6 大子系統離線自我修復 + 嚴格自願開啟的雙重去識別化錯誤回報，可在 IDE 設定內直接檢視帶有匿名 `#reportId` 的開發者回覆。
- **5 IDE 齊頭並進、Kiro 解析器與本機知識鏡像：** [@Vldmrkh](https://github.com/Vldmrkh) 貢獻的 Kiro IDE 增量解析器（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）與 Claude `Stop` 勾點修復（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、Codex `hooks/list` 四態即時 Trust 驗證、Obsidian `.md` 即時監聽與選用 Git/Obsidian 鏡像（`_kb-index.md`）、無懸浮層純 MCP + WebUI 模式（`--no-overlay`）以及一鍵 `claude-mem` / Markdown 匯入工具。

</details>

---

## ⚡ 快速安裝

### 方案一 —— 免終端機（任意 AI 對話中傳送 1 則訊息）
將這段文字貼到 **Codex**、**Claude Code**、**OpenCode**、**Cursor** 或 **AntiGravity** 中：
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方案二 —— 一行終端機指令安裝
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**系統需求：** Node.js **`>= 22.5.0`**（採用內建 `node:sqlite`，零 C++ 原生編譯相依性，僅 2 個執行期相依套件：`@modelcontextprotocol/sdk` 與 `zod`）。安裝完成後請重新啟動一次 IDE。

---

## 🚦 首次執行機制（開箱即用 vs 60 秒 AI 設定）

為了讓預期完全透明，CrossMem 明確劃分為**兩個層級**：

| 層級 | 是否需要 API 金鑰 / AI？ | 立即生效功能 |
| :--- | :---: | :--- |
| **開箱即用（立即生效）** | **否（`0` 組金鑰）** | `<50 ms` 跨 IDE 搜尋（`FTS5 BM25+` + 關聯圖譜 + 本機 CPU `EmbeddingGemma 2` 向量）、本機 **PDF/DOCX/XLSX/Markdown** 索引、即時 Context X-Ray（`%`）、本機對話書籤、Codex `5h/1w` 額度 HUD、12 語系介面、Wrapped 2026 以及離線自我診斷。 |
| **AI 記憶與壓縮（60 秒設定）** | **是** *（免費 Gemini API、IDE CLI 或本機 Ollama）* | **自動專案記憶（「Chronicle」）**自動擷取並注入專案卡片、**睡眠整合（「Tidy Memory」）**、**主動矛盾防護**、**互動式智慧 `/compact`**，以及約 `0.3 s` **精準搜尋重排**（`gemini-decision-2` + `gemini-decision-1` 備援）。 |

### 首次啟動步驟
1. **執行一次安裝程式：** 它會自動偵測已安裝的 IDE（`AntiGravity`、`Codex`、`Claude`、`OpenCode`、`Kiro`），寫入唯讀 MCP 設定與勾點（附帶備份），建立初始離線 SQLite 索引，啟動本機 Core Daemon（`127.0.0.1:39229`），並在全新安裝時開啟 **Setup Wizard（設定精靈）**。
2. **在設定精靈中選擇你的工作流程：**
   - **自動記憶 *（推薦）*：** 貼上一組**免費的 Google Gemini API 金鑰**（消耗 `0%` IDE 額度，30 秒內透過 `gemini-decision-2` + `gemini-decision-1` 備援解鎖自動記憶與每日最高 `20,000 req/day` 免費重排、`When2Call` 雷達與矛盾防護），或選取偵測到的 **IDE CLI 訂閱**（`agy`、`codex`、`claude`、`gemini`），或連結**本機 Ollama / LM Studio**（建議 `>= 8B`，100% 離線）。
   - **隨選載入：** 記憶絕不會自動注入；僅在你透過 MCP 明確要求時，AI 代理才會讀取卡片。
   - **僅限搜尋與小工具（`0` 組金鑰）：** 保留本機 CPU `EmbeddingGemma 2` 搜尋與頂欄小工具運作，同時隱藏所有 AI 記憶提示，絕不打擾。

![CrossMem 首次執行設定精靈 (zh-TW)](../assets/previews/zh-TW/wizard.webp)
*3 步驟設定精靈第 1 步：選取你的 IDE、切換語系，並在「自動記憶」、「隨選載入」或「僅限搜尋與小工具」之間選擇。*

3. **一鍵預熱現有專案：** 開啟 **Project Memory（專案記憶）** 並點擊 **「從最近 5 則對話建立（約 20 秒）」**，讓你的 AI 代理立刻承接先前決策；或者直接開始對話，每次回覆後記憶卡片就會在背景自動生成。
4. **從單一簡潔選單掌控一切：** 開啟 **CrossMem 選單**（IDE 頂欄的 `i` / 滑桿圖示或前往 `http://127.0.0.1:39229`），即可檢視即時自動記憶狀態、管理 IDE 連線、調整小工具、檢查診斷資訊或啟動 Wrapped 2026。

![CrossMem 整合選單 (zh-TW)](../assets/previews/zh-TW/menu.webp)
*全新設計的 CrossMem 選單：即時連線狀態（「自動記憶運作中」）、按鈕與小工具、語言、模型與金鑰、搜尋與來源、診斷、更新、Wrapped 2026 與設定精靈。*

<details>
<summary>⚡ 一鍵啟動捷徑（Codex Desktop、CLI、Claude、OpenCode 與 WebUI）</summary>

- **Codex Desktop（Windows 零修補頂欄）：** `install.ps1` 會在桌面與開始功能表建立**獨立的** **`Codex (CrossMem)`** 捷徑 —— 你原有的 Codex 捷徑與 `WindowsApps` 檔案**絕不會被修改**。在 macOS 上可透過 `crossmem launch codex` 啟動（同時支援獨立版 `Codex.app` 與 `ChatGPT.app`）。
- **Codex CLI / 對話面板：** 點擊 **`$crossmem`** 技能卡片、執行 `/prompts:crossmem`，或直接請它 *"open CrossMem"*。
- **Claude Code / Desktop：** 輸入 **`/crossmem`** 或 **`/crossmem-chat`**，或選擇 `crossmem` MCP 提示詞。
- **OpenCode Desktop / CLI：** 原生第二列頂欄小工具 + 懸停書籤 + 輸入框額度 HUD。
- **共用 Core Daemon 與 WebUI：** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`（也可透過 `crossmem config --overlay off` 徹底停用 IDE 懸浮層）。

</details>

---

## 🔍 1. 跨 IDE 搜尋（`<50 ms`）與本機文件索引

**為什麼需要它：** IDE 內建搜尋只能看到單一應用程式，而讓 AI 代理直接 grep 原始紀錄不僅會耗盡訂閱額度，還會用大量雜訊塞滿脈絡視窗。CrossMem 將對話、專案記憶卡片與本機 **PDF、DOCX、XLSX、HTML、CSV 及 Markdown / Obsidian** 資料夾索引進 SQLite（`~/.crossmem/memory.db`），在 **`<50 ms`** 內傳回乾淨且已去敏金鑰的結果。內建的 **Narrow-First `SKILL.md`** 會引導代理優先依 **目前對話 → 目前專案 → 指定外部 IDE** 的順序檢索。

![CrossMem 跨 5 款 IDE 與本機文件搜尋 (zh-TW)](../assets/previews/zh-TW/search.webp)
*`<50 ms` 搜尋橫跨記憶卡片、多 IDE 對話輪次（`AntiGravity · Codex · Claude · OpenCode · Kiro`）與本機 `PDF / DOCX / Markdown` 檔案，具備範圍、發言者與來源篩選器。*

### 4 層可組合搜尋架構
- **第 1 層 — SQLite `FTS5 BM25+`（`0` 組金鑰，即時回傳）：** 針對所有已索引對話、卡片與文件進行詞形關鍵字比對。
- **第 2 層 — 關聯圖譜（`~3 ms`，`0` 組金鑰）：** 串聯曾編輯相同檔案、觸及相同符號或彼此引用的對話。
- **第 3 層 — 共用語意 AI 向量（透過 ONNX Broker 實現全機單一索引）：** 依語意與同義詞尋找想法（例如 `"email"` 可匹配 `"mail"` / `"電子郵件"`），避免重複佔用記憶體：
  - **100% 離線 CPU（預設）：** `EmbeddingGemma 2`（`~180 MB` `q4`，`768d`，`8K` 上下文，自動備妥）或 `BGE-M3 568M`（`~545 MB` `q8`，`1,024d`）。
  - **100% 離線 GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）。
  - **雲端 API：** `Gemini API`（`gemini-embedding-001`，`768d`）。
- **第 4 層 — 精準重排（Top-24 強化）：** 透過**免費的 `gemini-decision-2`（`~0.3 s`，`0` 輸出 token，自動回退至 `gemini-decision-1`）**、**離線 `Ollama`** 或高速 **API LLM** 對前 24 筆候選結果重新排序 —— 絕不消耗 `5h/1w` CLI 額度。

---

## 🧠 2. 專案記憶「Chronicle」、睡眠整合與對話分支

**為什麼需要它：** 新對話會遺忘昨天訂下的架構規範，而超長對話則會把關鍵限制埋進數千行工具輸出裡。**Chronicle** 在 **3 個省 Token 的記憶平面**中維護即時、具備版本紀錄的知識卡片：
- **`Focus`** —— 完整的 L3 事實、限制條件、設計理由與檔案路徑，清楚傳送給代理。
- **`Background`** —— 1–2 行的精簡摘要，提供外圍背景脈絡。
- **`Later` 與 `Archive`** —— 僅保留標題（`~0` tokens）或 `0` tokens，一旦你再度提起舊主題，便會**在你的該輪提問前自動重新浮現**。

增量勾點（`PreInvocation` + `Stop`）在未異動的對話輪次注入 **0 額外 token**，並在最終回覆後於背景更新卡片。

![CrossMem 專案記憶 Chronicle (zh-TW)](../assets/previews/zh-TW/memory.webp)
*全新設計的專案記憶：即時「自動記憶」狀態、「AI 所見內容」預覽、`專案 / 目前對話` 切換鈕、`Focus / Background / Later / Archive` 平面計數、5 IDE 來源篩選、已釘選規則與「合併分支」。*

### 專為真實多專案與多 IDE 工程打造
- **原生 IDE 專案實體與嚴格獨立隔離：** 讀取 `AntiGravity`、`Codex`、`Claude`、`OpenCode` 與 `Kiro` 的真實專案 ID（妥善處理零資料夾、多資料夾及共享資料夾專案）。無所屬專案的對話會保持嚴格隔離（`🔒 獨立對話`），直到你明確將其綁定。
- **附帶一鍵復原的睡眠整合（「Tidy Memory」）：** 可手動或在閒置時自動安全地預覽並整理記憶（封存已完成計畫、合併重複卡片、精簡冗長摘要、偵測磁碟上遺失的 `linked_files`），完全不消耗訂閱制 CLI 額度。
- **主動矛盾防護：** 使用 `gemini-decision-2`（精準度約 `98–99%`，自動使用 `gemini-decision-1` 備援），當新決策與已釘選規則衝突或重覆先前失敗的做法時即時發出警告。
- **私有對話分支與 `↗ 合併分支`：** 在私有的 **對話分支** 中安心實驗，避免污染共用記憶；準備好時，可逐張卡片檢視衝突（`取代`、`兩者皆保留`、`保留專案版`、`略過`），並保留完整修訂歷程。
- **選用 Git / Obsidian 鏡像：** 自動將卡片鏡像為整潔的 Markdown（`cards/*.md` + 含 `[[wikilinks]]` 的 `_kb-index.md`，`crossmem kb mirror --target .crossmem-kb --auto on`），且絕不覆寫你的手寫筆記。

---

## ✂️ 3. 互動式智慧 `/compact` 與即時 Context X-Ray

**為什麼需要它：** IDE 內建壓縮是個黑箱，經常把你正需要的除錯細節、檔案路徑或規範靜默丟掉。
- **即時 Context X-Ray：** 頂欄常駐的脈絡指示條（`42%`）會在自動壓縮觸發前顯示使用率與分類明細（`Base / Chat / Tools / Media`）。
- **互動式論點分流（`/smartcompact`）與推薦理由（`i`）：** 萃取原子化論點**加上惰性媒體 `L0` 描述**（依 SHA-256 去重複的螢幕截圖、PDF、音訊），顯示 **`i` 推薦理由徽章**說明*為何*將各項目推薦為 `保留 / 簡述 / 捨棄`（支援一鍵點擊 **「推薦不準確」** 回饋），並即時預覽 Token 節省幅度（減少 **`75–89%`**）。
- **一鍵轉移或壓縮：** 帶著精挑細選的交接簡報開啟全新工作階段，或俐落地送出精簡 `/compact` 指令（過長的 Codex 交接內容會安全溢位寫入 `<workspace>/.crossmem/compact-handoff.md`，並自動加入 `.git/info/exclude`）。

![CrossMem 互動式智慧壓縮 (zh-TW)](../assets/previews/zh-TW/compact.webp)
*互動式智慧 `/compact`：即時 `84.2k → 14.2k (≈−83%)` 縮減計量表、目前路由模型、彩色 `決策 / 規則 / 活躍 / 雜訊` 標籤、逐主題 `保留 / 簡述 / 捨棄` 按鈕與一鍵轉移。*

---

## 🤖 4. 模型中心與 4 組即開即用引擎預設

開啟 **Models & keys（模型與金鑰）**，即可針對單一 IDE 或一次對全部 5 款 IDE 自由搭配引擎、依各 IDE 設定檔獨立切換背景模組，或將任意單一任務設為 **`關閉（Off）`**（支援 12 種語系）。所有 API 金鑰嚴格保存在本機（`~/.crossmem/providers.json`，`0600` 權限）。

![CrossMem 模型與金鑰中心 (zh-TW)](../assets/previews/zh-TW/models.webp)
*模型與金鑰中心：「所有 IDE 共用設定 / 僅限 Codex」切換鈕、免費 Gemini API 自動級聯、本機 Ollama GPU 伺服器，以及常駐複用的訂閱制 CLI 連線池（`agy`、`codex`、`claude`、`gemini`）。*

| 預設方案 | 需要連結 | IDE 額度消耗 | 獲得能力 |
| :--- | :--- | :---: | :--- |
| **1. 零金鑰離線** *（預設）* | 無需設定 | `0%` | `<50 ms` FTS5 + 圖譜 + CPU `EmbeddingGemma 2` 搜尋、本機 PDF/DOCX/XLSX/Markdown 索引、Context X-Ray、書籤、12 語系介面。 |
| **2. 免費雲端（`0%` IDE 額度）** | 免費 Google Gemini API 金鑰 | **`0%`** | 以上全部 + Chronicle 專案記憶、Tidy Memory、矛盾防護、智慧 `/compact`、約 `0.3 s` `gemini-decision-2` 重排（含 `gemini-decision-1` 備援，最高 `20,000 req/day`）、SSE 即時心跳與多金鑰輪替。 |
| **3. 100% 私有本機 PC** | 本機 `Ollama` / `LM Studio`（`>= 8B`） | `0%` | 完整 AI 記憶、GPU 語意向量（`bge-m3` / `qwen3-embedding`）、離線重排與智慧 `/compact` —— **0 位元組離開你的電腦**。 |
| **4. 組合搭檔 *（推薦）*** | 免費 `Gemini Decision` + 訂閱制 CLI（`agy`/`codex`/`claude`）或 API（`NVIDIA NIM` / OpenAI / Anthropic） | 極低 | 免費 `0.4 s` 雷達負責過濾與重排；只有真正關鍵的架構回合才會透過常駐複用的 CLI 代理池（最多 8 個並行工作階段）呼叫你的最強模型。 |

---

## 🔖 5. 書籤、零修補 Codex 頂欄、`5h/1w` 額度與自我診斷

- **本機單對話書籤（`🔖`）：** 直接在對話中標記任何關鍵提示或回覆，一鍵跳回該處（嚴格限定單一對話內，附帶即時復原）。
- **零修補 Codex 頂欄與 `5h/1w` 額度 HUD：** 不需修補任何 Codex 程式檔，就能在對話輸入框旁擁有完全一致的固定頂欄（`[🔍][📝][🔖][██%][i]`）與即時 5 小時 / 每週 Codex 用量條。
- **內建自我診斷、驗證檢查與自願式錯誤回報：** 即時檢查全部 6 大子系統（背景服務、SQLite 資料庫、IDE 勾點、真實的 CLI 登入 / Ollama / API 金鑰驗證狀態、支援一鍵 `vectors.db` 自動修復的向量庫、去敏紀錄檔），在本機離線執行**一鍵自動修復**，或自願送出雙重去識別化報告（零金鑰、零路徑、零對話原文）並在設定中直接接收匿名 `#reportId` 回覆。
- **12 種原生介面語系（`100%` CI 守護）：** 在 `EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO` 之間即時切換。

---

## 🖥️ 平台與 IDE 支援（真實狀態）

| 目標平台 / IDE | 狀態 | 詳細說明 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **已驗證** | 每日實機測試：Core Daemon、MCP、WebUI，以及 `Codex (CrossMem)` 零修補頂欄與 `5h/1w` 額度 HUD。 |
| **macOS** | ✅ **已驗證且通過 CI** | 在 `macos-15`（Node 24）上通過 CI。透過 `crossmem launch codex` 同時支援獨立版 `Codex.app` 與 `ChatGPT.app`（[@MrRay57](https://github.com/MrRay57) 提交的 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）。 |
| **Linux** | ✅ **通過 CI 測試** | 在 `ubuntu-latest`（Node 22 & 24）上通過完整自動化測試套件。MCP、CLI、Hooks 與 WebUI 原生支援 *（Codex 桌面應用程式僅提供 Win/macOS 版）*。 |
| **Google AntiGravity 2.0** | ✅ **主力支援** | 原生專案 ID、側邊欄 UI、勾點、搜尋與 Remote-SSH `plugin://` MCP App 支援（已內建於 AntiGravity Features）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **主力支援** | 原生專案 ID、`$crossmem` 技能、零修補頂欄 + `5h/1w` 額度 HUD、`.turn-action-controls` 書籤，以及即時四態 `hooks/list` Trust 驗證。 |
| **Claude Code / Claude Desktop** | ✅ **主力支援** | JSONL 工作階段解析器、MCP 伺服器（`memory_*`）、`/crossmem` + `/crossmem-chat` 指令，以及實機驗證的 `UserPromptSubmit` / `Stop` 勾點（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）。 |
| **OpenCode Desktop & CLI** | ✅ **主力支援** | 原生 `opencode.db` SQLite 解析器、`opencode.json` MCP、外掛勾點、可復原的即時頂欄小工具 + 書籤 + 額度 HUD，以及橫跨 75+ 供應商的**零供應商鎖定**。 |
| **Kiro IDE / CLI** | 🧪 **Beta 測試** | `~/.kiro/sessions/` 增量解析器、`workflow-step` 子代理關聯、機密去敏，以及 MCP 與勾點設定（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）。 |

---

## 🏗️ 架構、9 個 MCP 工具與 CLI 參考

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(read-only)"] --> IDX["Incremental Parser\n(Native IDs + Secret Redactor)"]
  CDX["Codex Desktop / CLI\n(read-only)"] --> IDX
  CLD["Claude Code / Desktop\n(read-only)"] --> IDX
  OC["OpenCode / Kiro / Local Docs\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 Explicit MCP Tools + SEP-1865 UI\n(strict IDE host isolation)"]
  DB --> WEB["Unified 1-in-1 UI & ONNX Broker\nCodex Topbar · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Only PreInvocation & Stop Hooks\n(0 tokens on unchanged turns)"]
  LLM["Optional AI\nGemini SSE · Warm CLI Pool · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opt-in .-> DB
```

<details>
<summary>🛠️ 9 個 MCP 工具、CLI 參考與手動 MCP 設定</summary>

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 開啟嚴格綁定目前 IDE 與對話的原生 1-in-1 CrossMem MCP App UI（`ui://crossmem/dashboard.html`） |
| `memory_search` | `<50 ms` 跨 IDE 搜尋（`sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 依嚴格的 `maxChars` 總預算（預設 `12,000` 字元）讀取精確對話輪次 |
| `memory_related` | 跨 IDE IDF 關聯圖譜（共用檔案/符號/引用）+ 平行活躍對話 |
| `memory_showcase` | 3 平面 Chronicle 展示（`compact \| balanced \| deep`）或單卡片無損 L3 `focusItemId` |
| `memory_save` | 建立、充實、更新狀態、`supersedesTopicId`、釘選（`pin`）或復原（`undo`）具版本紀錄的 Chronicle 卡片 |
| `memory_media` | 針對螢幕截圖、PDF、音訊與文件的惰性多模態索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 嚴格宣告式 JSON 批次管線（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引統計、已偵測的桌面應用程式、提供者狀態（零機密外洩）與 `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Start stdio MCP server
node ~/.crossmem/app/bin/crossmem.js ui              # Open local Web UI on http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js wizard          # Re-open the 60-second Setup Wizard
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Preview MCP & SKILL.md changes
node ~/.crossmem/app/bin/crossmem.js setup           # Auto-configure installed IDEs (with backup)
node ~/.crossmem/app/bin/crossmem.js index           # Incremental local index across all IDEs & docs
node ~/.crossmem/app/bin/crossmem.js status          # DB stats, detected IDEs, provider summary
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js kb add --dir ~/notes
node ~/.crossmem/app/bin/crossmem.js import --from claude-mem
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

- **僅限本機迴圈：** WebUI 與 Core Daemon 嚴格繫結至 `127.0.0.1`，並啟用 Content-Security-Policy 與跨來源 CSRF 驗證。
- **無遙測、無雲端資料庫：** 所有資料均保留於 `~/.crossmem/`（API 金鑰存放在 `0600` 權限的 `providers.json` 中，絕不回傳顯示）。
- **內建機密去敏器：** 自動遮罩 `AIza...`、`sk-...`、`ghp_...`、URL 憑證、私鑰與大型 `base64` 酬載。
- **零動態程式碼執行原語：** 不含 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **完整 CI 驗證：** `610+` 項自動化單元測試 + 6 套無頭 Chromium Playwright E2E 測試 + **Linux、Windows 與 macOS**（Node 22 & 24）資源洩漏稽核。

---

## 🤝 貢獻者與社群

CrossMem 能持續成長，歸功於眾多在日常實戰中測試它、提交 PR 並提供精闢診斷的工程師：

- **[@Vldmrkh](https://github.com/Vldmrkh)** —— CrossMem 第一位外部程式碼貢獻者：修復了 Claude Code 的 `Stop` 勾點（`session_id`，[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、打造了增量 **Kiro IDE** 解析器（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)），並推動語意卡片搜尋與 Ollama GPU Radar（[Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** —— `ChatGPT.app` 內的 macOS Codex Desktop 偵測（[PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）、原生 AntiGravity 主題調色盤與 macOS `⌘⇧F` 快速鍵（[Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)），以及 Wrapped 2026 的靈感火花。
- **[@DiMaSta16](https://github.com/DiMaSta16)** —— 追查出 AntiGravity 2.40+ Remote-SSH `remoteWindowSecurity.js` 迴圈過濾根因（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）。
- **社群構想與實戰診斷：** `@KvantMiloserdiya`（OpenCode 與零供應商鎖定）、`ArkadiyShuvaev`（`.md` / Obsidian 資料夾與 `_kb-index.md` 鏡像）、`Rub_paul`（無懸浮層純 MCP + Web UI 模式）、`Kernell`（`claude-mem` 匯入工具）、`Del137`（OpenCode + Basalt 實測、`crossmem mcp` 與 `--no-patch`）、`@Soodoqie`（[Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)）與 `Varim`（依任務指定本機 `OpenAI / Ollama` 及離線雷達路由），以及 `Nilesh Sharma`（`maxChars` 輪次讀取預算）。

非常歡迎提出 Pull Request 與新的 IDE 解析器！

---

## 💜 贊助與支持

如果 **CrossMem** 每天都在幫你跨 AntiGravity、Codex、Claude、OpenCode 與 Kiro 省下大量時間，歡迎給倉庫一顆 ⭐ **GitHub Star** 或贊助專案開發：

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 銀行卡（網頁）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（銀行卡 & Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 加密貨幣（Ethereum `ETH` / `ERC-20` `USDT`, `USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 授權條款

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
