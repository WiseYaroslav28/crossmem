# 🧠 CrossMem v1.8 — 面向所有 AI 编程工具的统一本地大脑

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-平台与-ide-支持真实状态)
[![Languages](https://img.shields.io/badge/UI%20语言-12-8b5cf6.svg)](#-4-对话书签零补丁-codex-顶栏5h1w-额度条与-12-种语言)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20程序文件-只读%20(零补丁)-8b5cf6.svg)](#-隐私与安全)
[![Donate Tribute](https://img.shields.io/badge/💜_赞助支持-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

<p align="center">
  <strong>🌐 README 语言 (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <strong>简体中文</strong> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 一句话代理安装指南（无需终端）</a>
</p>

> **为 AntiGravity 2.0、OpenAI Codex 和 Claude Code 提供统一的极速本地记忆（`~/.crossmem/memory.db`）——`<50 ms` 跨 IDE 搜索、结构化项目记忆（「Chronicle」）、交互式智能 `/compact` 与本地对话书签，尽在一个 12 语言统一界面中。零云端同步、零遥测、零二进制文件补丁。**

---

## 🧭 AntiGravity Features 还是 CrossMem —— 应该安装哪一个？

- **日常主力是 Google AntiGravity 2.0？** 直接安装 [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) —— **已内置完整的 CrossMem v1.8**，外加 AntiGravity 12 语言界面翻译、双 `5h/1w` 额度条、对话宽度预设、Wrapped 2026 以及免重启热切换后端。
- **使用 OpenAI Codex Desktop / CLI、Claude Code / Desktop 或 Cursor** *（或需要在它们与 AntiGravity 之间共享记忆）*？请按下方步骤安装 **CrossMem v1.8**。两款工具读写完全相同的本地数据库（`~/.crossmem/memory.db`），并共享 1:1 一致的界面。

## 🖥️ 平台与 IDE 支持（真实状态）

| 目标平台 / IDE | 状态 | 说明 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **实测验证** | 每日实战运行：Core Daemon、MCP、WebUI，以及 `Codex (CrossMem)` 零补丁吸顶栏与 `5h/1w` 额度 HUD。 |
| **macOS** | 🧪 **CI 测试通过** | 自动化测试套件在 `macos-latest`（Node 22/24）全部通过。Codex Desktop 顶栏通过 `crossmem launch codex` CLI 启动*（欢迎真实 Mac 用户点击实测反馈！）*。 |
| **Linux** | 🧪 **CI 测试通过** | 自动化测试套件在 `ubuntu-latest`（Node 22/24）全部通过。MCP、CLI 与 WebUI 原生可用*（OpenAI Codex Desktop 客户端仅支持 Windows/macOS）*。 |
| **Google AntiGravity 2.0** | ✅ **实测验证** | 原生项目 ID、Sidecar UI、Hooks 与搜索均已实测通过（亦内置于 AntiGravity Features）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **实测验证** | 原生项目 ID、`$crossmem` 技能、零补丁吸顶栏与 `5h/1w` 额度 HUD 均已实测通过。 |
| **Claude Desktop / Claude Code** | 🧪 **Beta —— 欢迎社区测试！** | JSONL 会话解析器、MCP 服务器（`memory_*`）与 `/crossmem` 技能已完成实现并通过单元测试，**但尚未在付费 Claude 订阅环境完成实机验证**。如果你正在使用 Claude Code / Desktop，欢迎[提交 Issue](https://github.com/WiseYaroslav28/crossmem/issues) 反馈任何体验与问题！ |

---

## ⚡ 快速安装

### 方式 1 —— 无需终端（任意 AI 对话发送 1 条消息）
将以下内容粘贴到 **Codex**、**Claude Code**、**Cursor** 或 **AntiGravity**：
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方式 2 —— 终端一键安装
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 与 Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**环境要求：** Node.js **`>= 22.5.0`**（使用内置 `node:sqlite`，零 C++ 原生编译插件，仅 2 个运行时依赖：`@modelcontextprotocol/sdk` 与 `zod`）。安装完成后重启一次 IDE 即可。

<details>
<summary>⚡ 一键启动入口（Codex Desktop、CLI、Claude 与 WebUI）</summary>

- **Codex Desktop（Windows 零补丁顶栏）：** `install.ps1` 会在桌面与开始菜单创建一个**独立**的 **`Codex (CrossMem)`** 快捷方式——原有的 Codex 快捷方式与 `WindowsApps` 文件**绝不会被修改**。通过它启动即可在官方 Codex 中获得 1:1 顶栏（`[🔍][📝][🔖][██%][i]`）以及底部 `5h/1w` 额度 HUD（保持 `100%` 对话宽度）。*（手动命令：`crossmem shortcut codex`、`crossmem launch codex`，Codex++ 用户可执行 `crossmem setup --codexpp`。）*
- **Codex CLI / 对话面板：** 点击 **`$crossmem`** 技能卡片、输入 `/prompts:crossmem`，或直接说*“打开 CrossMem”*。
- **Claude Code / Desktop *(Beta)*：** 输入 **`/crossmem`** 或选择 `crossmem` MCP 提示词。
- **共享 Core Daemon 与 WebUI：** `node ~/.crossmem/app/bin/crossmem.js daemon start`（或 `ui`）→ `http://127.0.0.1:39229`。

</details>

---

## 🔍 1. 灵活的跨 IDE 搜索（`<50 ms`）—— 无需消耗额度即可找回历史决策

**为何远胜内置搜索：** IDE 自带搜索只能看到单个应用，而让 AI 代理手动 grep 原始对话日志不仅消耗订阅额度，还会把大量噪音塞满上下文窗口。CrossMem 将本地日志一次性索引进 SQLite，并在 **`<50 ms`** 内返回干净、自动脱敏的匹配结果。更妙的是，内置的 **Narrow-First `SKILL.md`** 会引导代理按 **当前聊天 → 当前项目 → 已选外部 IDE** 的顺序由窄到宽检索，让结果始终精准聚焦。

![CrossMem v1.8 搜索 (zh-CN)](../assets/previews/zh-CN/search.webp)
*`<50 ms` 瞬时搜索：支持 `全部对话 / 当前项目 / 当前聊天` 范围切换、`AGY · Codex · Claude` 多选、角色筛选（`你 / AI`）与子代理开关。*

### 自由增强并组合多层搜索能力
- **开箱即用（`0` 密钥、`100%` 离线）：** **SQLite `FTS5 BM25+`**（词形词干匹配）+ **关系图谱（`~3 ms`）**，自动关联修改过相同文件、涉及相同代码符号或互相引用的历史对话。
- **加入语义与同义词召回（语义向量）：** 开启全机所有 IDE **共享的单一向量索引**（跨进程锁机制，杜绝重复加载模型或内存飙升）：
  - **100% 离线 CPU：** `ONNX`（`EmbeddingGemma 2` `180 MB` 轻量高速，或 `BGE-M3 1024d` `545 MB` 更高精度）
  - **100% 离线 GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）
  - **云端 API：** `Gemini API`（`gemini-embedding-001`，768 维）
- **加入 Top-12 精准重排（Precision Rerank）：** 使用 **免费 `Gemini Decision`（`~0.3 s`、`0` 输出 token）**、**100% 离线 `Ollama`** 或高速 **`API LLM`** 对头部结果重排序。重排**绝不**消耗你的 `5h/1w` CLI 订阅额度。
- **按 IDE 精细控制隐私与边界：** 为每个应用独立开关各搜索层（`profiles.agy | codex | claude`），或一键点击 **`应用到所有 IDE`**。想要严格隔离？只需在搜索设置中取消勾选其他 IDE，让每个应用完全停留在自己的沙箱内。

![CrossMem v1.8 搜索设置 (zh-CN)](../assets/previews/zh-CN/search-settings.webp)
*按 IDE 独立配置的搜索开关（`BM25+`、`关系图`、`AI 向量`、`重排`）、可插拔的 `ONNX / Ollama / Gemini` 本机共享向量索引以及严格项目隔离控制。*

---

## 🧠 2. 项目记忆「Chronicle」—— 跨对话、跨 IDE 告别重复解释上下文

**为何胜过每次从零开启对话：** 新对话会遗忘昨天的约束，而超长对话会把关键规则埋没在成千上万行工具日志里。**Chronicle** 将项目的活跃目标、已采纳决策、缺陷与被否决方案清晰收纳在 **3 个紧凑层级**中：
- **`焦点`** —— 完整的 L3 核心事实、约束与文件路径，清晰呈现给代理。
- **`背景`** —— 1–2 行简要摘要，补充周边上下文。
- **`稍后` 与 `归档`** —— 仅保留标题（`~0` token）或 `0` token，当你再次提及旧话题时，**会在发送提示词前自动召回**。

增量 Hook（`PreInvocation` + `Stop`）在内容无变化时注入 **0 额外 token**，并在最终回复完成后于后台静默更新卡片（自动化提炼器绝不会擅自置顶临时任务）。

![CrossMem v1.8 统一项目记忆界面 (zh-CN)](../assets/previews/zh-CN/unified.webp)
*Codex Desktop 内 1:1 吸顶工具栏项目记忆 —— 原生项目、焦点/背景/稍后层级、隔离的对话分支以及通俗易懂的 `?` 悬停提示。*

### 专为真实多项目与多 IDE 工作流打造
- **原生 IDE 项目实体（按 Project ID 识别）：** 直接读取 AntiGravity（`agy:<uuid>`）与 Codex（`codex:<uuid>`）的真实项目。原生支持 **0 文件夹项目**、**多文件夹项目**，以及**共享同一目录的多个独立项目**，绝不错误合并无关工作。
- **独立对话严格隔离（`🔒 独立对话`）：** 无所属项目的对话彼此严格隔离——零串扰、零泄露。随时可一键将任意独立对话绑定到现有项目或 0 文件夹项目（`manual_project_lock = 1`）。
- **对话分支与 `↗ 合并分支 (N)`：** 将项目中的任意对话切换为私有的**对话分支**，放心验证高风险想法而不污染共享项目记忆。得出结论后点击 **`↗ 合并分支`**，逐卡查看冲突并自由选择处理方式（`替换项目卡片`、`两者保留`、`保留项目卡片`、`跳过`），附带完整修订历史与 `supersedes` 关联。
- **跨 IDE 共享或严格单 IDE 隔离：** 自动关联 `AntiGravity ↔ Codex ↔ Claude` 中的同一代码仓库（支持手动关联/取消关联），也可随时关闭跨 IDE 关联，让项目仅限单个 IDE 使用。

### 驱动 Chronicle 的 4 种引擎方案（自由权衡成本、隐私与质量）
- **免费且 `0%` IDE 额度：** 接入免费的 Google Gemini API 密钥池（`gemini-decision-1` 极速雷达 + SSE 实时心跳流 + `408/503` 自动模型冷却）。
- **100% 隐私 / 离线内网：** 指向本地 **`Ollama` / `LM Studio`** —— 零字节提示词离开你的电脑。
- **免 API 密钥（最强推理质量）：** 直接调用现有 **订阅 CLI（`agy`、`codex`、`claude`、`gemini`）**，支持实时动态模型自动发现（告别过时的硬编码模型列表）。
- **组合串联 *（最佳平衡）*：** 让免费的 `gemini-decision-1` 在 `~0.4 s` 内过滤常规闲聊（`0%` IDE 额度），仅在产生真正架构决策时唤醒强力 CLI 或云端 API 模型。

---

## ✂️ 3. 智能 `/compact` 与上下文 X 光 —— 告别盲目失忆式长对话压缩

**为何远胜默认 `/compact`：** IDE 内置压缩是个盲盒——按下按钮后只能祈祷模型没有把五分钟后要用到的 API 边界条件、文件路径或已否决方案一并删掉。
- **实时上下文 X 光：** 吸顶顶栏常驻上下文进度条（`██%`），在触发 IDE 自动压缩前提前掌握精确占用率。
- **交互式要点分诊：** 智能 `/compact` 会自动提炼原子级要点**及懒加载媒体 `L0` 描述**（截图、PDF、音频均按 SHA-256 去重），由**你逐条决定 `保留完整 / 1 行摘要 / 移除`**，并实时预览 token 节省比例（立减 **`75–89%`**）。
- **无损交接（Handoff）选项：** 更喜欢开启一个干净的新对话？一键复制包含你精选要点的结构化 Handoff 交接简报。
- **适配任意已连 AI 引擎：** 免费 Gemini API（`0%` IDE 额度）、100% 离线 Ollama、OpenAI/Anthropic API 或订阅 CLI 均可驱动。

---

## 🔖 4. 对话书签、零补丁 Codex 顶栏、`5h/1w` 额度条与 12 种语言

- **本地单对话书签（`🔖`）：** 直接在对话流中标记任意关键提问或代理回答，光标旁即时弹出内联标签框——一键跳回核心代码或结论，无需无休止滚动。书签严格归属各自对话。
- **全端 1:1 吸顶顶栏（`12` 种语言）：** 单一共享 UI 引擎（`src/unified_ui.js`）同时驱动 **Codex Desktop 零补丁顶栏**、**MCP App (SEP-1865)**、**AntiGravity Sidecar** 与 **本地 WebUI**（`127.0.0.1:39229`），严格绑定当前活动对话，且每个控件都配备详尽 `?` 提示——一键切换 **12 种语言**（`EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO`）。
- **常驻 `5h / 1w` 额度 HUD（Codex Desktop）：** 直接在输入框旁实时查看 Codex 5 小时与每周真实用量条，再也不用翻找设置页面。

![CrossMem v1.8 模型中心与实时 CLI 发现 (zh-CN)](../assets/previews/zh-CN/models.webp)
*模型中心：免费 Gemini API 密钥池、100% 离线 Ollama、订阅 CLI 实时模型自动发现、SSE 心跳流与通俗 `?` 悬停提示。*

---

## ⚡ 4 套开箱即用的引擎组合（速选指南）

| 组合预设 | 需要接入 | IDE 额度消耗 | 获得能力 |
| :--- | :--- | :---: | :--- |
| **1. 零密钥全离线** *（默认）* | 无需任何配置 | `0%` | `<50 ms` FTS5 + 关系图搜索、ONNX 语义向量（按需开启）、上下文 X 光、书签、媒体元数据、12 语言界面。 |
| **2. 免费云端（`0%` IDE 额度）** | 免费 Google Gemini API 密钥（支持多密钥） | **`0%`** | 以上全部 + Chronicle 项目记忆、智能 `/compact`、`~0.3 s` Decision 重排、SSE 实时心跳与多密钥池。 |
| **3. 100% 私有本地 PC** | 本地 `Ollama` / `LM Studio` | `0%` | 完整 AI 记忆、GPU 语义向量（`bge-m3`/`qwen3-embedding`）、离线重排与智能 `/compact` —— **0 字节离开本机**。 |
| **4. 组合串联 *（推荐）*** | 免费 `Gemini Decision` + 订阅 CLI 或 API | 极低 | 免费 `0.4 s` 雷达负责过滤噪音与搜索重排；仅在关键架构决策轮次触发最强 CLI/API 模型。 |

---

## 🏗️ 架构、9 个 MCP 工具与 CLI 参考

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 日志与项目\n（只读）"] --> IDX["增量解析器\n（原生 ID + 密钥脱敏）"]
  CDX["Codex Desktop SQLite 与状态\n（只读）"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n（只读）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 关系图 · Chronicle · 媒体")]
  DB --> MCP["9 个显式 MCP 工具 + SEP-1865 UI\n（严格宿主 IDE 隔离）"]
  DB --> WEB["1:1 统一界面\nCodex 顶栏 · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["增量 PreInvocation 与 Stop Hooks\n（无变化轮次 0 token）"]
  LLM["可选 AI 引擎\nGemini SSE · CLI 池 · Ollama · OpenAI · Claude"] -. 按需启用 .-> DB
```

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 打开原生 1:1 CrossMem MCP App 界面（`ui://crossmem/dashboard.html`），严格绑定到当前 IDE 与对话 |
| `memory_search` | `<50 ms` 跨 IDE 搜索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 按严格总字数预算 `maxChars` 读取精确对话轮次（默认 `12,000` 字符，防止 MCP 输出溢出） |
| `memory_related` | 跨 IDE IDF 关系图谱（共同文件/代码符号/引用）+ 并行活跃对话 |
| `memory_showcase` | 3 层 Chronicle 展示窗（`compact \| balanced \| deep`）或通过 `focusItemId` 读取单张卡片无损 L3 详情 |
| `memory_save` | 创建、补充、更新状态、`supersedesTopicId`、`pin` 或 `undo` 带版本历史的 Chronicle 卡片 |
| `memory_media` | 懒加载多模态索引（`search`、`get_l1`、`register`），支持截图、PDF、音频与文档 |
| `memory_pipeline` | 严格声明式 JSON 批处理管道（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引统计、已检测桌面应用、模型提供方状态（零密钥泄露）及 `reindex` |

<details>
<summary>💻 CLI 参考与手动 MCP 配置</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 启动 stdio MCP 服务器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 打开本地 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 预览 MCP 与 SKILL.md 变更
node ~/.crossmem/app/bin/crossmem.js setup           # 自动配置 AntiGravity、Codex 与 OpenCode（含备份）
node ~/.crossmem/app/bin/crossmem.js index           # 对所有 IDE 执行本地增量索引
node ~/.crossmem/app/bin/crossmem.js status          # 查看数据库统计、已检测 IDE 与提供方概览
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

## 🔒 隐私与安全

- **仅限本地回环（Localhost-only）：** WebUI 与 Core Daemon 严格绑定至 `127.0.0.1`，并启用 Content-Security-Policy 与跨源 CSRF 校验。
- **无遥测、无云端数据库：** 所有数据均保留在 `~/.crossmem/`（API 密钥存放在权限为 `0600` 的 `providers.json` 中，永不回显输出）。
- **内置密钥脱敏器：** 自动遮蔽 `AIza...`、`sk-...`、`ghp_...`、URL 凭据、私钥及超大 `base64` 载荷。
- **零动态代码执行原语：** 不使用 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **CI 持续验证：** `55+` 项自动化单元测试 + Headless Chromium UI E2E + 资源泄漏审计，全面覆盖 **Linux、Windows 与 macOS**（Node 22 & 24）。

---

## 🤝 贡献者与社区

特别感谢 **[@Vldmrkh](https://github.com/Vldmrkh)**（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)、[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）、**[@DiMaSta16](https://github.com/DiMaSta16)**（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）、`@Soodoqie`、`Varim`、`Nilesh Sharma`、`@KvantMiloserdiya`、`ArkadiyShuvaev`、`Rub_paul`、`Kernell`、`Del137` 与 **Arseniy** 的代码贡献和实战反馈。

---

## 💜 支持与赞助

如果 **CrossMem** 每天都在 AntiGravity、Codex 和 Claude 中为你节省宝贵时间，欢迎给仓库点一颗 ⭐ **GitHub Star** 或赞助支持项目开发：

[![通过 Tribute Web 赞助](https://img.shields.io/badge/💳_银行卡_(全球)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![通过 Telegram 赞助](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_与银行卡-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 银行卡（Web）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（银行卡与 Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 加密货币（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 开源许可证

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
