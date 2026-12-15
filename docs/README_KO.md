# 🧠 CrossMem v1.8 — 모든 AI 코딩 앱을 위한 하나의 로컬 브레인

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-플랫폼-및-ide-지원-현황-솔직한-상태)
[![Languages](https://img.shields.io/badge/UI%20언어-12-8b5cf6.svg)](#-4-채팅-북마크-제로-패치-codex-상단-바-5h1w-한도-hud-및-12개-언어)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20바이너리-읽기%20전용%20(제로%20패치)-8b5cf6.svg)](#-개인정보-보호-및-보안)
[![Donate Tribute](https://img.shields.io/badge/💜_후원하기-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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

> **AntiGravity 2.0, OpenAI Codex, Claude Code에 하나의 초고속 로컬 메모리(`~/.crossmem/memory.db`)를 연결하세요 — `<50 ms` 크로스 IDE 검색, 구조화된 프로젝트 메모리(«Chronicle»), 대화형 스마트 `/compact`, 로컬 채팅 북마크를 12개 언어 통합 UI 하나로 제공합니다. 클라우드 동기화 없음, 텔레메트리 없음, 바이너리 패치 없음.**

---

## 🧭 AntiGravity Features vs CrossMem — 무엇을 설치해야 할까요?

- **주로 Google AntiGravity 2.0에서 작업하시나요?** [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2)를 설치하세요 — **CrossMem v1.8이 이미 기본 내장**되어 있으며, AntiGravity 12개 언어 UI 번역, 듀얼 `5h/1w` 한도 바, 채팅 너비 프리셋, Wrapped 2026, 재시작 없는 핫 백엔드 핸드오프까지 함께 제공됩니다.
- **OpenAI Codex Desktop / CLI, Claude Code / Desktop 또는 Cursor에서 작업하시나요** *(또는 이들과 AntiGravity 간에 메모리를 공유하고 싶으신가요)*? 아래의 **CrossMem v1.8**을 설치하세요. 두 도구 모두 정확히 동일한 로컬 데이터베이스(`~/.crossmem/memory.db`)를 읽고 쓰며 1:1 동일한 인터페이스를 공유합니다.

## 🖥️ 플랫폼 및 IDE 지원 현황 (솔직한 상태)

| 대상 | 상태 | 세부 사항 |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **실사용 검증됨** | 매일 실전 테스트 중: Core Daemon, MCP, WebUI 및 `Codex (CrossMem)` 제로 패치 상단 바 & `5h/1w` 한도 HUD. |
| **macOS** | 🧪 **CI 테스트 통과** | `macos-latest` (Node 22/24)에서 자동 테스트 스위트 통과. Codex Desktop 상단 바는 `crossmem launch codex` CLI로 실행 *(실제 Mac UI 클릭 피드백 환영합니다!)*. |
| **Linux** | 🧪 **CI 테스트 통과** | `ubuntu-latest` (Node 22/24)에서 자동 테스트 스위트 통과. MCP, CLI, WebUI가 네이티브로 동작 *(OpenAI Codex Desktop 앱은 Windows/macOS 전용)*. |
| **Google AntiGravity 2.0** | ✅ **실사용 검증됨** | 네이티브 프로젝트 ID, Sidecar UI, 훅 및 검색 실사용 검증 완료 (AntiGravity Features에도 내장). |
| **OpenAI Codex Desktop & CLI** | ✅ **실사용 검증됨** | 네이티브 프로젝트 ID, `$crossmem` 스킬, 제로 패치 고정 상단 바 + `5h/1w` 한도 HUD 실사용 검증 완료. |
| **Claude Desktop / Claude Code** | 🧪 **베타 — 커뮤니티 테스터 환영!** | JSONL 세션 파서, MCP 서버(`memory_*`), `/crossmem` 스킬이 구현되고 유닛 테스트를 통과했지만, **아직 유료 Claude 구독 환경에서 실사용 검증은 완료되지 않았습니다**. Claude Code / Desktop을 사용 중이시라면 어떤 피드백이든 [Issue로 공유](https://github.com/WiseYaroslav28/crossmem/issues)해 주세요! |

---

## ⚡ 빠른 설치

### 방법 1 — 터미널 없이 설치 (아무 AI 채팅에 메시지 1개 붙여넣기)
아래 문구를 **Codex**, **Claude Code**, **Cursor** 또는 **AntiGravity**에 붙여넣으세요:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 방법 2 — 터미널 1줄 설치
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 및 Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**요구 사항:** Node.js **`>= 22.5.0`** (내장 `node:sqlite` 사용, C++ 네이티브 애드온 없음, 런타임 의존성은 `@modelcontextprotocol/sdk`와 `zod` 단 2개). 설치 후 IDE를 한 번 재시작하세요.

<details>
<summary>⚡ 원클릭 실행 바로가기 (Codex Desktop, CLI, Claude & WebUI)</summary>

- **Codex Desktop (Windows 제로 패치 상단 바):** `install.ps1`이 바탕화면과 시작 메뉴에 **별도의** **`Codex (CrossMem)`** 바로가기를 생성합니다 — 기존 Codex 바로가기와 `WindowsApps` 파일은 **절대 수정되지 않습니다**. 이 바로가기로 실행하면 공식 Codex가 1:1 헤더(`[🔍][📝][🔖][██%][i]`)와 하단 `5h/1w` 한도 HUD가 포함된 상태로 열립니다 (`100%` 채팅 너비 유지). *(수동 실행: `crossmem shortcut codex`, `crossmem launch codex`, Codex++ 사용자는 `crossmem setup --codexpp`.)*
- **Codex CLI / 채팅 패널:** **`$crossmem`** 스킬 카드를 클릭하거나 `/prompts:crossmem`을 실행하거나 *"CrossMem 열어줘"*라고 요청하세요.
- **Claude Code / Desktop *(베타)*:** **`/crossmem`**을 입력하거나 `crossmem` MCP 프롬프트를 선택하세요.
- **공유 Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (또는 `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. 유연한 크로스 IDE 검색 (`<50 ms`) — 한도 소모 없이 과거 결정 즉시 찾기

**기본 검색보다 뛰어난 이유:** IDE 내장 검색은 단일 앱만 볼 수 있고, AI 에이전트가 원본 대화 로그를 직접 grep 하도록 두면 구독 한도를 낭비하고 컨텍스트 창이 노이즈로 가득 찹니다. CrossMem은 로컬 로그를 SQLite에 한 번만 인덱싱하여 비밀 정보가 마스킹된 깔끔한 결과를 **`<50 ms`** 만에 반환합니다. 더욱이 내장된 **Narrow-First `SKILL.md`**가 에이전트에게 **현재 채팅 → 프로젝트 → 선택한 외부 IDE** 순으로 좁혀서 검색하도록 안내해 결과의 정확도를 극대화합니다.

![CrossMem v1.8 검색 (ko)](../assets/previews/ko/search.webp)
*`전체 채팅 / 프로젝트 / 현재 채팅` 범위, `AGY · Codex · Claude` 다중 선택, 화자 필터(`나 / AI`), 서브에이전트 토글을 지원하는 `<50 ms` 초고속 검색.*

### 검색 레이어 확장 및 조합 방법
- **즉시 동작 (키 `0`개, `100%` 오프라인):** **SQLite `FTS5 BM25+`**(형태소 스테밍) + **관계 그래프(`~3 ms`)**가 같은 파일을 수정했거나 동일한 코드 심볼을 다루었거나 서로 인용한 채팅을 자동으로 연결합니다.
- **의미·동의어 검색 추가 (시맨틱 벡터):** 모든 IDE가 함께 쓰는 **PC 공용 단일 벡터 인덱스**를 켜세요 (프로세스 간 잠금으로 중복 모델 로드와 RAM 급증 방지):
  - **100% 오프라인 CPU:** `ONNX` (빠른 `EmbeddingGemma 2` `180 MB` 또는 고정밀 `BGE-M3 1024d` `545 MB`)
  - **100% 오프라인 GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **클라우드 API:** `Gemini API` (`gemini-embedding-001`, 768d)
- **상위 12개 정확도 부스트 (정밀 리랭크):** **무료 `Gemini Decision` (`~0.3초`, 출력 토큰 `0`)**, **100% 오프라인 `Ollama`**, 또는 빠른 **`API LLM`**으로 상위 결과를 재정렬합니다. 리랭크는 `5h/1w` CLI 구독 한도를 **절대 소모하지 않습니다**.
- **IDE별 개인정보 및 경계 제어:** 앱마다 각 레이어를 개별 토글(`profiles.agy | codex | claude`)하거나 **`모든 IDE에 적용`**을 클릭하세요. 엄격한 격리를 원한다면 검색 설정에서 외부 IDE 체크를 해제해 각 앱을 자체 샌드박스 안에 유지할 수 있습니다.

![CrossMem v1.8 검색 설정 (ko)](../assets/previews/ko/search-settings.webp)
*IDE별 검색 토글(`BM25+`, `그래프`, `AI 벡터`, `리랭크`), 교체 가능한 `ONNX / Ollama / Gemini` 공용 벡터 인덱스 및 엄격한 프로젝트 격리 제어.*

---

## 🧠 2. 프로젝트 메모리 «Chronicle» — 채팅과 IDE마다 맥락을 반복 설명하지 마세요

**매번 처음부터 새 채팅을 시작하는 것보다 나은 이유:** 새 채팅은 어제의 제약 조건을 잊어버리고, 긴 채팅은 수천 줄의 도구 로그 속에 핵심 규칙을 파묻어 버립니다. **Chronicle**은 프로젝트의 활성 목표, 결정 사항, 버그, 기각된 접근법을 **3개의 간결한 평면**으로 관리합니다:
- **`포커스`** — 핵심 L3 사실, 제약 조건, 파일 경로를 에이전트에게 명확하게 전체 전달.
- **`배경`** — 주변 맥락을 위한 1–2줄 간략 요약.
- **`나중에` 및 `보관함`** — 제목만(`~0` 토큰) 또는 `0` 토큰으로 유지하다가, 이전 주제를 다시 언급하는 순간 **프롬프트 직전에 자동으로 복원**.

델타 훅(`PreInvocation` + `Stop`)은 변동이 없는 턴에 **추가 토큰 0개**만 주입하며, 최종 응답 후 백그라운드에서 카드를 갱신합니다 (자동 추출기가 임시 작업을 멋대로 고정하는 일은 없습니다).

![CrossMem v1.8 통합 프로젝트 메모리 UI (ko)](../assets/previews/ko/unified.webp)
*Codex Desktop 내부의 1:1 고정 상단 바 프로젝트 메모리 — 네이티브 프로젝트, 포커스/배경/나중에 평면, 격리된 채팅 브랜치 및 쉬운 `?` 툴팁.*

### 실제 멀티 프로젝트 & 멀티 IDE 워크플로우를 위한 설계
- **네이티브 IDE 프로젝트 엔티티 (Project ID 기준):** AntiGravity(`agy:<uuid>`)와 Codex(`codex:<uuid>`)의 실제 프로젝트를 그대로 읽습니다. **폴더 0개 프로젝트**, **다중 폴더 프로젝트**, **한 디렉터리를 공유하는 여러 개별 프로젝트**를 관련 없는 작업과 섞지 않고 정확히 다룹니다.
- **독립 채팅 엄격 격리 (`🔒 독립 채팅`):** 프로젝트가 없는 채팅은 대화 단위로 엄격히 격리되어 교차 유출이 없습니다. 원할 때 언제든 독립 채팅을 실제 프로젝트나 폴더 0개 프로젝트에 연결(`manual_project_lock = 1`)할 수 있습니다.
- **채팅 브랜치 & `↗ 브랜치 병합 (N)`:** 프로젝트 내 아무 채팅이나 비공개 **채팅 브랜치**로 전환해 공유 메모리를 오염시키지 않고 과감한 실험을 진행하세요. 결과를 반영할 준비가 되면 **`↗ 브랜치 병합`**을 눌러 충돌을 확인하고 카드별로 선택(`프로젝트 카드 교체`, `둘 다 유지`, `프로젝트 카드 유지`, `건너뛰기`)할 수 있으며, 전체 개정 이력과 `supersedes` 링크가 보존됩니다.
- **크로스 IDE 공유 또는 엄격한 단일 IDE 격리:** `AntiGravity ↔ Codex ↔ Claude` 간 동일 저장소를 자동 연결(수동 연결/해제 지원)하거나, 단일 IDE에만 머물러야 하는 프로젝트는 크로스 IDE 연결을 끌 수 있습니다.

### Chronicle 구동 엔진 선택 (비용 · 개인정보 · 품질의 균형)
- **무료 & IDE 한도 `0%`:** 무료 Google Gemini API 키 풀 연결 (초고속 `gemini-decision-1` 레이더 + SSE 실시간 하트비트 스트리밍 + `408/503` 자동 모델 쿨다운).
- **100% 프라이빗 / 오프라인:** 로컬 **`Ollama` / `LM Studio`**에 연결 — 단 하나의 프롬프트도 PC 밖으로 나가지 않습니다.
- **API 키 없음 (최고 수준의 추론):** 기존 **구독 CLI (`agy`, `codex`, `claude`, `gemini`)**를 실시간 동적 모델 자동 탐색과 함께 사용 (오래된 하드코딩 모델 목록 없음).
- **콤보 탠덤 *(최적의 균형)*:** 무료 `gemini-decision-1`이 `~0.4초` 만에 일상 턴을 걸러내고(IDE 한도 `0%`), 실제로 중요한 결정이 나올 때만 강력한 CLI 또는 클라우드 API 모델을 호출합니다.

---

## ✂️ 3. 스마트 `/compact` & 컨텍스트 X-Ray — 맹목적인 기억 상실 없이 긴 채팅 압축

**기본 `/compact`보다 뛰어난 이유:** IDE 기본 압축은 속을 알 수 없는 블랙박스입니다 — 버튼을 누른 뒤 5분 뒤 꼭 필요한 API 엣지 케이스, 파일 경로, 기각된 방식이 날아가지 않았기를 바랄 뿐입니다.
- **실시간 컨텍스트 X-Ray:** 고정 상단 바에 상시 표시되는 컨텍스트 게이지(`██%`)로 IDE 자동 압축이 발동하기 전에 정확한 점유율을 파악합니다.
- **대화형 요점 선별:** 스마트 `/compact`가 원자적 핵심 요점과 **지연 로딩 미디어 `L0` 설명**(SHA-256 중복 제거된 스크린샷, PDF, 오디오)을 추출하면 **사용자가 주제별로 `전체 유지 / 1줄 요약 / 제외`를 직접 선택**하며 실시간 토큰 절감률(**`75–89%`** 절감)을 미리 볼 수 있습니다.
- **무손실 인계(Handoff) 옵션:** 깨끗한 새 세션에서 이어가고 싶으신가요? 선택한 요점만 담은 구조화된 Handoff 브리프를 클릭 한 번으로 복사하세요.
- **연결된 모든 AI 엔진과 호환:** 무료 Gemini API(IDE 한도 `0%`), 100% 오프라인 Ollama, OpenAI/Anthropic API 또는 구독 CLI 모두 지원합니다.

---

## 🔖 4. 채팅 북마크, 제로 패치 Codex 상단 바, `5h/1w` 한도 HUD 및 12개 언어

- **채팅별 로컬 북마크 (`🔖`):** 대화 도중 중요한 프롬프트나 에이전트 답변에 커서 옆 인라인 라벨로 바로 표시해 두고, 끝없는 스크롤 없이 핵심 코드나 결정으로 즉시 이동하세요. 북마크는 각 채팅에 엄격하게 로컬 보관됩니다.
- **어디서나 1:1 고정 상단 바 (`12`개 언어):** 하나의 공유 UI 엔진(`src/unified_ui.js`)이 **Codex Desktop 제로 패치 상단 바**, **MCP App (SEP-1865)**, **AntiGravity Sidecar**, **로컬 WebUI**(`127.0.0.1:39229`)를 구동합니다. 현재 활성 채팅에 엄격하게 바인딩되며 모든 옵션에 상세한 `?` 툴팁을 제공하고 **12개 언어**(`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`)를 즉시 전환할 수 있습니다.
- **상시 표시 `5h / 1w` 한도 HUD (Codex Desktop):** 설정을 뒤질 필요 없이 채팅 입력창 바로 옆에서 실제 5시간 및 주간 Codex 사용량 바를 확인하세요.

![CrossMem v1.8 모델 허브 및 실시간 CLI 탐색 (ko)](../assets/previews/ko/models.webp)
*무료 Gemini API 풀, 100% 오프라인 Ollama, 실시간 구독 CLI 자동 탐색, SSE 하트비트 스트리밍 및 알기 쉬운 `?` 툴팁을 갖춘 모델 허브.*

---

## ⚡ 바로 쓰는 4가지 엔진 프리셋 (빠른 선택)

| 프리셋 | 연결 항목 | IDE 한도 소모 | 제공 기능 |
| :--- | :--- | :---: | :--- |
| **1. 키 없는 오프라인** *(기본값)* | 없음 | `0%` | `<50 ms` FTS5 + 그래프 검색, ONNX 시맨틱 벡터(선택), 컨텍스트 X-Ray, 북마크, 미디어 메타데이터, 12개 언어 UI. |
| **2. 무료 클라우드 (IDE 한도 `0%`)** | 무료 Google Gemini API 키 (다중 키 가능) | **`0%`** | 위 기능 전체 + Chronicle 프로젝트 메모리, 스마트 `/compact`, `~0.3초` Decision 리랭크, SSE 실시간 하트비트 & 다중 키 풀. |
| **3. 100% 프라이빗 로컬 PC** | 로컬 `Ollama` / `LM Studio` | `0%` | 완전한 AI 메모리, GPU 시맨틱 벡터(`bge-m3`/`qwen3-embedding`), 오프라인 리랭크 & 스마트 `/compact` — **외부 전송 0바이트**. |
| **4. 콤보 탠덤 *(추천)*** | 무료 `Gemini Decision` + 구독 CLI 또는 API | 최소 | 무료 `0.4초` 레이더가 노이즈 필터링과 리랭크를 처리하고, 중요한 아키텍처 결정 턴에만 최강 CLI/API 모델을 실행. |

---

## 🏗️ 아키텍처, 9개 MCP 도구 및 CLI 레퍼런스

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 로그 및 프로젝트\n(읽기 전용)"] --> IDX["증분 파서\n(네이티브 ID + 비밀정보 마스킹)"]
  CDX["Codex Desktop SQLite 및 상태\n(읽기 전용)"] --> IDX
  CLD["Claude Desktop / Code (베타)\n(읽기 전용)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 그래프 · Chronicle · 미디어")]
  DB --> MCP["9개 명시적 MCP 도구 + SEP-1865 UI\n(엄격한 호스트 IDE 격리)"]
  DB --> WEB["1:1 통합 UI\nCodex 상단 바 · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["델타 전용 PreInvocation & Stop 훅\n(변동 없는 턴 0토큰)"]
  LLM["선택형 AI\nGemini SSE · CLI 풀 · Ollama · OpenAI · Claude"] -. 선택 활성화 .-> DB
```

| MCP 도구 | 용도 |
| :--- | :--- |
| `memory_app_open` | 현재 IDE와 채팅에 엄격히 바인딩된 네이티브 1:1 CrossMem MCP App UI(`ui://crossmem/dashboard.html`) 열기 |
| `memory_search` | `<50 ms` 크로스 IDE 검색 (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | 엄격한 총 글자 예산 `maxChars`로 정확한 대화 턴 읽기 (기본 `12,000`자, MCP 출력 오버플로 방지) |
| `memory_related` | 크로스 IDE IDF 관계 그래프 (공유 파일/심볼/인용) + 병렬 활성 채팅 조회 |
| `memory_showcase` | 3평면 Chronicle 쇼케이스 (`compact \| balanced \| deep`) 또는 `focusItemId`로 단일 카드 무손실 L3 조회 |
| `memory_save` | 버전 관리되는 Chronicle 카드 생성, 보강, 상태 변경, `supersedesTopicId`, `pin` 또는 `undo` |
| `memory_media` | 스크린샷, PDF, 오디오, 문서용 지연 로딩 멀티모달 인덱스 (`search`, `get_l1`, `register`) |
| `memory_pipeline` | 엄격히 선언적인 JSON 배치 실행 (`search → related → read_turns → filter → project_fields`, **`eval` 0개**) |
| `memory_status` | IDE별 인덱스 통계, 감지된 데스크톱 앱, 공급자 상태(비밀정보 0), `reindex` |

<details>
<summary>💻 CLI 레퍼런스 및 수동 MCP 설정</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP 서버 시작
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 에서 로컬 Web UI 열기
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP 및 SKILL.md 변경 사항 미리보기
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex, OpenCode 자동 설정 (백업 포함)
node ~/.crossmem/app/bin/crossmem.js index           # 모든 IDE 로컬 증분 인덱싱
node ~/.crossmem/app/bin/crossmem.js status          # DB 통계, 감지된 IDE, 공급자 요약 확인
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

- **로컬호스트 전용:** WebUI와 Core Daemon은 Content-Security-Policy 및 cross-origin CSRF 검사와 함께 `127.0.0.1`에만 엄격히 바인딩됩니다.
- **텔레메트리 없음, 클라우드 DB 없음:** 모든 데이터는 `~/.crossmem/`에 보관됩니다 (API 키는 `0600` 권한의 `providers.json`에 저장되며 외부로 절대 출력되지 않음).
- **내장 비밀정보 마스킹:** `AIza...`, `sk-...`, `ghp_...`, URL 자격 증명, 개인 키, 대용량 `base64` 페이로드를 자동 마스킹합니다.
- **동적 코드 실행 프리미티브 없음:** `eval`, `new Function`, `node:vm`, `shell: true`를 사용하지 않습니다.
- **CI 검증 완료:** **Linux, Windows, macOS** (Node 22 & 24)에서 `55+`개 자동 유닛 테스트 + Headless Chromium UI E2E + 리소스 누수 감사 통과.

---

## 🤝 기여자 및 커뮤니티

**[@Vldmrkh](https://github.com/Vldmrkh)**([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)**([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137`, **Arseniy** 님의 기여와 아이디어에 감사드립니다.

---

## 💜 후원 및 지원

**CrossMem**이 AntiGravity, Codex, Claude에서 매일 소중한 시간을 아껴주고 있다면 저장소에 ⭐ **GitHub Star**를 눌러주시거나 개발을 후원해 주세요:

[![Tribute Web으로 후원](https://img.shields.io/badge/💳_은행_카드_(글로벌)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Telegram으로 후원](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_및_카드-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 은행 카드 (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (카드 & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 암호화폐 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 라이선스

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
