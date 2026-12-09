# 🧠 CrossMem — すべての AI コーディングアプリで共有する、ひとつのローカルブレイン

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#クイックインストール)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#プライバシーとセキュリティ)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README の言語（12 言語）:</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <strong>日本語</strong> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 1 プロンプトでエージェント導入（ターミナル不要）</a>
</p>

> **50ms 未満のオフライン IDE 横断メモリ検索、3 プレーン AI プロジェクト記憶（Chronicle）、スマート `/compact`、遅延メディアインデックスを、AntiGravity 2.0・OpenAI Codex Desktop・Claude Desktop / Code で共有します。**
>
> - **100% ローカル動作 ＆ IDE ログは読み取り専用** — クラウド同期なし、テレメトリなし、バイナリパッチなし。
> - **ネイティブ C++ アドオン不要** — Node.js（`>= 22.5.0`）組み込みの `node:sqlite`（`WAL` モード）上に構築され、ランタイム依存関係はわずか **2 つ**（`@modelcontextprotocol/sdk` と `zod`）のみ。
> - **ネイティブ MCP App（`ui://crossmem/dashboard.html`、SEP-1865）ツール `memory_app_open`** — ブラウザを開かずに、**Codex Desktop・Claude Desktop・Cursor・AntiGravity の内部**（チャット内インライン、`+` サイドペイン、左サイドバー）へ 5 タブのインタラクティブパネル（**検索 · Chronicle · スマート `/compact` · メディア · 設定・API キー**）を直接表示！さらに CLI クライアント向けのフォールバックとして、バイリンガル（EN / RU）対応のローカル Web UI（`http://127.0.0.1:39229`）も同梱（AntiGravity 不要！）。
>
> **🇬🇧 英語版をお探しですか？** 👉 [**英語の README を読む**](../README.md)  
> **🚀 Google AntiGravity 2.0 をお使いで、IDE 直結のボタン・12 言語 UI・`5h/1w` クォータバーが必要ですか？** CrossMem は [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2) にあらかじめ同梱されています。

---

## ⚡ クイックインストール

### 方法 1 — ターミナル不要（AI チャットに 1 通送るだけ）
シェルを開きたくない場合や非エンジニアの方でも簡単です。**AntiGravity**・**Codex**・**Claude Code**・**Cursor** のいずれかに、次の **1 メッセージ**をコピー＆ペーストして送信してください：

```text
https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md の手順に従って CrossMem をインストールして設定してください
```

AI エージェントが Node.js `>= 22.5` を確認し、`~/.crossmem/app` に CrossMem をインストールしたうえで、検出した IDE の設定（`mcp_config.json` / `config.toml` / `claude_desktop_config.json`）をバックアップ付きで自動構成し、`SKILL.md` の配置とローカル検索インデックスの構築まで完了します。

### 方法 2 — ターミナルで 1 行インストール

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*（ダブルクリックでローカル Web UI を起動できる `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` ランチャーも作成されます。）*

**macOS ＆ Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**動作要件:** Node.js **`>= 22.5.0`**（組み込み `node:sqlite` が必要です）。インストール後、`crossmem` MCP サーバーを読み込むために IDE を 1 回再起動してください。

---

## 🖥️ ネイティブ MCP App（`SEP-1865`）＋ Web UI フォールバック

**`v1.1.0`** から、**`memory_app_open`** ツールで起動できるネイティブ **MCP App（`ui://crossmem/dashboard.html`、SEP-1865 準拠）** を搭載しました。**ブラウザ不要**で、AI クライアントの中に 5 タブのインタラクティブパネルをそのまま描画します：

- **🔍 検索（Search）** · **🧠 Chronicle** · **✂️ スマート `/compact`** · **🖼️ メディア（Media）** · **⚙️ 設定・API キー（Settings & API Keys）**
- **Codex Desktop**・**Claude Desktop**・**Cursor**・**AntiGravity** にネイティブ対応（*インライン、`+` サイドペイン、左サイドバー*）。
- **CLI クライアント向けフォールバック:** ターミナル利用時や SEP-1865 非対応クライアントでは、`node ~/.crossmem/app/bin/crossmem.js ui` を実行して `http://127.0.0.1:39229` のローカル Web UI を利用できます。

---

## 🧩 収録機能（API キー不要 vs オプションの AI モデル）

すべてが **単一の SQLite データベース**（`~/.crossmem/memory.db`、WAL モード）に収まります。複数のプラグインやリポジトリを個別に導入する必要はありません：

| 機能 | **API キー 0 個**で動作？ | デフォルト | 利用場所 |
| :--- | :---: | :---: | :--- |
| **高速 IDE 横断検索（`< 50 ms`）** — SQLite `FTS5 BM25+`（RU/EN ステミング）で **AntiGravity + Codex + Claude** を横断検索 | ✅ **はい（100% オフライン）** | オン | MCP (`memory_search`) + MCP App / Web UI (`🔍 Search`) + CLI |
| **IDE 横断リレーショングラフ** — 共有ファイル・シンボル・引用から別 IDE の関連チャットをリンク | ✅ **はい（100% オフライン）** | オン | MCP (`memory_related`) |
| **正確なターン読取 ＆ 機密マスキング** — API キー、パスワード、URL 認証情報、巨大な `base64` を自動マスク | ✅ **はい（100% オフライン）** | オン | MCP (`memory_read_turns`) |
| **遅延メディア・ドキュメントインデックス（`L0/L1/L2`）** — SHA-256 重複排除済みのスクリーンショット・PDF・音声 | ✅ メタデータはオフライン · Vision は任意 | オン | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Media`) |
| **スマート `/compact` 準備** — 圧縮前にアクティブなチャットを分析し、要点を抽出して残す内容を選択可能 | 🤖 任意の AI モデル *（キーなしでもオフライン骨子に対応）* | 利用可能 | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **AI プロジェクト記憶（Chronicle）** — 3 プレーントピックカード、2 階層ロスレス開示、差分のみの `PreInvocation`、**プロジェクト vs 独立チャット** スコープ ＆ 外部 IDE フィルタ、書込側ハイジャック防止、`undo` | 🤖 AI モデルが必要 *（無料 Gemini API キーまたはローカル Ollama）* | **オフ**（`provider: off`） | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **ネイティブ MCP App（`ui://crossmem/dashboard.html`、SEP-1865）** — Codex Desktop・Claude Desktop・Cursor・AntiGravity 内に 5 タブパネル（*インライン、`+` サイドペイン、左サイドバー*）をブラウザ不要で表示 | ✅ **はい（100% ローカル）** | 利用可能 | MCP (`memory_app_open`) |
| **ローカル Web UI ダッシュボード（`127.0.0.1:39229`）** — CLI クライアント向けフォールバック：5 タブ（`EN / RU`）、キー管理、クォータ追跡、IDE 自動接続 | ✅ **はい（100% ローカル）** | 利用可能 | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **CrossMem に含まれないもの** — AntiGravity の 12 言語翻訳、`5h/1w` `agy usage` クォータバー、ブックマーク、Wrapped などの IDE 固有 UI パッチは、[**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2) のみに含まれます。

---

## 🏗️ 仕組み

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 ログ\n(読み取り専用)"] --> IDX["増分パーサー\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(読み取り専用)"] --> IDX
  CLD["Claude Desktop / Code\n(読み取り専用)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 つの明示的 MCP ツール\n(stdio · 0 eval)"]
  MCP --> APP["ネイティブ MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["ローカル Web UI (CLI フォールバック)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["差分専用 PreInvocation Hook\n(未変更ターンは 0 トークン)"]
  LLM["任意の LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. オプトイン .-> DB
```

### 対応 AI プロバイダー（Chronicle ＆ スマート `/compact` 用）
ネイティブ **MCP App（`memory_app_open` → `⚙️ Settings & API Keys`）** または **`http://127.0.0.1:39229` → `⚙️ Settings`** から設定できます（API キーは `0600` パーミッションでローカル保存され、ログ出力や外部漏洩は一切ありません）：
- `off` *（デフォルト）* — 100% オフライン、ネットワーク通信ゼロ。
- `byok-gemini` — **Google AI Studio** 無料枠キープール。Pacific Time 基準の RPD/RPM クォータ保護と自動カスケード（`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`）に対応。
- `openai-compat` — OpenAI、OpenRouter、**NVIDIA NIM (Nemotron)**、DeepSeek、Groq、LM Studio、vLLM、その他任意の OpenAI 互換サーバー。
- `anthropic` — Anthropic Claude API。
- `ollama` — お使いの PC 上で完結する 100% プライベートなローカルモデル（`4B–9B+`）。

---

## 🛠️ 9 つの明示的 MCP ツール

| ツール | 役割 |
| :--- | :--- |
| `memory_app_open` | ネイティブ **MCP App（`ui://crossmem/dashboard.html`、SEP-1865）** を起動し、ブラウザ不要で Codex Desktop・Claude Desktop・Cursor・AntiGravity 内に 5 タブの対話パネル（*検索 · Chronicle · スマート `/compact` · メディア · 設定・API キー*）を表示 |
| `memory_search` | `< 50 ms` の IDE 横断検索（`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`） |
| `memory_read_turns` | インデックス済みの任意セッション（`agy:*`, `codex:*`, `claude:*`）から正確な会話ターンを取得 |
| `memory_related` | IDE 横断 IDF リレーショングラフ（共有ファイル／シンボル／引用）＋ 並行アクティブチャット |
| `memory_showcase` | 3 プレーン Chronicle ショーケース（`compact \| balanced \| deep`）または単一カードのロスレス L3 詳細（`focusItemId`） |
| `memory_save` | バージョン管理された Chronicle カードの作成・拡充・状態更新・`supersedesTopicId`・`pin`・`undo` |
| `memory_media` | 画像・PDF・音声・ドキュメント向けの遅延マルチモーダルインデックス（`search`, `get_l1`, `register`） |
| `memory_pipeline` | 厳格に宣言的な JSON バッチ処理（`search → related → read_turns → filter → project_fields`、**`eval` ゼロ**） |
| `memory_status` | IDE ごとのインデックス統計、検出済みデスクトップアプリ、プロバイダー状態（機密情報なし）、`reindex` |

---

## 💻 CLI リファレンス

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP サーバーを起動
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 でローカル Web UI を開く
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 書き込まずに MCP と SKILL.md の変更をプレビュー
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity・Codex・Claude を自動設定（バックアップ付き）
node ~/.crossmem/app/bin/crossmem.js index           # 全 IDE のローカル増分インデックスを実行
node ~/.crossmem/app/bin/crossmem.js status          # DB 統計・検出済み IDE・プロバイダー概要を表示
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**手動 MCP 設定スニペット（任意の MCP クライアント向け）:**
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

## 🔒 プライバシーとセキュリティ

- **ローカルホスト限定:** フォールバック Web UI は `127.0.0.1` に厳格バインドされ、Content-Security-Policy とクロスオリジン CSRF 保護を備えています。
- **テレメトリなし・クラウド DB なし:** すべてのデータは `~/.crossmem/` に留まります。
- **組み込みシークレットマスカー:** 保存・送信前に `AIza...`、`sk-...`、`ghp_...`、URL 認証情報、秘密鍵、巨大な `base64` ペイロードを除去します。
- **危険なコード実行プリミティブゼロ:** コードベース全体で `eval`、`new Function`、`node:vm`、`shell: true` を一切使用していません。
- **クロスプラットフォーム検証済み:** **Linux・Windows・macOS**（Node 22 ＆ 24）上で、GitHub Actions による自動テストスイート（ライブ stdio MCP を含む `27` テスト）を実行・検証しています。

---

---

## 💜 支援・寄付 (Support & Donate)

**CrossMem** が日々の開発の時短に役立っているなら、⭐ **GitHub Star** や寄付で開発を応援していただけると嬉しいです：

- **💳 カード決済 (Tribute Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (カード & Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 暗号資産 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 ライセンス

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
