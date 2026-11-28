# Fase 1 — Inventário, extração e Markdown: tarefas

## Protocolo de execução (OBRIGATÓRIO, não pular)

Implemente estas tarefas com a skill `tlc-spec-driven`: **ative-a pelo nome e siga o fluxo Execute e as Critical Rules.** Não procure os arquivos da skill pelo caminho no disco. A skill é a fonte oficial do fluxo completo: o ciclo por tarefa, a delegação a sub-agentes, a revisão de adequação, o Verifier e o sensor de discriminação.

**Se a skill não puder ser ativada, PARE e avise o usuário. Não siga sem ela.**

---

**Spec:** [spec.md](spec.md) · **Design:** [design.md](design.md) · **Contexto:** [context.md](context.md)
**Status:** T1 a T20 concluídas (2026-11-28), com as quatro bordas validadas. Execução com um sub-agente por fase (A, B, C e D), em sequência. Correção de borda A → B: `edaaf58` (`createdAt`/`updatedAt`). Verifier rodada 1: FAIL (`4664eaa`). Correções: testes F1 a F3, `published`, emendas E4 a E6 e a Fase E (T21 a T24), concluída com a borda E validada (o teste extra `480c7b9` fecha um mutante da T21). Verifier: rodada 2 FAIL (DEP-11 e R01-c, corrigidos em `e2a2415`, `005ff24` e na E7, `ae7552e`); rodada 3 com 44/44 e 2 lacunas Minor de teste, fechadas em `937c5dd` e `1e239a1` (ver validation.md). Fase F (E8, T25 a T27, `80ae60f` e `c0031b0`) a partir da execução real. Execução real concluída: `89f9eff`.

---

## Test Coverage Matrix

> Gerada a partir da spec, do design, do ADR-001 (`node:test`, sem dependências) e dos 18 arquivos de teste da Fase 0, que servem de **piso** de estilo e de local. O repositório não tem diretrizes de teste próprias (não há `CLAUDE.md`, `CONTRIBUTING.md` nem limite de cobertura), então valem os padrões fortes da skill. Confirmar antes do Execute.

| Camada | Tipo de teste | Cobertura esperada | Local | Comando |
| --- | --- | --- | --- | --- |
| Core: config e bootstrap (`src/core/config.js`, `bootstrap.js`) | unit | CLI-02 (`requireToken`), carga de `config/migracao.json` e os erros de config | `test/core/*.test.js` | `npm test` |
| Store: estados, schema e repositório (`src/store/**`) | unit (SQLite em `:memory:`) | Todas as transições válidas e inválidas (EST-01), eventos na mesma transação (EST-02), rollback (EST-03), versão do schema (EST-04), as regras INV-04 a INV-06 e DEP-09 (com a E2), e cada consulta do relatório | `test/store/*.test.js` | `npm test` |
| Extração (`src/extract/**`) | unit | 1:1 com INV, DEP e PAR, incluindo os casos de borda listados na spec. Cliente falso e fixtures sintéticas, sem nenhum dado real da Cortex | `test/extract/*.test.js` | `npm test` |
| Transformação (`src/transform/**`) | unit | 1:1 com MD-01 a MD-04 e VER-01 a VER-04. MD adulterado reprovado. Cargas maliciosas (`---`, crases, `<script>`, controle) | `test/transform/*.test.js` | `npm test` |
| Relatório (`src/report/export-csv.js`, `dashboard-html.js`) | unit | 1:1 com REP-01 a REP-05: injeção de fórmula, escape HTML, ausência de `password` e de `publicAccessRules` (R8), e o aviso fixo | `test/report/*.test.js` | `npm test` |
| Comandos e CLI (`src/commands/**`, `cli.js`) | unit | `run()` com `ctx` falso: caminho feliz, falha parcial, códigos de saída, retomada e segunda execução idempotente. Um teste com `spawn` do `cli.js` cobre CLI-01 e CLI-02 | `test/commands/*.test.js` | `npm test` |
| Auditoria de escrita | unit (estática) | O teste da Fase 0 (`test/seguranca/sem-escrita.test.js`) já varre `src/`, e continua passando | `test/seguranca/` | `npm test` |
| Config e docs (`config/*.json`, `package.json`, `README.md`) | none | Só o gate de build | — | gate de build |

## Gate Check Commands

> Vêm do `package.json`. Depois da T1, o `test` passa a rodar com a flag do ADR-008. Confirmar antes do Execute.

| Nível | Quando usar | Comando |
| --- | --- | --- |
| Quick | Depois de cada tarefa com testes unitários | `npm test` |
| Full | Igual ao quick: não há testes de integração, e as chamadas reais ficam na Etapa final, fora do gate | `npm test` |
| Build | Tarefas de config e docs, e o fim de cada fase | `npm test && node -e "for (const f of ['config/hubspot.json','config/content-types.json','config/migracao.json','package.json']) JSON.parse(require('fs').readFileSync(f,'utf8'))"` |

**Piso de testes:** a Fase 0 terminou com 133 testes. Nenhuma tarefa pode baixar esse total. Cada tarefa registra o total ao terminar.

---

## Plano de execução

As fases rodam em sequência, e as tarefas de cada fase também, na ordem.

### Fase A: Fundação (config e store)

```
T1 → T2 → T3 → T4 → T5
```

### Fase B: Extração (a parte que usa a rede)

```
T6 → T7 → T8 → T9 → T10
```

### Fase C: Markdown verificável

```
T11 → T12 → T13 → T14
```

### Fase D: Relatório, CLI e documentação

```
T15 → T16 → T17 → T18 → T19 → T20
```

Depois da T20, o **Verifier** roda de forma automática (o autor não é o verificador). Em seguida vem a **Etapa final**: a execução real na sandbox (ver o fim deste arquivo).

---

## Tarefas

### T1: Config da Fase 1 e `requireToken`

- **O quê:**
  - criar `config/migracao.json` com `{ "temaNovo": "cortex", "temasNativos": ["@hubspot"], "ambienteSourceCode": "published" }`;
  - acrescentar `pageSize`, `modulesListPath` e `templatesListPath` em `config/hubspot.json`;
  - `loadConfig({ requireToken = true })` e uma função para ler `migracao.json`;
  - `createContext` aceita `requireToken` e devolve `migracao`;
  - o script `test` do `package.json` passa a ser `node --disable-warning=ExperimentalWarning --test`.
- **Onde:** `config/migracao.json`, `config/hubspot.json`, `src/core/config.js`, `src/core/bootstrap.js`, `package.json`
- **Depende de:** nada
- **Reaproveita:** `loadConfig` e `createContext` da Fase 0
- **Requisitos:** CLI-02 (parte de config), A1, E2 (`temasNativos`)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Sem `.env`, `loadConfig({ requireToken: false })` devolve a config sem o token, e `loadConfig()` continua lançando a mensagem da CFG-02
  - [x] Um `migracao.json` inválido (sem `temaNovo`) lança `ConfigError` com uma mensagem clara
  - [x] Os testes da Fase 0 continuam passando, e o total é ≥ 133 mais os novos
- **Testes:** unit · **Gate:** build
- **Commit:** `feat(config): adiciona config da Fase 1 e requireToken`

### T2: Máquina de estados

- **O quê:** `src/store/estados.js`, com os estados `extraida` e `md_gerado`, o mapa das transições da EST-01 e `assertTransicao(de, para)`, que lança `TransicaoInvalidaError`.
- **Onde:** `src/store/estados.js`
- **Depende de:** T1
- **Requisitos:** EST-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] As três transições válidas passam: nova → `extraida`, `extraida` → `md_gerado` e `md_gerado` → `extraida`
  - [x] Todas as outras combinações lançam erro, inclusive `md_gerado` → `md_gerado` e um estado desconhecido
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona máquina de estados da migração`

### T3: Schema e abertura do banco

- **O quê:** `src/store/schema.js`, com o DDL v1 do design e as migrações por `PRAGMA user_version`. `openStore(caminho)` cria a pasta, abre o banco, migra e expõe `transacao(fn)`, que faz commit ou rollback.
- **Onde:** `src/store/schema.js` e `src/store/inventory-store.js` (só `openStore` e `transacao`)
- **Depende de:** T2
- **Requisitos:** EST-04 e EST-03 (rollback)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (SQL só com parâmetros)
- **Pronto quando:**
  - [x] Um banco novo fica com `user_version = 1` e as 6 tabelas
  - [x] Abrir o banco de novo não recria nem apaga nada
  - [x] Um erro dentro de `transacao` desfaz tudo o que foi gravado nela
  - [x] Os `CHECK` rejeitam um estado ou um `existe` inválido
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona schema SQLite versionado`

### T4: Repositório de páginas, execuções e eventos

- **O quê:** `iniciarExecucao`, `finalizarExecucao`, `registrarPagina` (devolve `nova`, `alterada` ou `inalterada`), `mudarEstado`, `paginasEm` e `marcarAusentes`. As mudanças de estado gravam o evento na mesma transação.
- **Onde:** `src/store/inventory-store.js`
- **Depende de:** T3
- **Requisitos:** INV-01 (gravação), INV-03, INV-04, INV-05, INV-06, EST-02, EST-03
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com o mesmo hash, a linha fica sem mudança de estado e sem evento novo (INV-04)
  - [x] Com o hash diferente, a página volta para `extraida` e ganha o evento `conteudo_alterado` (INV-05)
  - [x] `marcarAusentes` marca só as páginas daquele tipo que não foram vistas na execução, sem apagar nada (INV-06)
  - [x] `arquivada` vem de `archivedInDashboard` (INV-03)
  - [x] Uma transição inválida faz rollback, e nenhum evento é gravado
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona repositório de páginas e eventos`

### T5: Repositório de dependências, checagens e legado

- **O quê:** `upsertModulo`, `upsertTemplateListado`, `substituirDependencias`, `gravarChecagem` e `recalcularLegado(temaNovo, temasNativos)`.
- **Onde:** `src/store/inventory-store.js`
- **Depende de:** T4
- **Requisitos:** DEP-01, DEP-02 (gravação), DEP-04 (gravação), DEP-07 (gravação), DEP-09 com a E2
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] `depende_de_legado = 0` só quando o template está em `cortex` com `existe = sim` e todos os módulos não nativos estão em `cortex` com `existe = sim`
  - [x] Template legado, template inexistente, módulo legado, módulo `nao_encontrado` e módulo `indeterminado` dão `1`, cada caso num teste
  - [x] Um módulo `@hubspot/...`, com qualquer `existe`, não muda o resultado (E2)
  - [x] `substituirDependencias` troca todas as linhas da página de uma vez (sem sobras de uma execução anterior)
- **Testes:** unit · **Gate:** build (fim da Fase A)
- **Commit:** `feat(store): adiciona dependências, checagens e cálculo de legado`

### T6: Listagem paginada das páginas

- **O quê:** `listAllPages({ client, type, pageSize })` em `src/extract/pages.js`. É um gerador assíncrono que segue `paging.next.after`. Um erro sobe com o número da página da paginação.
- **Onde:** `src/extract/pages.js`
- **Depende de:** T5
- **Reaproveita:** o adaptador `listPath` e o cliente
- **Requisitos:** INV-01 (paginação) e INV-07 (informação do erro)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com 3 páginas falsas (100, 100 e 50), devolve as 250 páginas na ordem, e as chamadas usam `limit=100` e o `after` correto
  - [x] Uma resposta sem `paging.next` termina a listagem
  - [x] Um erro na página 2 sobe com `numeroPagina = 2`, depois de entregar as 100 primeiras
  - [x] As funções da Fase 0 (`fetchSamples` e `fetchPageById`) continuam sem mudança
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(extract): adiciona listagem paginada de páginas`

### T7: Índices de módulos e de templates

- **O quê:** `listModules` em `src/extract/modules-index.js` e `listTemplates` em `src/extract/templates-index.js`. Os dois paginam por `offset` e devolvem só os campos do inventário.
- **Onde:** `src/extract/modules-index.js` e `src/extract/templates-index.js`
- **Depende de:** T6
- **Requisitos:** DEP-04 e E3
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (não guardar `source`, `css` nem `body`)
- **Pronto quando:**
  - [x] Pagina até receber `objects` vazio ou até ler o `total`, com as chamadas a `offset=0, 100, …`
  - [x] O retorno não tem `source`, `css`, `body` nem `js`
  - [x] O erro do cliente sobe sem ser engolido
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(extract): adiciona índices de módulos (v4) e templates (v2)`

### T8: Parser de conteúdo

- **O quê:** `parseContent(pagina) → Bloco[]`, com as regras do design para `layoutSections`, `widgets` e `widgetContainers`, mais o `caminho_no_json`.
- **Onde:** `src/extract/content-parser.js`
- **Depende de:** T7
- **Requisitos:** PAR-01 a PAR-04
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Uma fixture com aninhamento de mais de 8 níveis devolve os blocos na ordem em profundidade, com as chaves numéricas ordenadas como número (PAR-02)
  - [x] Nos `widgets`, os que têm `order` vêm na ordem dele, e os sem `order` vêm depois, em ordem alfabética (PAR-03)
  - [x] Estruturas ausentes, `null` ou vazias não geram erro nem blocos (PAR-04)
  - [x] Um `widgetContainers` com formato inesperado vira um bloco com o objeto original inteiro
  - [x] `campos` é deep-equal ao `params` ou `body` original, sem mutação da entrada
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(extract): adiciona parser das três estruturas de conteúdo`

### T9: Resolução de dependências

- **O quê:** `temaDe`, `resolverReferencia` e `dependeDeLegado` em `src/extract/dependencies.js`.
- **Onde:** `src/extract/dependencies.js`
- **Depende de:** T8
- **Reaproveita:** a regra S7 de `assets-check.js`
- **Requisitos:** DEP-01, DEP-03, DEP-05, DEP-06, DEP-08, DEP-10 e E2
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (normalização de caminho)
- **Pronto quando:**
  - [x] Um caminho absoluto, um relativo (`../modules/X` com o template `t/templates/a.html` resolve para `t/modules/X`), um só `module_id` no mapa, um fora do mapa e um com `path` e `module_id` dão o resultado da spec, cada caso num teste
  - [x] Um relativo que sai da raiz (`../../../x`) dá `nao_encontrado`, com o motivo "caminho relativo inválido"
  - [x] `type: cell` sem `path` nem `module_id` é ignorado (DEP-10)
  - [x] `temaDe('')`, `temaDe(undefined)` e `temaDe('/cortex/x')` dão `ausente`, `ausente` e `cortex`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(extract): adiciona resolução de referências a módulos`

### T10: Comando `extract`

- **O quê:** `src/commands/extract.js` com `run(argv, ctx)`. Faz os índices, a listagem com deduplicação, a gravação do JSON bruto e das linhas, as dependências, as checagens únicas (com o `createAssetsChecker`), os ausentes, o legado e o resumo. Também move `lerArgumentos` e `descreverErro` para `src/commands/comum.js`, e os scripts da Fase 0 passam a importar de lá.
- **Onde:** `src/commands/extract.js`, `src/commands/comum.js` e `scripts/fase0/comum.js` (que reexporta)
- **Depende de:** T9
- **Reaproveita:** `createAssetsChecker`, `writeJsonAtomic` e todo o store
- **Requisitos:** INV-01 a INV-08, DEP-02, DEP-04, DEP-07, DEP-09, OBS-01, os casos de borda (página duplicada, falha da API de módulos, página que não é objeto)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices`
- **Pronto quando:**
  - [x] Com o cliente falso, 250 páginas viram 250 linhas e 250 arquivos, e uma segunda execução dá "250 inalteradas" sem mudar nenhum arquivo (comparando o `mtime` e o hash)
  - [x] Um template ou módulo usado por várias páginas gera **uma** chamada à Source Code API
  - [x] Uma falha na página 2 da listagem de um tipo: o que já foi gravado fica, nenhuma página desse tipo é marcada como ausente e o código de saída é 1 (INV-07)
  - [x] Uma falha na listagem de módulos deixa as referências por `module_id` como `indeterminado`, o inventário segue e o código de saída é 1
  - [x] O resumo por tipo traz o total, os novos, os alterados, os inalterados e os ausentes (INV-08), e o token não aparece na saída
  - [x] Os testes dos scripts da Fase 0 continuam passando
- **Testes:** unit · **Gate:** build (fim da Fase B)
- **Commit:** `feat(commands): adiciona comando extract`

### T11: Renderização do Markdown

- **O quê:** `renderMarkdown(...)` em `src/transform/to-markdown.js`: o front matter em JSON, na ordem da MD-02, a parte legível da MD-03 e a cerca dinâmica. Também calcula o caminho do arquivo pelas regras A6 e A7.
- **Onde:** `src/transform/to-markdown.js`
- **Depende de:** T10
- **Requisitos:** MD-01 (caminho), MD-02, MD-03, MD-04, A5, A6, A7, R8 e os casos de borda (`---`, crases, idioma com `/` ou `..`)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices`
- **Pronto quando:**
  - [x] A mesma entrada gera uma saída idêntica byte a byte (MD-04)
  - [x] Uma string com crases faz a cerca crescer, e o bloco continua legível de volta
  - [x] O rich text sai como o HTML original, e uma imagem `{src, alt}` vira `![alt](src)`
  - [x] `language: '../x'` gera um caminho dentro de `data/markdown/`, e sem `language` o caminho vai para `sem-idioma/`
  - [x] Nem `password` nem `publicAccessRules` aparecem no MD (R8)
  - [x] Uma página sem blocos sai com "Nenhum bloco de conteúdo."
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(transform): adiciona geração do Markdown por página`

### T12: Verificação do Markdown

- **O quê:** `verifyMarkdown(md, esperado)` em `src/transform/md-verify.js`, com o front matter e os blocos `json bloco` comparados em profundidade, e o motivo da primeira divergência.
- **Onde:** `src/transform/md-verify.js`
- **Depende de:** T11
- **Requisitos:** VER-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um MD gerado pela T11 passa
  - [x] Um campo removido de um bloco, um bloco a mais, um bloco a menos, a ordem trocada e uma chave do front matter alterada são reprovados, cada um com o motivo esperado
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(transform): adiciona verificação do Markdown gerado`

### T13: Verificação de cobertura

- **O quê:** `verificarCobertura(pagina, blocos)` em `src/transform/coverage.js`. Toda string não vazia das três estruturas precisa estar dentro de algum `campos` ou sob uma chave de layout permitida.
- **Onde:** `src/transform/coverage.js`
- **Depende de:** T12
- **Requisitos:** VER-04 (E1)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Uma fixture completa passa
  - [x] Uma string colocada fora de qualquer bloco e fora das chaves permitidas reprova a página, com o `caminho_no_json` dela
  - [x] Strings sob `cssClass`, `styles` e `rowMetaData` não reprovam
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(transform): adiciona verificação de cobertura do conteúdo`

### T14: Comando `transform`

- **O quê:** `src/commands/transform.js`, que roda sem token. Para cada página em `extraida`, confere o hash do JSON bruto, faz o parse e a renderização, grava num temporário, lê de volta, verifica (VER-01 e VER-04), renomeia e muda o estado na mesma transação. Se falhar, apaga o temporário e grava o `erro`. Se o caminho do MD mudou, remove o MD antigo da mesma página.
- **Onde:** `src/commands/transform.js`
- **Depende de:** T13
- **Requisitos:** MD-01, VER-02, VER-03, EST-03, OBS-01, CLI-02 (sem token)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] 3 páginas válidas vão para `md_gerado` com o arquivo gravado, e uma segunda execução não processa nada
  - [x] Uma página com o JSON bruto alterado (o hash não bate) fica `extraida`, com o erro "JSON bruto difere do hash; rode extract"
  - [x] Forçando uma falha na verificação, não sobra MD nem temporário, e o estado continua `extraida`
  - [x] Um erro simulado depois de gravar o arquivo e antes do commit deixa o estado `extraida`, e a próxima execução conclui a página (EST-03)
- **Testes:** unit · **Gate:** build (fim da Fase C)
- **Commit:** `feat(commands): adiciona comando transform`

### T15: Consultas do relatório

- **O quê:** `listarPaginas()`, `totais()`, `usoPorTema()`, `candidatosExclusao(temasNativos)` e `templatesComMesmoNomeBase()` (R6) em `inventory-store.js`.
- **Onde:** `src/store/inventory-store.js`
- **Depende de:** T14
- **Requisitos:** REP-01 (dados), REP-03 (totais e uso por tema), REP-04 com a E3, R6
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Os candidatos a exclusão excluem os módulos referenciados por caminho **ou** por `module_id`, os módulos nativos e os templates com `deleted=1` ou em uso
  - [x] O uso por tema conta as páginas por template e por módulo, em separado
  - [x] Um template inexistente `x.html` aparece ligado a `x__excluido.html`, se esse estiver na listagem
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona consultas do relatório de inventário`

### T16: Exportação do CSV

- **O quê:** `exportCsv(linhas)` em `src/report/export-csv.js`.
- **Onde:** `src/report/export-csv.js`
- **Depende de:** T15
- **Requisitos:** REP-01 e REP-02
- **Ferramentas:** MCP nenhum. Skills: `security-best-practices` (injeção de fórmula)
- **Pronto quando:**
  - [x] O BOM e o cabeçalho com as 22 colunas da REP-01 estão na ordem certa
  - [x] Valores que começam com `=`, `+`, `-`, `@`, tab ou CR ganham o prefixo `'`, e as aspas internas são duplicadas
  - [x] Uma quebra de linha dentro de um valor não quebra a linha do CSV
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(report): adiciona exportação CSV do inventário`

### T17: Painel HTML

- **O quê:** `renderDashboard(dados)` em `src/report/dashboard-html.js`, com os totais, o uso por tema, a tabela filtrável, os candidatos com o aviso fixo e os templates com o mesmo nome-base. É autocontido, monta as tabelas com `textContent` e embute os dados em JSON escapado.
- **Onde:** `src/report/dashboard-html.js`
- **Depende de:** T16
- **Requisitos:** REP-03, REP-04, REP-05, R6, R8 e R10
- **Ferramentas:** MCP nenhum. Skills: `security-best-practices` (XSS)
- **Pronto quando:**
  - [x] Um nome `</script><script>alert(1)</script>` não gera nenhuma tag nova no HTML, nem no JSON embutido nem nas seções pré-renderizadas
  - [x] Não há `src=` nem `href=` externos, e não há `innerHTML` no JS
  - [x] O aviso da REP-04 aparece com o texto exato
  - [x] Não há `password` nem `publicAccessRules` no HTML
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(report): adiciona painel HTML do inventário`

### T18: Comando `report`

- **O quê:** `src/commands/report.js`, que roda sem token. Gera `data/relatorios/inventario.csv` e `painel.html` com escrita atômica e imprime o resumo.
- **Onde:** `src/commands/report.js`
- **Depende de:** T17
- **Requisitos:** REP-01, REP-03, REP-06, OBS-01 e CLI-02
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com um banco de fixture, os dois arquivos são gerados e o resumo traz os totais
  - [x] Com o banco vazio, a mensagem da REP-06 sai, não é gerado nenhum arquivo e o código de saída é 1
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona comando report`

### T19: `cli.js` e scripts npm

- **O quê:** criar `cli.js` na raiz, que despacha `extract`, `transform` e `report`, com o `requireToken` só no `extract`, e acrescentar `npm run extract`, `transform` e `report` no `package.json`.
- **Onde:** `cli.js` e `package.json`
- **Depende de:** T18
- **Requisitos:** CLI-01 e CLI-02
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um comando desconhecido mostra o uso e sai com 1
  - [x] Com `spawn` numa pasta sem `.env`: o `extract` sai com a mensagem da CFG-02, e o `report` sai com a mensagem da REP-06 (sem cobrar o token)
  - [x] Não aparece `ExperimentalWarning` no stderr do `npm run`
- **Testes:** unit · **Gate:** build
- **Commit:** `feat(cli): adiciona cli.js com extract, transform e report`

### T20: README da Fase 1

- **O quê:** atualizar o `README.md`:
  - o status;
  - os comandos `npm run extract`, `transform` e `report`, com os códigos de saída;
  - as saídas em `data/`;
  - os links para os ADRs 008 a 010;
  - a nota de que o `ExperimentalWarning` é desligado de propósito.
- **Onde:** `README.md`
- **Depende de:** T19
- **Requisitos:** documentação (sem um critério de aceite próprio)
- **Ferramentas:** MCP nenhum. Skills: `docs-writer`
- **Pronto quando:**
  - [x] Os comandos e os caminhos do README batem com o `package.json` e o `cli.js`
  - [x] Os links dos ADRs apontam para arquivos que existem
- **Testes:** none · **Gate:** build
- **Commit:** `docs: documenta comandos e saídas da Fase 1 no README`

### Fase E: correções da rodada 1 do Verifier (E4 e E6)

> As emendas E4 a E6 foram aprovadas em 2026-11-28. A E5 só muda o texto da spec. Os testes das lacunas M11, M38 e M40 já entraram em `d26b9da`, `f994a83` e `bb6891a`, e a correção de `published` em `357ed6b`.

### T21: Front matter esperado independente (E4)

- **O quê:** `frontMatterEsperado({ paginaRaw, linha, store })` em `src/transform/front-matter-esperado.js`, conforme o adendo do design. O `transform` passa a usá-la na VER-01.
- **Onde:** `src/transform/front-matter-esperado.js` e `src/commands/transform.js`
- **Depende de:** T20
- **Requisitos:** VER-01 (E4) e VER-02
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] O módulo não importa nada de `to-markdown.js`, e um teste estático confere isso
  - [x] Um erro de mapeamento injetado no gerador (por exemplo, `idioma` lido de outro campo) faz o `transform` deixar a página em `extraida`, com o `erro` `front matter: chave idioma diferente`
  - [x] Um `template_existe` errado no front matter, com o valor certo no SQLite, também reprova a página
  - [x] As páginas válidas continuam indo para `md_gerado`
- **Testes:** unit · **Gate:** quick
- **Commit:** `fix(transform): monta o front matter esperado da VER-01 por caminho independente`

### T22: Schema v2 e folhas de estilo no store (E6)

- **O quê:** a migração para `user_version = 2`, com a tabela `pagina_estilos`, a função `substituirEstilos` e o `recalcularLegado` e o `dependeDeLegado` passando a considerar as folhas de estilo.
- **Onde:** `src/store/schema.js`, `src/store/inventory-store.js` e `src/extract/dependencies.js` (só o `dependeDeLegado`)
- **Depende de:** T21
- **Requisitos:** DEP-09 (E6), DEP-11 (gravação) e EST-04
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (SQL só com parâmetros)
- **Pronto quando:**
  - [x] Um banco novo fica em `user_version = 2`, e um banco v1 com dados migra para v2 sem perder linhas
  - [x] Uma folha legada, uma com `existe = nao` e uma `indeterminado` dão `depende_de_legado = 1`, cada uma num teste. Uma folha em `cortex` com `existe = sim` não muda o resultado, e uma folha de `temasNativos` não conta
  - [x] O teste de consistência entre `dependeDeLegado` e `recalcularLegado` inclui os casos com folhas de estilo
  - [x] `substituirEstilos` troca todas as linhas da página de uma vez
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona folhas de estilo da página ao inventário e ao cálculo de legado`

### T23: Extração das folhas de estilo (E6)

- **O quê:** `extrairEstilos(pagina)` em `dependencies.js`, e o `extract` passa a gravar e checar as folhas de estilo e a imprimir a linha delas no resumo.
- **Onde:** `src/extract/dependencies.js` e `src/commands/extract.js`
- **Depende de:** T22
- **Requisitos:** DEP-11, DEP-09 (E6), OBS-01 (E5) e E5 (caminho inválido)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (normalização de caminho)
- **Pronto quando:**
  - [x] Cada formato da DEP-11 tem um teste com o resultado exato: string, objeto com `path`, objeto com `url` só do Design Manager, URL absoluta, `//cdn`, objeto sem caminho, caminho com `..` e `attachedStylesheets` ausente ou vazio
  - [x] A mesma folha usada por duas páginas gera **uma** chamada à Source Code API, e o resumo traz `folhas de estilo checadas: 1 (…)`
  - [x] Uma página só com uma folha legada fica com `depende_de_legado = 1` no fluxo completo do `extract`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(extract): extrai e checa as folhas de estilo anexadas às páginas`

### T24: Folhas de estilo no MD, no CSV e no painel (E6)

- **O quê:** `folhas_estilo` no front matter (no gerador e no esperado da T21), a coluna nova no CSV e o `paginasEstilo` no uso por tema e no painel.
- **Onde:** `src/transform/to-markdown.js`, `src/transform/front-matter-esperado.js`, `src/store/inventory-store.js` (consultas), `src/report/export-csv.js` e `src/report/dashboard-html.js`
- **Depende de:** T23
- **Requisitos:** MD-02 (E6), VER-01 (E4), REP-01 (E6) e REP-03 (E6)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices` (escape no CSV e no HTML)
- **Pronto quando:**
  - [x] O front matter traz `folhas_estilo` logo depois de `template_existe`, e a VER-01 reprova uma folha alterada no MD
  - [x] O CSV tem as 23 colunas, com "folhas de estilo com problema" logo depois de "módulos não encontrados", e a contagem certa numa fixture
  - [x] O uso por tema conta as páginas por folha de estilo, separado de template e de módulo, e o painel mostra essa contagem escapada
- **Testes:** unit · **Gate:** build (fim da Fase E)
- **Commit:** `feat(report): mostra as folhas de estilo no MD, no CSV e no painel`

---

## Etapa final: execução real na sandbox (depois do Verifier)

1. `npm run extract`: o operador acompanha o resumo. Só GET, mais cerca de 30 chamadas fixas e as checagens únicas.
2. `npm run transform` e `npm run report`.
3. Leio só os resumos impressos e as seções agregadas do painel (totais, uso por tema e candidatos), nunca os JSONs brutos (ADR-006).
4. Commit de `data/`, apresentação dos números e parada.

---

## Mapa de execução

```
Fase A → Fase B → Fase C → Fase D → Verifier → Etapa final

Fase A:  T1 → T2 → T3 → T4 → T5
Fase B:  T6 → T7 → T8 → T9 → T10
Fase C:  T11 → T12 → T13 → T14
Fase D:  T15 → T16 → T17 → T18 → T19 → T20
```

A execução é estritamente sequencial.

**Lotes para sub-agentes** (cerca de 7 tarefas, com fases inteiras):

| Lote | Fases | Tarefas | Total |
| --- | --- | --- | --- |
| Lote 1 | Fase A | T1 a T5 | 5 |
| Lote 2 | Fase B | T6 a T10 | 5 |
| Lote 3 | Fase C | T11 a T14 | 4 |
| Lote 4 | Fase D | T15 a T20 | 6 |
| Lote 5 | Fase E (rodada 1 do Verifier) | T21 a T24 | 4 |

Juntar duas fases passaria de 7 tarefas.

### Validação de borda entre lotes

Antes de disparar o lote seguinte, o orquestrador confere sozinho (sem confiar só no resumo do sub-agente) que a fase anterior entregou o contrato do qual a próxima depende. Se alguma checagem falhar, o lote seguinte não começa: a falha vira tarefa de correção.

| Borda | Checagens |
| --- | --- |
| Comum a todas | `git log` mostra um commit por tarefa do lote, com a mensagem planejada; a árvore está limpa; o gate de build passa; o total de testes não baixou em relação à borda anterior (piso 133) |
| A → B | `openStore(':memory:')` cria `user_version = 1` e as 6 tabelas; o `store` expõe `transacao`, `iniciarExecucao`, `finalizarExecucao`, `registrarPagina`, `mudarEstado`, `paginasEm`, `marcarAusentes`, `upsertModulo`, `upsertTemplateListado`, `substituirDependencias`, `gravarChecagem` e `recalcularLegado`; `estados.js` exporta `assertTransicao` e `TransicaoInvalidaError`; `loadConfig({ requireToken: false })` funciona sem `.env`; `config/migracao.json` tem `temaNovo = "cortex"` |
| B → C | `listAllPages`, `listModules`, `listTemplates`, `parseContent`, `temaDe`, `resolverReferencia` e `dependeDeLegado` exportados; `parseContent` de uma página sintética devolve blocos com `campos` e `caminho_no_json`; `src/commands/extract.js` exporta `run`; os scripts da Fase 0 importam de `src/commands/comum.js` |
| C → D | `renderMarkdown`, `verifyMarkdown`, `verificarCobertura` e o `run` do `transform` exportados; um MD sintético gerado por `renderMarkdown` passa em `verifyMarkdown`, e o mesmo MD com um campo alterado é reprovado |
| E → Verifier (rodada 2) | `user_version = 2` com a tabela `pagina_estilos`; `frontMatterEsperado` exportado, sem importar `to-markdown.js`; um MD sintético passa na VER-01, e o mesmo MD com `idioma` trocado no gerador é reprovado; o `extract` com cliente falso grava e checa uma folha de estilo legada e marca a página como dependente; o CSV tem 23 colunas |
| D → Verifier | `exportCsv`, `renderDashboard` e o `run` do `report` exportados; `node cli.js foo` sai com 1 e mostra o uso; `npm run report` numa pasta sem `.env` e sem banco sai com a mensagem da REP-06, sem cobrar o token |

---

## Checagem de granularidade

| Tarefa | Escopo | Status |
| --- | --- | --- |
| T1 | Config, mais 2 funções de config/bootstrap (coesas: o mesmo contrato `requireToken`) | ⚠️ OK, coeso |
| T2 | 1 módulo (estados) | ✅ |
| T3 | Schema e `openStore` (coesos) | ✅ |
| T4 | Funções do repositório de páginas, no mesmo arquivo e com o mesmo agregado | ⚠️ OK, coeso |
| T5 | Funções de dependências, no mesmo arquivo | ⚠️ OK, coeso |
| T6 | 1 função | ✅ |
| T7 | 2 índices com o mesmo padrão de paginação por `offset` | ⚠️ OK, coeso |
| T8 | 1 módulo (parser) | ✅ |
| T9 | 1 módulo (dependências) | ✅ |
| T10 | 1 comando (orquestração), mais a mudança de lugar de `comum.js` | ⚠️ OK: a mudança é pré-requisito do comando |
| T11 | 1 módulo | ✅ |
| T12 | 1 módulo | ✅ |
| T13 | 1 módulo | ✅ |
| T14 | 1 comando | ✅ |
| T15 | Consultas, no mesmo arquivo | ⚠️ OK, coeso |
| T16 | 1 função | ✅ |
| T17 | 1 módulo | ✅ |
| T18 | 1 comando | ✅ |
| T19 | 1 arquivo, mais os scripts npm | ✅ |
| T20 | 1 arquivo de docs | ✅ |

## Checagem diagrama × definição

| Tarefa | Depende de (no corpo) | O diagrama mostra | Status |
| --- | --- | --- | --- |
| T1 | — | — | ✅ |
| T2 | T1 | T1 → T2 | ✅ |
| T3 | T2 | T2 → T3 | ✅ |
| T4 | T3 | T3 → T4 | ✅ |
| T5 | T4 | T4 → T5 | ✅ |
| T6 | T5 | Fase A → T6 | ✅ |
| T7 | T6 | T6 → T7 | ✅ |
| T8 | T7 | T7 → T8 | ✅ |
| T9 | T8 | T8 → T9 | ✅ |
| T10 | T9 | T9 → T10 | ✅ |
| T11 | T10 | Fase B → T11 | ✅ |
| T12 | T11 | T11 → T12 | ✅ |
| T13 | T12 | T12 → T13 | ✅ |
| T14 | T13 | T13 → T14 | ✅ |
| T15 | T14 | Fase C → T15 | ✅ |
| T16 | T15 | T15 → T16 | ✅ |
| T17 | T16 | T16 → T17 | ✅ |
| T18 | T17 | T17 → T18 | ✅ |
| T19 | T18 | T18 → T19 | ✅ |
| T20 | T19 | T19 → T20 | ✅ |

Nenhuma tarefa depende de uma fase posterior.

## Checagem de testes junto com o código

| Tarefa | Camada | A matriz exige | A tarefa diz | Status |
| --- | --- | --- | --- | --- |
| T1 | Core config/bootstrap e config | unit | unit | ✅ |
| T2 a T5 | Store | unit | unit | ✅ |
| T6 a T9 | Extração | unit | unit | ✅ |
| T10 | Comandos | unit | unit | ✅ |
| T11 a T13 | Transformação | unit | unit | ✅ |
| T14 | Comandos | unit | unit | ✅ |
| T15 | Store | unit | unit | ✅ |
| T16 e T17 | Relatório | unit | unit | ✅ |
| T18 e T19 | Comandos e CLI | unit | unit | ✅ |
| T20 | Docs | none | none | ✅ |

## Rastreabilidade

| Requisito | Tarefas |
| --- | --- |
| INV-01 a INV-08 | T4, T6, T10 |
| DEP-11 e DEP-09 (E6) | T22, T23 |
| VER-01 (E4) | T21, T24 |
| MD-02, REP-01 e REP-03 (E6) | T24 |
| DEP-01 a DEP-10 (com a E2) | T5, T7, T9, T10 |
| PAR-01 a PAR-04 | T8 |
| MD-01 a MD-04 | T11, T14 |
| VER-01, VER-02, VER-03 e VER-04 (E1) | T12, T13, T14 |
| REP-01 a REP-06 (com a E3) | T15, T16, T17, T18 |
| CLI-01 e CLI-02 | T1, T19 |
| EST-01 a EST-04 | T2, T3, T4, T14 |
| OBS-01 | T10, T14, T18 |

**Cobertura:** 44 de 44 critérios mapeados (DEP-11 da E6 incluída).
