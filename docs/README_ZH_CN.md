# 🧠 CrossMem — 面向所有 AI 编程应用的统一本地大脑

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-平台与-ide-支持真实状态)
[![Languages](https://img.shields.io/badge/UI%20语言-12-8b5cf6.svg)](#-5-书签零补丁-codex-顶栏5h1w-额度与自检诊断)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20程序文件-只读%20(零补丁)-8b5cf6.svg)](#-隐私与安全)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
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
  <a href="../INSTALL.md">🤖 一句话 Agent 安装指南（无需终端）</a>
</p>

> **为 Google AntiGravity 2.0、OpenAI Codex、Claude Code / Desktop、OpenCode 与 Kiro IDE 提供同一个极速本地记忆库（`~/.crossmem/memory.db`）—— `<50 ms` 跨 IDE 搜索（覆盖对话、记忆卡片与本地 PDF/DOCX/XLSX/Markdown 文档）、结构化项目记忆（「Chronicle」）、交互式智能 `/compact`、本地对话书签与自检诊断，全部整合在一套 12 语言界面中。零云端数据库、零遥测、零厂商锁定。**

---

## 🧭 AntiGravity Features 还是 CrossMem —— 应该安装哪一个？

- **日常主力是 Google AntiGravity 2.0？** 请安装 [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) —— **内部已内置完整的 CrossMem**，同时提供 12 语言 AntiGravity 界面、全部 **127 款 Marketplace 插件与 71 份插件 README**（`11,196` 条词条 + 11 个离线懒加载语言包）、实时「原生 IDE 主题 / CrossMem 默认」切换器、双 `5h/1w` 额度条、对话宽度预设、Wrapped 2026 以及免重启 Hot Backend Handoff。
- **使用 OpenAI Codex Desktop / CLI、Claude Code / Desktop、OpenCode Desktop / CLI、Kiro IDE 或 Cursor** *(或需要在它们与 AntiGravity 之间共享记忆)*？请安装下方的 **CrossMem**。两款工具共用完全相同的 `~/.crossmem/memory.db` 大脑与 1-in-1 统一界面。

### ✨ 最新亮点 *(完整更新日志见 [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 首发支持 `Gemini Decision 2` + 双模型 20K 免费每日限额与按 IDE 独立控制：** 将雷达（`When2Call`）、搜索重排（Top-24）、智能 `/compact`（`choice` + 校准后的 `confidence`）、多模态 **Media Gate** 以及睡眠整合中的矛盾/过期缺陷审计全部升级至 **`gemini-decision-2`**（实测 106 张卡片耗时 `665 ms` 对比 `1,175 ms`，提速 `1.77x`），并支持自动回退至 **`gemini-decision-1`**（每把密钥每日最高 **20,000 次免费请求**）；新增按 IDE 独立的模块开关及支持 12 种语言的按任务 **`关闭（Off）`** 选项（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12)）、再次点击快捷方式从托盘恢复窗口，以及 `vectors.db` 自动修复。
- **macOS `ChatGPT.app` Codex 检测与原生快捷键（[@MrRay57](https://github.com/MrRay57) 提交的 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）：** 自动检测并启动打包在 `ChatGPT.app` 内的最新版 macOS OpenAI Codex，加固 AppleScript 应用名称转义，在 macOS 全 5 款 IDE 中显示原生 `⌘⇧F` 搜索快捷键，并新增与 AntiGravity Features 同步的 12 语言小组件主题偏好（`IDE 主题 / CrossMem 默认`）。
- **本地 ONNX 推理代理、流式 CLI 看门狗与 100% 统一 12 语言界面：** 来自全部 5 款 IDE 的并发语义搜索请求在 Core Daemon（`127.0.0.1:39229`，上限 64 项，排队期间暂停计时器以确保排队查询永不超时）中共用同一条 FIFO 队列；CLI 提供方改用流式活动心跳取代死板的挂钟超时；Claude Code/Desktop 从 Beta 晋升为主力支持；CI 检查器保障全部 12 种 UI 语言的 100% 翻译覆盖。
- **60 秒激活、睡眠整合（「Tidy Memory」）、矛盾守卫与离线 PDF/Office 搜索：** 在任意位置填入免费的 Gemini API 密钥即可自动开启 `every_turn` 记忆与 `gemini-decision-2` 重排；空的「项目记忆」会展示快速上手卡片并支持一键 **「从最近 5 个对话构建（约 20 秒）」**；**Tidy Memory** 可安全归档过期计划、合并重复卡片、审计矛盾与过期缺陷、标记缺失的 `linked_files` 并支持**一键撤销**；**矛盾守卫**可拦截与已置顶规则相冲突的决策（精准率约 `98–99%`）；纯离线 CPU 解析器无需任何 API 密钥即可索引 **PDF、DOCX、XLSX、HTML、CSV 与 Markdown/Obsidian** 文件。
- **实测真实效果（盲测 A/B 基准）：** 在真实多 IDE 项目中，CrossMem 项目记忆将准确事实召回率从 **0%**（无辅助时的幻觉）提升至 **~90%**，Smart `/compact` 相比默认 `/compact` 取得了 **38.5/40 vs 14/40** 的成绩，同时搜索延迟保持在 **`<50 ms`** 以内。

<details>
<summary>📜 早期里程碑</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) 与 BGE-M3 1024d：** 将默认离线 CPU 语义搜索升级为 `EmbeddingGemma 2`（`~180 MB` `q4`，`768d`，`8,192` tokens，后台自动准备就绪）和 `BGE-M3 568M`（`~545 MB` `q8`，`1,024d`），正式淘汰 `e5-small`。
- **完整上下文 Smart `/compact` 与实时 `/smartcompact` 斜杠菜单：** 无截断地交付完整的 AI 精选 `KEEP / BRIEF / SILENTLY OMIT` 提示词，自动将超长 Codex 交接摘要溢出保存到 `.crossmem/compact-handoff.md`，并支持使用 Ollama GPU 对 Chronicle 卡片执行向量搜索（[@Vldmrkh](https://github.com/Vldmrkh) 提交的 [Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **可选自检诊断与双向匿名回复：** 6 大子系统离线自愈 + 严格自愿开启的双重脱敏错误报告，可在 IDE 设置内直接接收带有匿名 `#reportId` 的开发者回复。
- **5 IDE 同等体验、Kiro 解析器与本地知识镜像：** [@Vldmrkh](https://github.com/Vldmrkh) 贡献的 Kiro IDE 增量解析器（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）与 Claude `Stop` 钩子修复（[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、Codex `hooks/list` 四态实时 Trust 验证、Obsidian `.md` 实时监听与可选 Git/Obsidian 镜像（`_kb-index.md`）、无悬浮层纯 MCP + WebUI 模式（`--no-overlay`）以及一键 `claude-mem` / Markdown 导入器。

</details>

---

## ⚡ 快速安装

### 方案一 —— 零终端（任意 AI 对话中发送 1 条消息）
将下面这句话粘贴到 **Codex**、**Claude Code**、**OpenCode**、**Cursor** 或 **AntiGravity** 中：
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方案二 —— 一行终端命令安装
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**环境要求：** Node.js **`>= 22.5.0`**（使用内置 `node:sqlite`，零 C++ 原生编译依赖，仅 2 个运行时依赖：`@modelcontextprotocol/sdk` 与 `zod`）。安装完成后请重启一次 IDE。

---

## 🚦 首次运行机制（开箱即用 vs 60 秒 AI 配置）

为了让功能边界 100% 透明，CrossMem 清晰地划分为**两个层级**：

| 层级 | 是否需要 API 密钥 / AI？ | 立即可用能力 |
| :--- | :---: | :--- |
| **开箱即用（立即生效）** | **否（`0` 密钥）** | `<50 ms` 跨 IDE 搜索（`FTS5 BM25+` + 关系图谱 + 本地 CPU `EmbeddingGemma 2` 向量）、本地 **PDF/DOCX/XLSX/Markdown** 索引、实时 Context X-Ray（`%`）、本地对话书签、Codex `5h/1w` 额度 HUD、12 语言界面、Wrapped 2026 以及离线自检诊断。 |
| **AI 记忆与压缩（60 秒配置）** | **是** *（免费 Gemini API、IDE CLI 或本地 Ollama）* | **自动项目记忆（「Chronicle」）**自动提取并注入项目卡片、**睡眠整合（「Tidy Memory」）**、**主动矛盾守卫**、**交互式智能 `/compact`**，以及约 `0.3 s` **精准搜索重排**（`gemini-decision-2` + `gemini-decision-1` 备用）。 |

### 首次启动步骤
1. **运行一次安装脚本：** 它会自动检测已安装的 IDE（`AntiGravity`、`Codex`、`Claude`、`OpenCode`、`Kiro`），写入只读 MCP 配置与钩子（自动备份原文件），构建初始离线 SQLite 索引，启动本地 Core Daemon（`127.0.0.1:39229`），并在全新安装时打开 **Setup Wizard（设置向导）**。
2. **在设置向导中选择你的工作方式：**
   - **自动记忆 *（推荐）*：** 粘贴一个**免费的 Google Gemini API 密钥**（消耗 `0%` IDE 额度，30 秒内即可解锁自动记忆 + 通过 `gemini-decision-2` 与 `gemini-decision-1` 备用获得每日最高 `20,000 req/day` 的免费重排、`When2Call` 雷达与矛盾守卫），或选择检测到的 **IDE CLI 订阅**（`agy`、`codex`、`claude`、`gemini`），或连接**本地 Ollama / LM Studio**（推荐 `>= 8B`，100% 离线）。
   - **按需加载：** 记忆绝不会自动注入；仅当你通过 MCP 明确要求时，Agent 才会读取卡片。
   - **仅搜索与小组件（`0` 密钥）：** 保留本地 CPU `EmbeddingGemma 2` 搜索与顶栏小组件运行，同时隐藏所有 AI 记忆提示，绝不打扰。

![CrossMem 首次运行设置向导 (zh-CN)](../assets/previews/zh-CN/wizard.webp)
*3 步设置向导第 1 步：选择你的 IDE、界面语言，并在「自动记忆」、「按需加载」或「仅搜索与小组件」之间做出选择。*

3. **一键预热现有项目：** 打开 **Project Memory（项目记忆）** 并点击 **「从最近 5 个对话构建（约 20 秒）」**，让你的 Agent 立即继承过往决策；或者直接开始对话，每次回复后卡片都会在后台自动成型。
4. **从一个清爽的菜单掌控一切：** 打开 **CrossMem 菜单**（IDE 顶栏的 `i` / 滑块图标或访问 `http://127.0.0.1:39229`），即可查看实时自动记忆状态、管理 IDE 连接、调整小组件、检查诊断信息或打开 Wrapped 2026。

![CrossMem 统一菜单 (zh-CN)](../assets/previews/zh-CN/menu.webp)
*全新设计的 CrossMem 菜单：实时连接状态（「自动记忆已激活」）、按钮与小组件、语言、模型与密钥、搜索与数据源、诊断、更新、Wrapped 2026 与设置向导。*

<details>
<summary>⚡ 一键启动快捷方式（Codex Desktop、CLI、Claude、OpenCode 与 WebUI）</summary>

- **Codex Desktop（Windows 零补丁顶栏）：** `install.ps1` 会在桌面与开始菜单创建**独立的** **`Codex (CrossMem)`** 快捷方式 —— 你原有的 Codex 快捷方式与 `WindowsApps` 文件**绝不会被修改**。在 macOS 上可通过 `crossmem launch codex` 启动（同时支持独立版 `Codex.app` 与 `ChatGPT.app`）。
- **Codex CLI / 聊天面板：** 点击 **`$crossmem`** 技能卡片、运行 `/prompts:crossmem`，或直接说 *"open CrossMem"*。
- **Claude Code / Desktop：** 输入 **`/crossmem`** 或 **`/crossmem-chat`**，或选择 `crossmem` MCP 提示词。
- **OpenCode Desktop / CLI：** 原生第二行顶栏小组件 + 悬停书签 + 输入框额度 HUD。
- **共享 Core Daemon 与 WebUI：** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`（也可通过 `crossmem config --overlay off` 彻底关闭 IDE 悬浮层）。

</details>

---

## 🔍 1. 跨 IDE 搜索（`<50 ms`）与本地文档索引

**为什么需要它：** IDE 自带搜索只能看到单个应用，而让 AI Agent 直接 grep 原始记录不仅会烧掉订阅额度，还会用大量噪音淹没上下文。CrossMem 将对话、项目记忆卡片以及本地 **PDF、DOCX、XLSX、HTML、CSV 与 Markdown / Obsidian** 文件夹全部索引进 SQLite（`~/.crossmem/memory.db`），在 **`<50 ms`** 内返回干净且已脱敏密钥的命中结果。内置的 **Narrow-First `SKILL.md`** 教会 Agent 优先按 **当前对话 → 当前项目 → 选定外部 IDE** 的顺序检索。

![CrossMem 跨 5 款 IDE 与本地文档搜索 (zh-CN)](../assets/previews/zh-CN/search.webp)
*`<50 ms` 搜索横跨记忆卡片、多 IDE 对话轮次（`AntiGravity · Codex · Claude · OpenCode · Kiro`）以及本地 `PDF / DOCX / Markdown` 文件，支持作用域、发言人与来源筛选。*

### 4 层可组合搜索架构
- **第 1 层 — SQLite `FTS5 BM25+`（`0` 密钥，瞬时响应）：** 面向全部已索引对话、卡片与文档的词形关键词匹配。
- **第 2 层 — 关系图谱（`~3 ms`，`0` 密钥）：** 将编辑过相同文件、触及过相同符号或相互引用过的对话关联起来。
- **第 3 层 — 共享语义 AI 向量（通过 ONNX Broker 实现全机单份索引）：** 按语义与同义词查找思路（例如 `"email"` 可匹配 `"mail"` / `"邮箱"`），避免重复占用内存：
  - **100% 离线 CPU（默认）：** `EmbeddingGemma 2`（`~180 MB` `q4`，`768d`，`8K` 上下文，自动准备）或 `BGE-M3 568M`（`~545 MB` `q8`，`1,024d`）。
  - **100% 离线 GPU：** `Ollama`（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）。
  - **云端 API：** `Gemini API`（`gemini-embedding-001`，`768d`）。
- **第 4 层 — 精准重排（Top-24 提权）：** 通过**免费的 `gemini-decision-2`（`~0.3 s`，`0` 输出 token，自动回退至 `gemini-decision-1`）**、**离线 `Ollama`** 或高速 **API LLM** 对前 24 条候选结果重新排序 —— 绝不消耗 `5h/1w` CLI 额度。

---

## 🧠 2. 项目记忆「Chronicle」、睡眠整合与对话分支

**为什么需要它：** 新开对话会忘记昨天定下的架构规则，而超长对话又会把关键约束埋进上千行工具输出里。**Chronicle** 在 **3 个省 Token 的记忆平面**之间维护实时、带版本控制的知识卡片：
- **`Focus`** —— 完整的 L3 事实、约束、设计依据与文件路径，清晰发送给 Agent。
- **`Background`** —— 1–2 行的紧凑摘要，用于提供外围背景上下文。
- **`Later` 与 `Archive`** —— 仅保留标题（`~0` tokens）或 `0` tokens，一旦你再次提起旧话题，就会**在你的这一轮提问前自动重新浮现**。

增量钩子（`PreInvocation` + `Stop`）在记忆未变化的轮次注入 **0 额外 token**，并在最终回复后于后台更新卡片。

![CrossMem 项目记忆 Chronicle (zh-CN)](../assets/previews/zh-CN/memory.webp)
*全新设计的项目记忆：实时「自动记忆」状态、「AI 视角所见」预览、`项目 / 当前对话` 切换开关、`Focus / Background / Later / Archive` 平面计数、5 IDE 来源筛选、置顶规则以及「合并分支」。*

### 专为真实多项目与多 IDE 工程打造
- **原生 IDE 项目实体与严格独立隔离：** 读取 `AntiGravity`、`Codex`、`Claude`、`OpenCode` 与 `Kiro` 的真实项目 ID（妥善处理零文件夹、多文件夹及共享文件夹项目）。无归属项目的对话会严格保持隔离（`🔒 独立对话`），直到你手动绑定为止。
- **支持一键撤销的睡眠整合（「Tidy Memory」）：** 可手动或在空闲时段自动安全地预览并清理记忆（归档已完成计划、合并重复卡片、精简冗长摘要、检测磁盘上已缺失的 `linked_files`），完全不触碰订阅制 CLI 额度。
- **主动矛盾守卫：** 使用 `gemini-decision-2`（精准率约 `98–99%`，自动使用 `gemini-decision-1` 备用），当新决策与已置顶规则冲突或重蹈先前失败方案的覆辙时及时发出警告。
- **私有对话分支与 `↗ 合并分支`：** 在私有的 **对话分支** 中放心试验，避免污染共享记忆；准备就绪后，可逐张卡片审核冲突（`替换`、`保留两者`、`保留项目版本`、`跳过`）并保留完整修订历史。
- **可选 Git / Obsidian 镜像：** 自动将卡片镜像为整洁的 Markdown（`cards/*.md` + 含 `[[wikilinks]]` 的 `_kb-index.md`，`crossmem kb mirror --target .crossmem-kb --auto on`），且绝不会覆盖你的手写笔记。

---

## ✂️ 3. 交互式智能 `/compact` 与实时 Context X-Ray

**为什么需要它：** IDE 自带压缩是一个盲盒，经常把你正需要的某个 Bug 细节、文件路径或约束规则静默删掉。
- **实时 Context X-Ray：** 顶栏常驻的上下文仪表（`42%`）会在触发自动压缩前展示占用比例与分类明细（`Base / Chat / Tools / Media`）。
- **交互式论点分拣（`/smartcompact`）与推荐理由（`i`）：** 提取原子化论点**以及惰性媒体 `L0` 描述**（按 SHA-256 去重的截图、PDF、音频），显示 **`i` 推荐理由徽章**来说明*为何*将各项推荐为 `保留 / 简述 / 丢弃`（支持一键点击 **「推荐不准确」** 反馈），并实时预览 Token 节省效果（减少 **`75–89%`**）。
- **一键迁移或压缩：** 带着精选的交接简报直接开启新会话，或干净利落地发送精简 `/compact` 指令（超长的 Codex 交接内容会安全溢出写入 `<workspace>/.crossmem/compact-handoff.md`，并自动加入 `.git/info/exclude`）。

![CrossMem 交互式智能压缩 (zh-CN)](../assets/previews/zh-CN/compact.webp)
*交互式智能 `/compact`：实时 `84.2k → 14.2k (≈−83%)` 压缩收益表、当前路由模型、彩色 `决策 / 规则 / 活跃 / 噪音` 标签、逐主题 `保留 / 简述 / 丢弃` 按钮与一键迁移。*

---

## 🤖 4. 模型中心与 4 套开箱即用引擎预设

打开 **Models & keys（模型与密钥）**，即可按单个 IDE 或一次性为全部 5 款 IDE 灵活组合引擎、按 IDE 配置独立开关后台模块，或将任意单个任务设为 **`关闭（Off）`**（支持 12 种语言）。所有 API 密钥严格保存在本地（`~/.crossmem/providers.json`，`0600` 权限）。

![CrossMem 模型与密钥中心 (zh-CN)](../assets/previews/zh-CN/models.webp)
*模型与密钥中心：「所有 IDE 共用设置 / 仅限 Codex」切换开关、免费 Gemini API 自动级联、本地 Ollama GPU 服务，以及常驻复用的订阅制 CLI 连接池（`agy`、`codex`、`claude`、`gemini`）。*

| 预设 | 需要连接 | IDE 额度消耗 | 获得能力 |
| :--- | :--- | :---: | :--- |
| **1. 零密钥离线** *（默认）* | 无需任何配置 | `0%` | `<50 ms` FTS5 + 图谱 + CPU `EmbeddingGemma 2` 搜索、本地 PDF/DOCX/XLSX/Markdown 索引、Context X-Ray、书签、12 语言界面。 |
| **2. 免费云端（`0%` IDE 额度）** | 免费 Google Gemini API 密钥 | **`0%`** | 包含以上全部 + Chronicle 项目记忆、Tidy Memory、矛盾守卫、智能 `/compact`、约 `0.3 s` `gemini-decision-2` 重排（含 `gemini-decision-1` 备用，最高 `20,000 req/day`）、SSE 实时心跳与多密钥轮换。 |
| **3. 100% 私有本地 PC** | 本地 `Ollama` / `LM Studio`（`>= 8B`） | `0%` | 完整 AI 记忆、GPU 语义向量（`bge-m3` / `qwen3-embedding`）、离线重排与智能 `/compact` —— **0 字节离开本机**。 |
| **4. 组合搭档 *（推荐）*** | 免费 `Gemini Decision` + 订阅制 CLI（`agy`/`codex`/`claude`）或 API（`NVIDIA NIM` / OpenAI / Anthropic） | 极少 | 免费 `0.4 s` 雷达负责筛选与重排；仅在真正重要的架构轮次才通过常驻复用的 CLI 代理池（最多 8 个并发会话）调用你的最强模型。 |

---

## 🔖 5. 书签、零补丁 Codex 顶栏、`5h/1w` 额度与自检诊断

- **本地单对话书签（`🔖`）：** 在对话中直接标记任意关键提示词或回复，一键直达跳转（严格限定在当前对话内，支持即时撤销）。
- **零补丁 Codex 顶栏与 `5h/1w` 额度 HUD：** 无需修补任何 Codex 程序文件，即可在输入框旁获得完全一致的吸顶工具栏（`[🔍][📝][🔖][██%][i]`）以及实时 5 小时 / 每周 Codex 用量条。
- **内置自检诊断、鉴权校验与可选错误报告：** 实时检查全部 6 大子系统（守护进程、SQLite 数据库、IDE 钩子、真实的 CLI 登录 / Ollama / API 密钥鉴权状态、支持一键 `vectors.db` 自动修复的向量库、脱敏日志），在本地离线运行**一键自动修复**，也可自愿提交双重脱敏报告（零密钥、零路径、零对话原文）并在设置中直接查看匿名 `#reportId` 回复。
- **12 种原生 UI 语言（`100%` CI 守护）：** 在 `EN`、`RU`、`UK`、`DE`、`ES`、`FR`、`PT-BR`、`TR`、`ZH-CN`、`ZH-TW`、`JA`、`KO` 之间即时切换。

---

## 🖥️ 平台与 IDE 支持（真实状态）

| 目标平台 / IDE | 状态 | 详情 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **已验证** | 每日实机测试：Core Daemon、MCP、WebUI，以及 `Codex (CrossMem)` 零补丁顶栏与 `5h/1w` 额度 HUD。 |
| **macOS** | ✅ **已验证且通过 CI** | 在 `macos-15`（Node 24）上通过 CI。通过 `crossmem launch codex` 同时支持独立版 `Codex.app` 与 `ChatGPT.app`（[@MrRay57](https://github.com/MrRay57) 的 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）。 |
| **Linux** | ✅ **通过 CI 测试** | 在 `ubuntu-latest`（Node 22 & 24）上通过全套自动化测试。MCP、CLI、Hooks 与 WebUI 原生可用 *（Codex 桌面端仅提供 Win/macOS 版）*。 |
| **Google AntiGravity 2.0** | ✅ **主力支持** | 原生项目 ID、侧边栏 UI、钩子、搜索与 Remote-SSH `plugin://` MCP App 支持（已内置于 AntiGravity Features）。 |
| **OpenAI Codex Desktop & CLI** | ✅ **主力支持** | 原生项目 ID、`$crossmem` 技能、零补丁顶栏 + `5h/1w` 额度 HUD、`.turn-action-controls` 书签，以及实时四态 `hooks/list` Trust 验证。 |
| **Claude Code / Claude Desktop** | ✅ **主力支持** | JSONL 会话解析器、MCP 服务（`memory_*`）、`/crossmem` + `/crossmem-chat` 命令，以及实测验证的 `UserPromptSubmit` / `Stop` 钩子（[@Vldmrkh](https://github.com/Vldmrkh) 的 [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）。 |
| **OpenCode Desktop & CLI** | ✅ **主力支持** | 原生 `opencode.db` SQLite 解析器、`opencode.json` MCP、插件钩子、可逆的实时顶栏小组件 + 书签 + 额度 HUD，以及跨 75+ 提供方的**零厂商锁定**。 |
| **Kiro IDE / CLI** | 🧪 **Beta 测试** | `~/.kiro/sessions/` 增量解析器、`workflow-step` 子代理关联、密钥脱敏以及 MCP 与钩子配置（[@Vldmrkh](https://github.com/Vldmrkh) 的 [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)）。 |

---

## 🏗️ 架构、9 个 MCP 工具与 CLI 参考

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
<summary>🛠️ 9 个 MCP 工具、CLI 参考与手动 MCP 配置</summary>

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 打开严格绑定当前 IDE 与对话的原生 1-in-1 CrossMem MCP App UI（`ui://crossmem/dashboard.html`） |
| `memory_search` | `<50 ms` 跨 IDE 搜索（支持 `sources`、`excludeSources`、`scope: project\|linked\|all`、`sessionUid`、`since`、`minScore`） |
| `memory_read_turns` | 按严格的 `maxChars` 总预算（默认 `12,000` 字符）读取精确对话轮次 |
| `memory_related` | 跨 IDE IDF 关系图谱（共享文件/符号/引用）+ 并行活跃对话 |
| `memory_showcase` | 3 平面 Chronicle 展示（`compact \| balanced \| deep`）或单卡片无损 L3 `focusItemId` |
| `memory_save` | 创建、丰富、更新状态、`supersedesTopicId`、置顶（`pin`）或撤销（`undo`）带版本的 Chronicle 卡片 |
| `memory_media` | 面向截图、PDF、音频与文档的惰性多模态索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 严格声明式 JSON 批处理管道（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引统计、已检测到的桌面应用、提供方状态（零密钥泄露）以及 `reindex` |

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

## 🔒 隐私与安全

- **仅限本机回环：** WebUI 与 Core Daemon 严格绑定在 `127.0.0.1`，并配备 Content-Security-Policy 与跨站 CSRF 校验。
- **无遥测、无云端数据库：** 一切数据均保留在 `~/.crossmem/` 内（API 密钥存放在 `0600` 权限的 `providers.json` 中，绝不回显）。
- **内置密钥脱敏器：** 自动遮蔽 `AIza...`、`sk-...`、`ghp_...`、URL 凭据、私钥以及超长 `base64` 载荷。
- **零动态代码执行原语：** 不使用 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **完整 CI 验证：** `610+` 项自动化单元测试 + 6 套无头 Chromium Playwright 端到端测试 + **Linux、Windows 与 macOS**（Node 22 & 24）资源泄漏审计。

---

## 🤝 贡献者与社区

CrossMem 的成长离不开众多每天在真实工作中使用它、提交 PR 并分享精准诊断的工程师：

- **[@Vldmrkh](https://github.com/Vldmrkh)** —— CrossMem 首位外部代码贡献者：修复了 Claude Code 的 `Stop` 钩子（`session_id`，[PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)）、构建了增量 **Kiro IDE** 解析器（[PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)），并推动了语义卡片搜索与 Ollama GPU Radar（[Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)）。
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** —— `ChatGPT.app` 内的 macOS Codex Desktop 检测（[PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)）、原生 AntiGravity 主题配色与 macOS `⌘⇧F` 快捷键（[Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)），以及 Wrapped 2026 的最初灵感。
- **[@DiMaSta16](https://github.com/DiMaSta16)** —— 定位了 AntiGravity 2.40+ Remote-SSH `remoteWindowSecurity.js` 回环过滤根因（[Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)）。
- **社区创意与一线诊断：** `@KvantMiloserdiya`（OpenCode 与零厂商锁定）、`ArkadiyShuvaev`（`.md` / Obsidian 文件夹与 `_kb-index.md` 镜像）、`Rub_paul`（无悬浮层纯 MCP + Web UI 模式）、`Kernell`（`claude-mem` 导入器）、`Del137`（OpenCode + Basalt 实测、`crossmem mcp` 与 `--no-patch`）、`@Soodoqie`（[Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)）与 `Varim`（按任务指定本地 `OpenAI / Ollama` 模型及离线雷达路由），以及 `Nilesh Sharma`（`maxChars` 对话轮次读取预算）。

随时欢迎提交 Pull Request 和新的 IDE 解析器！

---

## 💜 支持与赞助

如果 **CrossMem** 每天都在为你跨 AntiGravity、Codex、Claude、OpenCode 和 Kiro 节省大量时间，欢迎点亮一颗 ⭐ **GitHub Star** 或支持项目开发：

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 银行卡（Web）：** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram（银行卡 & Telegram Stars）：** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 加密货币（Ethereum `ETH` / `ERC-20` `USDT`, `USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 开源协议

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
