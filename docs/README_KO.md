# 🧠 CrossMem v1.8 — 모든 AI 코딩 앱을 위한 하나의 로컬 브레인

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-빠른-설치)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-v18-핵심-기능)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-개인정보-보호-및-보안)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 언어 (12):</strong><br/>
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
  <a href="README_JA.md">日本語</a> ·
  <strong>한국어</strong><br/>
  <a href="../INSTALL.md">🤖 원프롬프트 에이전트 설치 (터미널 불필요)</a>
</p>

> **50 ms 미만의 오프라인 IDE 간 검색, 3-플레인 AI 프로젝트 메모리(Chronicle), 네이티브 프로젝트 엔티티, 충돌 병합을 지원하는 채팅 브랜치, 스마트 `/compact`, 그리고 지연 미디어 인덱싱 — AntiGravity 2.0, OpenAI Codex Desktop, Claude Desktop / Code 전반에서 함께 공유됩니다.**
>
> - **100% 로컬 동작 & IDE 로그 읽기 전용** — 클라우드 동기화 없음, 텔레메트리 없음, 바이너리 패치 제로.
> - **모든 IDE에서 1대1 통합 UI** — [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2)와 완전히 동일한 고정 상단 바 인터페이스를 **Codex Desktop**, **Claude Desktop**, **Cursor**(SEP-1865 MCP App `ui://`), **AntiGravity Sidecar**, 로컬 WebUI(`127.0.0.1:39229`)에 네이티브로 내장했으며 **12개 언어**를 지원합니다.
> - **엄격한 활성 채팅 바인딩** — Codex나 Claude 안에서 CrossMem을 열면 해당 IDE의 현재 활성 채팅과 프로젝트에만 엄격히 연결됩니다(AntiGravity 세션 유출 제로).
>
> **🚀 Google AntiGravity 2.0을 사용 중이면서 12개 언어 IDE 번역 + `5h/1w` 할당량 바도 함께 원하시나요?** CrossMem v1.8은 이미 [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2)에 기본 포함되어 있습니다.

---

## 🖼️ 통합 1대1 인터페이스 미리보기 (v1.8)

*(깨끗한 합성 데모 워크스페이스에서 실시간 렌더링됨 — 개인정보 제로.)*

### 고정 상단 바 + 프로젝트 메모리, 네이티브 프로젝트 및 채팅 브랜치 (Codex 내부)
![CrossMem v1.7 통합 UI](../assets/previews/ko/unified.webp)

### 유연한 크로스-IDE 검색 (`전체 / 프로젝트 / 현재 채팅` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (ko)](../assets/previews/ko/search.webp)

### 모델 허브, 실시간 CLI 검색, Gemini API 풀 및 상세 `?` 툴팁
<table><tr><td width="50%"><img src="../assets/previews/ko/search-settings.webp" alt="CrossMem v1.8 Search Settings (ko)" /></td><td width="50%"><img src="../assets/previews/ko/models.webp" alt="CrossMem v1.7 모델 및 CLI 툴팁" /></td></tr></table>

---

## ⚡ 빠른 설치

### 방법 1 — 터미널 없이 설치 (AI 채팅에 메시지 1개)
아래 문장을 **Codex**, **Claude Code**, **Cursor** 또는 **AntiGravity** 채팅창에 붙여넣으세요:
```text
다음 안내에 따라 CrossMem을 설치하고 구성해 줘: https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 방법 2 — 터미널 한 줄 설치
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 및 Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**요구 사항:** Node.js **`>= 22.5.0`** (내장 `node:sqlite` 사용, C++ 네이티브 애드온 없음, 런타임 의존성은 `@modelcontextprotocol/sdk`와 `zod` 단 2개). 설치 후 IDE를 한 번 재시작하세요.

### ⚡ IDE 내부에서 원클릭 실행
- **Codex Desktop / CLI:** **`$crossmem`** 스킬 카드를 클릭하거나, `/prompts:crossmem`을 입력하거나, *"CrossMem 열어줘"*라고 요청하세요.
- **Claude Code / Desktop:** **`/crossmem`**을 입력하거나 `crossmem` MCP 프롬프트를 선택하세요.
- **브라우저 폴백(모든 클라이언트):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 구성 요소 (API 키 0개 vs 선택형 AI 엔진)

모든 데이터는 단일 로컬 SQLite 데이터베이스(`~/.crossmem/memory.db`, WAL 모드)에 저장됩니다:

| 기능 | **API 키 0개**로 작동? | 기본값 | 사용 위치 |
| :--- | :---: | :---: | :--- |
| **유연한 IDE 간 검색 (`<50 ms`)** — `전체 / 프로젝트 / 현재 채팅` + 다중 선택 `AGY · Codex · Claude` + `나 / AI` + 서브에이전트 + **Narrow-First** `SKILL.md` | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **시맨틱 벡터 및 정밀 리랭크** — PC 공유 인덱스(**ONNX CPU / Ollama GPU / Gemini API**) + IDE별 리랭크(**Gemini Decision / Ollama 오프라인 / API LLM**) | ✅ **ONNX / Ollama 100% 오프라인** | 선택 활성 | 설정 (`🔍 검색`) · MCP · UI |
| **IDE 간 관계 그래프** — 공동 편집한 파일, 코드 심볼 및 인용을 기준으로 세션 연결 | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_related`) |
| **정확한 턴 리더 및 시크릿 마스킹** — API 키, 비밀번호, URL 자격 증명 및 대용량 base64 자동 가림 | ✅ **예 (100% 오프라인)** | 켜짐 | MCP (`memory_read_turns`) |
| **지연 미디어 및 문서 인덱스 (`L0/L1/L2`)** — SHA-256 중복 제거 스크린샷, PDF 및 오디오 | ✅ 메타데이터 오프라인 · Vision 선택 | 켜짐 | MCP (`memory_media`) · UI (`🖼️`) |
| **통합 1대1 UI (12개 언어)** — 고정 상단 바, 엄격한 IDE 채팅 바인딩, 상세 `?` 툴팁 | ✅ **예 (100% 로컬)** | 켜짐 | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **AI 프로젝트 메모리 «Chronicle» (BETA)** — 네이티브 AGY/Codex 프로젝트, 독립 격리, **채팅 브랜치 및 «↗ 브랜치 병합»**, 델타 훅 | 🤖 무료 Gemini API (`0%` IDE 할당량), CLI 또는 Ollama | **꺼짐** *(선택 활성화)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · 훅 |
| **스마트 `/compact` (BETA)** — 원자적 요점 + 미디어 `L0` 추출 후 `전체 유지 / 1줄 / 제외` 선택 | 🤖 무료 Gemini API, CLI, Ollama, OpenAI 또는 Claude | 준비됨 | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 `v1.8` 핵심 기능

### 1. 유연한 멀티 IDE 검색, IDE별 프로필 및 플러그형 임베딩 / 리랭크
- **검색 UI에서 범위와 다중 IDE 조합을 즉시 지정:** **`전체 채팅 | 프로젝트 | 현재 채팅`** 으로 바로 필터링하고 원하는 IDE 조합(**`AGY · Codex · Claude`**)을 자유롭게 다중 선택하며, 발화자(**`전체 | 나 | AI`**) 또는 **`☑ 서브에이전트`** 로 결과를 좁힐 수 있습니다.
- **Narrow-First 에이전트 스킬 (`SKILL.md`):** 에이전트가 좁은 범위에서 넓은 범위 순으로 자동 검색(`sessionUid` → `scope: "project"` + 대상 `sources` → `scope: "all"`)하여 관련 없는 채팅의 노이즈를 차단합니다.
- **IDE별 검색 프로필 + PC 공유 벡터 인덱스:** `BM25+`, `그래프`, `AI 벡터`, `리랭크`를 IDE마다 독립적으로 설정(`profiles.agy | codex | claude`)하고 원클릭 **`모든 IDE에 적용`** 버튼으로 동기화할 수 있으며, 기기 전체가 단일 물리 임베딩 인덱스를 공유해 프로세스 간 락으로 중복 모델 로드와 RAM 급증을 방지합니다.
- **3가지 임베딩 프로바이더 & 3가지 리랭크 엔진:** **`ONNX · CPU`**(`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`**(`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`), 또는 **`Gemini API`**(`gemini-embedding-001`, 768d) 중 선택할 수 있으며, 상위 12개 결과를 **`Gemini Decision (~0.3초)`**, **100% 오프라인 `Ollama`**, 또는 고속 **`API LLM`**으로 재정렬합니다(`5h/1w` CLI 할당량은 절대 소모하지 않음).

### 2. 네이티브 프로젝트 엔티티 및 IDE 간 자동 연결
- **AntiGravity**(`~/.gemini/config/projects/*.json`의 `agy:<uuid>`)와 **Codex**(`.codex-global-state.json`의 `codex:<uuid>`)에서 네이티브 ID로 실제 프로젝트 엔티티를 읽어옵니다.
- **0개 폴더 프로젝트**, **다중 폴더 프로젝트**, 그리고 **같은 폴더를 공유하는 서로 다른 프로젝트**를 모두 지원합니다(같은 IDE 내부의 별개 프로젝트는 절대 병합하지 않음).
- 임시 Codex 스크래치 디렉터리(`new-chat-*`, 원시 UUID)를 숨기고 기존 경로 중복 항목을 깔끔한 네이티브 프로젝트로 통합합니다.
- 겹치는 폴더 경로 또는 Git remote를 기반으로 오직 **서로 다른 IDE 간에만**(`AGY ↔ Codex ↔ Claude`) 일치하는 프로젝트를 자동 연결하며, UI에서 수동 **연결 / 연결 해제** 제어도 제공합니다.

### 3. 엄격한 독립 격리, 채팅 브랜치 및 «↗ 브랜치 병합»
- **프로젝트 없는 채팅 (`🔒 독립 채팅`)** 은 기본적으로 대화별로 엄격히 격리되어 다른 채팅으로 정보가 새지 않습니다. 원하는 독립 채팅을 실제 프로젝트나 사용자 지정 0개 폴더 프로젝트에 바인딩하거나(`manual_project_lock = 1`) 무손실 Handoff 요약으로 이관할 수 있습니다.
- **채팅 브랜치**를 사용하면 공유 메모리를 오염시키지 않고 실제 프로젝트 안에서 비공개로 실험할 수 있습니다. 준비가 되면 **«↗ 브랜치 병합 (N)»** 을 클릭해 충돌을 검토하고 카드별로 동작(`프로젝트 카드 교체`, `둘 다 유지`, `프로젝트 카드 유지`, `건너뛰기`)을 선택하세요. 리비전 이력과 `supersedes` 연결이 함께 유지됩니다.

### 4. 고정 상단 바 & 12개 언어 통합 1대1 UI
- 단일 공유 UI 엔진(`src/unified_ui.js`)이 **MCP App(Codex/Claude/Cursor)**, **AntiGravity Sidecar**, **로컬 WebUI**를 모두 구동하며 AntiGravity Features와 1대1로 일치합니다.
- 스크롤해도 사라지지 않는 고정 상단 바 (`🔍 검색 · 📝 메모리 · ✂️ /compact · 🖼️ 미디어 · ⚙️ 메뉴 (검색 / 모델 / IDE / 정보) · ✨ · 12개 언어`).
- 모든 Chronicle 및 CLI 옵션에 기능, 할당량 영향, 요구 조건을 설명하는 호버/포커스 **`?` 툴팁**이 제공됩니다.

### 5. 유연한 AI 엔진, 실시간 CLI 모델 검색 및 SSE 하트비트
- **무료 Google Gemini API (`0%` IDE 할당량):** 멀티 키 풀, Pacific Time 기준 RPD/RPM 추적, `:streamGenerateContent?alt=sse` 실시간 하트비트 스트리밍, `408/503` 자동 모델 쿨다운, 출력 토큰 0개의 `gemini-decision-1` 레이더.
- **OpenAI 호환 / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, 로컬 Ollama / LM Studio, Claude API 지원.
- **구독형 CLI (`agy`, `codex`, `claude`, `gemini`):** 실시간 동적 모델 검색 + 상주 웜 브로커 풀 + **콤보 탠덤(Combo Tandem)**(무료 Gemini Decision 레이더 + 핵심 턴에서만 강력한 CLI/API 호출).

---

## 🏗️ 아키텍처 및 MCP 도구

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 로그 및 프로젝트\n(읽기 전용)"] --> IDX["증분 파서\n(네이티브 ID + 시크릿 마스킹)"]
  CDX["Codex Desktop SQLite 및 상태\n(읽기 전용)"] --> IDX
  CLD["Claude Desktop / Code\n(읽기 전용)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 그래프 · Chronicle · 미디어")]
  DB --> MCP["9개 명시적 MCP 도구 + SEP-1865 UI\n(엄격한 IDE 호스트 격리)"]
  DB --> WEB["통합 1대1 UI\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["델타 전용 PreInvocation 및 Stop 훅\n(변경 없는 턴은 0 토큰)"]
  LLM["선택형 AI\nGemini SSE · CLI 풀 · Ollama · OpenAI · Claude"] -. 선택 활성화 .-> DB
```

| MCP 도구 | 용도 |
| :--- | :--- |
| `memory_app_open` | 현재 IDE와 채팅에 엄격히 바인딩된 네이티브 1대1 CrossMem MCP App UI(`ui://crossmem/dashboard.html`) 열기 |
| `memory_search` | `<50 ms` IDE 간 검색 (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | 인덱싱된 세션(`agy:*`, `codex:*`, `claude:*`)에서 정확한 대화 턴 읽기 |
| `memory_related` | IDE 간 IDF 관계 그래프(공유 파일/심볼/인용) + 병렬 활성 채팅 탐지 |
| `memory_showcase` | 3-플레인 Chronicle 쇼케이스(`compact \| balanced \| deep`) 또는 `focusItemId`로 단일 카드 무손실 L3 조회 |
| `memory_save` | 버전 관리되는 Chronicle 카드 생성, 보강, 상태 변경, `supersedesTopicId`, `pin` 또는 `undo` |
| `memory_media` | 스크린샷, PDF, 오디오 및 문서용 지연 멀티모달 인덱스 (`search`, `get_l1`, `register`) |
| `memory_pipeline` | 엄격히 선언적인 JSON 배치 파이프라인 (`search → related → read_turns → filter → project_fields`, **`eval` 0개**) |
| `memory_status` | IDE별 인덱스 통계, 감지된 데스크톱 앱, 프로바이더 상태(시크릿 노출 없음) 및 `reindex` |

<details>
<summary>💻 CLI 레퍼런스 및 수동 MCP 설정</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP 서버 시작
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229에서 로컬 Web UI 열기
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP 및 SKILL.md 변경 사항 미리보기
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex, Claude 자동 구성 (백업 포함)
node ~/.crossmem/app/bin/crossmem.js index           # 모든 IDE 대상 증분 로컬 인덱싱
node ~/.crossmem/app/bin/crossmem.js status          # DB 통계, 감지된 IDE, 프로바이더 요약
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

## 🔒 개인정보 보호 및 보안

- **로컬호스트 전용:** WebUI는 `127.0.0.1`에만 엄격히 바인딩되며 Content-Security-Policy 및 교차 출처 CSRF 보호가 적용되어 있습니다.
- **텔레메트리 없음, 클라우드 DB 없음:** 모든 데이터는 `~/.crossmem/`에 유지됩니다(API 키는 `0600` 권한의 `providers.json`에 저장되며 절대 외부로 반환되지 않음).
- **내장 시크릿 마스킹:** `AIza...`, `sk-...`, `ghp_...`, URL 자격 증명, 개인 키 및 대용량 `base64` 페이로드를 마스킹합니다.
- **코드 실행 프리미티브 제로:** `eval`, `new Function`, `node:vm`, `shell: true`를 사용하지 않습니다.
- **크로스 플랫폼 검증 완료:** **Linux, Windows, macOS**(Node 22 및 24)에서 `55+`개 자동 단위 테스트, 헤드리스 Chromium UI E2E 테스트 및 리소스 누수 감사 통과.

---

## 💜 후원 및 지원

**CrossMem**이 매일 AntiGravity, Codex, Claude 작업 시간을 줄여주고 있다면 ⭐ **GitHub Star**를 눌러주시거나 개발을 후원해 주세요:

[![Tribute Web으로 후원하기](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Telegram으로 후원하기](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 은행 카드 (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (카드 및 Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 암호화폐 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 라이선스

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
