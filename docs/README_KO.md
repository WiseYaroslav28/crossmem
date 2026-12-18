# 🧠 CrossMem — 모든 AI 코딩 앱을 위한 하나의 로컬 브레인

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-플랫폼-및-ide-지원-솔직한-현황)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-북마크-제로-패치-codex-상단바-5h1w-할당량-및-자가-진단)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-개인정보-보호-및-보안)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 1프롬프트 에이전트 설치 가이드 (터미널 불필요)</a>
</p>

> **Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode, Kiro IDE에 하나의 초고속 로컬 메모리(`~/.crossmem/memory.db`)를 제공합니다 — `<50 ms` 크로스 IDE 검색(채팅, 메모리 카드, 로컬 PDF/DOCX/XLSX/Markdown 문서), 구조화된 프로젝트 메모리(«Chronicle»), 대화형 스마트 `/compact`, 로컬 채팅 북마크, 자가 진단을 12개 언어 통합 UI 하나로 만나보세요. 클라우드 DB 없음, 텔레메트리 없음, 벤더 종속 없음.**

---

## 🧭 AntiGravity Features vs CrossMem — 무엇을 설치해야 할까요?

- **주로 Google AntiGravity 2.0에서 작업하시나요?** [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2)를 설치하세요 — **CrossMem이 이미 기본 내장**되어 있으며, AntiGravity 12개 언어 UI, **127개 Marketplace 플러그인 & 71개 플러그인 README** 전체(`11,196`개 키 + 11개 지연 오프라인 팩), 실시간 네이티브 IDE 테마 / CrossMem 기본 테마 전환기, 듀얼 `5h/1w` 할당량 바, 채팅 너비 프리셋, Wrapped 2026, 재시작 없는 핫 백엔드 핸드오프(Hot Backend Handoff)까지 함께 제공됩니다.
- **OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE 또는 Cursor에서 작업하시나요** *(또는 이들과 AntiGravity 간에 메모리를 공유하고 싶으신가요)*? 아래의 **CrossMem**을 설치하세요. 두 도구 모두 정확히 동일한 `~/.crossmem/memory.db` 브레인과 1:1 동일한 인터페이스를 공유합니다.

### ✨ 최신 주요 하이라이트 *(전체 변경 이력은 [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases) 참고)*
- **Day-1 `Gemini Decision 2` + 듀얼 20K 무료 일일 한도 & IDE별 개별 제어:** `When2Call` 레이더, 검색 리랭크(상위 24개), 스마트 `/compact`(`choice` + 보정된 `confidence`), 멀티모달 **Media Gate**, 수면 모순·오래된 결함 감사를 **`gemini-decision-2`**(실제 카드 106개 기준 `665 ms` vs `1,175 ms`, `1.77x` 더 빠름)로 업그레이드하고 **`gemini-decision-1`** 자동 폴백(**키당 하루 최대 20,000 req 무료**)을 지원합니다. 또한 IDE별 모듈 토글 + 작업별 12개 언어 **`Off`** 옵션([@Vldmrkh](https://github.com/Vldmrkh)의 [Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12)), 단축키 재클릭 시 트레이에서 창 복원, `vectors.db` 자동 복구 기능을 추가했습니다.
- **macOS `ChatGPT.app` Codex 감지 및 네이티브 단축키([@MrRay57](https://github.com/MrRay57)의 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)):** `ChatGPT.app` 내부에 번들된 최신 macOS OpenAI Codex 빌드를 감지 및 실행하고, AppleScript 앱 이름 이스케이프를 강화했으며, 5개 IDE 전체에서 macOS 네이티브 `⌘⇧F` 검색 단축키를 표시하고, AntiGravity Features와 동기화되는 12개 언어 위젯 테마 설정(`IDE 테마 / CrossMem 기본값`)을 추가했습니다.
- **로컬 ONNX 추론 브로커, 스트리밍 CLI 워치독 및 100% 통합 12개 언어 UI:** 5개 IDE 전체의 병렬 시맨틱 검색 요청이 Core Daemon(`127.0.0.1:39229`, 64개 상한, 대기 중인 쿼리가 타임아웃되지 않도록 큐 타이머 일시정지) 내 단일 FIFO 큐를 공유합니다. CLI 프로바이더는 고정 시간 타임아웃 대신 스트리밍 활동 하트비트를 사용하며, Claude Code/Desktop은 베타에서 정식(Primary) 지원으로 승격되었고, CI 린터가 12개 UI 언어 전체의 100% 커버리지를 보장합니다.
- **60초 활성화, 수면 통합(«Tidy Memory»), 모순 가드 및 오프라인 PDF/Office 검색:** 어디든 무료 Gemini API 키를 추가하면 `every_turn` 메모리와 `gemini-decision-2` 리랭킹이 자동 활성화됩니다. 비어 있는 프로젝트 메모리에는 빠른 시작 카드와 원클릭 **«최근 5개 채팅에서 구축(~20초)»**이 표시되며, **Tidy Memory**는 오래된 계획 보관, 중복 병합, 모순·오래된 결함 감사, 누락된 `linked_files` 감지를 **원클릭 실행 취소**와 함께 안전하게 처리합니다. **모순 가드(Contradiction Guard)**는 고정된 규칙 위반을 높은 정밀도(`~98–99%`)로 포착하며, 오프라인 CPU 파싱은 API 키 없이 **PDF, DOCX, XLSX, HTML, CSV, Markdown/Obsidian** 파일을 색인합니다.
- **실환경 측정 효과(블라인드 A/B 벤치마크):** 실제 멀티 IDE 프로젝트에서 CrossMem Project Memory는 정확한 사실 회상률을 **0%**(미지원 환각)에서 **약 90%**로 끌어올렸으며, 스마트 `/compact`는 기본 `/compact` 대비 **38.5/40 vs 14/40** 점수를 기록하면서도 검색 지연 시간을 **`<50 ms`** 미만으로 유지했습니다.

<details>
<summary>📜 이전 주요 마일스톤</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) & BGE-M3 1024d:** 기본 오프라인 CPU 시맨틱 검색을 `EmbeddingGemma 2`(`~180 MB` `q4`, `768d`, `8,192` 토큰, 백그라운드 자동 준비) 및 `BGE-M3 568M`(`~545 MB` `q8`, `1,024d`)으로 업그레이드하고 `e5-small`을 종료했습니다.
- **전체 컨텍스트 스마트 `/compact` & 실시간 `/smartcompact` 슬래시 메뉴:** AI가 엄선한 `KEEP / BRIEF / SILENTLY OMIT` 프롬프트를 잘림 없이 전달하고, 대용량 Codex 핸드오프는 `.crossmem/compact-handoff.md`로 자동 분리하며, Chronicle 카드에 대한 Ollama GPU 벡터 검색을 지원합니다([@Vldmrkh](https://github.com/Vldmrkh)의 [Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **옵트인 자가 진단 & 양방향 익명 답변:** 오프라인 6개 하위 시스템 자가 복구와 더불어 IDE 설정 내에서 익명 `#reportId` 개발자 답변을 받을 수 있는 엄격한 옵트인 이중 마스킹 버그 리포트를 지원합니다.
- **5개 IDE 동등 지원, Kiro 파서 & 로컬 지식 미러:** [@Vldmrkh](https://github.com/Vldmrkh)의 Kiro IDE 증분 파서([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) 및 Claude `Stop` 훅 수정([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), 실시간 4상태 Codex `hooks/list` Trust 검증, Obsidian `.md` 실시간 감시 + 선택적 Git/Obsidian 미러(`_kb-index.md`), 오버레이 없는 MCP + WebUI 모드(`--no-overlay`), `claude-mem` / Markdown 원샷 임포터를 제공합니다.

</details>

---

## ⚡ 빠른 설치

### 방법 1 — 터미널 불필요 (아무 AI 채팅에 메시지 1개 붙여넣기)
아래 문구를 **Codex**, **Claude Code**, **OpenCode**, **Cursor** 또는 **AntiGravity**에 붙여넣으세요:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 방법 2 — 터미널 1줄 설치
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**요구 사항:** Node.js **`>= 22.5.0`** (내장 `node:sqlite` 사용, C++ 네이티브 애드온 없음, 런타임 의존성은 `@modelcontextprotocol/sdk`와 `zod` 2개뿐). 설치 후 IDE를 한 번 재시작하세요.

---

## 🚦 첫 실행 동작 흐름 (즉시 작동하는 기능 vs 60초 AI 설정)

기대 동작을 100% 투명하게 구분하기 위해 CrossMem은 **두 개의 계층**으로 깔끔하게 나뉩니다:

| 계층 | API 키 / AI 필요 여부 | 작동하는 기능 |
| :--- | :---: | :--- |
| **설치 직후 바로 사용 (즉시)** | **불필요 (`0` 키)** | `<50 ms` 크로스 IDE 검색(`FTS5 BM25+` + 관계 그래프 + 로컬 CPU `EmbeddingGemma 2` 벡터), 로컬 **PDF/DOCX/XLSX/Markdown** 색인, 실시간 Context X-Ray(`%`), 로컬 채팅 북마크, Codex `5h/1w` 할당량 HUD, 12개 언어 UI, Wrapped 2026, 오프라인 자가 진단. |
| **AI 메모리 & 압축 (60초 설정)** | **필요** *(무료 Gemini API, IDE CLI 또는 로컬 Ollama)* | **자동 프로젝트 메모리(«Chronicle»)**의 프로젝트 카드 캡처 및 주입, **수면 통합(«Tidy Memory»)**, **선제적 모순 가드**, **대화형 스마트 `/compact`**, `~0.3 s` **정밀 검색 리랭크**(`gemini-decision-2` + `gemini-decision-1` 예비). |

### 단계별 첫 실행 가이드
1. **설치 스크립트를 한 번 실행하세요:** 설치된 IDE(`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`)를 자동 감지하고, 읽기 전용 MCP 설정과 훅을 기록하며(백업 포함), 초기 오프라인 SQLite 인덱스를 구축하고, 로컬 Core Daemon(`127.0.0.1:39229`)을 시작한 뒤 신규 설치 시 **설정 마법사(Setup Wizard)**를 엽니다.
2. **설정 마법사에서 워크플로를 선택하세요:**
   - **자동 메모리 *(권장)*:** **무료 Google Gemini API 키**를 붙여넣거나(IDE 할당량 `0%` 소모, 30초 만에 자동 메모리 + `gemini-decision-2` 및 `gemini-decision-1` 예비를 통해 하루 최대 `20,000 req` 무료 리랭킹, `When2Call` 레이더 및 모순 가드 활성화), 감지된 **IDE CLI 구독**(`agy`, `codex`, `claude`, `gemini`)을 선택하거나, **로컬 Ollama / LM Studio**(`>= 8B` 권장, 100% 오프라인)를 연결하세요.
   - **요청 시에만 사용(On demand):** 메모리를 자동으로 주입하지 않으며, MCP로 명시적으로 요청할 때만 에이전트가 카드를 읽습니다.
   - **검색 및 위젯만 사용(`0` 키):** 로컬 CPU `EmbeddingGemma 2` 검색과 상단바 위젯을 활성 상태로 유지하면서 AI 메모리 설정 알림을 숨깁니다.

![CrossMem 첫 실행 설정 마법사 (ko)](../assets/previews/ko/wizard.webp)
*3단계 설정 마법사 1단계: IDE와 언어를 선택하고 자동 메모리, 요청 시 사용, 또는 검색 및 위젯만 사용 중 하나를 고릅니다.*

3. **기존 프로젝트를 원클릭으로 워밍업하세요:** **프로젝트 메모리**를 열고 **«최근 5개 채팅에서 구축(~20초)»**을 클릭하면 에이전트가 이전 결정 사항을 즉시 이어받습니다. 또는 바로 대화를 시작해 각 응답마다 카드가 자동 형성되는 것을 확인할 수 있습니다.
4. **하나의 깔끔한 메뉴에서 모든 것을 탐색하세요:** **CrossMem 메뉴**(IDE 상단바의 `i` / 슬라이더 아이콘 또는 `http://127.0.0.1:39229`)를 열어 실시간 자동 메모리 상태 확인, IDE 연결 관리, 위젯 조정, 진단 점검, Wrapped 2026 실행을 할 수 있습니다.

![CrossMem 통합 메뉴 (ko)](../assets/previews/ko/menu.webp)
*새롭게 디자인된 CrossMem 메뉴: 실시간 연결 상태(«자동 메모리 활성»), 버튼 및 위젯, 언어, 모델 및 키, 검색 및 소스, 진단, 업데이트, Wrapped 2026 및 설정 마법사.*

<details>
<summary>⚡ 원클릭 실행 단축키 (Codex Desktop, CLI, Claude, OpenCode & WebUI)</summary>

- **Codex Desktop (Windows 제로 패치 상단바):** `install.ps1`이 바탕 화면과 시작 메뉴에 **별도의** **`Codex (CrossMem)`** 바로가기를 생성합니다 — 기존 Codex 바로가기나 `WindowsApps` 파일은 **절대 수정하지 않습니다**. macOS에서는 `crossmem launch codex`로 실행합니다(독립 실행형 `Codex.app` 및 `ChatGPT.app` 모두 지원).
- **Codex CLI / 채팅 패널:** **`$crossmem`** 스킬 카드를 클릭하거나 `/prompts:crossmem`을 실행하거나 *"open CrossMem"*이라고 요청하세요.
- **Claude Code / Desktop:** **`/crossmem`** 또는 **`/crossmem-chat`**을 입력하거나 `crossmem` MCP 프롬프트를 선택하세요.
- **OpenCode Desktop / CLI:** 네이티브 2행 상단바 위젯 + 호버 북마크 + 입력창 한도 HUD.
- **공유 Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (IDE 오버레이를 완전히 끄려면 `crossmem config --overlay off`).

</details>

---

## 🔍 1. 크로스 IDE 검색 (`<50 ms`) & 로컬 문서 색인

**왜 필요한가요?** 기본 IDE 검색은 단일 앱 내부만 볼 수 있고, AI 에이전트에게 원본 대화 로그를 grep 하게 하면 구독 할당량을 낭비하고 컨텍스트가 노이즈로 가득 찹니다. CrossMem은 채팅 기록, 프로젝트 메모리 카드, 로컬 **PDF, DOCX, XLSX, HTML, CSV, Markdown / Obsidian** 폴더를 SQLite(`~/.crossmem/memory.db`)에 색인하여 시크릿이 마스킹된 깔끔한 결과를 **`<50 ms`** 내에 반환합니다. 내장된 **Narrow-First `SKILL.md`**는 에이전트가 **현재 채팅 → 현재 프로젝트 → 선택한 외부 IDE** 순서로 검색하도록 안내합니다.

![5개 IDE와 로컬 문서를 아우르는 CrossMem 검색 (ko)](../assets/previews/ko/search.webp)
*메모리 카드, 멀티 IDE 채팅 턴(`AntiGravity · Codex · Claude · OpenCode · Kiro`), 로컬 `PDF / DOCX / Markdown` 파일을 범위, 화자 및 소스 필터와 함께 `<50 ms`로 검색합니다.*

### 조합 가능한 4계층 검색
- **1계층 — SQLite `FTS5 BM25+` (키 불필요, 즉시 실행):** 색인된 모든 대화, 카드, 문서에 대한 형태소 키워드 매칭.
- **2계층 — 관계 그래프 (`~3 ms`, 키 불필요):** 같은 파일을 편집하거나 동일한 심볼을 다루거나 서로 인용한 채팅을 연결합니다.
- **3계층 — 공유 시맨틱 AI 벡터 (ONNX 브로커를 통한 단일 PC 인덱스):** RAM 중복 급증 없이 의미와 유의어로 검색합니다(예: `"email"` 검색 시 `"mail"` / `"이메일"` 일치):
  - **100% 오프라인 CPU (기본값):** `EmbeddingGemma 2`(`~180 MB` `q4`, `768d`, `8K` 컨텍스트, 자동 준비) 또는 `BGE-M3 568M`(`~545 MB` `q8`, `1,024d`).
  - **100% 오프라인 GPU:** `Ollama`(`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **클라우드 API:** `Gemini API`(`gemini-embedding-001`, `768d`).
- **4계층 — 정밀 리랭크 (상위 24개 부스트):** 상위 24개 후보를 **무료 `gemini-decision-2`(`~0.3 s`, 출력 토큰 `0`, `gemini-decision-1` 자동 폴백)**, **오프라인 `Ollama`**, 또는 빠른 **API LLM**으로 재정렬합니다 — `5h/1w` CLI 할당량은 절대 소모하지 않습니다.

---

## 🧠 2. 프로젝트 메모리 «Chronicle», 수면 통합 & 채팅 브랜치

**왜 필요한가요?** 새 채팅은 어제의 아키텍처 규칙을 잊어버리고, 긴 스레드는 수천 줄의 도구 출력 아래에 핵심 제약 사항을 파묻어 버립니다. **Chronicle**은 토큰 효율적인 **3개 평면**에 살아 있는 버전 관리 지식 카드를 유지합니다:
- **`Focus`** — 전체 L3 사실, 제약 조건, 근거 및 파일 경로를 에이전트에게 명확하게 전달.
- **`Background`** — 주변 컨텍스트를 위한 간결한 1~2줄 요약.
- **`Later` & `Archive`** — 제목만 유지(`~0` 토큰) 또는 `0` 토큰으로 대기하다가, **과거 주제를 다시 언급하는 순간 턴 직전에 자동으로 되살아납니다**.

델타 훅(`PreInvocation` + `Stop`)은 변경이 없는 턴에서는 **추가 토큰 0**을 주입하며, 최종 응답 후 백그라운드에서 카드를 갱신합니다.

![CrossMem 프로젝트 메모리 Chronicle (ko)](../assets/previews/ko/memory.webp)
*새롭게 개편된 프로젝트 메모리: 실시간 «자동 메모리» 상태, «AI가 보는 내용» 미리보기, `프로젝트 / 현재 채팅` 전환, `Focus / Background / Later / Archive` 평면 카운터, 5개 IDE 소스 필터, 고정된 규칙 및 «브랜치 병합».*

### 실제 멀티 프로젝트 & 멀티 IDE 엔지니어링을 위한 설계
- **네이티브 IDE 프로젝트 엔티티 & 엄격한 단독 채팅 격리:** `AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro` 전반에서 실제 프로젝트 ID를 읽어옵니다(0폴더, 멀티 폴더, 공유 폴더 프로젝트 지원). 프로젝트가 없는 채팅은 명시적으로 연결하기 전까지 엄격하게 격리(`🔒 단독 채팅`)됩니다.
- **수면 통합(«Tidy Memory») + 원클릭 실행 취소:** 구독 CLI 할당량을 전혀 쓰지 않고 수동 또는 유휴 시간에 메모리 정리를 안전하게 미리 보고 적용(완료된 계획 보관, 중복 카드 병합, 장황한 요약 압축, 디스크에서 누락된 `linked_files` 감지)할 수 있습니다.
- **선제적 모순 가드(Proactive Contradiction Guard):** `gemini-decision-2`(`~98–99%` 정밀도, 자동 `gemini-decision-1` 예비 포함)를 사용해 새로운 결정이 고정된 규칙과 충돌하거나 이전에 실패한 접근 방식을 반복하려 할 때 경고합니다.
- **프라이빗 채팅 브랜치 & `↗ 브랜치 병합`:** 공유 메모리를 오염시키지 않고 전용 **채팅 브랜치**에서 실험한 뒤, 준비되면 전체 수정 이력과 함께 카드 단위로 충돌을 검토(`교체`, `둘 다 유지`, `프로젝트 유지`, `건너뛰기`)할 수 있습니다.
- **선택적 Git / Obsidian 미러:** 직접 작성한 노트를 절대 덮어쓰지 않으면서 카드를 깔끔한 Markdown(`cards/*.md` + `[[wikilinks]]`가 포함된 `_kb-index.md`, `crossmem kb mirror --target .crossmem-kb --auto on`)으로 자동 미러링합니다.

---

## ✂️ 3. 대화형 스마트 `/compact` & 실시간 Context X-Ray

**왜 필요한가요?** 기본 IDE 압축은 내부를 볼 수 없는 블랙박스여서 아직 필요한 버그 세부 정보, 파일 경로, 규칙까지 지워버리는 경우가 많습니다.
- **실시간 Context X-Ray:** 상단바에 항상 표시되는 컨텍스트 미터(`42%`)가 자동 압축이 실행되기 전에 점유율과 항목별 비중(`Base / Chat / Tools / Media`)을 보여줍니다.
- **대화형 핵심 명제 분류(`/smartcompact`) & 추천 근거(`i`):** 원자적 핵심 명제와 **지연 미디어 `L0` 설명**(SHA-256으로 중복 제거된 스크린샷, PDF, 오디오)을 추출하고, 각 항목이 *왜* `유지 / 요약 / 제외`로 추천되었는지 설명하는 **`i` 추천 근거 배지**(원클릭 **«잘못된 추천»** 피드백 포함)를 제공하며, 실시간 토큰 절감 미리보기(**`75–89%`** 감소)를 보여줍니다.
- **원클릭 전송 또는 압축:** 엄선한 핸드오프 브리프로 새 세션을 시작하거나 간결한 `/compact` 명령을 깔끔하게 전송합니다(용량이 큰 Codex 핸드오프는 `<workspace>/.crossmem/compact-handoff.md`에 안전하게 분리 저장되며 `.git/info/exclude`에 자동 등록됩니다).

![CrossMem 대화형 스마트 Compact (ko)](../assets/previews/ko/compact.webp)
*대화형 스마트 `/compact`: 실시간 `84.2k → 14.2k (≈−83%)` 절감 미터, 활성 라우팅 모델, 색상별 `Decision / Rule / Active / Noise` 태그, 주제별 `유지 / 요약 / 제외` 버튼 및 원클릭 전송.*

---

## 🤖 4. 모델 허브 & 4가지 즉시 사용 가능한 엔진 프리셋

**모델 및 키**를 열어 IDE별 또는 5개 IDE 전체에 엔진을 자유롭게 조합하고, IDE 프로필별로 백그라운드 모듈을 켜고 끄거나, 개별 작업을 **`Off`**로 설정할 수 있습니다(12개 언어 지원). 모든 API 키는 엄격히 로컬에만 저장됩니다(`~/.crossmem/providers.json`, `0600` 권한).

![CrossMem 모델 및 키 허브 (ko)](../assets/previews/ko/models.webp)
*모델 및 키 허브: «모든 IDE 공용 설정 / Codex 전용» 토글, 무료 Gemini API 자동 캐스케이드, 로컬 Ollama GPU 서버, 웜 멀티플렉싱 구독 CLI 풀(`agy`, `codex`, `claude`, `gemini`).*

| 프리셋 | 연결 대상 | IDE 할당량 사용 | 제공 기능 |
| :--- | :--- | :---: | :--- |
| **1. 제로 키 오프라인** *(기본값)* | 없음 | `0%` | `<50 ms` FTS5 + 그래프 + CPU `EmbeddingGemma 2` 검색, 로컬 PDF/DOCX/XLSX/Markdown 색인, Context X-Ray, 북마크, 12개 언어 UI. |
| **2. 무료 클라우드 (`0%` IDE 할당량)** | 무료 Google Gemini API 키 | **`0%`** | 위 기능 전체 + Chronicle 프로젝트 메모리, Tidy Memory, 모순 가드, 스마트 `/compact`, `~0.3 s` `gemini-decision-2` 리랭크(`gemini-decision-1` 예비 포함 하루 최대 `20,000 req`), SSE 실시간 하트비트 및 멀티 키 순환. |
| **3. 100% 프라이빗 로컬 PC** | 로컬 `Ollama` / `LM Studio` (`>= 8B`) | `0%` | 전체 AI 메모리, GPU 시맨틱 벡터(`bge-m3` / `qwen3-embedding`), 오프라인 리랭크 및 스마트 `/compact` — **외부로 전송되는 데이터 0바이트**. |
| **4. 콤보 탠덤 *(권장)*** | 무료 `Gemini Decision` + 구독 CLI(`agy`/`codex`/`claude`) 또는 API(`NVIDIA NIM` / OpenAI / Anthropic) | 최소 | 무료 `0.4 s` 레이더가 필터링과 리랭킹을 처리하고, 가장 강력한 모델은 웜 멀티플렉싱 CLI 브로커(최대 8개 동시 세션)를 통해 핵심 아키텍처 턴에서만 동작합니다. |

---

## 🔖 5. 북마크, 제로 패치 Codex 상단바, `5h/1w` 할당량 및 자가 진단

- **로컬 채팅별 북마크(`🔖`):** 대화 내 중요한 프롬프트나 답변을 표시해 두고 원클릭으로 바로 점프하세요(채팅별 엄격 격리, 즉시 실행 취소 지원).
- **제로 패치 Codex 상단바 & `5h/1w` 할당량 HUD:** Codex 바이너리를 전혀 패치하지 않고 채팅 입력창 바로 옆에 동일한 고정 상단바(`[🔍][📝][🔖][██%][i]`)와 실시간 5시간 / 주간 Codex 사용량 바를 표시합니다.
- **내장 자가 진단, 인증 상태 확인 & 옵트인 버그 리포트:** 6개 하위 시스템(데몬, SQLite DB, IDE 훅, 실제 CLI 로그인 / Ollama / API 키 인증 상태, 원클릭 `vectors.db` 자동 복구가 포함된 벡터, 정제된 로그)을 실시간 점검하고 로컬 오프라인으로 **원클릭 자동 복구**를 실행하거나, 선택적으로 이중 마스킹된 리포트(키, 경로, 채팅 텍스트 0%)를 제출해 설정 화면 내에서 익명 `#reportId` 답변을 받아볼 수 있습니다.
- **12개 네이티브 UI 언어 (`100%` CI 보호):** `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO` 간 즉시 전환.

---

## 🖥️ 플랫폼 및 IDE 지원 (솔직한 현황)

| 대상 | 상태 | 세부 사항 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **검증됨** | 매일 실전 테스트: Core Daemon, MCP, WebUI 및 `Codex (CrossMem)` 제로 패치 상단바 & `5h/1w` 할당량 HUD. |
| **macOS** | ✅ **검증됨 & CI 테스트 완료** | `macos-15` (Node 24)에서 CI 통과. `crossmem launch codex`를 통해 독립형 `Codex.app`과 `ChatGPT.app` 모두 지원([@MrRay57](https://github.com/MrRay57)의 [PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)). |
| **Linux** | ✅ **CI 테스트 완료** | `ubuntu-latest` (Node 22 & 24)에서 전체 자동화 테스트 통과. MCP, CLI, 훅 및 WebUI가 네이티브로 동작*(Codex 데스크톱 앱은 Win/macOS 전용)*. |
| **Google AntiGravity 2.0** | ✅ **Primary** | 네이티브 프로젝트 ID, Sidecar UI, 훅, 검색 및 Remote-SSH `plugin://` MCP App 지원(AntiGravity Features에 내장). |
| **OpenAI Codex Desktop & CLI** | ✅ **Primary** | 네이티브 프로젝트 ID, `$crossmem` 스킬, 제로 패치 상단바 + `5h/1w` 할당량 HUD, `.turn-action-controls` 북마크 및 실시간 4상태 `hooks/list` Trust 검증. |
| **Claude Code / Claude Desktop** | ✅ **Primary** | JSONL 세션 파서, MCP 서버(`memory_*`), `/crossmem` + `/crossmem-chat` 명령 및 실환경 검증된 `UserPromptSubmit` / `Stop` 훅([@Vldmrkh](https://github.com/Vldmrkh)의 [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)). |
| **OpenCode Desktop & CLI** | ✅ **Primary** | 네이티브 `opencode.db` SQLite 파서, `opencode.json` MCP, 플러그인 훅, 되돌릴 수 있는 실시간 상단바 위젯 + 북마크 + 한도 HUD 및 75개 이상의 프로바이더에서 **벤더 종속 없음**. |
| **Kiro IDE / CLI** | 🧪 **Beta** | `~/.kiro/sessions/` 증분 파서, `workflow-step` 서브에이전트 링크, 시크릿 마스킹 및 MCP·훅 설정([@Vldmrkh](https://github.com/Vldmrkh)의 [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)). |

---

## 🏗️ 아키텍처, 9가지 MCP 도구 & CLI 레퍼런스

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(읽기 전용)"] --> IDX["증분 파서\n(네이티브 ID + 시크릿 마스킹)"]
  CDX["Codex Desktop / CLI\n(읽기 전용)"] --> IDX
  CLD["Claude Code / Desktop\n(읽기 전용)"] --> IDX
  OC["OpenCode / Kiro / 로컬 문서\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 그래프 · Chronicle · 미디어")]
  DB --> MCP["9가지 명시적 MCP 도구 + SEP-1865 UI\n(엄격한 IDE 호스트 격리)"]
  DB --> WEB["통합 1-in-1 UI & ONNX 브로커\nCodex 상단바 · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["델타 전용 PreInvocation & Stop 훅\n(변경 없는 턴은 0 토큰)"]
  LLM["선택적 AI\nGemini SSE · 웜 CLI 풀 · Ollama · NVIDIA NIM · OpenAI · Claude"] -. 옵트인 .-> DB
```

<details>
<summary>🛠️ 9가지 MCP 도구, CLI 레퍼런스 & 수동 MCP 설정</summary>

| MCP 도구 | 용도 |
| :--- | :--- |
| `memory_app_open` | 현재 IDE와 채팅에 엄격히 바인딩된 네이티브 1-in-1 CrossMem MCP App UI(`ui://crossmem/dashboard.html`) 열기 |
| `memory_search` | `<50 ms` 크로스 IDE 검색(`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | 엄격한 총 `maxChars` 예산(기본 `12,000`자) 내에서 정확한 대화 턴 읽기 |
| `memory_related` | 크로스 IDE IDF 관계 그래프(공유 파일/심볼/인용) + 병렬 활성 채팅 조회 |
| `memory_showcase` | 3평면 Chronicle 쇼케이스(`compact \| balanced \| deep`) 또는 단일 카드 무손실 L3 `focusItemId` 조회 |
| `memory_save` | 버전 관리되는 Chronicle 카드 생성, 보강, 상태 변경, `supersedesTopicId`, `pin` 또는 `undo` |
| `memory_media` | 스크린샷, PDF, 오디오 및 문서용 지연 멀티모달 인덱스(`search`, `get_l1`, `register`) |
| `memory_pipeline` | 엄격히 선언적인 JSON 배치 실행(`search → related → read_turns → filter → project_fields`, **`eval` 없음**) |
| `memory_status` | IDE별 인덱스 통계, 감지된 데스크톱 앱, 프로바이더 상태(시크릿 노출 없음) 및 `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP 서버 시작
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229에서 로컬 Web UI 열기
node ~/.crossmem/app/bin/crossmem.js wizard          # 60초 설정 마법사 다시 열기
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP 및 SKILL.md 변경 사항 미리보기
node ~/.crossmem/app/bin/crossmem.js setup           # 설치된 IDE 자동 구성 (백업 포함)
node ~/.crossmem/app/bin/crossmem.js index           # 모든 IDE 및 문서 증분 로컬 색인
node ~/.crossmem/app/bin/crossmem.js status          # DB 통계, 감지된 IDE, 프로바이더 요약 확인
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

## 🔒 개인정보 보호 및 보안

- **Localhost 전용:** WebUI 및 Core Daemon은 Content-Security-Policy 및 교차 출처 CSRF 검사와 함께 `127.0.0.1`에만 바인딩됩니다.
- **텔레메트리 없음, 클라우드 DB 없음:** 모든 데이터는 `~/.crossmem/`에 보관됩니다(API 키는 `0600` 권한의 `providers.json`에 저장되며 절대 외부로 반환되지 않습니다).
- **내장 시크릿 마스킹:** `AIza...`, `sk-...`, `ghp_...`, URL 자격 증명, 개인 키 및 대용량 `base64` 페이로드를 자동으로 가립니다.
- **코드 실행 프리미티브 제로:** `eval`, `new Function`, `node:vm`, `shell: true`를 전혀 사용하지 않습니다.
- **검증된 CI:** **Linux, Windows, macOS** (Node 22 & 24)에서 `610+`개 자동화 단위 테스트 + 6개 헤드리스 Chromium Playwright E2E 스위트 + 리소스 누수 감사를 통과했습니다.

---

## 🤝 기여자 및 커뮤니티

CrossMem은 일상 업무에서 테스트하고, PR을 보내며, 날카로운 진단 결과를 공유해 주시는 엔지니어분들 덕분에 성장합니다:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — CrossMem 첫 외부 코드 기여자: Claude Code의 `Stop` 훅 수정(`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), 증분 **Kiro IDE** 파서 구축([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), 시맨틱 카드 검색 + Ollama GPU 레이더 주도([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — `ChatGPT.app` 내부의 macOS Codex Desktop 감지([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), 네이티브 AntiGravity 테마 팔레트 및 macOS `⌘⇧F` 단축키([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)), Wrapped 2026 아이디어.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — AntiGravity 2.40+ Remote-SSH의 `remoteWindowSecurity.js` 루프백 필터링 근본 원인 규명([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **커뮤니티 아이디어 & 현장 진단:** `@KvantMiloserdiya` (OpenCode & 벤더 종속 없음), `ArkadiyShuvaev` (`.md` / Obsidian 폴더 & `_kb-index.md` 미러), `Rub_paul` (오버레이 없는 MCP + Web UI 모드), `Kernell` (`claude-mem` 임포터), `Del137` (OpenCode + Basalt 실환경 테스트, `crossmem mcp` & `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) & `Varim` (작업별 로컬 `OpenAI / Ollama` 고정 & 오프라인 레이더 라우팅), `Nilesh Sharma` (`maxChars` 턴 읽기 예산).

PR과 새로운 IDE 파서 기여는 언제나 환영합니다!

---

## 💜 후원 및 기부

**CrossMem**이 매일 AntiGravity, Codex, Claude, OpenCode, Kiro에서 여러분의 시간을 아껴주고 있다면 ⭐ **GitHub Star**를 눌러주시거나 개발을 후원해 주세요:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 은행 카드 (웹):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ 텔레그램 (카드 & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 암호화폐 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 라이선스

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
