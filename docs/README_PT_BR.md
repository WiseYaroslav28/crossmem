# 🧠 CrossMem — Um Único Cérebro Local para Todos os Seus Apps de Código com IA

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-suporte-a-plataformas-e-ides-status-honesto)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-favoritos-barra-superior-zero-patch-do-codex-cotas-5h1w-e-diagnósticos)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-privacidade-e-segurança)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Instalador de agente com 1 prompt (sem terminal)</a>
</p>

> **Dê ao Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode e Kiro IDE uma única memória local ultrarrápida (`~/.crossmem/memory.db`) — busca entre IDEs em `<50 ms` (chats, cards de memória e documentos locais em PDF/DOCX/XLSX/Markdown), Memória de Projeto estruturada («Chronicle»), Smart `/compact` interativo, Favoritos de chat locais e Autodiagnóstico em uma única interface com 12 idiomas. Zero banco na nuvem, zero telemetria, zero aprisionamento de fornecedor.**

---

## 🧭 AntiGravity Features vs. CrossMem — Qual Você Deve Instalar?

- **Trabalha principalmente no Google AntiGravity 2.0?** Instale o [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **o CrossMem já vem integrado dentro dele**, além da interface do AntiGravity em 12 idiomas, todos os **127 plugins do Marketplace e 71 READMEs de plugins** (`11.196` chaves + 11 pacotes offline sob demanda), alternador ao vivo Tema Nativo da IDE / Padrão CrossMem, barras duplas de cota `5h/1w`, presets de Largura do Chat, Wrapped 2026 e Hot Backend Handoff sem reiniciar.
- **Trabalha no OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE ou Cursor** *(ou compartilha memória entre eles e o AntiGravity)*? Instale o **CrossMem** abaixo. Ambas as ferramentas compartilham exatamente o mesmo cérebro `~/.crossmem/memory.db` e a mesma interface 1 para 1.

### ✨ Últimos Destaques *(veja o changelog completo em [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 `Gemini Decision 2` + 20 mil RPD gratuitos duplos e Controles por IDE:** Atualiza o Radar (`When2Call`), Reranqueamento de Busca (top-24), Smart `/compact` (`choice` + `confidence` calibrada), **Media Gate** multimodal e auditorias de contradições/defeitos obsoletos do Sono para o **`gemini-decision-2`** (`665 ms` vs. `1.175 ms` em 106 cards reais, `1,77x` mais rápido) com fallback automático para **`gemini-decision-1`** (até **20.000 req/dia gratuitas por chave**); adiciona alternadores de módulos por IDE + opção **`Off`** por tarefa em 12 idiomas ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) por [@Vldmrkh](https://github.com/Vldmrkh)), restauração da janela da bandeja ao clicar novamente no atalho e autorreparo de `vectors.db`.
- **Detecção do Codex em `ChatGPT.app` no macOS e atalhos nativos ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) por [@MrRay57](https://github.com/MrRay57)):** Detecta e inicia compilações mais recentes do OpenAI Codex no macOS embutidas no `ChatGPT.app`, reforça o escape de nomes de aplicativos no AppleScript, exibe atalhos nativos de busca `⌘⇧F` no macOS em todas as 5 IDEs e adiciona uma preferência de tema do widget em 12 idiomas (`Tema da IDE / Padrão CrossMem`) sincronizada com o AntiGravity Features.
- **Broker local de inferência ONNX, watchdog de CLI por streaming e UI 100% unificada em 12 idiomas:** Requisições paralelas de busca semântica em todas as 5 IDEs compartilham uma única fila FIFO dentro do Core Daemon (`127.0.0.1:39229`, limite de 64 itens, temporizadores de fila pausados para que consultas na fila nunca expirem), provedores de CLI usam heartbeats de atividade em streaming em vez de timeouts cegos de relógio, o Claude Code/Desktop sai do Beta para Principal e linters de CI garantem 100% de cobertura em todos os 12 idiomas da UI.
- **Ativação em 60 segundos, Consolidação do Sono («Tidy Memory»), Guarda de Contradições e busca offline em PDF/Office:** Adicionar uma chave gratuita da Gemini API em qualquer lugar ativa automaticamente a memória `every_turn` e o reranqueamento `gemini-decision-2`; uma Memória de Projeto vazia exibe um card de Início Rápido + botão de 1 clique **"Construir com os últimos 5 chats (~20s)"**; o **Tidy Memory** arquiva planos obsoletos com segurança, mescla duplicatas, audita contradições/defeitos obsoletos e sinaliza `linked_files` ausentes com **Desfazer em 1 clique**; a **Guarda de Contradições** detecta violações de regras fixadas (`~98–99%` de precisão); e o parser offline em CPU indexa arquivos **PDF, DOCX, XLSX, HTML, CSV e Markdown/Obsidian** sem nenhuma chave de API.
- **Impacto real medido (Benchmarks A/B cegos):** Em projetos reais multi-IDE, a Memória de Projeto do CrossMem elevou a recordação factual precisa de **0%** (alucinações sem assistência) para **~90%**, e o Smart `/compact` pontuou **38,5/40 contra 14/40** diante do `/compact` padrão, mantendo a latência de busca abaixo de **`<50 ms`**.

<details>
<summary>📜 Destaques anteriores</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) e BGE-M3 1024d:** Atualizou a busca semântica offline padrão em CPU para `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8.192` tokens, preparado automaticamente em segundo plano) e `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`), aposentando o `e5-small`.
- **Smart `/compact` de contexto completo e menu slash `/smartcompact` ao vivo:** Entrega o prompt completo curado por IA `KEEP / BRIEF / SILENTLY OMIT` sem truncamento, despeja automaticamente handoffs grandes do Codex em `.crossmem/compact-handoff.md` e oferece busca vetorial em GPU via Ollama nos cards do Chronicle ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) por [@Vldmrkh](https://github.com/Vldmrkh)).
- **Autodiagnóstico opcional e respostas anônimas bidirecionais:** Autocorreção offline de 6 subsistemas + relatórios de bug estritamente opcionais (opt-in) com dupla remoção de segredos e respostas anônimas do desenvolvedor via `#reportId` dentro das Configurações da IDE.
- **Paridade entre 5 IDEs, parser do Kiro e Espelho Local de Conhecimento:** Parser incremental do Kiro IDE ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) e correção do hook `Stop` do Claude ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) por [@Vldmrkh](https://github.com/Vldmrkh), verificação ao vivo de Trust `hooks/list` em 4 estados no Codex, monitoramento ao vivo de `.md` do Obsidian + espelho opcional Git/Obsidian (`_kb-index.md`), modo MCP + WebUI sem sobreposição (`--no-overlay`) e importadores diretos de `claude-mem` / Markdown.

</details>

---

## ⚡ Instalação Rápida

### Opção 1 — Sem Terminal (1 Mensagem em Qualquer Chat de IA)
Cole isto no **Codex**, **Claude Code**, **OpenCode**, **Cursor** ou **AntiGravity**:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opção 2 — Instalação no Terminal em 1 Linha
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS e Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa `node:sqlite` nativo, zero addons nativos em C++, apenas 2 dependências de runtime: `@modelcontextprotocol/sdk` e `zod`). Reinicie sua IDE uma vez após a instalação.

---

## 🚦 Algoritmo de Primeira Execução (O que Funciona na Hora vs. Configuração de IA em 60s)

Para manter as expectativas 100% transparentes, o CrossMem se divide claramente em **duas camadas**:

| Camada | Precisa de Chave de API / IA? | O que Funciona |
| :--- | :---: | :--- |
| **Pronto para Uso (Imediato)** | **Não (`0` chaves)** | Busca entre IDEs em `<50 ms` (`FTS5 BM25+` + Grafo de Relações + vetores `EmbeddingGemma 2` locais em CPU), indexação local de **PDF/DOCX/XLSX/Markdown**, Raio-X do Contexto ao vivo (`%`), Favoritos de chat locais, HUD de cotas `5h/1w` do Codex, UI em 12 idiomas, Wrapped 2026 e Autodiagnóstico offline. |
| **Memória com IA e Compactação (Setup de 60s)** | **Sim** *(Gemini API gratuita, CLI da IDE ou Ollama local)* | **Memória de Projeto automática («Chronicle»)** capturando e injetando cards do projeto, **Consolidação do Sono («Tidy Memory»)**, **Guarda Proativa de Contradições**, **Smart `/compact` interativo** e **Reranqueamento de Busca de Precisão** em `~0,3 s` (`gemini-decision-2` + reserva `gemini-decision-1`). |

### Passo a Passo da Primeira Inicialização
1. **Execute o instalador uma vez:** Ele detecta automaticamente as IDEs instaladas (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`), grava configurações MCP e hooks em modo somente leitura (com backups), constrói o índice SQLite offline inicial, inicia o Core Daemon local (`127.0.0.1:39229`) e abre o **Assistente de Configuração** em uma instalação limpa.
2. **Escolha seu fluxo no Assistente de Configuração:**
   - **Memória automática *(Recomendado)*:** Cole uma **chave gratuita da Google Gemini API** (`0%` de cota da IDE; libera memória automática + até `20.000 req/dia` gratuitas via `gemini-decision-2` + reserva `gemini-decision-1` para reranqueamento, Radar `When2Call` e guarda de contradições em 30 segundos), OU escolha sua **assinatura de CLI da IDE** detectada (`agy`, `codex`, `claude`, `gemini`), OU conecte um **Ollama / LM Studio local** (`>= 8B` recomendado, 100% offline).
   - **Sob demanda:** A memória nunca é injetada automaticamente; seu agente lê os cards apenas quando solicitado explicitamente via MCP.
   - **Apenas busca e widgets (`0` chaves):** Mantém ativos a busca local `EmbeddingGemma 2` em CPU e os widgets da barra superior enquanto oculta alertas de memória com IA para nada incomodar você.

![Assistente de Configuração Inicial do CrossMem (pt-BR)](../assets/previews/pt-BR/wizard.webp)
*Passo 1 do Assistente de Configuração em 3 etapas: selecione sua IDE, escolha seu idioma e defina entre Memória automática, Sob demanda ou Apenas busca e widgets.*

3. **Aqueça um projeto existente em 1 clique:** Abra a **Memória do Projeto** e clique em **«Construir com os últimos 5 chats (~20s)»** para que seu agente herde imediatamente decisões anteriores, ou apenas comece a conversar e veja os cards se formarem automaticamente após cada resposta.
4. **Navegue por tudo em um Menu limpo:** Abra o **Menu do CrossMem** (ícone `i` / controles deslizantes na barra superior da sua IDE ou `http://127.0.0.1:39229`) para verificar o status ao vivo da memória automática, gerenciar conexões de IDEs, ajustar widgets, inspecionar Diagnósticos ou abrir o Wrapped 2026.

![Menu Unificado do CrossMem (pt-BR)](../assets/previews/pt-BR/menu.webp)
*O Menu redesenhado do CrossMem: status da conexão ao vivo («Memória automática ativa»), Botões e widgets, Idioma, Modelos e chaves, Busca e fontes, Diagnósticos, Atualizações, Wrapped 2026 e Assistente de configuração.*

<details>
<summary>⚡ Atalhos de Inicialização em 1 Clique (Codex Desktop, CLI, Claude, OpenCode e WebUI)</summary>

- **Codex Desktop (Barra Superior Zero-Patch no Windows):** `install.ps1` cria um atalho **separado** **`Codex (CrossMem)`** na Área de Trabalho e no Menu Iniciar — seu atalho original do Codex e os arquivos de `WindowsApps` **nunca são modificados**. No macOS, inicie via `crossmem launch codex` (compatível tanto com `Codex.app` autônomo quanto com `ChatGPT.app`).
- **Codex CLI / Painel de Chat:** clique no card da skill **`$crossmem`**, execute `/prompts:crossmem` ou peça *"open CrossMem"*.
- **Claude Code / Desktop:** digite **`/crossmem`** ou **`/crossmem-chat`**, ou escolha o prompt MCP `crossmem`.
- **OpenCode Desktop / CLI:** widget nativo na linha 2 da barra superior + favoritos ao passar o mouse + HUD de limites no compositor.
- **Core Daemon Compartilhado e WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (ou desative completamente as sobreposições nas IDEs com `crossmem config --overlay off`).

</details>

---

## 🔍 1. Busca entre IDEs (`<50 ms`) e Indexação de Documentos Locais

**Por que você precisa disso:** A busca nativa de cada IDE enxerga apenas um aplicativo, e deixar um agente de IA rodar grep em transcrições brutas queima cota da assinatura e inunda seu contexto com ruído. O CrossMem indexa chats, cards da Memória do Projeto e pastas locais de **PDF, DOCX, XLSX, HTML, CSV e Markdown / Obsidian** no SQLite (`~/.crossmem/memory.db`) e retorna resultados limpos e sem segredos em **`<50 ms`**. Sua **`SKILL.md` Narrow-First** integrada ensina os agentes a buscar em **este chat → este projeto → IDEs externas selecionadas**.

![Busca do CrossMem entre 5 IDEs e Documentos Locais (pt-BR)](../assets/previews/pt-BR/search.webp)
*Busca em `<50 ms` abrangendo cards de Memória, turnos de chat multi-IDE (`AntiGravity · Codex · Claude · OpenCode · Kiro`) e arquivos locais `PDF / DOCX / Markdown` com filtros de escopo, autor e fonte.*

### 4 Camadas de Busca Combináveis
- **Camada 1 — SQLite `FTS5 BM25+` (`0` chaves, instantânea):** Correspondência morfológica de palavras-chave em todas as conversas, cards e documentos indexados.
- **Camada 2 — Grafo de Relações (`~3 ms`, `0` chaves):** Conecta chats que editaram os mesmos arquivos, tocaram nos mesmos símbolos ou citaram uns aos outros.
- **Camada 3 — Vetores Semânticos de IA Compartilhados (1 índice no PC via Broker ONNX):** Encontra ideias por significado e sinônimos (ex.: `"email"` encontra `"mail"` / `"correio"`) sem picos duplicados de RAM:
  - **CPU 100% Offline (Padrão):** `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, contexto `8K`, preparado automaticamente) ou `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`).
  - **GPU 100% Offline:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **API na Nuvem:** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Camada 4 — Reranqueamento de Precisão (Impulso Top-24):** Reordena os 24 principais candidatos via **`gemini-decision-2` gratuito (`~0,3 s`, `0` tokens de saída, fallback automático para `gemini-decision-1`)**, **`Ollama` offline** ou **LLM via API** rápida — nunca consumindo cotas de CLI `5h/1w`.

---

## 🧠 2. Memória de Projeto «Chronicle», Consolidação do Sono e Branches de Chat

**Por que você precisa disso:** Novos chats esquecem as regras arquiteturais de ontem, enquanto conversas longas enterram restrições críticas sob milhares de linhas de saída de ferramentas. O **Chronicle** mantém cards de conhecimento vivos e versionados em **3 planos econômicos em tokens**:
- **`Focus`** — fatos L3 completos, restrições, justificativas e caminhos de arquivos enviados com clareza ao agente.
- **`Background`** — resumo compacto de 1–2 linhas para contexto periférico.
- **`Later` & `Archive`** — apenas título (`~0` tokens) ou `0` tokens, **trazidos à tona automaticamente antes do seu turno** no instante em que você volta a mencionar um assunto antigo.

Hooks delta (`PreInvocation` + `Stop`) injetam **0 tokens extras** em turnos sem alterações e atualizam os cards em segundo plano após a resposta final.

![Chronicle de Memória de Projeto do CrossMem (pt-BR)](../assets/previews/pt-BR/memory.webp)
*Memória de Projeto redesenhada: status ao vivo de «Memória automática», prévia «O que a IA vê», alternador `Projeto / Este chat`, contadores de planos `Focus / Background / Later / Archive`, filtro de 5 IDEs, regras fixadas e «Mesclar branch».*

### Feito para Engenharia Real Multi-Projeto e Multi-IDE
- **Entidades Nativas de Projeto da IDE e Isolamento Estrito de Chats Avulsos:** Lê IDs reais de projeto no `AntiGravity`, `Codex`, `Claude`, `OpenCode` e `Kiro` (tratando projetos sem pasta, multipasta e com pasta compartilhada). Chats sem projeto ficam estritamente isolados (`🔒 Chat avulso`) até você vinculá-los explicitamente.
- **Consolidação do Sono («Tidy Memory») com Desfazer em 1 Clique:** Pré-visualiza e limpa a memória com segurança (arquiva planos concluídos, mescla cards duplicados, enxuga resumos prolixos e detecta `linked_files` ausentes no disco) manualmente ou de forma automática no tempo ocioso, sem tocar nas cotas de CLI por assinatura.
- **Guarda Proativa de Contradições:** Usa o `gemini-decision-2` (`~98–99%` de precisão, reserva automática `gemini-decision-1`) para avisar quando uma nova decisão entra em conflito com uma regra fixada ou repete uma abordagem que já falhou.
- **Branches Privados de Chat e `↗ Mesclar branch`:** Experimente em um **branch de chat** privado sem poluir a memória compartilhada; quando estiver pronto, revise os conflitos card por card (`Substituir`, `Manter ambos`, `Manter projeto`, `Pular`) com histórico completo de revisões.
- **Espelho Opcional Git / Obsidian:** Espelhe cards automaticamente em Markdown limpo (`cards/*.md` + `_kb-index.md` com `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`) sem nunca sobrescrever suas notas escritas à mão.

---

## ✂️ 3. Smart `/compact` Interativo e Raio-X do Contexto ao Vivo

**Por que você precisa disso:** A compactação nativa das IDEs é uma caixa-preta cega que frequentemente descarta exatamente o detalhe do bug, caminho de arquivo ou regra de que você ainda precisa.
- **Raio-X do Contexto ao Vivo:** Medidor de contexto sempre visível (`42%`) na barra superior mostra o nível de preenchimento e a divisão por categoria (`Base / Chat / Ferramentas / Mídia`) antes que a compactação automática dispare.
- **Triagem Interativa de Teses (`/smartcompact`) e Justificativa (`i`):** Extrai teses atômicas **mais descrições `L0` de mídia preguiçosa** (capturas de tela, PDFs e áudio deduplicados por SHA-256), exibe um **selo de justificativa `i`** explicando *por que* cada item é recomendado como `Manter / Resumir / Descartar` (com feedback de **"Recomendação incorreta"** em 1 clique) e mostra uma prévia ao vivo da economia de tokens (**`75–89%`** de redução).
- **Transferência ou Compactação em 1 Clique:** Inicie uma nova sessão com seu resumo de Handoff curado, ou envie o comando `/compact` enxuto de forma limpa (handoffs grandes do Codex transbordam com segurança para `<workspace>/.crossmem/compact-handoff.md`, ignorado automaticamente em `.git/info/exclude`).

![Smart Compact Interativo do CrossMem (pt-BR)](../assets/previews/pt-BR/compact.webp)
*Smart `/compact` interativo: medidor de redução ao vivo `84.2k → 14.2k (≈−83%)`, modelo roteado ativo, tags coloridas `Decisão / Regra / Ativo / Ruído`, botões `Manter / Resumir / Descartar` por tópico e transferência em 1 clique.*

---

## 🤖 4. Central de Modelos e 4 Presets de Motor Prontos para Usar

Abra **Modelos e chaves** para combinar motores por IDE ou em todas as 5 IDEs de uma vez, alternar módulos em segundo plano por perfil de IDE ou definir qualquer tarefa individual como **`Desativado`** (`Off`, 12 idiomas). Todas as chaves de API permanecem estritamente locais (permissões `0600` em `~/.crossmem/providers.json`).

![Central de Modelos e Chaves do CrossMem (pt-BR)](../assets/previews/pt-BR/models.webp)
*Central de Modelos e chaves: alternador «Configurações compartilhadas para todas as IDEs / Apenas Codex», cascata automática gratuita da Gemini API, servidor local Ollama em GPU e pool multiplexado aquecido de CLI por assinatura (`agy`, `codex`, `claude`, `gemini`).*

| Preset | O que Você Conecta | Cota da IDE Usada | O que Você Recebe |
| :--- | :--- | :---: | :--- |
| **1. Offline Sem Chave** *(Padrão)* | Nada | `0%` | Busca em `<50 ms` FTS5 + Grafo + `EmbeddingGemma 2` em CPU, indexação local de PDF/DOCX/XLSX/Markdown, Raio-X do Contexto, Favoritos, UI em 12 idiomas. |
| **2. Nuvem Gratuita (`0%` Cota IDE)** | Chave(s) gratuita(s) da Google Gemini API | **`0%`** | Tudo acima + Memória de Projeto Chronicle, Tidy Memory, Guarda de Contradições, Smart `/compact`, reranqueamento `gemini-decision-2` em `~0,3 s` (até `20.000 req/dia` com reserva `gemini-decision-1`), heartbeat SSE ao vivo e rotação de múltiplas chaves. |
| **3. PC Local 100% Privado** | `Ollama` / `LM Studio` local (`>= 8B`) | `0%` | Memória completa com IA, vetores semânticos em GPU (`bge-m3` / `qwen3-embedding`), Reranqueamento e Smart `/compact` offline — **0 bytes saem da sua máquina**. |
| **4. Combo Tandem *(Recomendado)*** | `Gemini Decision` gratuito + CLI por assinatura (`agy`/`codex`/`claude`) ou API (`NVIDIA NIM` / OpenAI / Anthropic) | Mínima | Radar gratuito de `0,4 s` cuida da filtragem e do reranqueamento; seu modelo mais forte só entra em turnos arquiteturais reais por meio de um broker de CLI multiplexado e aquecido (até 8 sessões simultâneas). |

---

## 🔖 5. Favoritos, Barra Superior Zero-Patch do Codex, Cotas `5h/1w` e Diagnósticos

- **Favoritos Locais por Chat (`🔖`):** Marque qualquer prompt ou resposta importante diretamente na conversa para voltar a ele com 1 clique (estritamente por chat, com Desfazer instantâneo).
- **Barra Superior Zero-Patch do Codex e HUD de Cotas `5h/1w`:** Barra superior fixa idêntica (`[🔍][📝][🔖][██%][i]`) e barras ao vivo de uso de 5 horas / semanal do Codex bem ao lado do compositor do chat sem nunca aplicar patches nos binários do Codex.
- **Autodiagnóstico Integrado, Verificações de Autenticação e Relatórios de Bug Opcionais:** Verifique todos os 6 subsistemas ao vivo (daemons, banco SQLite, hooks de IDE, status honesto de login na CLI / Ollama / autenticação por chave de API, vetores com autorreparo de `vectors.db` em 1 clique, logs higienizados), execute **Reparo Automático em 1 clique** localmente offline ou envie opcionalmente um relatório com dupla remoção de segredos (zero chaves, caminhos ou texto do chat) e receba respostas anônimas `#reportId` diretamente dentro das Configurações.
- **12 Idiomas Nativos na UI (`100%` Protegidos por CI):** Troca instantânea entre `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`.

---

## 🖥️ Suporte a Plataformas e IDEs (Status Honesto)

| Alvo | Status | Detalhes |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verificado** | Testado ao vivo diariamente: Core Daemon, MCP, WebUI, além da Barra Superior Zero-Patch `Codex (CrossMem)` e HUD de Cotas `5h/1w`. |
| **macOS** | ✅ **Verificado e Testado em CI** | O CI passa em `macos-15` (Node 24). Compatível tanto com `Codex.app` autônomo quanto com `ChatGPT.app` via `crossmem launch codex` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) por [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **Testado em CI** | Suíte automatizada completa passa em `ubuntu-latest` (Node 22 e 24). MCP, CLI, Hooks e WebUI funcionam nativamente *(o app Codex Desktop existe apenas para Win/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Principal** | IDs nativos de projeto, Sidecar UI, hooks, busca e suporte ao MCP App `plugin://` em Remote-SSH (integrado ao AntiGravity Features). |
| **OpenAI Codex Desktop e CLI** | ✅ **Principal** | IDs nativos de projeto, skill `$crossmem`, barra superior Zero-Patch + HUD de Cotas `5h/1w`, favoritos `.turn-action-controls` e verificação ao vivo de Trust `hooks/list` em 4 estados. |
| **Claude Code / Claude Desktop** | ✅ **Principal** | Parser de sessões JSONL, servidor MCP (`memory_*`), comandos `/crossmem` + `/crossmem-chat` e hooks `UserPromptSubmit` / `Stop` verificados ao vivo ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) por [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop e CLI** | ✅ **Principal** | Parser SQLite nativo de `opencode.db`, MCP em `opencode.json`, hook de plugin, widget reversível ao vivo na barra superior + favoritos + HUD de limites e **zero aprisionamento de fornecedor** em 75+ provedores. |
| **Kiro IDE / CLI** | 🧪 **Beta** | Parser incremental para `~/.kiro/sessions/`, vínculos de subagentes `workflow-step`, remoção de segredos, além de configuração de MCP e hooks ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) por [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Arquitetura, 9 Ferramentas MCP e Referência da CLI

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(somente leitura)"] --> IDX["Parser Incremental\n(IDs Nativos + Removedor de Segredos)"]
  CDX["Codex Desktop / CLI\n(somente leitura)"] --> IDX
  CLD["Claude Code / Desktop\n(somente leitura)"] --> IDX
  OC["OpenCode / Kiro / Docs Locais\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Mídia")]
  DB --> MCP["9 Ferramentas MCP Explícitas + UI SEP-1865\n(isolamento estrito de host da IDE)"]
  DB --> WEB["UI 1-em-1 Unificada e Broker ONNX\nBarra Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks Delta-Only PreInvocation & Stop\n(0 tokens em turnos sem alteração)"]
  LLM["IA Opcional\nGemini SSE · Pool CLI Aquecido · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opt-in .-> DB
```

<details>
<summary>🛠️ 9 Ferramentas MCP, Referência da CLI e Configuração Manual de MCP</summary>

| Ferramenta MCP | Finalidade |
| :--- | :--- |
| `memory_app_open` | Abre a UI nativa 1-em-1 do CrossMem MCP App (`ui://crossmem/dashboard.html`) vinculada estritamente à sua IDE e chat atuais |
| `memory_search` | Busca entre IDEs em `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lê turnos exatos de diálogo com orçamento total estrito de `maxChars` (padrão `12.000` caracteres) |
| `memory_related` | Grafo de Relações IDF entre IDEs (arquivos/símbolos/citações compartilhados) + chats ativos paralelos |
| `memory_showcase` | Vitrine do Chronicle em 3 planos (`compact \| balanced \| deep`) ou `focusItemId` L3 sem perdas de um único card |
| `memory_save` | Cria, enriquece, atualiza estado, `supersedesTopicId`, `pin` ou `undo` em um card versionado do Chronicle |
| `memory_media` | Índice multimodal preguiçoso (`search`, `get_l1`, `register`) para capturas de tela, PDFs, áudios e documentos |
| `memory_pipeline` | Lote JSON estritamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estatísticas do índice por IDE, apps Desktop detectados, status dos provedores (zero segredos) e `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Inicia o servidor MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abre a Web UI local em http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js wizard          # Reabre o Assistente de Configuração de 60 segundos
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Pré-visualiza alterações em MCP e SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configura automaticamente as IDEs instaladas (com backup)
node ~/.crossmem/app/bin/crossmem.js index           # Índice local incremental em todas as IDEs e documentos
node ~/.crossmem/app/bin/crossmem.js status          # Estatísticas do BD, IDEs detectadas e resumo de provedores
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

## 🔒 Privacidade e Segurança

- **Apenas localhost:** WebUI e Core Daemon vinculam-se estritamente a `127.0.0.1` com Content-Security-Policy e verificações CSRF de origem cruzada.
- **Sem telemetria, sem banco na nuvem:** tudo permanece em `~/.crossmem/` (chaves de API em `providers.json` com permissão `0600`, nunca ecoadas de volta).
- **Removedor de segredos integrado:** mascara `AIza...`, `sk-...`, `ghp_...`, credenciais em URLs, chaves privadas e payloads `base64` gigantes.
- **Zero primitivas de execução de código:** sem `eval`, `new Function`, `node:vm` ou `shell: true`.
- **CI verificado:** `610+` testes unitários automatizados + 6 suítes E2E em Chromium headless com Playwright + auditoria de vazamento de recursos em **Linux, Windows e macOS** (Node 22 e 24).

---

## 🤝 Contribuidores e Comunidade

O CrossMem cresce graças a engenheiros que o testam no trabalho diário, enviam PRs e compartilham diagnósticos precisos:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — primeiro contribuidor externo de código do CrossMem: corrigiu o hook `Stop` do Claude Code (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), construiu o parser incremental da **Kiro IDE** ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) e impulsionou a busca semântica de cards + Radar GPU com Ollama ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — detecção do Codex Desktop no macOS dentro do `ChatGPT.app` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), paleta de tema nativa do AntiGravity e atalhos `⌘⇧F` do macOS ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)) e faísca inicial do Wrapped 2026.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — identificou a causa raiz da filtragem de loopback em `remoteWindowSecurity.js` no Remote-SSH do AntiGravity 2.40+ ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Ideias e diagnósticos de campo da comunidade:** `@KvantMiloserdiya` (OpenCode e zero aprisionamento de fornecedor), `ArkadiyShuvaev` (pastas `.md` / Obsidian e espelho `_kb-index.md`), `Rub_paul` (modo MCP + Web UI sem sobreposição), `Kernell` (importador `claude-mem`), `Del137` (teste de campo OpenCode + Basalt, `crossmem mcp` e `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) e `Varim` (fixação local de `OpenAI / Ollama` por tarefa e roteamento offline do Radar) e `Nilesh Sharma` (orçamento de leitura de turnos `maxChars`).

Pull requests e novos parsers de IDEs são sempre bem-vindos!

---

## 💜 Apoio e Doações

Se o **CrossMem** economiza seu tempo todos os dias no AntiGravity, Codex, Claude, OpenCode e Kiro, deixe uma ⭐ **GitHub Star** no repositório ou apoie o desenvolvimento:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Cartões Bancários (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cartões e Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licença

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
