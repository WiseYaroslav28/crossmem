# 🧠 CrossMem — Единая локальная память для всех твоих AI-сред разработки

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/CI-3--OS%20(Linux%20%7C%20Win%20%7C%20macOS)-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Zero Patching](https://img.shields.io/badge/IDE-Без%20патчинга%20бинарников-8b5cf6.svg)](#приватность-и-безопасность)

<p align="center">
  <strong>🌐 Языки документации (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <strong>Русский</strong> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 Установка 1 промптом (без терминала)</a>
</p>

> **Офлайн-поиск по истории чатов за `< 50 мс`, 3-плановая «Память проекта / Летописец», «Умное сжатие» (`/compact`) и ленивый индекс медиа — общие для AntiGravity 2.0, OpenAI Codex Desktop и Claude Desktop / Code.**
>
> - **100% локально и read-only к логам IDE** — без облака, без телеметрии, **без патчинга бинарников**.
> - **Без нативных C++-аддонов** — работает на встроенном `node:sqlite` (Node.js `>= 22.5.0`, режим `WAL`), всего **2 зависимости** (`@modelcontextprotocol/sdk` и `zod`).
> - **Нативный встроенный UI прямо внутри окна IDE (MCP App `ui://`, стандарт SEP-1865)** — просто напиши *«открой CrossMem»* в **Codex Desktop**, **Claude Desktop**, **Cursor** или **AntiGravity** (в чате, во вкладке `+` боковой панели или в левом меню), и откроется 5-вкладочная панель (`RU / EN`: **Поиск, Память, `/compact`, Медиа, Настройки и 🔑 ключи API**) — **без браузера, без плавающего оверлея и без патчинга бинарников**. *(Для консольных клиентов также доступен fallback `http://127.0.0.1:39229`.)*
>
> **🚀 Пользуешься Google AntiGravity 2.0 и хочешь кнопки прямо внутри окна IDE + 12 языков + шкалы квот `5h/1w`?** CrossMem уже **встроен** в [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2) — ставить отдельно не нужно.

---

## ⚡ Быстрая установка (даже если ты не программист)

### Способ 1 — Вообще без терминала (1 сообщение в чат IDE)
Просто скопируй и отправь эту фразу в чат **AntiGravity**, **Codex**, **Claude Code** или **Cursor**:

```text
Установи и настрой мне CrossMem по инструкции https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Агент сам проверит Node.js (`>= 22.5`), скачает CrossMem в `~/.crossmem/app`, **сделает бэкап конфигов**, пропишет MCP-сервер и `SKILL.md` во все найденные среды (AntiGravity / Codex / Claude) и проиндексирует историю чатов.

### Способ 2 — 1 строка в терминале

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Дополнительно создаст ярлык `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` — достаточно кликнуть дважды, чтобы открыть веб-панель.)*

**macOS и Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Требование:** Node.js **`>= 22.5.0`**. После установки один раз перезапусти IDE, чтобы подхватился MCP-сервер `crossmem`.

---

## 🧩 Что входит в CrossMem (и что работает без ключей API)

Всё живёт в **одном пакете и одной SQLite-базе** (`~/.crossmem/memory.db`) — ничего по кускам ставить не нужно:

| Функция | Работает **без ключей API**? | По умолчанию | Где пользоваться |
| :--- | :---: | :---: | :--- |
| **Быстрый кросс-IDE поиск (`< 50 мс`)** — SQLite `FTS5 BM25+` (RU/EN стемминг) по **AntiGravity + Codex + Claude** | ✅ **Да (100% офлайн)** | Вкл. | MCP (`memory_search`) + Web UI (`🔍 Поиск`) + CLI |
| **Граф связей между чатами разных IDE** — связывает диалоги по общим файлам, символам и ссылкам | ✅ **Да (100% офлайн)** | Вкл. | MCP (`memory_related`) |
| **Чтение точных реплик + маскировка секретов** — скрывает API-ключи, пароли и гигантский `base64` | ✅ **Да (100% офлайн)** | Вкл. | MCP (`memory_read_turns`) |
| **Ленивый индекс медиа и документов (`L0/L1/L2`)** — дедупликация скриншотов, PDF и аудио по SHA-256 | ✅ Метаданные офлайн · Vision по желанию | Вкл. | MCP (`memory_media`) + Web UI (`🖼️ Медиа`) |
| **Умное сжатие чата (`/compact`)** — разбирает текущий чат на тезисы, ты сам выбираешь, что оставить | 🤖 Нужна модель ИИ *(каркас работает и офлайн)* | Готово | Web UI (`✂️ Умный /compact`) + CLI |
| **Память проекта / Летописец (Chronicle)** — 3-плановые карточки, 2-уровневая подача без потерь, delta-only хук (`0` токенов без изменений), режимы **Весь проект / Только чат**, фильтр внешних сред, защита от перезаписи, `undo` | 🤖 Нужна модель ИИ *(бесплатный Gemini API или локальная Ollama)* | **Выкл.** (`off`) | MCP (`memory_showcase` / `memory_save`) + Web UI (`🧠 Хроника`) |
| **Локальный Web UI (`http://127.0.0.1:39229`)** — 5 вкладок (`RU / EN`), менеджер ключей, счётчик лимитов, автоподключение IDE | ✅ **Да (100% локально)** | Готово | `Start-CrossMem-UI.cmd` или `crossmem ui` |

> **Чего НЕТ в CrossMem?** Русификация/12 языков AntiGravity, индикатор квот `5h/1w` (`agy usage`), закладки, ширина чата, Context X-Ray в шапке и Wrapped — это UI-функции конкретно AntiGravity, они живут в [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🔑 Куда подключать ключи API (если используешь Codex или Claude)?

**Способ 1 (без браузера — прямо внутри окна IDE):** просто напиши в чат Codex / Claude / AntiGravity **«открой CrossMem»** (агент вызовет `memory_app_open`) и перейди во вкладку **`⚙️ Настройки`**. В AntiGravity панель также открывается из **`+` боковой панели** и **левого сайдбара**.

**Способ 2 (fallback для CLI без UI):**
- **Windows:** двойной клик по `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd`
- **Любая ОС:** `node ~/.crossmem/app/bin/crossmem.js ui` → открой `http://127.0.0.1:39229`

Ключи хранятся локально в `~/.crossmem/providers.json` с правами `0600` и **никогда не передаются языковой модели**:
- `off` *(по умолчанию)* — 100% офлайн, `0` запросов в сеть (быстрый поиск и граф работают!).
- `byok-gemini` — **Google AI Studio** (бесплатный пул ключей, учёт суточных лимитов по Pacific Time + автокаскад `3.5 Flash Lite → 3.1 Flash Lite → Gemma 4 31B`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, LM Studio, vLLM или любой OpenAI-совместимый API.
- `anthropic` — Anthropic Claude API.
- `ollama` — полностью приватные локальные модели на твоём ПК (`4B–9B+`).

---

## 🛠️ 9 явных MCP-инструментов + нативный MCP App (`ui://`)

| Инструмент | Что делает |
| :--- | :--- |
| `memory_app_open` | **Открывает встроенную 5-вкладочную панель MCP App (`ui://crossmem/dashboard.html`)** прямо внутри Codex Desktop, Claude Desktop, Cursor и AntiGravity (`tab: search\|chronicle\|compact\|media\|settings`) |
| `memory_search` | Поиск по всем IDE за `< 50 мс` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`) |
| `memory_read_turns` | Чтение точных сообщений из любой сессии (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Кросс-IDE граф связей (общие файлы/символы) + параллельные активные чаты |
| `memory_showcase` | 3-плановая витрина Летописца (`compact \| balanced \| deep`) или полная L3-карточка (`focusItemId`) |
| `memory_save` | Создание, дополнение, смена статуса, `pin`, `supersedesTopicId` и `undo` ревизий карточек |
| `memory_media` | Ленивый мультимодальный индекс (`search`, `get_l1`, `register`) для картинок, PDF, аудио |
| `memory_pipeline` | Декларативный JSON-пайплайн (`search → related → read_turns → filter`, **0 `eval`**) |
| `memory_status` | Статистика БД по каждой IDE, найденные приложения, статус провайдера (без секретов) и `reindex` |

---

## 🔒 Приватность и безопасность

- **Только `127.0.0.1`:** Web UI доступен исключительно на твоём ПК (CSP + защита от cross-origin CSRF).
- **Никакой телеметрии и облаков:** всё лежит в `~/.crossmem/`.
- **Встроенный редактор секретов:** вырезает `AIza...`, `sk-...`, `ghp_...`, пароли из URL, приватные ключи и `base64` до сохранения.
- **Никаких опасных примитивов:** в коде нет `eval`, `new Function`, `node:vm` и `shell: true`.
- **3-OS CI:** 27 автотестов (включая живой stdio MCP) на **Linux, Windows и macOS** (Node 22 и 24).

---

---

## 💜 Поддержать проект (Support & Donate)

Если **CrossMem** экономит вам время в AntiGravity, Codex и Claude — поставьте ⭐ **звезду на GitHub** или поддержите разработку из любой точки мира:

[![Поддержать картой Tribute](https://img.shields.io/badge/💳_Банковские_карты_(РФ_и_мир)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Поддержать в Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_и_карты-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Банковские карты (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (карты и Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Крипта (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Лицензия

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
