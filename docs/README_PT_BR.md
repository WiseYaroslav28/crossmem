# 🧠 CrossMem v1.8 — Um único cérebro local para todos os seus apps de código com IA

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/plataforma-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-suporte-a-plataformas-e-ides-status-honesto)
[![Languages](https://img.shields.io/badge/idiomas%20da%20UI-12-8b5cf6.svg)](#-4-marcadores-de-chat-barra-superior-zero-patch-do-codex-cotas-5h1w-e-12-idiomas)
[![Zero Binary Patching](https://img.shields.io/badge/Binários%20das%20IDEs-Somente%20leitura%20(Zero%20patch)-8b5cf6.svg)](#-privacidade-e-segurança)
[![Donate Tribute](https://img.shields.io/badge/💜_Apoiar-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

<p align="center">
  <strong>🌐 Idiomas do README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <strong>Português (BR)</strong> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Instalador com 1 prompt (sem terminal)</a>
</p>

> **Dê ao AntiGravity 2.0, OpenAI Codex e Claude Code uma memória local ultrarrápida (`~/.crossmem/memory.db`) — busca entre IDEs em `<50 ms`, Memória de Projeto estruturada («Chronicle»), Smart `/compact` interativo e Marcadores de chat locais em uma interface com 12 idiomas. Zero nuvem, zero telemetria, zero patch em binários.**

---

## 🧭 AntiGravity Features vs. CrossMem — Qual você deve instalar?

- **Trabalha principalmente no Google AntiGravity 2.0?** Instale o [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **o CrossMem v1.8 já vem embutido nele**, além de tradução da UI do AntiGravity para 12 idiomas, barras duplas de cota `5h/1w`, presets de largura do chat, Wrapped 2026 e Hot Backend Handoff sem reiniciar.
- **Trabalha no OpenAI Codex Desktop / CLI, Claude Code / Desktop ou Cursor** *(ou compartilha memória entre eles e o AntiGravity)*? Instale o **CrossMem v1.8** abaixo. Ambas as ferramentas leem e escrevem exatamente no mesmo banco local (`~/.crossmem/memory.db`) e oferecem a mesma interface 1 para 1.

## 🖥️ Suporte a plataformas e IDEs (Status honesto)

| Alvo | Status | Detalhes |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verificado** | Testado diariamente em uso real: Core Daemon, MCP, WebUI, além do atalho `Codex (CrossMem)` com barra superior Zero-Patch e HUD de cotas `5h/1w`. |
| **macOS** | 🧪 **Testado em CI** | A suíte de testes automatizados passa em `macos-latest` (Node 22/24). A barra superior do Codex Desktop abre via CLI `crossmem launch codex` *(feedback de uso real no Mac é bem-vindo!)*. |
| **Linux** | 🧪 **Testado em CI** | A suíte de testes automatizados passa em `ubuntu-latest` (Node 22/24). MCP, CLI e WebUI rodam nativamente *(o app OpenAI Codex Desktop existe apenas para Windows/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Verificado** | IDs nativos de projeto, Sidecar UI, hooks e busca verificados ao vivo (também incluso no AntiGravity Features). |
| **OpenAI Codex Desktop e CLI** | ✅ **Verificado** | IDs nativos de projeto, skill `$crossmem`, barra superior fixa Zero-Patch + HUD de cotas `5h/1w` verificados ao vivo. |
| **Claude Desktop / Claude Code** | 🧪 **Beta — Testadores bem-vindos!** | O parser JSONL de sessões, o servidor MCP (`memory_*`) e a skill `/crossmem` estão implementados e cobertos por testes unitários, **mas ainda não foram testados ao vivo em uma assinatura paga do Claude**. Se você usa Claude Code / Desktop, [abra uma Issue](https://github.com/WiseYaroslav28/crossmem/issues) com seu feedback! |

---

## ⚡ Instalação rápida

### Opção 1 — Sem terminal (1 mensagem em qualquer chat de IA)
Cole isto no **Codex**, **Claude Code**, **Cursor** ou **AntiGravity**:
```text
Instale e configure o CrossMem seguindo https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opção 2 — Instalação em 1 linha no terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS e Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa `node:sqlite` embutido, zero addons nativos em C++, apenas 2 dependências de runtime: `@modelcontextprotocol/sdk` e `zod`). Reinicie sua IDE uma vez após instalar.

<details>
<summary>⚡ Atalhos de inicialização em 1 clique (Codex Desktop, CLI, Claude e WebUI)</summary>

- **Codex Desktop (Barra superior Zero-Patch no Windows):** o `install.ps1` cria um atalho **separado** **`Codex (CrossMem)`** na Área de Trabalho e no Menu Iniciar — seu atalho original do Codex e os arquivos de `WindowsApps` **nunca são modificados**. Ao abrir, ele inicia o Codex oficial com o cabeçalho 1 para 1 (`[🔍][📝][🔖][██%][i]`) e o HUD de cotas `5h/1w` na base (`100%` da largura do chat preservada). *(Manual: `crossmem shortcut codex`, `crossmem launch codex`, ou `crossmem setup --codexpp` para usuários do Codex++.)*
- **Codex CLI / Painel de chat:** clique no card da skill **`$crossmem`**, rode `/prompts:crossmem` ou peça *"abra o CrossMem"*.
- **Claude Code / Desktop *(Beta)*:** digite **`/crossmem`** ou escolha o prompt MCP `crossmem`.
- **Core Daemon compartilhado e WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (ou `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Busca flexível entre IDEs (`<50 ms`) — Encontre decisões passadas sem queimar cota

**Por que supera a busca nativa:** A busca embutida da IDE enxerga apenas um app, e deixar um agente de IA rodar `grep` manual em arquivos brutos de transcrição queima sua cota de assinatura e entope a janela de contexto com ruído. O CrossMem indexa seus logs locais uma única vez no SQLite e entrega resultados limpos, com segredos mascarados, em **`<50 ms`**. Melhor ainda: sua **`SKILL.md` Narrow-First** embutida ensina o agente a buscar **primeiro neste chat → depois neste projeto → e só então nas IDEs externas selecionadas**, mantendo os resultados cirúrgicos.

![Busca do CrossMem v1.8 (pt-BR)](../assets/previews/pt-BR/search.webp)
*Busca instantânea em `<50 ms` com escopo `Todos / Projeto / Só este chat`, seleção múltipla `AGY · Codex · Claude`, filtro de autor (`Você / IA`) e chave de subagentes.*

### Como turbinar e combinar camadas de busca
- **Funciona na hora (`0` chaves, `100%` offline):** **SQLite `FTS5 BM25+`** (radicalização morfológica) + **Grafo de relações (`~3 ms`)**, que conecta chats que editaram os mesmos arquivos, mexeram nos mesmos símbolos ou citaram uns aos outros.
- **Adicione busca por significado e sinônimos (Vetores semânticos):** Ative um **índice vetorial compartilhado no PC** para todas as IDEs (zero modelos duplicados ou picos de RAM graças ao lock entre processos):
  - **100% offline na CPU:** `ONNX` (`EmbeddingGemma 2` `180 MB` rápido ou `BGE-M3 1024d` `545 MB` preciso)
  - **100% offline na GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **API na nuvem:** `Gemini API` (`gemini-embedding-001`, 768d)
- **Adicione ganho de precisão no top 12 (Rerank de precisão):** Reordena os melhores resultados com **`Gemini Decision` grátis (`~0,3 s`, `0` tokens de saída)**, **`Ollama` 100% offline** ou um **`API LLM`** rápido. O Rerank **nunca** consome suas cotas CLI de `5h/1w`.
- **Controle privacidade e fronteiras por IDE:** Ative ou desative cada camada independentemente por app (`profiles.agy | codex | claude`) ou clique em **`Aplicar a todas as IDEs`**. Prefere isolamento total? Desmarque IDEs externas nas configurações de Busca e mantenha cada app na sua própria sandbox.

![Configurações de busca do CrossMem v1.8 (pt-BR)](../assets/previews/pt-BR/search-settings.webp)
*Chaves de busca por IDE (`BM25+`, `Grafo`, `Vetores IA`, `Rerank`), índice vetorial compartilhado plugável `ONNX / Ollama / Gemini` e controles rígidos de isolamento de projeto.*

---

## 🧠 2. Memória de Projeto «Chronicle» — Pare de repetir contexto entre chats e IDEs

**Por que supera começar todo chat do zero:** Chats novos esquecem as restrições de ontem, enquanto chats gigantes enterram regras críticas sob milhares de logs de ferramentas. O **Chronicle** mantém os objetivos ativos, decisões, bugs e caminhos descartados do projeto em **3 planos compactos**:
- **`Em foco`** — fatos L3 completos, restrições e caminhos de arquivo enviados com clareza ao agente.
- **`Em fundo`** — resumo de 1–2 linhas para contexto periférico.
- **`Depois` e `Arquivo`** — apenas título (`~0` tokens) ou `0` tokens, **trazidos automaticamente de volta logo antes do seu prompt** assim que você menciona um assunto antigo novamente.

Um hook delta (`PreInvocation` + `Stop`) injeta **0 tokens extras** em turnos sem alterações e atualiza os cards em segundo plano após a resposta final (cristalizadores automáticos nunca podem fixar tarefas temporárias por conta própria).

![UI unificada de Memória de Projeto CrossMem v1.8 (pt-BR)](../assets/previews/pt-BR/unified.webp)
*Memória de Projeto 1 para 1 com barra superior fixa dentro do Codex Desktop — projetos nativos, planos Em foco/Em fundo/Depois, Branches de chat isoladas e tooltips `?` em linguagem simples.*

### Feito para fluxos reais com múltiplos projetos e IDEs
- **Entidades nativas de projeto por IDE (por ID de projeto):** Lê projetos reais do AntiGravity (`agy:<uuid>`) e do Codex (`codex:<uuid>`). Lida com **projetos sem pasta**, **projetos multipasta** e **múltiplos projetos separados no mesmo diretório** sem jamais misturar trabalhos distintos.
- **Isolamento rigoroso de chats avulsos (`🔒 Chat autônomo`):** Chats sem projeto ficam estritamente isolados por conversa — zero vazamento entre chats. Vincule qualquer chat autônomo a um projeto real ou sem pasta (`manual_project_lock = 1`) quando quiser.
- **Branches de chat e `↗ Mesclar branch (N)`:** Mude qualquer chat dentro de um projeto para uma **Branch do chat** privada para testar ideias arriscadas sem poluir a memória compartilhada. Pronto para consolidar o resultado? Clique em **`↗ Mesclar branch`** para inspecionar conflitos e escolher por card (`Substituir card do projeto`, `Manter ambos`, `Manter card do projeto`, `Pular`) com histórico completo de revisões e links `supersedes`.
- **Compartilhamento entre IDEs ou isolamento estrito:** Vincula automaticamente repositórios correspondentes entre `AntiGravity ↔ Codex ↔ Claude` (além de Vincular/Desvincular manualmente), ou desligue os vínculos entre IDEs sempre que um projeto precisar ficar em uma única IDE.

### Como alimentar o Chronicle (escolha seu equilíbrio entre custo, privacidade e qualidade)
- **Grátis e `0%` de cota da IDE:** Conecte um pool gratuito de chaves da Google Gemini API (radar rápido `gemini-decision-1` + streaming SSE com heartbeat ao vivo + cooldown automático de modelo em erros `408/503`).
- **100% privado / isolado da rede:** Aponte o Chronicle para o **`Ollama` / `LM Studio`** local — nenhum prompt sai do seu computador.
- **Sem chaves de API (máximo raciocínio):** Use sua **CLI de assinatura (`agy`, `codex`, `claude`, `gemini`)** com autodescoberta dinâmica de modelos ao vivo (sem listas engessadas e desatualizadas).
- **Combo Tandem *(Melhor equilíbrio)*:** Deixe o `gemini-decision-1` gratuito filtrar turnos rotineiros em `~0,4 s` (`0%` de cota da IDE) e acione seu modelo forte de CLI ou API na nuvem apenas quando decisões reais acontecerem.

---

## ✂️ 3. Smart `/compact` e Raio-X de Contexto — Comprima chats longos sem amnésia cega

**Por que supera o `/compact` padrão:** A compactação nativa das IDEs é uma caixa-preta — você aciona e torce para ela não apagar justamente aquele edge case de API, caminho de arquivo ou abordagem descartada de que você vai precisar cinco minutos depois.
- **Raio-X de Contexto ao vivo:** Medidor de contexto sempre visível (`██%`) na barra superior fixa mostra o preenchimento exato antes de a IDE disparar a autocompactação.
- **Triagem interativa de teses:** O Smart `/compact` extrai teses atômicas **mais descrições sob demanda `L0` de mídia** (prints, PDFs, áudio deduplicados por SHA-256) para que **você escolha `Completo / 1 linha / Remover` por tópico** com prévia ao vivo da economia de tokens (**`75–89%`** de redução).
- **Opção de Handoff sem perdas:** Prefere começar uma sessão limpa? Copie um briefing estruturado de Handoff com exatamente as teses escolhidas em 1 clique.
- **Funciona com qualquer motor de IA conectado:** Gemini API grátis (`0%` de cota da IDE), Ollama 100% offline, OpenAI/Anthropic API ou CLI de assinatura.

---

## 🔖 4. Marcadores de chat, barra superior Zero-Patch do Codex, cotas `5h/1w` e 12 idiomas

- **Marcadores locais por chat (`🔖`):** Marque qualquer prompt chave ou resposta do agente direto na conversa com um rótulo inline ao lado do cursor — volte na hora para código ou decisões críticas sem rolagem infinita. Os marcadores ficam estritamente locais em cada chat.
- **Barra superior fixa 1 para 1 em todo lugar (`12` idiomas):** Um único motor de interface (`src/unified_ui.js`) alimenta a **Barra superior Zero-Patch do Codex Desktop**, a **MCP App (SEP-1865)**, o **AntiGravity Sidecar** e a **WebUI local** (`127.0.0.1:39229`) com vínculo estrito ao chat ativo e tooltips `?` detalhados em cada controle — alterne instantaneamente entre **12 idiomas** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **HUD de cotas `5h / 1w` sempre visível (Codex Desktop):** Veja as barras reais de uso de 5 horas e semanal do Codex bem ao lado da caixa de mensagem, sem caçar nas configurações.

![Hub de Modelos e descoberta CLI ao vivo do CrossMem v1.8 (pt-BR)](../assets/previews/pt-BR/models.webp)
*Hub de Modelos com pool gratuito de Gemini API, Ollama 100% offline, autodescoberta de CLI de assinatura ao vivo, streaming SSE heartbeat e tooltips `?` em linguagem direta.*

---

## ⚡ 4 presets de motor prontos para usar (Escolha rápida)

| Preset | O que você conecta | Cota de IDE usada | O que você ganha |
| :--- | :--- | :---: | :--- |
| **1. Offline sem chaves** *(Padrão)* | Nada | `0%` | Busca FTS5 + Grafo em `<50 ms`, vetores semânticos ONNX (opcional), Raio-X de Contexto, Marcadores, metadados de mídia, UI em 12 idiomas. |
| **2. Nuvem grátis (`0%` cota IDE)** | Chave(s) gratuita(s) Google Gemini API | **`0%`** | Tudo acima + Memória de Projeto Chronicle, Smart `/compact`, Decision Rerank em `~0,3 s`, SSE heartbeat ao vivo e pool multi-chaves. |
| **3. PC local 100% privado** | `Ollama` / `LM Studio` local | `0%` | Memória de IA completa, vetores semânticos na GPU (`bge-m3`/`qwen3-embedding`), Rerank offline e Smart `/compact` — **0 bytes saem da sua máquina**. |
| **4. Combo Tandem *(Recomendado)*** | `Gemini Decision` grátis + CLI de assinatura ou API | Mínima | Radar gratuito de `0,4 s` cuida do ruído e do reranking; seu modelo CLI/API mais forte só entra em decisões arquiteturais importantes. |

---

## 🏗️ Arquitetura, 9 ferramentas MCP e referência CLI

```mermaid
flowchart LR
  AGY["Logs e projetos do AntiGravity 2.0\n(somente leitura)"] --> IDX["Parser incremental\n(IDs nativos + Redator de segredos)"]
  CDX["SQLite e estado do Codex Desktop\n(somente leitura)"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n(somente leitura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Mídia")]
  DB --> MCP["9 ferramentas MCP explícitas + UI SEP-1865\n(isolamento estrito da IDE hospedeira)"]
  DB --> WEB["UI unificada 1 para 1\nBarra Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation e Stop\n(0 tokens em turnos sem mudança)"]
  LLM["IA opcional\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| Ferramenta MCP | Finalidade |
| :--- | :--- |
| `memory_app_open` | Abre a UI nativa 1 para 1 da MCP App do CrossMem (`ui://crossmem/dashboard.html`) vinculada estritamente à sua IDE e chat atuais |
| `memory_search` | Busca entre IDEs em `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lê turnos exatos da conversa com orçamento total estrito `maxChars` (padrão `12,000` caracteres, evita estouros de saída MCP) |
| `memory_related` | Grafo de relações IDF entre IDEs (arquivos/símbolos/citações compartilhados) + chats ativos em paralelo |
| `memory_showcase` | Vitrine Chronicle em 3 planos (`compact \| balanced \| deep`) ou card único L3 sem perdas via `focusItemId` |
| `memory_save` | Cria, enriquece, atualiza estado, `supersedesTopicId`, `pin` ou `undo` de um card Chronicle versionado |
| `memory_media` | Índice multimodal sob demanda (`search`, `get_l1`, `register`) para prints, PDFs, áudio e documentos |
| `memory_pipeline` | Lote JSON estritamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estatísticas de índice por IDE, apps Desktop detectados, status dos provedores (zero segredos) e `reindex` |

<details>
<summary>💻 Referência CLI e configuração manual do MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar servidor MCP via stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir Web UI local em http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Pré-visualizar alterações no MCP e SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configurar automaticamente AntiGravity, Codex e OpenCode (com backup)
node ~/.crossmem/app/bin/crossmem.js index           # Indexação local incremental em todas as IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estatísticas do BD, IDEs detectadas e resumo de provedores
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

## 🔒 Privacidade e segurança

- **Somente localhost:** WebUI e Core Daemon vinculam-se estritamente a `127.0.0.1` com Content-Security-Policy e verificações CSRF cross-origin.
- **Sem telemetria, sem banco na nuvem:** tudo permanece em `~/.crossmem/` (chaves de API em `providers.json` com permissão `0600`, nunca expostas de volta).
- **Redator de segredos embutido:** mascara `AIza...`, `sk-...`, `ghp_...`, credenciais em URLs, chaves privadas e payloads enormes em `base64`.
- **Zero primitivas de execução de código:** sem `eval`, `new Function`, `node:vm` ou `shell: true`.
- **CI verificado:** `55+` testes unitários automatizados + E2E de UI em Chromium headless + auditoria de vazamento de recursos em **Linux, Windows e macOS** (Node 22 e 24).

---

## 🤝 Contribuidores e comunidade

Agradecimentos especiais a **[@Vldmrkh](https://github.com/Vldmrkh)** ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)** ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137` e **Arseniy**.

---

## 💜 Apoiar e doar

Se o **CrossMem** economiza seu tempo todos os dias no AntiGravity, Codex e Claude, dê uma ⭐ **GitHub Star** ao repositório ou apoie o desenvolvimento:

[![Doar via Tribute Web](https://img.shields.io/badge/💳_Cartões_(Global_%26_CEI)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Doar via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_e_Cartões-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Cartões bancários (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cartões e Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licença

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
