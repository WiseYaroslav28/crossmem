# 🧠 CrossMem v1.8 — すべての AI コーディングアプリで共有する、ひとつのローカルブレイン

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-クイックインストール)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-v18-の主な機能)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-プライバシーとセキュリティ)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README の言語 (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <strong>日本語</strong> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 1 プロンプトでエージェント自動導入（ターミナル不要）</a>
</p>

> **50 ms 未満のオフライン IDE 横断検索、3 プレーン構成の AI プロジェクトメモリ（Chronicle）、ネイティブプロジェクトエンティティ、競合マージ対応のチャットブランチ、スマート `/compact`、そして遅延メディアインデックスを、AntiGravity 2.0・OpenAI Codex Desktop・Claude Desktop / Code 間でシームレスに共有します。**
>
> - **100% ローカル動作 & IDE ログは読み取り専用** — クラウド同期なし、テレメトリなし、バイナリパッチゼロ。
> - **すべての IDE で 1 対 1 の統一 UI** — [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) と完全に同じ固定トップバー UI を、**Codex Desktop**、**Claude Desktop**、**Cursor**（SEP-1865 MCP App `ui://`）、**AntiGravity Sidecar**、ローカル WebUI（`127.0.0.1:39229`）にネイティブ内蔵し、**12 言語**に対応。
> - **厳格なアクティブチャット紐付け** — Codex や Claude 内で CrossMem を開くと、その IDE のアクティブなチャットとプロジェクトに厳密にバインドされます（AntiGravity セッションの混入ゼロ）。
>
> **🚀 Google AntiGravity 2.0 をお使いで、IDE の 12 言語翻訳と `5h/1w` クォータバーも使いたい方へ：** CrossMem v1.8 は [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) にすでに同梱されています。

---

## 🖼️ 統一 1 対 1 インターフェースプレビュー (v1.8)

*(クリーンな合成デモワークスペース上でライブレンダリング済み — 個人データゼロ。)*

### 固定トップバー + プロジェクトメモリ、ネイティブプロジェクト、チャットブランチ（Codex 内）
![CrossMem v1.7 統一 UI](../assets/previews/ja/unified.webp)

### 柔軟なクロス IDE 検索（`すべて / プロジェクト / 現在のチャット` + `AGY · Codex · Claude`）
![CrossMem v1.8 Search (ja)](../assets/previews/ja/search.webp)

### モデルハブ、ライブ CLI 検出、Gemini API プール、詳細な `?` ツールチップ
<table><tr><td width="50%"><img src="../assets/previews/ja/search-settings.webp" alt="CrossMem v1.8 Search Settings (ja)" /></td><td width="50%"><img src="../assets/previews/ja/models.webp" alt="CrossMem v1.7 モデルと CLI ツールチップ" /></td></tr></table>

---

## ⚡ クイックインストール

### 方法 1 — ターミナル不要（AI チャットに 1 通送るだけ）
以下を **Codex**、**Claude Code**、**Cursor**、または **AntiGravity** のチャットに貼り付けてください：
```text
次の手順に従って CrossMem をインストールして設定してください: https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方法 2 — ターミナル 1 行インストール
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**動作要件:** Node.js **`>= 22.5.0`**（組み込み `node:sqlite` を使用、C++ ネイティブアドオン不要、実行時依存は `@modelcontextprotocol/sdk` と `zod` の 2 つのみ）。インストール後、IDE を一度再起動してください。

### ⚡ IDE 内からワンクリック起動
- **Codex Desktop / CLI:** **`$crossmem`** スキルカードをクリックするか、`/prompts:crossmem` と入力、または *「CrossMem を開いて」* と話しかけてください。
- **Claude Code / Desktop:** **`/crossmem`** と入力するか、`crossmem` MCP プロンプトを選択します。
- **ブラウザフォールバック（全クライアント共通）:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`。

---

## 🧩 収録機能（API キー 0 個 vs オプション AI エンジン）

すべて単一のローカル SQLite データベース（`~/.crossmem/memory.db`、WAL モード）に保存されます：

| 機能 | **API キー 0 個**で動作？ | 初期状態 | 利用場所 |
| :--- | :---: | :---: | :--- |
| **柔軟な IDE 横断検索（`<50 ms`）** — `すべて / プロジェクト / 現在のチャット` + 複数選択 `AGY · Codex · Claude` + `あなた / AI` + サブエージェント + **Narrow-First** `SKILL.md` | ✅ **動作（100% オフライン）** | オン | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **セマンティックベクトル & 高精度リランク** — PC 共有インデックス（**ONNX CPU / Ollama GPU / Gemini API**）+ IDE 別リランク（**Gemini Decision / Ollama オフライン / API LLM**） | ✅ **ONNX / Ollama は 100% オフライン** | オプトイン | 設定 (`🔍 検索`) · MCP · UI |
| **IDE 横断リレーショングラフ** — 共通編集ファイル・コードシンボル・引用からセッション間をリンク | ✅ **動作（100% オフライン）** | オン | MCP (`memory_related`) |
| **厳密なターン閲覧 & シークレットマスカー** — キー、パスワード、URL 認証情報、巨大な base64 を自動マスク | ✅ **動作（100% オフライン）** | オン | MCP (`memory_read_turns`) |
| **遅延メディア・文書インデックス（`L0/L1/L2`）** — SHA-256 重複排除付きスクリーンショット・PDF・音声インデックス | ✅ メタデータはオフライン · Vision は任意 | オン | MCP (`memory_media`) · UI (`🖼️`) |
| **統一 1 対 1 UI（12 言語）** — 固定トップバー、厳格な IDE チャット紐付け、詳細な `?` ツールチップ | ✅ **動作（100% ローカル）** | オン | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **AI プロジェクトメモリ「Chronicle」（BETA）** — ネイティブ AGY/Codex プロジェクト、独立隔離、**チャットブランチ & 「↗ ブランチを統合」**、差分フック | 🤖 無料 Gemini API（IDE クォータ消費 `0%`）、CLI または Ollama | **オフ** *（オプトイン）* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · フック |
| **スマート `/compact`（BETA）** — 原子要点 + メディア `L0` を抽出し、`全文 / 1 行 / 除外` を選択可能 | 🤖 無料 Gemini API、CLI、Ollama、OpenAI または Claude | 利用可能 | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 `v1.8` の主な機能

### 1. 柔軟なマルチ IDE 検索、IDE 別プロファイル & 選択可能な埋め込み / リランク
- **検索 UI 内で範囲と IDE の組み合わせを自在に指定：** **`すべてのチャット | プロジェクト | 現在のチャット`** を即座に切り替え、任意の IDE 組み合わせ（**`AGY · Codex · Claude`**）を複数選択できるほか、発話者（**`すべて | あなた | AI`**）や **`☑ サブエージェント`** で絞り込めます。
- **Narrow-First エージェントスキル（`SKILL.md`）：** エージェントが狭い範囲から段階的に検索（`sessionUid` → `scope: "project"` + 対象 `sources` → `scope: "all"`）するため、無関係なチャットからのノイズを防ぎます。
- **IDE 別検索プロファイル + PC 共有ベクトルインデックス：** `BM25+`、`グラフ`、`AI ベクトル`、`リランク` を IDE ごとに独立設定でき（`profiles.agy | codex | claude`）、ワンクリックの **`すべての IDE に適用`** ボタンも装備。マシン全体で 1 つの物理埋め込みインデックスを共有し、プロセス間ロックによりモデルの重複読み込みや RAM スパイクを防ぎます。
- **3 つの埋め込みプロバイダ & 3 つのリランクエンジン：** **`ONNX · CPU`**（`e5-small` / `EmbeddingGemma 300M`）、**`Ollama · GPU`**（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）、または **`Gemini API`**（`gemini-embedding-001`、768 次元）から選択可能。上位 12 件を **`Gemini Decision (~0.3s)`**、**100% オフラインの `Ollama`**、または高速な **`API LLM`** で再順位付けします（`5h/1w` CLI クォータは一切消費しません）。

### 2. ネイティブプロジェクトエンティティ & IDE 横断自動リンク
- **AntiGravity**（`~/.gemini/config/projects/*.json` 経由の `agy:<uuid>`）および **Codex**（`.codex-global-state.json` 経由の `codex:<uuid>`）から、ネイティブ ID に基づいて実際のプロジェクト実体を読み取ります。
- **フォルダなし（0 フォルダ）プロジェクト**、**複数フォルダプロジェクト**、さらに**同一フォルダを共有する別プロジェクト**に対応（同一 IDE 内の別プロジェクトを誤って統合しません）。
- Codex の一時作業ディレクトリ（`new-chat-*` や素の UUID）を非表示にし、旧来の重複パスをクリーンなネイティブプロジェクト項目へ集約します。
- 重複パスや Git remote をもとに、厳密に**異なる IDE 間のみ**（`AGY ↔ Codex ↔ Claude`）で該当プロジェクトを自動リンク — UI 上から手動で**リンク / リンク解除**も可能です。

### 3. 厳格な独立チャット隔離、チャットブランチ & 「↗ ブランチを統合」
- **プロジェクト未所属チャット（`🔒 独立チャット`）** はデフォルトで会話ごとに厳格隔離され、他チャットへの情報漏れはゼロです。任意の独立チャットを既存プロジェクトや新規の 0 フォルダプロジェクトへ紐付けたり（`manual_project_lock = 1`）、ロスレスな引き継ぎ要約（Handoff）で移行できます。
- **チャットブランチ**を使うと、共有メモリを汚さずに実際のプロジェクト内でプライベートに実験できます。準備ができたら **「↗ ブランチを統合 (N)」** をクリックして競合を確認し、カード単位で処理を選択（`プロジェクト側を置換`、`両方残す`、`プロジェクト側を維持`、`スキップ`）でき、改訂履歴と `supersedes` リンクも保持されます。

### 4. 固定トップバー & 12 言語対応の統一 1 対 1 UI
- 単一の共通 UI エンジン（`src/unified_ui.js`）が **MCP App（Codex/Claude/Cursor）**、**AntiGravity Sidecar**、**ローカル WebUI** をすべて駆動し、AntiGravity Features と 1 対 1 で一致します。
- スクロールしても消えない固定トップバー（`🔍 検索 · 📝 メモリ · ✂️ /compact · 🖼️ メディア · ⚙️ メニュー (検索 / モデル / IDE / 情報) · ✨ · 12 言語`）。
- Chronicle や CLI の各設定項目に、役割・クォータへの影響・前提条件を説明するホバー/フォーカス対応 **`?` ツールチップ**を備えています。

### 5. 柔軟な AI エンジン、ライブ CLI モデル検出 & SSE ハートビート
- **無料 Google Gemini API（IDE クォータ消費 `0%`）:** マルチキープール、Pacific Time 基準の RPD/RPM 管理、`:streamGenerateContent?alt=sse` ライブハートビートストリーミング、`408/503` 時の自動モデルクールダウン、出力トークン 0 の `gemini-decision-1` レーダー。
- **OpenAI 互換 / Ollama / Anthropic:** OpenRouter、NVIDIA NIM、DeepSeek、ローカル Ollama / LM Studio、Claude API に対応。
- **サブスクリプション CLI（`agy`、`codex`、`claude`、`gemini`）:** ライブ動的モデル検出 + ウォームブローカープール + **コンボタンデム（Combo Tandem）**（無料の Gemini Decision レーダーで選別し、重要なターンだけ高性能 CLI/API を実行）。

---

## 🏗️ アーキテクチャ & MCP ツール

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 ログ・プロジェクト\n（読み取り専用）"] --> IDX["差分パーサー\n（ネイティブ ID + シークレットマスカー）"]
  CDX["Codex Desktop SQLite・状態\n（読み取り専用）"] --> IDX
  CLD["Claude Desktop / Code\n（読み取り専用）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · グラフ · Chronicle · メディア")]
  DB --> MCP["9 つの明示的 MCP ツール + SEP-1865 UI\n（厳格な IDE ホスト隔離）"]
  DB --> WEB["統一 1 対 1 UI\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["差分専用 PreInvocation & Stop フック\n（変更なしターンは 0 トークン）"]
  LLM["オプション AI\nGemini SSE · CLI プール · Ollama · OpenAI · Claude"] -. オプトイン .-> DB
```

| MCP ツール | 用途 |
| :--- | :--- |
| `memory_app_open` | 現在の IDE とチャットに厳密に紐付いたネイティブ 1 対 1 CrossMem MCP App UI（`ui://crossmem/dashboard.html`）を開く |
| `memory_search` | `<50 ms` の IDE 横断検索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`since`、`minScore`） |
| `memory_read_turns` | インデックス済みセッション（`agy:*`、`codex:*`、`claude:*`）から正確な会話ターンを読み取る |
| `memory_related` | IDE 横断 IDF リレーショングラフ（共通ファイル・シンボル・引用）+ 並行アクティブチャット |
| `memory_showcase` | 3 プレーン Chronicle ショーケース（`compact \| balanced \| deep`）または `focusItemId` による単一カードのロスレス L3 取得 |
| `memory_save` | バージョン管理された Chronicle カードの作成・拡充・状態更新・`supersedesTopicId`・`pin`・`undo` |
| `memory_media` | スクリーンショット・PDF・音声・文書向けの遅延マルチモーダルインデックス（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 厳格な宣言型 JSON バッチ処理（`search → related → read_turns → filter → project_fields`、**`eval` ゼロ**） |
| `memory_status` | IDE 別インデックス統計、検出済みデスクトップアプリ、プロバイダ状態（機密情報ゼロ）、`reindex` |

<details>
<summary>💻 CLI リファレンス & 手動 MCP 設定</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP サーバーを起動
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 でローカル Web UI を開く
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP と SKILL.md の変更をプレビュー
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity・Codex・Claude を自動設定（バックアップ付き）
node ~/.crossmem/app/bin/crossmem.js index           # 全 IDE を横断してローカル差分インデックスを実行
node ~/.crossmem/app/bin/crossmem.js status          # DB 統計、検出済み IDE、プロバイダ概要を表示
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

## 🔒 プライバシーとセキュリティ

- **ローカルホスト限定:** WebUI は `127.0.0.1` に厳格バインドされ、Content-Security-Policy とクロスオリジン CSRF 保護を備えています。
- **テレメトリなし・クラウド DB なし:** すべて `~/.crossmem/` 内に完結します（API キーは権限 `0600` の `providers.json` に保存され、外部へ返却されません）。
- **組み込みシークレットマスカー:** `AIza...`、`sk-...`、`ghp_...`、URL 認証情報、秘密鍵、巨大な `base64` ペイロードを自動マスクします。
- **コード実行プリミティブゼロ:** `eval`、`new Function`、`node:vm`、`shell: true` を一切使用していません。
- **クロスプラットフォーム検証済み:** **Linux・Windows・macOS**（Node 22 & 24）上で `55+` 件の自動ユニットテスト、ヘッドレス Chromium UI E2E テスト、およびリソースリーク監査を検証済みです。

---

## 💜 支援・寄付

**CrossMem** が毎日の AntiGravity・Codex・Claude での開発時間を短縮できているなら、⭐ **GitHub Star** や開発へのご支援をぜひお願いします：

[![Tribute Web で支援する](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Telegram で支援する](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 銀行カード（Web）:** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram（カード & Telegram Stars）:** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 暗号資産（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）:** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 ライセンス

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
