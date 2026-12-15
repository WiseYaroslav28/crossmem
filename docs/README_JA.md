# 🧠 CrossMem v1.8 — すべての AI コーディングツールをつなぐ単一ローカル頭脳

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-対応プラットフォームと-ide正直なステータス)
[![Languages](https://img.shields.io/badge/UI%20言語-12-8b5cf6.svg)](#-4-チャットブックマークゼロパッチ-codex-トップバー5h1w-クォータ12-言語対応)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20バイナリ-読取専用%20(ゼロパッチ)-8b5cf6.svg)](#-プライバシーとセキュリティ)
[![Donate Tribute](https://img.shields.io/badge/💜_支援する-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

<p align="center">
  <strong>🌐 README 言語 (12):</strong><br/>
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
  <a href="../INSTALL.md">🤖 1プロンプト AI 導入ガイド（ターミナル不要）</a>
</p>

> **AntiGravity 2.0、OpenAI Codex、Claude Code に 1 つの高速ローカルメモリ（`~/.crossmem/memory.db`）を統合 — `<50 ms` の IDE 横断検索、構造化プロジェクト記憶「Chronicle」、対話型スマート `/compact`、ローカルチャットブックマークを 12 言語対応の単一 UI で提供します。クラウド同期ゼロ、テレメトリゼロ、IDE バイナリ改変ゼロ。**

---

## 🧭 AntiGravity Features vs CrossMem — どちらをインストールすべき？

- **メイン環境が Google AntiGravity 2.0 の方：** [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) をインストールしてください。**CrossMem v1.8 が最初から同梱**されており、AntiGravity の 12 言語 UI 翻訳、`5h/1w` クォータバー、チャット幅プリセット、Wrapped 2026、再起動不要のホットバックエンド切替もまとめて利用できます。
- **OpenAI Codex Desktop / CLI、Claude Code / Desktop、Cursor をお使いの方** *（またはこれらと AntiGravity で記憶を共有したい方）*：下の **CrossMem v1.8** をインストールしてください。両ツールはまったく同じローカルデータベース（`~/.crossmem/memory.db`）を読み書きし、1:1 の同一 UI を共有します。

## 🖥️ 対応プラットフォームと IDE（正直なステータス）

| 対象 | ステータス | 詳細 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **実機検証済み** | 毎日実運用でテスト済み：Core Daemon、MCP、WebUI、`Codex (CrossMem)` ゼロパッチトップバー＆ `5h/1w` クォータ HUD。 |
| **macOS** | 🧪 **CI テスト済み** | `macos-latest`（Node 22/24）で自動テスト全通過。Codex Desktop トップバーは `crossmem launch codex` CLI から起動*（実機 Mac での UI クリック報告を歓迎します！）*。 |
| **Linux** | 🧪 **CI テスト済み** | `ubuntu-latest`（Node 22/24）で自動テスト全通過。MCP・CLI・WebUI はネイティブ動作*（OpenAI Codex Desktop アプリ自体は Windows/macOS のみ対応）*。 |
| **Google AntiGravity 2.0** | ✅ **実機検証済み** | ネイティブプロジェクト ID、Sidecar UI、フック、検索を実機検証済み（AntiGravity Features にも同梱）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **実機検証済み** | ネイティブプロジェクト ID、`$crossmem` スキル、ゼロパッチ固定トップバー＋ `5h/1w` クォータ HUD を実機検証済み。 |
| **Claude Desktop / Claude Code** | 🧪 **ベータ — テスター募集中！** | JSONL セッションパーサー、MCP サーバー（`memory_*`）、`/crossmem` スキルを実装しユニットテスト済みですが、**有料 Claude サブスクリプションでの実機検証はまだ完了していません**。Claude Code / Desktop をお使いの方は、ぜひ [Issue](https://github.com/WiseYaroslav28/crossmem/issues) でフィードバックをお寄せください！ |

---

## ⚡ クイックインストール

### 方法 1 — ターミナル不要（任意の AI チャットに 1 メッセージ貼るだけ）
以下を **Codex**、**Claude Code**、**Cursor**、または **AntiGravity** に貼り付けて送信します：
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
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
**動作要件：** Node.js **`>= 22.5.0`**（標準組込の `node:sqlite` を使用、C++ ネイティブアドオン不要、実行時依存は `@modelcontextprotocol/sdk` と `zod` の 2 つだけ）。インストール後、IDE を 1 回再起動してください。

<details>
<summary>⚡ 1クリック起動ショートカット（Codex Desktop、CLI、Claude、WebUI）</summary>

- **Codex Desktop（Windows ゼロパッチトップバー）：** `install.ps1` がデスクトップとスタートメニューに**別個の** **`Codex (CrossMem)`** ショートカットを作成します。元の Codex ショートカットや `WindowsApps` 内のファイルは**一切変更されません**。ここから起動すると、公式 Codex が 1:1 ヘッダー（`[🔍][📝][🔖][██%][i]`）と下部の `5h/1w` クォータ HUD 付きで開きます（チャット幅 `100%` を維持）。*（手動実行：`crossmem shortcut codex`、`crossmem launch codex`、Codex++ 利用者は `crossmem setup --codexpp`。）*
- **Codex CLI / チャットパネル：** **`$crossmem`** スキルカードをクリックするか、`/prompts:crossmem` を実行、または*「CrossMem を開いて」*と指示します。
- **Claude Code / Desktop *(ベータ)*：** **`/crossmem`** と入力するか、`crossmem` MCP プロンプトを選択します。
- **共有 Core Daemon & WebUI：** `node ~/.crossmem/app/bin/crossmem.js daemon start`（または `ui`）→ `http://127.0.0.1:39229`。

</details>

---

## 🔍 1. 柔軟な IDE 横断検索（`<50 ms`）— クォータを消費せず過去の決定を即座に発掘

**標準検索より優れている理由：** IDE 内蔵の検索は単一アプリしか見えず、AI エージェントに生のログを grep させるとサブスクリプション枠を浪費し、コンテキストウィンドウがノイズで埋まります。CrossMem はローカルログを SQLite に 1 回インデックスし、機密情報をマスク済みのクリーンな一致結果を **`<50 ms`** で返します。さらに同梱の **Narrow-First `SKILL.md`** により、エージェントが **現在のチャット → プロジェクト → 選択した他 IDE** の順に狭く検索するため、結果の精度が極めて高く保たれます。

![CrossMem v1.8 検索 (ja)](../assets/previews/ja/search.webp)
*`すべて / プロジェクト / 現在のチャット` の範囲切替、`AGY · Codex · Claude` 複数選択、発言者フィルタ（`自分 / AI`）、サブエージェント切替を備えた `<50 ms` 高速検索。*

### 検索レイヤーの拡張と組み合わせ
- **導入直後から動作（キー `0`、`100%` オフライン）：** **SQLite `FTS5 BM25+`**（形態・語幹一致）＋ **関連グラフ（`~3 ms`）**。同じファイルを編集した会話、同じシンボルに触れた会話、相互参照した会話を自動で結び付けます。
- **意味検索・同義語検索を追加（セマンティックベクトル）：** 全 IDE で **PC 共通の単一ベクトルインデックス** を有効化できます（プロセス間ロックによりモデルの重複ロードやメモリ急増を防止）：
  - **100% オフライン CPU：** `ONNX`（軽量高速な `EmbeddingGemma 2` `180 MB`、または高精度な `BGE-M3 1024d` `545 MB`）
  - **100% オフライン GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）
  - **クラウド API：** `Gemini API`（`gemini-embedding-001`、768 次元）
- **上位 12 件の精度を底上げ（Precision Rerank）：** **無料の `Gemini Decision`（`~0.3 秒`、出力トークン `0`）**、**100% オフライン `Ollama`**、または高速な **`API LLM`** で上位候補を再ランキング。リランクは `5h/1w` の CLI サブスクリプション枠を**一切消費しません**。
- **IDE ごとのプライバシー・境界制御：** アプリごとに各レイヤーを独立してオン／オフ（`profiles.agy | codex | claude`）でき、**`全IDEに適用`** で一括反映も可能です。厳格な分離を望む場合は、検索設定で他 IDE のチェックを外すだけで各アプリを完全にサンドボックス化できます。

![CrossMem v1.8 検索設定 (ja)](../assets/previews/ja/search-settings.webp)
*IDE ごとの検索トグル（`BM25+`、`グラフ`、`AI ベクトル`、`リランク`）、切替可能な `ONNX / Ollama / Gemini` PC 共通ベクトルインデックス、厳格なプロジェクト分離設定。*

---

## 🧠 2. プロジェクト記憶「Chronicle」— チャットや IDE をまたぐ前提の再説明を卒業

**毎回ゼロから話し始めるより優れている理由：** 新しいチャットは昨日の制約を忘れ、長大なチャットでは重要なルールが大量のツールログに埋もれます。**Chronicle** はプロジェクトの進行中タスク、決定事項、不具合、却下案を **3 つのコンパクトな階層** で維持します：
- **`フォーカス`** — 完全な L3 の事実・制約・ファイルパスをエージェントへ明快に伝達。
- **`背景`** — 周辺コンテキストを 1〜2 行の簡潔な要約で共有。
- **`保留`・`アーカイブ`** — タイトルのみ（`~0` トークン）または `0` トークンで保持し、古いトピックを再び言及した瞬間に **プロンプト送信直前で自動復活**。

差分フック（`PreInvocation` + `Stop`）により、変更のないターンでは **追加トークン 0**。最終応答後にバックグラウンドでカードを更新します（自動抽出が一時タスクを勝手に固定することはありません）。

![CrossMem v1.8 統一プロジェクト記憶 UI (ja)](../assets/previews/ja/unified.webp)
*Codex Desktop 内の 1:1 固定トップバー型プロジェクト記憶 — ネイティブプロジェクト、フォーカス／背景／保留の階層、隔離されたチャットブランチ、分かりやすい `?` ツールチップ。*

### 本格的なマルチプロジェクト＆マルチ IDE 開発向け設計
- **ネイティブ IDE プロジェクト対応（Project ID 基準）：** AntiGravity（`agy:<uuid>`）と Codex（`codex:<uuid>`）のネイティブプロジェクトをそのまま認識。**フォルダ 0 個のプロジェクト**、**複数フォルダのプロジェクト**、**同一ディレクトリを共有する複数の別プロジェクト**を誤統合せずに管理します。
- **独立チャットの厳格隔離（`🔒 独立チャット`）：** プロジェクト外のチャットは会話ごとに厳格隔離され、情報混入ゼロ。必要に応じて、あとから実プロジェクトやフォルダ 0 個プロジェクトへ紐付けできます（`manual_project_lock = 1`）。
- **チャットブランチ＆ `↗ ブランチを統合 (N)`：** プロジェクト内の任意チャットをプライベートな **チャットブランチ** に切り替え、共有記憶を汚さずに実験的な検証が可能。成果を反映する準備ができたら **`↗ ブランチを統合`** を押し、競合を確認しながらカードごとに選択（`プロジェクト側を置換`、`両方残す`、`プロジェクト側を維持`、`スキップ`）。完全な改訂履歴と `supersedes` リンクが残ります。
- **IDE 間共有も完全分離も自在：** `AntiGravity ↔ Codex ↔ Claude` 間で同一リポジトリを自動連携（手動の連携／解除にも対応）。単一 IDE に閉じたいプロジェクトは連携をオフにするだけです。

### Chronicle を動かす AI エンジン（コスト・プライバシー・品質で選択）
- **無料＆ IDE クォータ消費 `0%`：** 無料の Google Gemini API キーを複数登録（高速レーダー `gemini-decision-1` ＋ SSE ライブハートビート ＋ `408/503` 自動クールダウン）。
- **100% プライベート／オフライン：** ローカルの **`Ollama` / `LM Studio`** を指定すれば、プロンプトは 1 バイトも PC の外に出ません。
- **API キー不要（最高精度の推論）：** 手持ちの **サブスク CLI（`agy`、`codex`、`claude`、`gemini`）** を利用可能。モデル一覧はライブで自動検出されるため、古いハードコードに悩まされません。
- **コンボ・タンデム *（最適バランス）*：** 無料の `gemini-decision-1` が `~0.4 秒` で雑談や日常ターンを除外（IDE 枠 `0%`）し、本当に重要な決定があったターンだけ強力な CLI またはクラウド API モデルを呼び出します。

---

## ✂️ 3. スマート `/compact` & コンテキスト X 線 — 記憶喪失なしで長いチャットを圧縮

**標準 `/compact` より優れている理由：** IDE 標準の圧縮は中身が見えないブラックボックスであり、5 分後に必要になる API のエッジケースやファイルパス、却下済みの案が消えていないか祈るしかありません。
- **ライブコンテキスト X 線：** 固定トップバーに常時表示されるコンテキスト使用率（`██%`）で、IDE の自動圧縮が走る前に残量を正確に把握できます。
- **対話型の要点トリアージ：** スマート `/compact` が会話から原子的な要点**と遅延ロードのメディア `L0` 説明**（SHA-256 重複排除済みのスクショ・PDF・音声）を抽出し、**トピックごとに `全文 / 1行 / 除外` を自分で選択**可能。トークン削減率（**`75–89%`** 削減）をリアルタイムに確認できます。
- **ロスレスな引き継ぎ（Handoff）：** 新しいクリーンなチャットへ移りたい場合も、選んだ要点だけをまとめた構造化 Handoff ブリーフを 1 クリックでコピーできます。
- **接続済みのあらゆる AI エンジンで動作：** 無料 Gemini API（IDE 枠 `0%`）、100% オフライン Ollama、OpenAI/Anthropic API、サブスク CLI のどれでも利用可能。

---

## 🔖 4. チャットブックマーク、ゼロパッチ Codex トップバー、`5h/1w` クォータ、12 言語対応

- **チャット別ローカルブックマーク（`🔖`）：** 会話内の重要なプロンプトやエージェントの回答にカーソル横のインラインラベルで即座に印を付け、延々とスクロールせず該当コードや決定事項へジャンプ可能。ブックマークは各チャット内に厳格にローカル保存されます。
- **どこでも 1:1 固定トップバー（`12` 言語）：** 共通 UI エンジン（`src/unified_ui.js`）が **Codex Desktop ゼロパッチトップバー**、**MCP App (SEP-1865)**、**AntiGravity Sidecar**、**ローカル WebUI**（`127.0.0.1:39229`）を一貫して駆動。アクティブなチャットへの厳格な紐付けと、全コントロールの詳細な `?` ツールチップを備え、**12 言語**（`EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO`）を瞬時に切り替えられます。
- **常時表示の `5h / 1w` クォータ HUD（Codex Desktop）：** 設定画面を開かずに、チャット入力欄のすぐ横で Codex の 5 時間枠・週間枠の実使用バーを確認できます。

![CrossMem v1.8 モデルハブ＆ライブ CLI 自動検出 (ja)](../assets/previews/ja/models.webp)
*無料 Gemini API プール、100% オフライン Ollama、サブスク CLI のライブ自動検出、SSE ハートビート、分かりやすい `?` ツールチップを備えたモデルハブ。*

---

## ⚡ すぐ使える 4 つのエンジンプリセット（早見表）

| プリセット | 接続するもの | IDE クォータ消費 | 得られる機能 |
| :--- | :--- | :---: | :--- |
| **1. キー不要オフライン** *（標準）* | なし | `0%` | `<50 ms` FTS5 + 関連グラフ検索、ONNX セマンティックベクトル（任意）、コンテキスト X 線、ブックマーク、メディアメタデータ、12 言語 UI。 |
| **2. 無料クラウド（IDE 枠 `0%`）** | 無料 Google Gemini API キー（複数可） | **`0%`** | 上記すべて ＋ Chronicle プロジェクト記憶、スマート `/compact`、`~0.3 秒` Decision リランク、SSE ライブハートビート＆複数キープール。 |
| **3. 100% プライベート PC** | ローカル `Ollama` / `LM Studio` | `0%` | フル AI メモリ、GPU セマンティックベクトル（`bge-m3`/`qwen3-embedding`）、オフラインリランク＆スマート `/compact` — **外部送信 0 バイト**。 |
| **4. コンボ・タンデム *（推奨）*** | 無料 `Gemini Decision` ＋ サブスク CLI または API | 最小限 | 無料の `0.4 秒` レーダーがノイズ除去とリランクを担当し、重要な設計判断ターンだけ最強の CLI/API モデルを起動。 |

---

## 🏗️ アーキテクチャ、9 つの MCP ツール、CLI リファレンス

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 ログ・プロジェクト\n（読取専用）"] --> IDX["差分パーサー\n（ネイティブID + 機密マスク）"]
  CDX["Codex Desktop SQLite・状態\n（読取専用）"] --> IDX
  CLD["Claude Desktop / Code (ベータ)\n（読取専用）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · グラフ · Chronicle · メディア")]
  DB --> MCP["9つの明示的MCPツール + SEP-1865 UI\n（ホストIDEを厳格分離）"]
  DB --> WEB["1:1 統一UI\nCodexトップバー · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["差分専用 PreInvocation & Stop フック\n（変更なしターンは0トークン）"]
  LLM["オプションAI\nGemini SSE · CLIプール · Ollama · OpenAI · Claude"] -. 任意有効化 .-> DB
```

| MCP ツール | 用途 |
| :--- | :--- |
| `memory_app_open` | 現在の IDE とチャットに厳格に紐付いたネイティブ 1:1 CrossMem MCP App UI（`ui://crossmem/dashboard.html`）を開く |
| `memory_search` | `<50 ms` IDE 横断検索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 厳格な総文字数上限 `maxChars` 付きで正確な会話ターンを読み込む（既定 `12,000` 文字、MCP 出力溢れを防止） |
| `memory_related` | IDE 横断 IDF 関連グラフ（共有ファイル・シンボル・引用）＋ 並行稼働中のアクティブチャット |
| `memory_showcase` | 3 階層 Chronicle ショーケース（`compact \| balanced \| deep`）または `focusItemId` による単一カードのロスレス L3 取得 |
| `memory_save` | バージョン管理された Chronicle カードの作成、追記、状態更新、`supersedesTopicId`、`pin`、`undo` |
| `memory_media` | スクリーンショット・PDF・音声・文書向けの遅延ロードマルチモーダルインデックス（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 厳格な宣言的 JSON バッチ実行（`search → related → read_turns → filter → project_fields`、**`eval` ゼロ**） |
| `memory_status` | IDE 別インデックス統計、検出済みデスクトップアプリ、プロバイダ状態（機密情報ゼロ）、`reindex` |

<details>
<summary>💻 CLI リファレンス & 手動 MCP 設定</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP サーバーを起動
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 でローカル Web UI を開く
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP と SKILL.md の変更内容をプレビュー
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity・Codex・OpenCode を自動設定（バックアップ付き）
node ~/.crossmem/app/bin/crossmem.js index           # 全 IDE のローカル差分インデックスを実行
node ~/.crossmem/app/bin/crossmem.js status          # DB 統計・検出 IDE・プロバイダ概要を表示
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

- **ローカルホスト限定：** WebUI と Core Daemon は `127.0.0.1` に厳格バインドされ、Content-Security-Policy とクロスオリジン CSRF チェックを備えています。
- **テレメトリなし・クラウド DB なし：** すべてのデータは `~/.crossmem/` に留まります（API キーは `0600` 権限の `providers.json` に保存され、一切エコーバックされません）。
- **内蔵シークレットマスク機能：** `AIza...`、`sk-...`、`ghp_...`、URL 内認証情報、秘密鍵、巨大な `base64` ペイロードを自動マスク。
- **動的コード実行プリミティブ不使用：** `eval`、`new Function`、`node:vm`、`shell: true` は一切使用していません。
- **CI 検証済み：** `55+` 件の自動ユニットテスト ＋ Headless Chromium UI E2E ＋ リソースリーク監査を **Linux・Windows・macOS**（Node 22 & 24）で実施。

---

## 🤝 コントリビューター＆コミュニティ

**[@Vldmrkh](https://github.com/Vldmrkh)**（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)、[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）、**[@DiMaSta16](https://github.com/DiMaSta16)**（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）、`@Soodoqie`、`Varim`、`Nilesh Sharma`、`@KvantMiloserdiya`、`ArkadiyShuvaev`、`Rub_paul`、`Kernell`、`Del137`、**Arseniy** の貢献とフィードバックに感謝します。

---

## 💜 サポート・寄付

**CrossMem** が AntiGravity・Codex・Claude での日々の開発時間を節約できているなら、ぜひ ⭐ **GitHub Star** を押すか、開発をご支援ください：

[![Tribute Web で支援](https://img.shields.io/badge/💳_銀行カード_(グローバル)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Telegram で支援](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_＆_カード-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 銀行カード（Web）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（カード＆ Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 暗号資産（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 ライセンス

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
