# 🧠 CrossMem — すべての AI コーディングアプリをつなぐ単一ローカル頭脳

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-対応プラットフォームと-ide正直なステータス)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-ブックマークゼロパッチ-codex-トップバー5h1w-クォータ自己診断)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-プライバシーとセキュリティ)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 1プロンプト AI 導入インストーラー（ターミナル不要）</a>
</p>

> **Google AntiGravity 2.0、OpenAI Codex、Claude Code / Desktop、OpenCode、Kiro IDE に 1 つの高速ローカルメモリ（`~/.crossmem/memory.db`）を提供します — `<50 ms` の IDE 横断検索（チャット、メモリカード、ローカル PDF/DOCX/XLSX/Markdown ドキュメント）、構造化プロジェクト記憶「Chronicle」、対話型スマート `/compact`、ローカルチャットブックマーク、自己診断を 12 言語対応の単一 UI に統合。クラウド DB ゼロ、テレメトリゼロ、ベンダーロックインゼロ。**

---

## 🧭 AntiGravity Features vs CrossMem — どちらをインストールすべき？

- **メイン環境が Google AntiGravity 2.0 の方：** [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) をインストールしてください — **CrossMem がすでに同梱**されており、AntiGravity の 12 言語 UI、全 **127 個のマーケットプレイスプラグイン＆ 71 個のプラグイン README**（`11,196` キー ＋ 11 個の遅延オフラインパック）、ライブ切替可能なネイティブ IDE テーマ / CrossMem デフォルトテーマ、デュアル `5h/1w` クォータバー、チャット幅プリセット、Wrapped 2026、再起動不要のホットバックエンド引き継ぎ（Hot Backend Handoff）もまとめて利用できます。
- **OpenAI Codex Desktop / CLI、Claude Code / Desktop、OpenCode Desktop / CLI、Kiro IDE、または Cursor をお使いの方** *（またはこれらと AntiGravity 間でメモリを共有したい方）*：下の **CrossMem** をインストールしてください。両ツールはまったく同じ `~/.crossmem/memory.db` 頭脳と 1:1 の同一インターフェースを共有します。

### ✨ 最新のハイライト *（全変更履歴は [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases) を参照）*
- **Day-1 `Gemini Decision 2` ＋ デュアル 20K 無料枠 ＆ IDE ごとの個別制御：** `When2Call` レーダー、検索リランク（上位 24 件）、スマート `/compact`（`choice` ＋ 較正済み `confidence`）、マルチモーダル **Media Gate**、睡眠中の矛盾・陳腐化した不具合監査を **`gemini-decision-2`**（実カード 106 件で `665 ms` vs `1,175 ms`、`1.77x` 高速化）へアップグレードし、**`gemini-decision-1`** への自動フォールバック（**キー 1 本あたり最大 20,000 req/日 無料**）に対応。さらに IDE ごとのモジュール ON/OFF トグル＋タスク別 12 言語 **`Off`** オプション（[@Vldmrkh](https://github.com/Vldmrkh) 氏による [Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12)）、ショートカット再クリックでのトレイからのウィンドウ復元、`vectors.db` 自動修復を追加しました。
- **macOS `ChatGPT.app` 版 Codex 検出とネイティブショートカット（[@MrRay57](https://github.com/MrRay57) 氏による [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）：** `ChatGPT.app` 内に同梱された新しい macOS 版 OpenAI Codex ビルドの検出と起動に対応し、AppleScript のアプリ名エスケープを堅牢化。全 5 IDE で macOS ネイティブの `⌘⇧F` 検索ショートカットを表示し、AntiGravity Features と同期する 12 言語対応のウィジェットテーマ設定（`IDE テーマ / CrossMem デフォルト`）を追加しました。
- **ローカル ONNX 推論ブローカー、ストリーミング CLI ウォッチドッグ、100% 統一された 12 言語 UI：** 全 5 IDE からの並列セマンティック検索リクエストが Core Daemon（`127.0.0.1:39229`、上限 64 件、待機中クエリがタイムアウトしないようキュータイマーを一時停止）内の単一 FIFO キューを共有。CLI プロバイダーは固定の実時間タイムアウトではなくストリーミング活動ハートビート方式へ刷新し、Claude Code/Desktop はベータから主要（Primary）サポートへ昇格。さらに CI リンターが全 12 UI 言語の 100% カバレッジを保護します。
- **60 秒アクティベーション、睡眠統合（「Tidy Memory」）、矛盾ガード、オフライン PDF/Office 検索：** どこかに無料の Gemini API キーを追加するだけで `every_turn` メモリと `gemini-decision-2` リランキングが自動有効化。空のプロジェクト記憶にはクイックスタートカードと 1 クリックの **「直近 5 件のチャットから構築（約 20 秒）」** を表示します。**Tidy Memory** は古い計画のアーカイブ、重複統合、矛盾・陳腐化した不具合の監査、`linked_files` 欠損の検出を**1 クリックで元に戻せる**安全な状態で実行。**矛盾ガード（Contradiction Guard）** はピン留めルール違反を高精度（`~98–99%`）で検知し、オフライン CPU 解析は API キーなしで **PDF、DOCX、XLSX、HTML、CSV、Markdown/Obsidian** をインデックス化します。
- **実環境での計測インパクト（ブラインド A/B ベンチマーク）：** 実際のマルチ IDE プロジェクトにおいて、CrossMem Project Memory は正確な事実想起率を **0%**（支援なしのハルシネーション）から **約 90%** へ引き上げ、スマート `/compact` はデフォルト `/compact` に対し **38.5/40 vs 14/40** のスコアを記録しつつ、検索レイテンシを **`<50 ms`** 未満に維持しました。

<details>
<summary>📜 これまでの主なマイルストーン</summary>

- **EmbeddingGemma 2（Gemma 4 · 8K）＆ BGE-M3 1024d：** デフォルトのオフライン CPU セマンティック検索を `EmbeddingGemma 2`（`~180 MB` `q4`、`768d`、`8,192` トークン、バックグラウンドで自動準備）および `BGE-M3 568M`（`~545 MB` `q8`、`1,024d`）へアップグレードし、`e5-small` を廃止しました。
- **フルコンテキスト スマート `/compact` ＆ ライブ `/smartcompact` スラッシュメニュー：** AI が厳選した `KEEP / BRIEF / SILENTLY OMIT` プロンプトを省略なしで配信し、大きすぎる Codex ハンドオフは `.crossmem/compact-handoff.md` へ自動スピル。Chronicle カードに対する Ollama GPU ベクトル検索にも対応（[@Vldmrkh](https://github.com/Vldmrkh) 氏による [Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **オプトイン自己診断 ＆ 双方向匿名返信：** オフライン 6 サブシステム自己修復に加え、厳格なオプトイン方式の二重マスク済みバグ報告と IDE 設定画面内での匿名 `#reportId` 開発者返信に対応。
- **5 IDE パリティ、Kiro パーサー ＆ ローカル知識ミラー：** [@Vldmrkh](https://github.com/Vldmrkh) 氏による Kiro IDE 増分パーサー（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）と Claude `Stop` フック修正（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、Codex `hooks/list` の 4 状態ライブ Trust 検証、Obsidian `.md` ライブ監視＋任意の Git/Obsidian ミラー（`_kb-index.md`）、オーバーレイなし MCP + WebUI モード（`--no-overlay`）、`claude-mem` / Markdown の 1 ショットインポーターを追加。

</details>

---

## ⚡ クイックインストール

### 方法 1 — ターミナル不要（任意の AI チャットに 1 メッセージ貼るだけ）
以下を **Codex**、**Claude Code**、**OpenCode**、**Cursor**、または **AntiGravity** に貼り付けて送信します：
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
**動作要件：** Node.js **`>= 22.5.0`**（標準組込みの `node:sqlite` を使用、C++ ネイティブアドオン不要、ランタイム依存関係は `@modelcontextprotocol/sdk` と `zod` の 2 つのみ）。インストール後、IDE を一度再起動してください。

---

## 🚦 初回起動の流れ（導入直後に動く機能 vs 60 秒 AI セットアップ）

期待値を 100% 明確にするため、CrossMem は **2 つのレイヤー**にすっきり分かれています：

| レイヤー | API キー / AI は必要？ | 動作する機能 |
| :--- | :---: | :--- |
| **導入直後からすぐ使える（即時）** | **不要（`0` キー）** | `<50 ms` クロス IDE 検索（`FTS5 BM25+` ＋ リレーショングラフ ＋ ローカル CPU `EmbeddingGemma 2` ベクトル）、ローカル **PDF/DOCX/XLSX/Markdown** インデックス、リアルタイム Context X-Ray（`%`）、ローカルチャットブックマーク、Codex `5h/1w` クォータ HUD、12 言語 UI、Wrapped 2026、オフライン自己診断。 |
| **AI メモリ ＆ 圧縮（60 秒セットアップ）** | **必要** *（無料 Gemini API、IDE CLI、またはローカル Ollama）* | **自動プロジェクトメモリ（「Chronicle」）**によるプロジェクトカードの抽出・注入、**睡眠統合（「Tidy Memory」）**、**先回り矛盾ガード**、**対話型スマート `/compact`**、`~0.3 s` **高精度検索リランク**（`gemini-decision-2` ＋ `gemini-decision-1` 予備）。 |

### 初回起動ステップ・バイ・ステップ
1. **インストーラーを 1 回実行：** インストール済みの IDE（`AntiGravity`、`Codex`、`Claude`、`OpenCode`、`Kiro`）を自動検出し、読み取り専用 MCP 設定＋フックを書き込み（バックアップ作成付き）、初回のオフライン SQLite インデックスを構築してローカル Core Daemon（`127.0.0.1:39229`）を起動します。新規インストール時は自動で **セットアップウィザード** が開きます。
2. **セットアップウィザードでワークフローを選択：**
   - **自動メモリ *（推奨）*：** **無料の Google Gemini API キー**を貼り付ける（IDE クォータ消費 `0%`、30 秒で自動メモリ＋`gemini-decision-2` ＋ `gemini-decision-1` 予備により最大 `20,000 req/日` 無料のリランキング、`When2Call` レーダー＆矛盾ガードが解放）、または検出された **IDE CLI サブスクリプション**（`agy`、`codex`、`claude`、`gemini`）を選択、あるいは **ローカル Ollama / LM Studio**（`>= 8B` 推奨、100% オフライン）を接続します。
   - **オンデマンド：** メモリは自動注入されず、MCP 経由で明示的に指示したときだけエージェントがカードを読み込みます。
   - **検索＆ウィジェットのみ（`0` キー）：** ローカル CPU の `EmbeddingGemma 2` 検索とトップバーウィジェットを有効のまま維持し、AI メモリ設定の通知を非表示にします。

![CrossMem 初回セットアップウィザード (ja)](../assets/previews/ja/wizard.webp)
*3 ステップ構成のセットアップウィザード Step 1：使用する IDE、言語、および「自動メモリ / オンデマンド / 検索＆ウィジェットのみ」から動作モードを選択します。*

3. **既存プロジェクトを 1 クリックでウォームアップ：** **プロジェクトメモリ**を開き **「直近 5 件のチャットから構築（約 20 秒）」** をクリックすれば、エージェントが即座に過去の決定事項を引き継ぎます。あるいはそのままチャットを始めるだけで、各応答後にカードが自動生成されていきます。
4. **1 つの整然としたメニューからすべてを操作：** **CrossMem メニュー**（IDE トップバーの `i` / スライダーアイコン、または `http://127.0.0.1:39229`）を開いて、自動メモリの稼働状況確認、IDE 接続管理、ウィジェット調整、診断チェック、Wrapped 2026 の起動を行えます。

![CrossMem 統合メニュー (ja)](../assets/previews/ja/menu.webp)
*刷新された CrossMem メニュー：接続ステータス（「自動メモリ稼働中」）、ボタン＆ウィジェット、言語、モデル＆キー、検索＆ソース、診断、アップデート、Wrapped 2026、セットアップウィザード。*

<details>
<summary>⚡ 1 クリック起動ショートカット（Codex Desktop、CLI、Claude、OpenCode & WebUI）</summary>

- **Codex Desktop（Windows ゼロパッチ・トップバー）：** `install.ps1` がデスクトップとスタートメニューに**別個の** **`Codex (CrossMem)`** ショートカットを作成します — 元の Codex ショートカットや `WindowsApps` ファイルは**一切改変しません**。macOS では `crossmem launch codex` から起動します（独立版 `Codex.app` と `ChatGPT.app` の両方をサポート）。
- **Codex CLI / チャットパネル：** **`$crossmem`** スキルカードをクリックするか、`/prompts:crossmem` を実行、または *"open CrossMem"* と入力します。
- **Claude Code / Desktop：** **`/crossmem`** または **`/crossmem-chat`** と入力するか、`crossmem` MCP プロンプトを選択します。
- **OpenCode Desktop / CLI：** ネイティブ 2 段目トップバーウィジェット＋ホバーブックマーク＋入力欄上限 HUD。
- **共有 Core Daemon & WebUI：** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`（IDE オーバーレイを完全に無効化したい場合は `crossmem config --overlay off`）。

</details>

---

## 🔍 1. クロス IDE 検索（`<50 ms`）＆ ローカルドキュメント索引

**なぜ必要か：** IDE 標準の検索は 1 つのアプリ内しか見られず、AI エージェントに生のログを grep させるとサブスクリプション枠を浪費し、コンテキストがノイズで溢れます。CrossMem はチャット履歴、プロジェクトメモリカード、ローカルの **PDF、DOCX、XLSX、HTML、CSV、Markdown / Obsidian** フォルダを SQLite（`~/.crossmem/memory.db`）に索引化し、機密情報をマスクしたクリーンな検索結果を **`<50 ms`** で返します。同梱の **Narrow-First `SKILL.md`** により、エージェントは **現在のチャット → 現在のプロジェクト → 指定した外部 IDE** の順で効率的に検索します。

![5 つの IDE とローカルドキュメントを横断する CrossMem 検索 (ja)](../assets/previews/ja/search.webp)
*メモリカード、5 IDE のチャットターン（`AntiGravity · Codex · Claude · OpenCode · Kiro`）、ローカル `PDF / DOCX / Markdown` ファイルをスコープ・話者・ソースフィルタ付きで `<50 ms` 横断検索。*

### 4 層構成の検索エンジン
- **第 1 層 — SQLite `FTS5 BM25+`（キー不要・瞬時）：** 索引化された全会話・カード・ドキュメントに対する形態素キーワードマッチング。
- **第 2 層 — リレーショングラフ（`~3 ms`・キー不要）：** 同じファイルを編集したチャット、同じシンボルを扱ったチャット、相互に参照したチャットを関連付けます。
- **第 3 層 — 共有セマンティック AI ベクトル（ONNX ブローカーによる単一 PC インデックス）：** 意味や類義語で検索（例：`"email"` で `"mail"` / `"メール"` にヒット）し、RAM の重複消費を防止：
  - **100% オフライン CPU（デフォルト）：** `EmbeddingGemma 2`（`~180 MB` `q4`、`768d`、`8K` コンテキスト、自動準備）または `BGE-M3 568M`（`~545 MB` `q8`、`1,024d`）。
  - **100% オフライン GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）。
  - **クラウド API：** `Gemini API`（`gemini-embedding-001`、`768d`）。
- **第 4 層 — 高精度リランク（Top-24 ブースト）：** 上位 24 件の候補を **無料の `gemini-decision-2`（`~0.3 s`、出力トークン `0`、`gemini-decision-1` へ自動フォールバック）**、**オフライン `Ollama`**、または高速な **API LLM** で再順位付けします — `5h/1w` CLI クォータは絶対に消費しません。

---

## 🧠 2. プロジェクトメモリ「Chronicle」、睡眠統合 ＆ チャットブランチ

**なぜ必要か：** 新しいチャットでは昨日の設計ルールが忘れられ、長大なスレッドでは何千行ものツール出力の下に重要な制約が埋もれてしまいます。**Chronicle** はトークン効率に優れた **3 つのプレーン** で生きたバージョン管理付き知識カードを保持します：
- **`Focus`** — 完全な L3 の事実、制約、根拠、ファイルパスをエージェントへ明瞭に送信。
- **`Background`** — 周辺コンテキスト向けのコンパクトな 1〜2 行サマリー。
- **`Later` & `Archive`** — タイトルのみ（`~0` トークン）または `0` トークンで待機し、**過去の話題に再び触れた瞬間のターン直前に自動で呼び戻されます**。

差分フック（`PreInvocation` + `Stop`）により、変更のないターンでは **追加トークン 0** で動作し、最終応答の後にバックグラウンドでカードを更新します。

![CrossMem プロジェクトメモリ Chronicle (ja)](../assets/previews/ja/memory.webp)
*刷新されたプロジェクトメモリ：ライブ「自動メモリ」ステータス、「AI から見える内容」プレビュー、`プロジェクト / このチャット` 切替、`Focus / Background / Later / Archive` プレーン件数、5 IDE ソースフィルタ、ピン留めルール、「ブランチをマージ」。*

### 本格的なマルチプロジェクト ＆ マルチ IDE 開発向け設計
- **ネイティブ IDE プロジェクト実体と厳密な単独チャット分離：** `AntiGravity`、`Codex`、`Claude`、`OpenCode`、`Kiro` 全体で実際のプロジェクト ID を読み取ります（0 フォルダ、複数フォルダ、共有フォルダのプロジェクトに対応）。プロジェクトに属さないチャットは明示的に紐づけるまで厳格に分離（`🔒 単独チャット`）されます。
- **睡眠統合（「Tidy Memory」）＋ 1 クリック Undo：** 完了した計画のアーカイブ、重複カードの統合、冗長な要約の圧縮、ディスク上の `linked_files` 欠損検出を、サブスクリプション CLI クォータを一切使わず手動またはアイドル時に安全にプレビュー＆実行できます。
- **先回り矛盾ガード（Proactive Contradiction Guard）：** `gemini-decision-2`（精度 `~98–99%`、自動 `gemini-decision-1` 予備付き）を用い、新しい方針がピン留め済みルールと矛盾したり、過去に失敗したアプローチを繰り返そうとした際に警告します。
- **プライベートチャットブランチ ＆ `↗ ブランチをマージ`：** 共有メモリを汚さずに専用の**チャットブランチ**で実験できます。準備ができたらカード単位で競合を確認し（`置換`、`両方保持`、`プロジェクトを保持`、`スキップ`）、完全なリビジョン履歴付きで統合できます。
- **任意の Git / Obsidian ミラー：** 手書きノートを一切上書きすることなく、カードをクリーンな Markdown（`cards/*.md` ＋ `[[wikilinks]]` 付き `_kb-index.md`、`crossmem kb mirror --target .crossmem-kb --auto on`）へ自動ミラーできます。

---

## ✂️ 3. 対話型スマート `/compact` ＆ リアルタイム Context X-Ray

**なぜ必要か：** IDE 標準の圧縮は中身の見えないブラックボックスであり、まだ必要なバグの詳細やファイルパス、ルールまで消してしまうことがよくあります。
- **リアルタイム Context X-Ray：** トップバーに常時表示されるコンテキストメーター（`42%`）が、自動圧縮が発動する前に使用率と内訳（`Base / Chat / Tools / Media`）を可視化します。
- **対話型テーゼ仕分け（`/smartcompact`）＆ 推奨根拠（`i`）：** 原子的なテーゼと**遅延メディア `L0` 説明**（SHA-256 で重複排除されたスクリーンショット、PDF、音声）を抽出し、各項目がなぜ `保持 / 要約 / 除外` に推奨されたかを説明する **`i` 根拠バッジ**（1 クリックの **「不適切な推奨」** フィードバック付き）を表示しながら、リアルタイムのトークン削減プレビュー（**`75–89%`** 削減）を確認できます。
- **1 クリック転送または圧縮：** 厳選したハンドオフ要旨で新しいセッションを開始するか、簡潔な `/compact` コマンドをクリーンに送信します（大きすぎる Codex ハンドオフは `<workspace>/.crossmem/compact-handoff.md` へ安全にスピルし、`.git/info/exclude` に自動登録されます）。

![CrossMem 対話型スマート Compact (ja)](../assets/previews/ja/compact.webp)
*対話型スマート `/compact`：リアルタイム削減メーター `84.2k → 14.2k (≈−83%)`、使用中ルーティングモデル、色分けされた `Decision / Rule / Active / Noise` タグ、トピック別の `保持 / 要約 / 除外` ボタン、1 クリック転送。*

---

## 🤖 4. モデルハブ ＆ 4 つの即戦力エンジンプリセット

**モデル＆キー**を開くと、IDE ごとまたは全 5 IDE 一括でのエンジン組み合わせ、IDE プロファイル別のバックグラウンドモジュール ON/OFF 切替、個別タスクの **`Off`** 設定（12 言語対応）を行えます。すべての API キーは厳重にローカル保存されます（`~/.crossmem/providers.json`、パーミッション `0600`）。

![CrossMem モデル＆キーハブ (ja)](../assets/previews/ja/models.webp)
*モデル＆キーハブ：「全 IDE 共通設定 / Codex のみ」トグル、無料 Gemini API 自動カスケード、ローカル Ollama GPU サーバー、ウォーム多重化サブスクリプション CLI プール（`agy`、`codex`、`claude`、`gemini`）。*

| プリセット | 接続するもの | IDE クォータ消費 | 得られる機能 |
| :--- | :--- | :---: | :--- |
| **1. ゼロキー・オフライン** *（デフォルト）* | なし | `0%` | `<50 ms` FTS5 + グラフ + CPU `EmbeddingGemma 2` 検索、ローカル PDF/DOCX/XLSX/Markdown 索引、Context X-Ray、ブックマーク、12 言語 UI。 |
| **2. 無料クラウド（IDE クォータ `0%`）** | 無料の Google Gemini API キー | **`0%`** | 上記すべて ＋ Chronicle プロジェクトメモリ、Tidy Memory、矛盾ガード、スマート `/compact`、`~0.3 s` `gemini-decision-2` リランク（`gemini-decision-1` 予備併用で最大 `20,000 req/日`）、SSE ライブハートビート＆複数キーローテーション。 |
| **3. 100% プライベート ローカル PC** | ローカル `Ollama` / `LM Studio`（`>= 8B`） | `0%` | フル AI メモリ、GPU セマンティックベクトル（`bge-m3` / `qwen3-embedding`）、オフラインリランク＆スマート `/compact` — **外部へ送信されるデータは 0 バイト**。 |
| **4. コンボ・タンデム *（推奨）*** | 無料 `Gemini Decision` + サブスク CLI（`agy`/`codex`/`claude`）または API（`NVIDIA NIM` / OpenAI / Anthropic） | 最小限 | 無料の `0.4 s` レーダーがフィルタリングとリランクを担当し、重要な設計ターンでのみウォーム多重化 CLI ブローカー（最大 8 同時セッション）経由で最強モデルが動作。 |

---

## 🔖 5. ブックマーク、ゼロパッチ Codex トップバー、`5h/1w` クォータ、自己診断

- **ローカルチャット別ブックマーク（`🔖`）：** 会話内の重要なプロンプトや回答に目印を付け、1 クリックで直行ジャンプ（チャット単位で厳密管理、即時 Undo 対応）。
- **ゼロパッチ Codex トップバー ＆ `5h/1w` クォータ HUD：** Codex のバイナリに一切パッチを当てず、チャット入力欄のすぐ隣に統一された固定トップバー（`[🔍][📝][🔖][██%][i]`）とリアルタイム 5 時間 / 週間 Codex 使用量バーを表示します。
- **組み込み自己診断、認証チェック ＆ オプトイン バグ報告：** 6 つのサブシステム（デーモン、SQLite DB、IDE フック、実際の CLI ログイン / Ollama / API キー認証ステータス、1 クリックの `vectors.db` 自動修復付きベクトル、サニタイズ済みログ）をリアルタイム点検し、ローカルオフラインで **1 クリック自動修復** を実行。任意で二重マスク済みレポート（キー・パス・会話本文ゼロ）を送信し、設定画面内で匿名の `#reportId` 返信を受け取れます。
- **12 言語ネイティブ UI（`100%` CI 保護）：** `EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO` を瞬時に切替。

---

## 🖥️ 対応プラットフォームと IDE（正直なステータス）

| 対象 | ステータス | 詳細 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **実機検証済み** | 毎日実環境でテスト済み：Core Daemon、MCP、WebUI、さらに `Codex (CrossMem)` ゼロパッチトップバー＆ `5h/1w` クォータ HUD。 |
| **macOS** | ✅ **実機検証 ＆ CI テスト済み** | `macos-15`（Node 24）で CI 通過。`crossmem launch codex` 経由で独立版 `Codex.app` と `ChatGPT.app` の両方をサポート（[@MrRay57](https://github.com/MrRay57) 氏による [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）。 |
| **Linux** | ✅ **CI テスト済み** | `ubuntu-latest`（Node 22 & 24）で全自動テストスイート通過。MCP・CLI・フック・WebUI がネイティブ動作*（Codex デスクトップアプリ自体は Win/macOS 専用）*。 |
| **Google AntiGravity 2.0** | ✅ **Primary** | ネイティブプロジェクト ID、Sidecar UI、フック、検索、Remote-SSH `plugin://` MCP App をサポート（AntiGravity Features に同梱）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **Primary** | ネイティブプロジェクト ID、`$crossmem` スキル、ゼロパッチトップバー＋ `5h/1w` クォータ HUD、`.turn-action-controls` ブックマーク、ライブ 4 状態 `hooks/list` Trust 検証。 |
| **Claude Code / Claude Desktop** | ✅ **Primary** | JSONL セッションパーサー、MCP サーバー（`memory_*`）、`/crossmem` ＋ `/crossmem-chat` コマンド、実機検証済み `UserPromptSubmit` / `Stop` フック（[@Vldmrkh](https://github.com/Vldmrkh) 氏による [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）。 |
| **OpenCode Desktop & CLI** | ✅ **Primary** | ネイティブ `opencode.db` SQLite パーサー、`opencode.json` MCP、プラグインフック、可逆ライブトップバーウィジェット＋ブックマーク＋制限 HUD、75 以上のプロバイダーで**ベンダーロックインゼロ**。 |
| **Kiro IDE / CLI** | 🧪 **Beta** | `~/.kiro/sessions/` 増分パーサー、`workflow-step` サブエージェントリンク、シークレットマスク、MCP＆フック設定に対応（[@Vldmrkh](https://github.com/Vldmrkh) 氏による [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）。 |

---

## 🏗️ アーキテクチャ、9 つの MCP ツール ＆ CLI リファレンス

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(読み取り専用)"] --> IDX["増分パーサー\n(ネイティブ ID + シークレットマスク)"]
  CDX["Codex Desktop / CLI\n(読み取り専用)"] --> IDX
  CLD["Claude Code / Desktop\n(読み取り専用)"] --> IDX
  OC["OpenCode / Kiro / ローカル文書\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · グラフ · Chronicle · メディア")]
  DB --> MCP["9 つの明示的 MCP ツール + SEP-1865 UI\n(厳格な IDE ホスト分離)"]
  DB --> WEB["統合 1-in-1 UI & ONNX ブローカー\nCodex トップバー · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["差分専用 PreInvocation & Stop フック\n(変更なしターンは 0 トークン)"]
  LLM["任意 AI\nGemini SSE · ウォーム CLI プール · Ollama · NVIDIA NIM · OpenAI · Claude"] -. オプトイン .-> DB
```

<details>
<summary>🛠️ 9 つの MCP ツール、CLI リファレンス ＆ 手動 MCP 設定</summary>

| MCP ツール | 用途 |
| :--- | :--- |
| `memory_app_open` | 現在の IDE とチャットに厳密に紐づいたネイティブ 1-in-1 CrossMem MCP App UI（`ui://crossmem/dashboard.html`）を開く |
| `memory_search` | `<50 ms` クロス IDE 検索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 総文字数上限 `maxChars`（デフォルト `12,000` 文字）付きで正確な会話ターンを読み取る |
| `memory_related` | クロス IDE IDF リレーショングラフ（共有ファイル/シンボル/引用）＋並列アクティブチャット |
| `memory_showcase` | 3 プレーン Chronicle ショーケース（`compact \| balanced \| deep`）または単一カード無損失 L3 `focusItemId` |
| `memory_save` | バージョン管理された Chronicle カードの作成、拡充、状態更新、`supersedesTopicId`、`pin`、`undo` |
| `memory_media` | スクリーンショット、PDF、音声、ドキュメント向けの遅延マルチモーダル索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 厳密に宣言的な JSON バッチ処理（`search → related → read_turns → filter → project_fields`、**`eval` ゼロ**） |
| `memory_status` | IDE ごとの索引統計、検出されたデスクトップアプリ、プロバイダー状態（シークレット非出力）、`reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP サーバーを起動
node ~/.crossmem/app/bin/crossmem.js ui              # ローカル Web UI を http://127.0.0.1:39229 で開く
node ~/.crossmem/app/bin/crossmem.js wizard          # 60 秒セットアップウィザードを再表示
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP & SKILL.md の変更内容を事前確認
node ~/.crossmem/app/bin/crossmem.js setup           # インストール済み IDE を自動設定（バックアップ付き）
node ~/.crossmem/app/bin/crossmem.js index           # 全 IDE とドキュメントを増分ローカル索引化
node ~/.crossmem/app/bin/crossmem.js status          # DB 統計、検出 IDE、プロバイダー概要を表示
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

## 🔒 プライバシーとセキュリティ

- **Localhost 限定：** WebUI と Core Daemon は `127.0.0.1` にのみバインドされ、Content-Security-Policy およびクロスオリジン CSRF チェックを備えています。
- **テレメトリなし・クラウド DB なし：** すべて `~/.crossmem/` 内に留まります（API キーは `0600` の `providers.json` に保存され、外部へ返却されることはありません）。
- **組み込みシークレットマスク：** `AIza...`、`sk-...`、`ghp_...`、URL 認証情報、秘密鍵、巨大な `base64` ペイロードを自動マスクします。
- **コード実行プリミティブ不使用：** `eval`、`new Function`、`node:vm`、`shell: true` は一切使用しません。
- **CI 検証済み：** **Linux、Windows、macOS**（Node 22 & 24）上で `610+` の自動ユニットテスト ＋ 6 つのヘッドレス Chromium Playwright E2E スイート ＋ リソースリーク監査を実施済み。

---

## 🤝 コントリビューター ＆ コミュニティ

CrossMem は、日々の開発でテストし、PR を送り、鋭い診断情報を共有してくれるエンジニアたちの力で成長しています：

- **[@Vldmrkh](https://github.com/Vldmrkh)** — CrossMem 初の外部コードコントリビューター：Claude Code の `Stop` フック修正（`session_id`、[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、増分 **Kiro IDE** パーサー実装（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）、セマンティックカード検索＋ Ollama GPU レーダーを推進（[Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — `ChatGPT.app` 内の macOS 版 Codex Desktop 検出（[PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）、ネイティブ AntiGravity テーマパレット＆ macOS `⌘⇧F` ショートカット（[Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)）、Wrapped 2026 の着想。
- **[@DiMaSta16](https://github.com/DiMaSta16)** — AntiGravity 2.40+ Remote-SSH の `remoteWindowSecurity.js` ループバックフィルタリングの根本原因を特定（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）。
- **コミュニティのアイデア ＆ フィールド診断：** `@KvantMiloserdiya`（OpenCode ＆ ベンダーロックインなし）、`ArkadiyShuvaev`（`.md` / Obsidian フォルダ＆ `_kb-index.md` ミラー）、`Rub_paul`（オーバーレイなし MCP + Web UI モード）、`Kernell`（`claude-mem` インポーター）、`Del137`（OpenCode + Basalt 実環境テスト、`crossmem mcp` & `--no-patch`）、`@Soodoqie`（[Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)）＆ `Varim`（タスク別ローカル `OpenAI / Ollama` ピン留め＆オフラインレーダールーティング）、`Nilesh Sharma`（`maxChars` ターン読み取り予算）。

プルリクエストや新しい IDE パーサーのコントリビュートはいつでも大歓迎です！

---

## 💜 支援する（Support & Donate）

**CrossMem** が AntiGravity、Codex、Claude、OpenCode、Kiro での日々の開発時間を節約できているなら、ぜひ ⭐ **GitHub Star** を付けるか、開発をご支援ください：

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 銀行カード（Web）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（カード ＆ Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 暗号資産（Ethereum `ETH` / `ERC-20` `USDT`, `USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 ライセンス

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
