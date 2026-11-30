# STATE

## Decisions

As decisões de nível de projeto estão detalhadas nos ADRs em [docs/adr/](../docs/adr/). Cada entrada abaixo é um resumo e aponta para o ADR correspondente, que é a fonte oficial.

### AD-001
- **Decision**: Node.js 24 em ESM, sem dependências externas. Ver [ADR-001](../docs/adr/001-node-24-esm-sem-dependencias.md)
- **Reason**: os recursos nativos cobrem a necessidade, com superfície mínima
- **Trade-off**: sem tipagem estática, e utilitários escritos à mão
- **Scope**: projeto inteiro
- **Date**: 2026-11-27
- **Status**: active

### AD-002
- **Decision**: cliente HubSpot somente leitura, com `POST` permitido só em `inspectToken`. Ver [ADR-002](../docs/adr/002-cliente-hubspot-somente-leitura.md)
- **Reason**: evitar escrita acidental que apague conteúdo órfão
- **Trade-off**: uma exceção a manter, e as fases de carga vão precisar de outra política
- **Scope**: `src/core/hubspot-client.js` e todo código que chama o HubSpot
- **Date**: 2026-11-27
- **Status**: active

### AD-003
- **Decision**: tipos de conteúdo como adaptadores registrados em `config/content-types.json`. Ver [ADR-003](../docs/adr/003-adaptador-por-tipo-de-conteudo.md)
- **Reason**: incluir o blog sem mudar o core
- **Trade-off**: uma camada de indireção, e a config precisa ser validada
- **Scope**: `src/extract/` e as fases seguintes
- **Date**: 2026-11-27
- **Status**: active

### AD-004
- **Decision**: segredos só em `.env` na raiz, mascarados em log e erros. Ver [ADR-004](../docs/adr/004-segredos-em-env-mascarados-nos-logs.md)
- **Reason**: o repositório é compartilhado com a Cortex
- **Trade-off**: diverge das diretrizes (`config/.env`)
- **Scope**: projeto inteiro
- **Date**: 2026-11-27
- **Status**: active

### AD-005
- **Decision**: `data/` versionado no repositório privado, de forma temporária. Ver [ADR-005](../docs/adr/005-versionar-data-no-repositorio-privado.md)
- **Reason**: a Cortex precisa acessar os dados
- **Trade-off**: dados da cliente, incluindo `password` de páginas, ficam no histórico do git
- **Scope**: `data/`
- **Date**: 2026-11-27
- **Status**: active

### AD-006
- **Decision**: inventário e relatórios gerados por script determinístico. O assistente não lê o `.env` nem os JSONs brutos. Ver [ADR-006](../docs/adr/006-inventario-e-relatorios-deterministicos.md)
- **Reason**: poupar tokens do Claude e ter resultados repetíveis
- **Trade-off**: menos flexibilidade para análise exploratória
- **Scope**: `src/report/` e todos os comandos que leem dados
- **Date**: 2026-11-27
- **Status**: active

### AD-007
- **Decision**: API do HubSpot na versão datada 2026-09, com os caminhos na config. Ver [ADR-007](../docs/adr/007-api-hubspot-versao-2026-09.md)
- **Reason**: a `v3` perde suporte em set/2027, e o HubSpot recomenda a versão datada
- **Trade-off**: menos exemplos, e detalhes da Source Code API ainda não confirmados
- **Scope**: `config/`, `src/extract/` e o schema das fases seguintes
- **Date**: 2026-11-27
- **Status**: active

### AD-008
- **Decision**: `node:sqlite` embutido, com `--disable-warning=ExperimentalWarning` nos scripts e todo o uso isolado em `src/store/`. Ver [ADR-008](../docs/adr/008-sqlite-embutido-node.md)
- **Reason**: mantém zero dependências (AD-001)
- **Trade-off**: o módulo é experimental no Node 24
- **Scope**: `src/store/` e `package.json`
- **Date**: 2026-11-28
- **Status**: active

### AD-009
- **Decision**: APIs legadas `GET /content/api/v4/custom_widgets` (mapa `moduleId → path`) e `GET /content/api/v2/templates` (lista de templates), só leitura e com queda controlada. Ver [ADR-009](../docs/adr/009-apis-legadas-para-modulos-e-templates.md)
- **Reason**: são as únicas fontes encontradas para resolver o `module_id` e listar os órfãos
- **Trade-off**: são APIs legadas, sem data de desativação documentada
- **Scope**: `src/extract/` e `config/hubspot.json`
- **Date**: 2026-11-28
- **Status**: active

### AD-010
- **Decision**: o MD de cada página tem front matter com valores em JSON e um bloco ` ```json bloco ` por módulo, verificado na leitura de volta. Ver [ADR-010](../docs/adr/010-markdown-verificavel-como-formato-de-conteudo.md)
- **Reason**: o MD recria as páginas sem revisão humana
- **Trade-off**: o arquivo fica maior
- **Scope**: `src/transform/` e as fases seguintes
- **Date**: 2026-11-28
- **Status**: active

### AD-011
- **Decision**: `@marketplace` entra em `temasNativos` (`config/migracao.json`), junto com o `@hubspot`. Sem ADR próprio: é um valor de configuração previsto na DEP-09
- **Reason**: decisão do usuário depois da execução real da Fase 1
- **Trade-off**: os módulos do `@marketplace` saem da regra de legado e dos candidatos à exclusão; os templates dele seguem como candidatos, porque a REP-04 só filtra os nativos nos módulos
- **Scope**: `config/migracao.json`, `report` e o cálculo de legado
- **Date**: 2026-11-28
- **Status**: active

### AD-012
- **Decision**: agente de layout pela Claude API, chamado com `fetch` nativo, devolvendo um plano por referência (nunca o conteúdo); modelo padrão `claude-opus-5-5` em `config/agente.json`. Ver [ADR-011](../docs/adr/011-agente-de-layout-pela-claude-api.md)
- **Reason**: o agente não consegue inventar nem perder conteúdo, e o projeto continua sem dependências (AD-001)
- **Trade-off**: o agente não reorganiza texto; HTTP e retry são código próprio
- **Scope**: `src/agent/`, `src/layout/`
- **Date**: 2026-11-29
- **Status**: active

### AD-013
- **Decision**: mapas de módulo, campo e template propostos por script e aprovados por pessoa em CSV; `descartar` só vale com aprovação explícita. Ver [ADR-012](../docs/adr/012-mapas-revisados-por-pessoa-em-csv.md)
- **Reason**: toda perda de conteúdo vira decisão humana registrada
- **Trade-off**: ~834 linhas de campos para revisar
- **Scope**: `src/maps/`, `data/mapas/`, `config/*-map.json`
- **Date**: 2026-11-29
- **Status**: active

## Handoff

- **Feature**: `.specs/features/fase-2-transformacao-layout`
- **Phase / Task**: Execute concluído (T1 a T24) e Verifier concluído (rodada 2: PASS). Falta a execução real na sandbox, que tem paradas para o usuário.
- **Completed**:
  - 24 tarefas em 5 fases, com as bordas validadas e as emendas E1 a E5;
  - Verifier: rodada 1 FAIL (17 mutantes e 1 defeito, corrigidos em F1 a F8), rodada 2 PASS com 2 lacunas Minor, fechadas pelo orquestrador;
  - 569 testes.
- **In-progress** (file:line): nenhum
- **Next step**: execução real, com as paradas do `tasks.md`:
  1. `npm run mapear` (só GET, umas 8 chamadas) e **parada para o usuário revisar os CSVs** em `data/mapas/`;
  2. depois `aprovar-mapas`, `layout` sem agente e `report`;
  3. o agente só com o OK do usuário, a `ANTHROPIC_API_KEY` no `.env` e um piloto com `--limite 5`.
- **Blockers**: nenhum
- **Uncommitted files**: nenhum
- **Branch**: `fase-2/transformacao-layout` (commits depois do último push do usuário ainda locais)
