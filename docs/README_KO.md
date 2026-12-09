# 🧠 CrossMem — 모든 AI 코딩 앱을 위한 하나의 로컬 브레인

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#빠른-설치)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#개인정보-보호-및-보안)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 언어 (12개):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <strong>한국어</strong> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 프롬프트 1개로 에이전트 자동 설치 (터미널 불필요)</a>
</p>

> **50ms 미만의 오프라인 크로스 IDE 메모리 검색, 3-평면 AI 프로젝트 메모리(Chronicle), 스마트 `/compact`, 지연 미디어 인덱스를 AntiGravity 2.0, OpenAI Codex Desktop, Claude Desktop / Code에서 함께 공유하세요.**
>
> - **100% 로컬 실행 및 IDE 로그 읽기 전용** — 클라우드 동기화 없음, 텔레메트리 없음, 바이너리 패치 없음.
> - **네이티브 C++ 애드온 제로** — Node.js(`>= 22.5.0`) 내장 `node:sqlite`(`WAL` 모드) 기반이며, 런타임 의존성은 단 **2개**(`@modelcontextprotocol/sdk`, `zod`)뿐입니다.
> - **네이티브 MCP App(`ui://crossmem/dashboard.html`, SEP-1865) 도구 `memory_app_open`** — 브라우저를 열지 않고도 **Codex Desktop, Claude Desktop, Cursor, AntiGravity 내부**(인라인, `+` 사이드 패널, 왼쪽 사이드바)에 인터랙티브 5-탭 패널(**검색 · Chronicle · 스마트 `/compact` · 미디어 · 설정 및 API 키**)을 바로 렌더링합니다! CLI 클라이언트를 위한 이중 언어(EN / RU) 로컬 Web UI(`http://127.0.0.1:39229`) 폴백도 기본 포함됩니다(AntiGravity 없이도 사용 가능!).
>
> **🇬🇧 영문 문서가 필요하신가요?** 👉 [**영문 README 보기**](../README.md).  
> **🚀 Google AntiGravity 2.0을 사용 중이며 IDE 내장 버튼 + 12개 언어 UI + `5h/1w` 할당량 바를 원하시나요?** CrossMem은 [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2)에 이미 기본 포함되어 있습니다.

---

## ⚡ 빠른 설치

### 방법 1 — 터미널 없이 설치 (AI 채팅에 메시지 1개만 입력)
개발자가 아니거나 터미널을 열고 싶지 않으신가요? **AntiGravity**, **Codex**, **Claude Code**, **Cursor** 중 어디든 **아래 메시지 한 줄**만 복사해서 붙여 넣으세요:

```text
https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md 안내에 따라 CrossMem을 설치하고 설정해 주세요
```

AI 에이전트가 Node.js `>= 22.5` 버전을 확인하고, `~/.crossmem/app`에 CrossMem을 설치하며, 감지된 IDE 설정(`mcp_config.json` / `config.toml` / `claude_desktop_config.json`)을 백업 후 구성하고 `SKILL.md` 설치와 로컬 검색 인덱스 생성까지 자동으로 완료합니다.

### 방법 2 — 터미널 한 줄 설치

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(더블 클릭으로 로컬 Web UI를 실행할 수 있는 `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` 런처도 함께 생성됩니다.)*

**macOS & Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**필수 요구 사항:** Node.js **`>= 22.5.0`**(내장 `node:sqlite` 제공). 설치 후 `crossmem` MCP 서버가 로드되도록 IDE를 한 번 재시작하세요.

---

## 🖥️ 네이티브 MCP App(`SEP-1865`) + 로컬 Web UI 폴백

**`v1.1.0`**부터는 **`memory_app_open`** 도구로 실행되는 네이티브 **MCP App(`ui://crossmem/dashboard.html`, SEP-1865 표준)**을 제공합니다. **브라우저 없이** AI 클라이언트 **안에서 바로** 인터랙티브 5-탭 패널을 사용할 수 있습니다:

- **🔍 검색(Search)** · **🧠 Chronicle** · **✂️ 스마트 `/compact`** · **🖼️ 미디어(Media)** · **⚙️ 설정 및 API 키(Settings & API Keys)**
- **Codex Desktop**, **Claude Desktop**, **Cursor**, **AntiGravity** 네이티브 지원(*채팅 인라인, `+` 사이드 패널, 왼쪽 사이드바*).
- **CLI 클라이언트 폴백:** 터미널 환경이거나 SEP-1865를 아직 지원하지 않는 클라이언트에서는 `node ~/.crossmem/app/bin/crossmem.js ui`를 실행해 `http://127.0.0.1:39229` 로컬 Web UI를 이용할 수 있습니다.

---

## 🧩 주요 기능 (API 키 0개 vs 선택적 AI 모델)

모든 데이터는 **단 하나의 SQLite 데이터베이스**(`~/.crossmem/memory.db`, WAL 모드)에 저장됩니다 — 별도의 플러그인이나 저장소를 따로 설치할 필요가 없습니다:

| 기능 | **API 키 0개**로 동작? | 기본값 | 사용 위치 |
| :--- | :---: | :---: | :--- |
| **초고속 크로스 IDE 검색 (`< 50 ms`)** — **AntiGravity + Codex + Claude** 전체 대상 SQLite `FTS5 BM25+`(RU/EN 어간 추출) | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_search`) + MCP App / Web UI (`🔍 Search`) + CLI |
| **크로스 IDE 관계 그래프** — 공유 파일, 심볼, 인용을 기반으로 서로 다른 IDE의 관련 대화를 연결 | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_related`) |
| **정확한 턴 리더 및 시크릿 마스킹** — API 키, 비밀번호, URL 자격 증명, 초대형 `base64` 블록 자동 가림 | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_read_turns`) |
| **지연 미디어 및 문서 인덱스 (`L0/L1/L2`)** — SHA-256 중복 제거된 스크린샷, PDF, 오디오 인덱스 | ✅ 메타데이터 오프라인 · Vision 선택 | 켜짐 | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Media`) |
| **스마트 `/compact` 준비** — 압축 전에 활성 대화를 분석해 핵심 요지를 추출하고 유지할 항목을 직접 선택 | 🤖 선택적 AI 모델 *(키 없이 오프라인 골격 지원)* | 준비됨 | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **AI 프로젝트 메모리 (Chronicle)** — 3-평면 토픽 카드, 2단계 무손실 펼치기, 변경분 전용 `PreInvocation`, **프로젝트 vs 격리 채팅** 범위 및 외부 IDE 필터, 쓰기 측 하이재킹 방지, `undo` | 🤖 AI 모델 필요 *(무료 Gemini API 키 또는 로컬 Ollama)* | **꺼짐** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **네이티브 MCP App (`ui://crossmem/dashboard.html`, SEP-1865)** — Codex Desktop, Claude Desktop, Cursor, AntiGravity 내부에 5-탭 패널(*인라인, `+` 사이드 패널, 왼쪽 사이드바*)을 브라우저 없이 렌더링 | ✅ **예 (100% 로컬)** | 준비됨 | MCP (`memory_app_open`) |
| **로컬 Web UI 대시보드 (`127.0.0.1:39229`)** — CLI 클라이언트 폴백: 5개 탭(`EN / RU`), 키 관리자, 할당량 추적기, IDE 자동 연결 | ✅ **예 (100% 로컬)** | 준비됨 | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **CrossMem에 포함되지 않는 기능은?** AntiGravity 12개 언어 번역, `5h/1w` `agy usage` 할당량 바, 북마크, Wrapped 같은 IDE 전용 UI 패치는 [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2)에서만 제공됩니다.

---

## 🏗️ 동작 방식

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 로그\n(읽기 전용)"] --> IDX["증분 파서\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(읽기 전용)"] --> IDX
  CLD["Claude Desktop / Code\n(읽기 전용)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9개 명시적 MCP 도구\n(stdio · 0 eval)"]
  MCP --> APP["네이티브 MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["로컬 Web UI (CLI 폴백)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["변경분 전용 PreInvocation Hook\n(변경 없는 턴은 0 토큰)"]
  LLM["선택적 LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### 지원 AI 프로바이더 (Chronicle 및 스마트 `/compact`용)
네이티브 **MCP App(`memory_app_open` → `⚙️ Settings & API Keys`)** 또는 **`http://127.0.0.1:39229` → `⚙️ Settings`**에서 설정할 수 있습니다(키는 `0600` 권한으로 로컬에 저장되며 절대 로그에 남거나 유출되지 않습니다):
- `off` *(기본값)* — 100% 오프라인, 네트워크 호출 제로.
- `byok-gemini` — **Google AI Studio** 무료 티어 키 풀. 태평양 시간(Pacific Time) 기준 RPD/RPM 할당량 보호 및 자동 캐스케이드(`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`) 지원.
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM 또는 모든 OpenAI 호환 서버.
- `anthropic` — Anthropic Claude API.
- `ollama` — 내 PC에서 실행하는 100% 프라이빗 로컬 모델(`4B–9B+`).

---

## 🛠️ 9개 명시적 MCP 도구

| 도구 | 역할 |
| :--- | :--- |
| `memory_app_open` | 네이티브 **MCP App(`ui://crossmem/dashboard.html`, SEP-1865)** 실행 — 브라우저 없이 Codex Desktop, Claude Desktop, Cursor, AntiGravity 내부에 5-탭 인터랙티브 패널(*검색 · Chronicle · 스마트 `/compact` · 미디어 · 설정 및 API 키*) 렌더링 |
| `memory_search` | `< 50 ms` 크로스 IDE 검색 (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | 인덱싱된 모든 세션(`agy:*`, `codex:*`, `claude:*`)에서 정확한 대화 턴 읽기 |
| `memory_related` | 크로스 IDE IDF 관계 그래프(공유 파일/심볼/인용) + 병렬 활성 채팅 조회 |
| `memory_showcase` | 3-평면 Chronicle 쇼케이스(`compact \| balanced \| deep`) 또는 단일 카드 무손실 L3 상세 조회(`focusItemId`) |
| `memory_save` | 버전 관리되는 Chronicle 카드 생성, 보강, 상태 변경, `supersedesTopicId`, `pin` 고정, `undo` 실행 취소 |
| `memory_media` | 이미지, PDF, 오디오, 문서용 지연 멀티모달 인덱스 (`search`, `get_l1`, `register`) |
| `memory_pipeline` | 엄격한 선언형 JSON 배치 실행 (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | IDE별 인덱스 통계, 감지된 데스크톱 앱, 프로바이더 상태(시크릿 노출 없음), `reindex` |

---

## 💻 CLI 레퍼런스

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP 서버 시작
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 로컬 Web UI 열기
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 파일 수정 없이 MCP 및 SKILL.md 변경 사항 미리 보기
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex, Claude 자동 설정 (백업 포함)
node ~/.crossmem/app/bin/crossmem.js index           # 모든 IDE 증분 로컬 인덱싱
node ~/.crossmem/app/bin/crossmem.js status          # DB 통계, 감지된 IDE, 프로바이더 요약 출력
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**수동 MCP 설정 스니펫 (모든 MCP 클라이언트 공통):**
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

## 🔒 개인정보 보호 및 보안

- **로컬호스트 전용:** 폴백 Web UI는 `127.0.0.1`에만 엄격하게 바인딩되며 Content-Security-Policy와 cross-origin CSRF 보호가 적용되어 있습니다.
- **텔레메트리 없음, 클라우드 DB 없음:** 모든 데이터는 `~/.crossmem/`에만 저장됩니다.
- **내장 시크릿 마스킹:** 스니펫을 저장하거나 전송하기 전에 `AIza...`, `sk-...`, `ghp_...`, URL 자격 증명, 개인 키, 초대형 `base64` 페이로드를 제거합니다.
- **위험한 코드 실행 프리미티브 제로:** 코드베이스 전체에 `eval`, `new Function`, `node:vm`, `shell: true`가 없습니다.
- **크로스 플랫폼 검증:** **Linux, Windows, macOS**(Node 22 & 24)에서 자동화된 GitHub Actions 테스트 스위트(실시간 stdio MCP 포함 `27`개 테스트)로 검증되었습니다.

---

---

## 💜 프로젝트 후원 (Support & Donate)

**CrossMem**이 매일 AntiGravity, Codex, Claude에서 시간을 아껴준다면 ⭐ **GitHub Star** 또는 후원으로 개발을 응원해 주세요:

- **💳 카드 결제 (Tribute Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (카드 및 Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 암호화폐 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 라이선스

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
