# 🧠 CrossMem v1.12 — Единый локальный мозг для всех ваших ИИ-сред разработки

[![Version](https://img.shields.io/badge/version-v1.12.2-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-98%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-поддержка-платформ-и-ide-честный-статус)
[![Languages](https://img.shields.io/badge/языки%20UI-12-8b5cf6.svg)](#-4-закладки-нативная-шапка-codex-шкалы-5h1w-и-12-языков)
[![Zero Binary Patching](https://img.shields.io/badge/Файлы%20IDE-Только%20чтение%20(без%20патчинга)-8b5cf6.svg)](#-приватность-и-безопасность)
[![Donate Tribute](https://img.shields.io/badge/💜_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

<p align="center">
  <strong>🌐 Языки README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <strong>Русский</strong> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Установка в 1 сообщение (без терминала)</a>
</p>

> **Одна быстрая локальная память (`~/.crossmem/memory.db`) для AntiGravity 2.0, OpenAI Codex, OpenCode, Claude Code и Kiro IDE: поиск по всем IDE за `<50 мс`, живая Память проекта («Летописец»), интерактивное Умное сжатие `/compact` и локальные Закладки в едином интерфейсе на 12 языках. Без облаков, без телеметрии и без вендор-лока на модели.**

---

## 🧭 AntiGravity Features или CrossMem — что ставить именно вам?

- **Основная среда — Google AntiGravity 2.0?** Ставьте [**AntiGravity Features v5.7**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem уже встроен внутри**, плюс там же перевод AntiGravity на 12 языков, шкалы квот `5h/1w`, ширина чата, Wrapped 2026 и бесшовные обновления без рестарта.
- **Работаете в OpenAI Codex Desktop / CLI, OpenCode Desktop / CLI, Claude Code / Desktop, Kiro IDE или Cursor** *(или хотите общую память между ними и AntiGravity)*? Ставьте **CrossMem v1.12** ниже. Оба инструмента работают с одной локальной базой `~/.crossmem/memory.db` и дают один и тот же интерфейс 1-в-1.

### ✨ Новое в v1.12.1 – v1.12.2 (самодиагностика, фикс 0% в Codex и паритет 5 сред)
- **Живой контекст Codex и понятный Trust в 1 клик (`v1.12.2`):** исправлено залипание `0%` и «Умного сжатия» в новых чатах Codex с временным клиентским ID `local:client-new-thread:` (чтение реального `conversationId` с видимых сообщений из нужного `<main>` + подстраховка доиндексацией на бэкенде), переведена проверка `hooks/list` на строгое JSON-RPC рукопожатие, прямой нативный `codex.exe` и 0-мс fast-path, добавлены янтарный индикатор в шапке и баннер-подсказка Trust на 12 языках, а при первом подключении AI-провайдера автопамять `every_turn` включается сразу.
- **Встроенная самодиагностика, автопочинка в 1 клик и анонимные баг-репорты:** откройте **Диагностику** в шапке любой IDE или WebUI, чтобы проверить 6 подсистем (демоны, база SQLite, хуки IDE, модели, векторы, последние очищенные ошибки), запустить автопочинку в 1 клик или отправить дважды очищенный отчёт (без API-ключей, переписок и локальных путей) прямо в GitHub Issues даже без аккаунта на GitHub.
- **Единый реестр 5 сред (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`):** все 5 сред приведены к единому контракту паритета (`ide_registry.js`), синхронизированной настройке MCP и хуков (**Kiro IDE** обновлён до полной связки MCP + хуки + поиск) и общему хранилищу настроек в `~/.crossmem/memory.db`.
- **Живая 4-статусная проверка доверия хуков Codex Desktop:** в Мастере настройки (шаг «Автоматическая память») и в Диагностике теперь проверяется реальный статус `hooks/list` в `codex app-server` (`не установлены` / `ждут доверия` / `доверие выдано` / `активны`), а запись хуков строго идемпотентна со стабильным путём, чтобы обновления не сбрасывали разовое подтверждение Trust.
- **Корректная модель в Умном сжатии, закладки Codex и 100% перевод 12 языков:** в окне Умного сжатия отображается реально выбранная модель роутинга, кнопка закладок в Codex аккуратно встраивается в штатную панель `.turn-action-controls` без наезда на текст, а все 12 локалей интерфейса допереведены без пропусков.

### ✨ Новое в v1.11 и v1.12 (онбординг и первые PR сообщества)
- **Инкрементальный парсер Kiro IDE (`source: kiro`, [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) от [@Vldmrkh](https://github.com/Vldmrkh)):** read-only индексация `~/.kiro/sessions/`, связка подзадач `workflow-step` с родительскими сессиями, маркеры медиа, маскировка секретов и фильтрация по `kiro` в MCP и UI.
- **Исправление хука `Stop` в Claude Code ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) от [@Vldmrkh](https://github.com/Vldmrkh)):** корректное чтение нативного `session_id` с префиксом `claude:`, чтобы фоновая запись карточек Летописца срабатывала сразу после ответа Claude.
- **Бесплатный Мастер настройки за 1 минуту и гайд по чату (`v1.11`):** автозапуск мастера при свежей установке (`/?view=wizard`, `/crossmem-setup`, `crossmem wizard`), пошаговые настройки отдельного чата (`/?view=chat-settings`, `/crossmem-chat`), живой `fs.watch` для папок `.md` / Obsidian и плашка подключения новых IDE в 1 клик.

### ✨ Ключевое из v1.10 (по идеям сообщества)
- **Локальные папки знаний (`.md` / Obsidian / тикеты):** подключите Obsidian Vault, `docs/` или папку тикетов (`crossmem kb add --dir ...` или Настройки → Модули). Заметки инкрементально индексируются с YAML frontmatter, тегами и маскировкой секретов в быстрый поиск `<50 мс` **и автоматически всплывают в Pre-Turn Radar**.
- **Опциональное Git / Obsidian зеркало Хроники (`_kb-index.md`):** выгружайте или автозеркалируйте карточки в чистый Markdown для Git (`cards/*.md` + `_kb-index.md` с `[[вики-ссылками]]`, `crossmem kb mirror --target .crossmem-kb --auto on`). Ваши собственные `.md`-файлы никогда не затираются.
- **Явный режим «Только MCP + Web UI» (без оверлея IDE):** отключайте виджет в IDE одной галкой в Настройки → Чат или командами `crossmem config --overlay off` / `crossmem setup --no-patch --no-overlay`.
- **Разовый импорт и алиас `crossmem mcp`:** перенос накопленной памяти за 1 команду через `crossmem import --from claude-mem` (строго read-only импорт SQLite с маскировкой секретов) или `crossmem import --from markdown-dir --path <dir> --as-cards`, плюс `crossmem mcp` работает как алиас stdio MCP.

## 🖥️ Поддержка платформ и IDE (честный статус)

| Платформа / IDE | Статус | Подробности |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Проверено вживую** | Ежедневно тестируется в бою: Core Daemon, MCP, WebUI, плюс ярлык `Codex (CrossMem)` с Zero-Patch шапкой и шкалой квот `5h/1w`. |
| **macOS** | 🧪 **Проверено в CI** | Все автотесты проходят на `macos-latest` (Node 22/24). Шапка Codex Desktop запускается командой `crossmem launch codex` *(будем рады отзывам с живого Mac!)*. |
| **Linux** | 🧪 **Проверено в CI** | Автотесты проходят на `ubuntu-latest` (Node 22/24). MCP, CLI и WebUI работают нативно *(приложение Codex Desktop существует только под Win/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Проверено вживую** | Нативные ID проектов, Sidecar UI, хуки и поиск проверены в работе (входит в AntiGravity Features). |
| **OpenAI Codex Desktop и CLI** | ✅ **Проверено вживую** | Нативные ID проектов, скилл `$crossmem`, Zero-Patch шапка 1-в-1, шкалы `5h/1w`, закладки в `.turn-action-controls` и живая 4-статусная проверка доверия `hooks/list`. |
| **OpenCode Desktop и CLI** | 🧪 **Бета (проверено вживую)** | Нативный парсер `opencode.db`, MCP в `opencode.json`, плагин-хук, единый живой виджет (панель во второй строке + закладки на сообщениях + шкала лимитов в композере) и **полное отсутствие вендор-лока** (работает с любыми из 75+ провайдеров, кастомными OpenAI-совместимыми API и локальной Ollama). |
| **Claude Desktop / Claude Code** | ✅ **Проверено сообществом (Бета)** | Парсер JSONL-логов, MCP-сервер (`memory_*`), команды `/crossmem` и `/crossmem-chat`, а также проверенные в бою хуки `UserPromptSubmit` и `Stop` *(фикс `Stop` для Claude проверен и внесён [@Vldmrkh](https://github.com/Vldmrkh) в [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1))*. |
| **Kiro IDE** | ✅ **MCP + Хуки + Поиск** | Инкрементальный парсер `~/.kiro/sessions/` (`session.json` и `messages.jsonl`), связка саб-агентов `workflow-step`, маскировка секретов, плюс единая настройка MCP и хуков *(парсер сессий добавлен и проверен на 143 живых сессиях [@Vldmrkh](https://github.com/Vldmrkh) в [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2))*. |

---

## ⚡ Быстрая установка

### Вариант 1 — Без терминала (1 сообщение в любой ИИ-чат)
Вставьте в чат **Codex**, **Claude Code**, **Cursor** или **AntiGravity**:
```text
Установи и настрой CrossMem по инструкции https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Вариант 2 — В 1 строку в терминале
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS и Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Требование:** Node.js **`>= 22.5.0`** (встроенный `node:sqlite`, 0 нативных C++ аддонов, всего 2 зависимости: `@modelcontextprotocol/sdk` и `zod`). После установки один раз перезапустите IDE.

<details>
<summary>⚡ Запуск в 1 клик (Codex Desktop, CLI, Claude и WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch шапка):** `install.ps1` создаёт **отдельный** ярлык **`Codex (CrossMem)`** на Рабочем столе и в «Пуске» — ваш штатный ярлык и файлы в `WindowsApps` **никогда не изменяются**. Запуск открывает ваш же официальный Codex с шапкой 1-в-1 (`[🔍][📝][🔖][██%][i]`) и шкалой лимитов `5h/1w` в панели ввода (`100%` ширины чата сохраняется). *(Вручную: `crossmem shortcut codex`, `crossmem launch codex`, а для Codex++ — `crossmem setup --codexpp`.)*
- **Codex CLI / панель чата:** нажмите карточку скилла **`$crossmem`**, введите `/prompts:crossmem` или напишите *«открой CrossMem»*.
- **Claude Code / Desktop *(Бета)*:** введите **`/crossmem`** или выберите MCP-промпт `crossmem`.
- **Единый демон и WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (или `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Гибкий кросс-IDE поиск (`<50 мс`) — находите решения мгновенно, не сжигая квоты

**Чем это лучше штатного поиска:** Встроенный поиск видит только одну программу, а если попросить агента самому искать по логам — он медленно грепает файлы, сжигает подписочные лимиты и забивает контекст мусором. CrossMem индексирует все чаты локально в SQLite и выдаёт чистые результаты с замаскированными секретами за **`<50 мс`**. А встроенный скилл **Narrow-First (`SKILL.md`)** учит агента идти **от узкого к широкому**: сначала **текущий чат → текущий проект → нужные внешние IDE**, без подмешивания шума из чужих задач.

![CrossMem v1.8 Search (ru)](../assets/previews/ru/search.webp)
*Мгновенный поиск `<50 мс`: переключатель `Все / Проект / Текущий чат`, мульти-выбор `AGY · Codex · Claude`, фильтр `Вы / ИИ` и галочка субагентов.*

### Как усиливать и комбинировать поиск
- **Сразу из коробки (`0` ключей, `100%` офлайн):** **SQLite `FTS5 BM25+`** (морфология RU/EN) + **Граф связей (`~3 мс`)**, который связывает диалоги по общим изменённым файлам, символам кода и ссылкам.
- **Добавляем поиск по смыслу и синонимам (AI-векторы):** Включается **единый индекс ПК** на все IDE сразу (никаких дублей моделей и скачков RAM благодаря межпроцессной блокировке):
  - **100% офлайн на CPU:** `ONNX` (`e5-small` `130 МБ` быстрая или `EmbeddingGemma 300M` `210 МБ` точная)
  - **100% офлайн на GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **Облачный API:** `Gemini API` (`gemini-embedding-001`, 768d)
- **Добавляем идеальный порядок топ-12 (Точный Rerank):** Пересортировка через **бесплатный `Gemini Decision` (`~0.3 с`, `0` выходных токенов)**, **100% офлайн `Ollama`** или быстрый **`API LLM`**. Rerank **никогда** не тратит ваши `5h/1w` CLI-квоты.
- **Приватность и профили отдельно для каждой IDE:** Включайте и выключайте слои независимо в каждой среде (`profiles.agy | codex | claude`) или примените общую схему кнопкой **«Применить ко всем IDE»**. Если нужна изоляция — просто снимите галочки с соседних IDE.

![CrossMem v1.8 Search Settings (ru)](../assets/previews/ru/search-settings.webp)
*Раздельные тумблеры поиска по IDE (`BM25+`, `Граф`, `AI-векторы`, `Rerank`), выбор провайдера `ONNX / Ollama / Gemini` и строгая изоляция проектов.*

---

## 🧠 2. Память проекта «Летописец» — агент помнит решения между чатами и IDE

**Зачем это нужно:** В каждом новом чате агент забывает вчерашние договорённости, а в длинных диалогах важные правила тонут в логах инструментов. **Летописец** раскладывает цели, решения, баги и отброшенные варианты по **3 компактным плоскостям**:
- **`В фокусе`** — полные факты L3, ограничения и пути к файлам, которые агент видит чётко.
- **`В фоне`** — 1–2 строки контекста по смежным задачам.
- **`Отложенные` и `Архив`** — только заголовок (`~0` токенов) или `0` токенов, **автоматически подтягиваются прямо перед вашим вопросом**, если вы снова вспомнили старую тему.

Дельта-хук (`PreInvocation` + `Stop`) передаёт **0 лишних токенов**, когда контекст не менялся, и обновляет карточки в фоне после финального ответа (автоматика никогда не «самозакрепляет» временные задачи).

![Единый UI CrossMem v1.8](../assets/previews/ru/unified.webp)
*Единый интерфейс 1-в-1 внутри Codex Desktop: нативные проекты, плоскости памяти, приватные Ветки чатов и подробные подсказки `?`.*

### Под реальную разработку с множеством проектов
- **Нативные проекты по ID:** Читает реальные проекты из AntiGravity (`agy:<uuid>`) и Codex (`codex:<uuid>`). Поддерживает **0-папочные проекты**, **мультипапочные проекты** и **несколько разных проектов на одной папке** без случайного склеивания.
- **Строгая изоляция автономных чатов (`🔒 Автономный чат`):** Чаты без проекта жёстко изолированы каждый в себе — ноль утечек. При желании любой такой чат привязывается к проекту в 1 клик (`manual_project_lock = 1`).
- **Ветки чатов и «↗ Влить ветку (N)»:** Переключите экспериментальный чат в режим **Ветка чата**, чтобы проверять гипотезы, не засоряя общую память проекта. Когда решение готово — нажмите **«↗ Влить ветку»**, разберите конфликты по каждой карточке (`Заменить проектную`, `Добавить рядом`, `Оставить проектную`, `Пропустить`) с историей ревизий и связями `supersedes`.
- **Общая память между IDE или полная изоляция:** Автоматически связывает один и тот же проект между `AntiGravity ↔ Codex ↔ Claude` (плюс ручная связка/отвязка) — или оставьте проект строго внутри одной IDE.

### Чем запитать Летописца (выбор между ценой, приватностью и качеством)
- **Бесплатно и `0%` квоты IDE:** Пул бесплатных ключей Google Gemini API (радар `gemini-decision-1` + SSE-стриминг с живым heartbeat + авто-cooldown при `408/503`).
- **100% приватность без утечек наружу:** Локальная **`Ollama` / `LM Studio`** — ни один байт кода не покидает ваш компьютер.
- **Без API-ключей (максимум качества):** Подписочный **CLI (`agy`, `codex`, `claude`, `gemini`)** с живым автообнаружением актуальных моделей (никакого устаревшего хардкода).
- **Комбо-тандем *(лучший баланс)*:** Бесплатный `gemini-decision-1` фильтрует рутину за `~0.4 с` (`0%` квоты IDE), а сильная CLI или API-модель включается только на действительно важных решениях.

---

## ✂️ 3. Умное сжатие `/compact` и Рентген контекста — сжимайте чаты без слепой амнезии

**Чем это лучше штатного `/compact`:** Обычное автосжатие в AntiGravity или Codex — чёрный ящик: вы нажимаете кнопку и надеетесь, что модель не выкинула важный баг, ограничение или путь к файлу.
- **Живой Рентген контекста:** Полоска заполнения (`██%`) в липкой шапке заранее показывает, сколько места осталось до переполнения окна.
- **Ручной отбор тезисов:** Умное сжатие разбирает диалог на понятные тезисы **+ ленивые `L0`-описания медиа** (скрины, PDF, аудио с дедупликацией SHA-256), и **вы сами отмечаете по каждому пункту `Оставить / 1 строка / Убрать`** с живым расчётом экономии (**`75–89%`** контекста).
- **Перенос в чистый чат (Handoff):** В 1 клик можно скопировать структурированный Handoff-бриф из выбранных пунктов и продолжить работу в свежем диалоге без потерь.
- **Работает на любом подключённом движке:** Бесплатный Gemini API (`0%` квоты IDE), 100% офлайн Ollama, OpenAI/Anthropic API или подписочный CLI.

---

## 🔖 4. Закладки, нативная шапка Codex, шкалы `5h/1w` и 12 языков

- **Локальные Закладки в чате (`🔖`):** Ставьте метки прямо напротив нужных сообщений (поле подписи появляется прямо рядом с курсором) и возвращайтесь к ключевым выводам в 1 клик. Каждая закладка принадлежит строго своему чату.
- **Единая липкая шапка 1-в-1 (`12` языков):** Общий движок (`src/unified_ui.js`) питает **Zero-Patch шапку Codex Desktop**, **MCP App (SEP-1865)**, **AntiGravity Sidecar** и **WebUI** (`127.0.0.1:39229`) со строгой привязкой к открытому чату и понятными подсказками `?` на каждой опции — мгновенное переключение на **12 языков** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **Шкалы квот `5h / 1w` (Codex Desktop):** Реальные полоски 5-часового и недельного лимитов прямо в нижней панели ввода, без лишних переходов в настройки.

![Модели и подсказки CrossMem v1.8](../assets/previews/ru/models.webp)
*Центр моделей: бесплатный пул Gemini API, 100% офлайн Ollama, живые модели CLI-подписок, SSE heartbeat и понятные подсказки `?`.*

---

## ⚡ 4 готовые комбинации движков (короткая шпаргалка)

| Схема | Что подключаете | Квота IDE | Что получаете |
| :--- | :--- | :---: | :--- |
| **1. Офлайн без ключей** *(по умолчанию)* | Ничего | `0%` | Поиск `<50 мс` (FTS5 + Граф), ONNX-векторы по желанию, Рентген контекста, Закладки, метаданные медиа, UI на 12 языках. |
| **2. Бесплатное облако (`0%` квоты IDE)** | Бесплатный ключ(и) Google Gemini API | **`0%`** | Всё выше + Память проекта «Летописец», Умное сжатие `/compact`, Rerank за `~0.3 с`, SSE heartbeat и пул ключей. |
| **3. 100% приватность (локальный ПК)** | Локальная `Ollama` / `LM Studio` | `0%` | Полная ИИ-память, GPU-векторы (`bge-m3`/`qwen3-embedding`), офлайн-Rerank и `/compact` — **0 байт уходит в сеть**. |
| **4. Комбо-тандем *(рекомендуется)*** | Бесплатный `Gemini Decision` + CLI или API | Минимум | Бесплатный радар за `0.4 с` отсеивает рутину и ранжирует поиск; сильная CLI/API-модель тратится только на ключевые ходы. |

---

## 🏗️ Архитектура, 9 MCP-инструментов и CLI

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 логи и проекты\n(только чтение)"] --> IDX["Инкрементальный парсер\n(нативные ID + маскировка секретов)"]
  CDX["Codex Desktop SQLite и state\n(только чтение)"] --> IDX
  CLD["Claude Desktop / Code (Бета)\n(только чтение)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Граф · Летописец · Медиа")]
  DB --> MCP["9 явных MCP-инструментов + SEP-1865 UI\n(строгая изоляция хост-IDE)"]
  DB --> WEB["Единый UI 1-в-1\nШапка Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Дельта-хуки PreInvocation и Stop\n(0 токенов без изменений)"]
  LLM["Опциональный ИИ\nGemini SSE · CLI-пул · Ollama · OpenAI · Claude"] -. по желанию .-> DB
```

| MCP-инструмент | Назначение |
| :--- | :--- |
| `memory_app_open` | Открывает нативный 1-в-1 MCP App UI (`ui://crossmem/dashboard.html`), жёстко привязанный к текущему чату и IDE |
| `memory_search` | Кросс-IDE поиск `<50 мс` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Читает точные реплики со строгим бюджетом `maxChars` (по умолчанию `12 000` символов, защита от переполнения MCP) |
| `memory_related` | Кросс-IDE граф связей (общие файлы/символы/ссылки) + параллельные активные чаты |
| `memory_showcase` | 3-плановая витрина Летописца (`compact \| balanced \| deep`) или полная L3 карточка по `focusItemId` |
| `memory_save` | Создание, обновление, смена статуса, `supersedesTopicId`, `pin` или `undo` версионированной карточки |
| `memory_media` | Ленивый мультимодальный индекс (`search`, `get_l1`, `register`) для скринов, PDF, аудио и документов |
| `memory_pipeline` | Строго декларативный JSON-пайплайн (`search → related → read_turns → filter`, **0 `eval`**) |
| `memory_status` | Статистика БД по IDE, обнаруженные приложения, статус провайдеров (без секретов) и `reindex` |

<details>
<summary>💻 Справочник CLI и ручная настройка MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Запуск stdio MCP-сервера
node ~/.crossmem/app/bin/crossmem.js ui              # Локальный Web UI на http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Предпросмотр изменений MCP и SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Автонастройка AntiGravity, Codex и Claude (с бэкапом)
node ~/.crossmem/app/bin/crossmem.js index           # Инкрементальная индексация всех IDE
node ~/.crossmem/app/bin/crossmem.js status          # Статистика БД, IDE и провайдеров
node ~/.crossmem/app/bin/crossmem.js search "запрос" --scope all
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

## 🔒 Приватность и безопасность

- **Только `127.0.0.1`:** локальный WebUI и Core Daemon защищены Content-Security-Policy и проверкой cross-origin CSRF.
- **Без телеметрии и облака:** всё хранится в `~/.crossmem/` (ключи в `0600` `providers.json`, никогда не отдаются наружу).
- **Встроенный редактор секретов:** маскирует `AIza...`, `sk-...`, `ghp_...`, пароли в URL, приватные ключи и большие `base64`.
- **Ноль опасных примитивов:** никакого `eval`, `new Function`, `node:vm` или `shell: true`.
- **Автотесты CI:** `84+` автотестов + headless Chromium UI E2E + аудит утечек памяти на **Linux, Windows и macOS** (Node 22 и 24).

---

## 🤝 Контрибьюторы и сообщество

CrossMem развивается благодаря реальным разработчикам, которые гоняют его в бою, присылают Pull Requests и делятся точными идеями:

- **[@Vldmrkh](https://github.com/Vldmrkh)** (первый внешний автор кода в CrossMem): починил хук `Stop` в Claude Code (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) и написал инкрементальный парсер **Kiro IDE** ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)).
- **Идеи и полевые тесты сообщества:** `@KvantMiloserdiya` (поддержка OpenCode и отсутствие вендор-лока), `ArkadiyShuvaev` (папки `.md` / Obsidian и зеркало `_kb-index.md`), `Rub_paul` (чистый режим MCP + Web UI без оверлея), `Kernell` (read-only импорт из `claude-mem`), `Del137` (полевой тест OpenCode + Basalt, алиас `crossmem mcp` и `--no-patch`) и **Арсений** (идея статистики Wrapped).

Всегда рады новым Pull Requests и парсерам под ваши любимые IDE!

---

## 💜 Поддержать проект

Если **CrossMem** каждый день экономит вам время в AntiGravity, Codex и Claude — поставьте ⭐ **звезду на GitHub** или поддержите разработку:

[![Поддержать через Tribute Web](https://img.shields.io/badge/💳_Банковские_карты_(РФ_и_мир)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Поддержать через Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Звёзды_и_карты-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Банковские карты (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (карты и Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Крипта (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Лицензия

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
