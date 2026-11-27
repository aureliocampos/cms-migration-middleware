# Fase 0 — Validação da API: tarefas

## Protocolo de execução (OBRIGATÓRIO, não pular)

Implemente estas tarefas com a skill `tlc-spec-driven`: **ative-a pelo nome e siga o fluxo Execute e as Critical Rules.** Não procure os arquivos da skill pelo caminho no disco. A skill é a fonte oficial do fluxo completo (ciclo por tarefa, delegação a sub-agentes, revisão de adequação, Verifier e sensor de discriminação).

**Se a skill não puder ser ativada, PARE e avise o usuário. Não siga sem ela.**

---

**Spec:** [spec.md](spec.md) · **Design:** [design.md](design.md)
**Status:** Em execução (aprovado na Parada 3, em 2026-11-27). Concluído: T1 a T14, Verifier PASS na iteração 2 ([validation.md](validation.md))

---

## Test Coverage Matrix

> Gerada a partir da spec, do design e do [ADR-001](../../../docs/adr/001-node-24-esm-sem-dependencias.md) (`node:test`, sem dependências). Diretrizes de teste encontradas no repositório: nenhuma (não há `CLAUDE.md`, `CONTRIBUTING.md` nem testes existentes), então valem os padrões fortes da skill. Confirmar antes do Execute.

| Camada | Tipo de teste | Cobertura esperada | Local | Comando |
| --- | --- | --- | --- | --- |
| Core: cliente HubSpot (`src/core/hubspot-client.js`) | unit | Todos os ramos. Cada critério do HSC-01 a HSC-13 tem ao menos um teste. `fetch`, `sleep`, `now` e `random` falsos, sem rede e sem espera real | `test/core/*.test.js` | `npm test` |
| Core: utilitários (`logger`, `config`, `files`, `bootstrap`) | unit | Cada critério relacionado (CFG, HSC-12, escrita atômica) e os casos de erro | `test/core/*.test.js` | `npm test` |
| Extração (`src/extract/**`) | unit | 1:1 com os critérios do TIP, AMO, PAG e SRC, incluindo os casos de borda listados. Cliente falso e pasta temporária (`fs.mkdtemp`) | `test/extract/*.test.js` | `npm test` |
| Relatório (`src/report/**`) | unit | 1:1 com o REL-01 a REL-14. Fixtures sintéticas em `test/fixtures/raw/` (nenhum dado real da Cortex) | `test/report/*.test.js` | `npm test` |
| Comandos (`scripts/fase0/*.js`) | unit | `run()` com `ctx` falso: o caminho feliz, cada erro de entrada e o código de saída de cada critério (TOK, PAG-04/05, SRC-06/08, REL-10/12) | `test/scripts/*.test.js` | `npm test` |
| Auditoria de escrita | unit (estática) | Varre `src/` e `scripts/` e falha se houver `POST`, `PUT`, `PATCH` ou `DELETE` fora do `inspectToken` | `test/seguranca/*.test.js` | `npm test` |
| Config (`config/*.json`, `package.json`, `.gitignore`, `.env.example`) | none | Só o gate de build | — | gate de build |
| Documentação (`README.md`) | none | — | — | — |

## Gate Check Commands

> Definidos pelo design. Confirmar antes do Execute.

| Nível | Quando usar | Comando |
| --- | --- | --- |
| Quick | Depois de cada tarefa com testes unitários | `npm test` (`node --test`) |
| Full | Igual ao quick, porque não há testes de integração (as chamadas reais ficam na Etapa 5, fora do gate) | `npm test` |
| Build | Tarefas de config/docs e fim de cada fase | `npm test && node -e "for (const f of ['config/hubspot.json','config/content-types.json','package.json']) JSON.parse(require('fs').readFileSync(f,'utf8'))"` |

---

## Plano de execução

As fases rodam em sequência, e as tarefas de cada fase também, na ordem.

### Fase 1: Fundação

```
T1 → T2 → T3 → T4
```

### Fase 2: Núcleo

```
T5 → T6 → T7
```

### Fase 3: Extração e relatório

```
T8 → T9 → T10
```

### Fase 4: Comandos e documentação

```
T11 → T12 → T13 → T14
```

---

## Detalhamento das tarefas

### T1: Base do projeto e configuração

**Status:** ✅ Concluída (`8245728`)

**O quê:** criar `package.json` (`"type": "module"`, `engines.node >= 24`, sem dependências, scripts `test` e `fase0:*`), `.gitignore` (`.env`, `node_modules/`), `.env.example` (`HUBSPOT_TOKEN_SANDBOX=` com um comentário sobre os escopos necessários), `config/hubspot.json` e `config/content-types.json`, com o conteúdo definido no design.
**Onde:** `package.json`, `.gitignore`, `.env.example`, `config/hubspot.json`, `config/content-types.json`
**Depende de:** nenhuma
**Reusa:** —
**Requisitos:** CFG-03, CFG-04, TIP-01

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] `package.json` sem `dependencies` nem `devDependencies`, com `engines.node` `>=24`
- [ ] `.gitignore` contém `.env`. `data/` **não** está nele (ADR-005)
- [ ] `.env.example` contém `HUBSPOT_TOKEN_SANDBOX=` sem valor
- [ ] Os dois JSONs de `config/` são válidos e seguem o design (2026-09)
- [ ] O gate de build passa (o `npm test` passa sem testes)

**Testes:** none · **Gate:** build
**Commit:** `chore: inicializa projeto Node 24 sem dependências e configs da Fase 0`

---

### T2: Logger com mascaramento

**Status:** ✅ Concluída (`c00a10d`)

**O quê:** `maskSecrets(texto, segredos)` e `createLogger({ secrets, stream })`, com `info`, `warn`, `error` e `mask`, numa linha por chamada, no stderr.
**Onde:** `src/core/logger.js`, `test/core/logger.test.js`
**Depende de:** T1
**Reusa:** —
**Requisitos:** HSC-12

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Todas as ocorrências do segredo viram `***`, inclusive várias na mesma linha
- [ ] Segredos vazios ou com menos de 8 caracteres são ignorados
- [ ] Cada chamada grava exatamente uma linha no stream injetado
- [ ] Gate: `npm test`, com pelo menos 4 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(core): adiciona logger com mascaramento de segredos`

---

### T3: Carregamento da configuração

**Status:** ✅ Concluída (`752a16d`)

**O quê:** `loadConfig({ envPath, env, configDir })` → `{ token, hubspot }` e a classe `ConfigError`, com a mensagem exata do CFG-02.
**Onde:** `src/core/config.js`, `test/core/config.test.js`
**Depende de:** T1
**Reusa:** `process.loadEnvFile`
**Requisitos:** CFG-01, CFG-02

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Um `.env` temporário com o token devolve o token e o `hubspot.json` parseado
- [ ] Sem `.env`, com a variável vazia ou ausente, lança `ConfigError` com a mensagem exata do CFG-02
- [ ] O token não aparece em nenhuma saída
- [ ] Gate: `npm test`, com pelo menos 4 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(core): carrega token do .env e config do HubSpot`

---

### T4: Escrita atômica de arquivos

**Status:** ✅ Concluída (`7d0f723`)

**O quê:** `writeJsonAtomic(caminho, dados)` → bytes (cria a pasta, grava um arquivo temporário e faz o rename, com JSON indentado em 2 espaços e `\n` no fim) e `sanitizeFileName(texto)`.
**Onde:** `src/core/files.js`, `test/core/files.test.js`
**Depende de:** T1
**Reusa:** `node:fs/promises`
**Requisitos:** AMO-02, SRC-05 (nome sanitizado), caso de borda da escrita atômica e da criação de pasta

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] O arquivo gravado é igual a `JSON.stringify(dados, null, 2) + '\n'`, e o retorno é o tamanho em bytes
- [ ] Cria as subpastas que faltam
- [ ] Nenhum arquivo temporário sobra depois de gravar
- [ ] `sanitizeFileName('Cortex Intelligence/templates/home.html')` devolve `Cortex_Intelligence__templates__home.html`
- [ ] Gate: `npm test`, com pelo menos 4 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(core): adiciona escrita atômica de JSON`

---

### T5: Cliente HubSpot somente leitura

**Status:** ✅ Concluída (`106c853`)

**O quê:** `createHubSpotClient(opções)`, com `request`, `get` e `inspectToken`, a política de métodos, a fila de 300 ms, o retry no 429 (com as emendas E4), as classes de erro e o log por chamada. Inclui o teste estático de auditoria de escrita.
**Onde:** `src/core/hubspot-client.js`, `test/core/hubspot-client.test.js`, `test/seguranca/sem-escrita.test.js`, `test/helpers/fake-fetch.js`
**Depende de:** T2
**Reusa:** `maskSecrets` e `createLogger` (T2)
**Requisitos:** HSC-01 a HSC-13

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Um teste por critério, de HSC-01 a HSC-13, cobrindo:
  - [ ] `Retry-After` em segundos, em data HTTP, ausente, acima de 60 s e inválido
  - [ ] `policyName: DAILY`
  - [ ] limite de 5 tentativas
  - [ ] timeout e erro de rede
  - [ ] corpo não JSON
- [ ] O intervalo de pelo menos 300 ms e a requisição única em andamento são verificados com relógio falso
- [ ] Nenhum teste faz chamada real nem espera de verdade
- [ ] A auditoria estática passa (só o `inspectToken` usa `POST`)
- [ ] Gate: `npm test`, com pelo menos 18 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(core): adiciona cliente HubSpot somente leitura com pausa e retry 429`

---

### T6: Registro de tipos de conteúdo e adaptador `cms-page`

**Status:** ✅ Concluída (`1e21280`).

**O quê:** `loadContentTypes({ configPath, adaptersDir })`, `getContentType(tipos, id)`, a classe `UnknownContentTypeError` e `src/extract/adapters/cms-page.js` (`createAdapter(entrada)`).
**Onde:** `src/extract/content-types.js`, `src/extract/adapters/cms-page.js`, `test/extract/content-types.test.js`
**Depende de:** T1
**Reusa:** `config/content-types.json` (T1)
**Requisitos:** TIP-02, TIP-03, TIP-04 (erro), TIP-05

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Devolve só os tipos habilitados, na ordem do arquivo, com `listPath` e `byIdPath`
- [ ] Um adaptador inexistente gera um erro com o `id` e o módulo
- [ ] Um nome de adaptador inválido (`../x`) é rejeitado
- [ ] Um tipo desconhecido gera um erro com a lista de tipos válidos
- [ ] Uma config temporária com um adaptador falso de "blog" carrega sem mudar o código (TIP-05)
- [ ] Gate: `npm test`, com pelo menos 6 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(extract): adiciona registro de tipos de conteúdo com adaptador cms-page`

---

### T7: Bootstrap dos comandos

**Status:** ✅ Concluída (`1fd46a1`).

**O quê:** `createContext({ root })` (configuração, logger, cliente, tipos e `dataDir`) e `runCommand(run, { argv, root })`, que trata `ConfigError` e define o código de saída.
**Onde:** `src/core/bootstrap.js`, `test/core/bootstrap.test.js`
**Depende de:** T3, T5, T6
**Reusa:** `loadConfig`, `createLogger`, `createHubSpotClient` e `loadContentTypes`
**Requisitos:** CFG-02 (código 1, sem chamada de rede)

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Sem token, `runCommand` imprime a mensagem do CFG-02, devolve 1 e não chama o `fetch`
- [ ] Com token, o `run` recebe um `ctx` completo, e o código que ele devolve vira o código de saída
- [ ] Gate: `npm test`, com pelo menos 3 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(core): adiciona bootstrap e execução padronizada dos comandos`

---

### T8: Amostras e busca de página por ID

**Status:** ✅ Concluída (`6ffc605`). Inclui a correção S3.

**O quê:** `fetchSamples`, `fetchPageById`, `PageNotFoundError` e `formatSavedLine`.
**Onde:** `src/extract/pages.js`, `test/extract/pages.test.js`
**Depende de:** T4, T6
**Reusa:** `writeJsonAtomic` (T4), tipos (T6) e a interface `client.get` (T5, falsa nos testes)
**Requisitos:** AMO-01 a AMO-05, PAG-01 a PAG-03, PAG-06

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] As amostras gravam `<tipo>-lista.json` e `<tipo>-<id>.json` com o corpo exato
- [ ] Um tipo vazio gera a mensagem do AMO-03
- [ ] Uma falha num tipo não impede os outros e entra em `failures`
- [ ] A busca por ID com tipo usa o `byIdPath`. Sem tipo, um 404 passa para o próximo, e qualquer outro erro interrompe
- [ ] Um ID não encontrado em nenhum tipo gera `PageNotFoundError` com a lista de tipos
- [ ] `formatSavedLine` não contém nenhum conteúdo do JSON além do nome
- [ ] Gate: `npm test`, com pelo menos 9 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(extract): adiciona amostras e busca de páginas por ID`

---

### T9: Checagem de existência na Source Code API

**Status:** ✅ Concluída (`095f072`).

**O quê:** `createAssetsChecker({ client, metadataPath })` com `check(caminho, env)`, `encodeSourcePath(caminho)` e cache em memória.
**Onde:** `src/extract/assets-check.js`, `test/extract/assets-check.test.js`
**Depende de:** T4, T5
**Reusa:** `HubSpotError` e `NetworkError` (T5) e `sanitizeFileName` (T4) para o nome do arquivo
**Requisitos:** SRC-01 a SRC-05, SRC-07

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] A codificação por segmento cobre espaços, acentos e a `/` inicial
- [ ] Os resultados são 200 → `existe: true`, 404 → `false`, e 401/403/5xx ou erro de rede → `null`
- [ ] O mesmo `env:caminho` gera 1 chamada só, inclusive em chamadas simultâneas
- [ ] O nome do arquivo segue `<env>--<caminho-sanitizado>.json`
- [ ] Gate: `npm test`, com pelo menos 7 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(extract): adiciona checagem de existência na Source Code API com cache`

---

### T10: Gerador do relatório de campos

**Status:** ✅ Concluída (`b377e5c`). Lacunas de precisão da spec resolvidas por interpretação: `module_id` numérico entra no REL-14 convertido em texto; a tabela de módulos é agrupada por chave; o corte de 200 caminhos mantém os primeiros em ordem alfabética; arquivo com nome fora do padrão também vai para "Arquivos ignorados".

**O quê:** `collectSources(rawDir)` e `buildFieldReport(fontes)`, com as 7 seções, a subseção de módulos, o mascaramento, os limites e a ordenação estável.
**Onde:** `src/report/field-report.js`, `test/report/field-report.test.js`, `test/fixtures/raw/**`
**Depende de:** T9 (formato dos arquivos de Source Code)
**Reusa:** —
**Requisitos:** REL-01 a REL-11, REL-13, REL-14

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] As fixtures sintéticas cobrem:
  - [ ] uma página drag and drop (`layoutSections`), uma estática (`widgets`) e uma com `widgetContainers`
  - [ ] uma traduzida (`translatedFromId`, `translations`)
  - [ ] uma com `password` preenchido
  - [ ] uma listagem que repete uma página
  - [ ] um JSON inválido
  - [ ] 2 checagens de Source Code
- [ ] As 7 seções aparecem na ordem do REL-02, com os valores esperados
- [ ] A deduplicação por tipo e ID funciona, e o arquivo inválido entra em "Arquivos ignorados"
- [ ] O `password` aparece como `*** (preenchido)`
- [ ] O corte em 200 caminhos e na profundidade 8 gera o aviso
- [ ] Duas execuções produzem saída idêntica
- [ ] Gate: `npm test`, com pelo menos 14 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(report): adiciona gerador determinístico do relatório de campos`

---

### T11: Comando `fase0:check-token`
**Status:** ✅ Concluída (`d3054ce`). Teste extra do 404 em tipo no `a789661`.

**O quê:** `scripts/fase0/check-token.js`, com `run(argv, ctx)`: chama o `inspectToken`, faz as sondagens por tipo e a de Source Code (`probePath`), interpreta 401/403 (escopos em `errors[].context`) e define o código de saída.
**Onde:** `scripts/fase0/check-token.js`, `test/scripts/check-token.test.js`
**Depende de:** T7
**Reusa:** `runCommand` (T7), `ctx.client` e `ctx.contentTypes`
**Requisitos:** TOK-01 a TOK-05

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Imprime os escopos em ordem alfabética, o hub e o app
- [ ] Se o `inspectToken` falha, segue com as sondagens
- [ ] Um 401 gera a mensagem do TOK-04
- [ ] Um 403 com `requiredGranularScopes` lista os escopos
- [ ] Na sondagem de Source Code, 404 conta como OK
- [ ] O código de saída segue o TOK-05
- [ ] Gate: `npm test`, com pelo menos 6 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(fase0): adiciona comando check-token`

---

### T12: Comandos `fase0:amostras` e `fase0:pagina`
**Status:** ✅ Concluída (`3213e0f`). Execução direta sem `.env` coberta no `a789661`.

**O quê:** `scripts/fase0/amostras.js` e `scripts/fase0/pagina.js`, com `parseArgs`, validação do ID e do `--tipo`, vários IDs e códigos de saída.
**Onde:** `scripts/fase0/amostras.js`, `scripts/fase0/pagina.js`, `test/scripts/amostras-pagina.test.js`
**Depende de:** T7, T8
**Reusa:** `fetchSamples`, `fetchPageById`, `formatSavedLine` (T8) e `getContentType` (T6)
**Requisitos:** AMO-04 (código 1), PAG-04, PAG-05, TIP-04

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Um ID não numérico é rejeitado sem chamar o cliente
- [ ] Um `--tipo` inválido sai com código 1 e lista os tipos
- [ ] Com vários IDs, o comando continua depois de uma falha e sai com 1
- [ ] Sem falhas, sai com 0
- [ ] As amostras com falha parcial saem com 1
- [ ] Gate: `npm test`, com pelo menos 6 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(fase0): adiciona comandos amostras e pagina`

---

### T13: Comandos `fase0:source-code` e `fase0:relatorio`
**Status:** ✅ Concluída (`b3b34c8`). Antes, o S7 virou o SRC-09 (`485989c`).

**O quê:** `scripts/fase0/source-code.js` (vários caminhos e `--env` validado contra a config) e `scripts/fase0/relatorio.js` (sem token, grava o relatório e imprime as contagens).
**Onde:** `scripts/fase0/source-code.js`, `scripts/fase0/relatorio.js`, `test/scripts/source-code-relatorio.test.js`
**Depende de:** T7, T9, T10
**Reusa:** `createAssetsChecker` (T9), `collectSources` e `buildFieldReport` (T10) e `writeJsonAtomic` (T4)
**Requisitos:** SRC-06, SRC-08, REL-10, REL-12

**Ferramentas:** MCP: NONE · Skill: NONE

**Pronto quando:**
- [ ] Um `--env` inválido sai com código 1 e lista os valores, sem chamar a API
- [ ] Sem `--env`, usa o primeiro da config
- [ ] Um resultado INDETERMINADO faz o comando sair com 1, mas um 404 não
- [ ] O `relatorio` roda sem `.env`, sai com 1 quando não há páginas (mensagem do REL-10) e imprime só o caminho e as contagens
- [ ] Gate: `npm test`, com pelo menos 6 testes passando

**Testes:** unit · **Gate:** quick
**Commit:** `feat(fase0): adiciona comandos source-code e relatorio`

---

### T14: README com o uso da Fase 0
**Status:** ✅ Concluída (`e30b8f8`).

**O quê:** atualizar o `README.md`:
- **Status:** passa a dizer que a Fase 0 tem código.
- **Configuração:** `.env` na raiz e escopos necessários (`cms.pages.site_pages.read`, `cms.pages.landing_pages.read` e `cms.source_code.read`, ou `content`).
- **Uso:** os comandos `npm run fase0:*` reais no lugar dos planejados.
- **Links:** para os ADRs.

Não altera as diretrizes.
**Onde:** `README.md`
**Depende de:** T13
**Reusa:** —
**Requisitos:** N/A (documentação, para manter o README em dia com o código)

**Ferramentas:** MCP: NONE · Skill: `docs-writer`

**Pronto quando:**
- [ ] Os comandos do README batem com os scripts do `package.json`
- [ ] Nenhuma menção a `config/.env`
- [ ] O gate de build passa

**Testes:** none · **Gate:** build
**Commit:** `docs: documenta configuração e comandos da Fase 0 no README`

---

## Mapa de execução

```
Fase 1 → Fase 2 → Fase 3 → Fase 4

Fase 1:  T1 ──→ T2 ──→ T3 ──→ T4
Fase 2:  T5 ──→ T6 ──→ T7
Fase 3:  T8 ──→ T9 ──→ T10
Fase 4:  T11 ──→ T12 ──→ T13 ──→ T14
```

Dependências reais (as setas acima mostram a ordem; as dependências apontam sempre para trás):

```
T1 ─┬─→ T2 ──→ T5 ─┬─→ T7 ─┬─→ T11
    ├─→ T3 ────────┤       ├─→ T12 (+T8)
    ├─→ T4 ─┬──────┼─→ T8  └─→ T13 (+T9, T10) ──→ T14
    │       └─→ T9 (+T5) ──→ T10
    └─→ T6 ────────┘
```

---

## Verificações antes da aprovação

### Granularidade

| Tarefa | Escopo | Status |
| --- | --- | --- |
| T1 | Arquivos de config, sem código | ⚠️ Vários arquivos, mas todos de configuração, sem lógica |
| T2 | 1 módulo | ✅ |
| T3 | 1 módulo | ✅ |
| T4 | 1 módulo, 2 funções coesas | ✅ |
| T5 | 1 componente (cliente) + auditoria estática | ✅ |
| T6 | Registro + adaptador genérico | ⚠️ 2 arquivos coesos (o adaptador não é testável sem o registro) |
| T7 | 1 módulo | ✅ |
| T8 | 1 módulo | ✅ |
| T9 | 1 módulo | ✅ |
| T10 | 1 módulo + fixtures | ✅ |
| T11 | 1 comando | ✅ |
| T12 | 2 comandos finos do mesmo domínio (páginas) | ⚠️ Coesos, porque compartilham validação e formato de saída |
| T13 | 2 comandos finos | ⚠️ Coesos, porque cada um só orquestra um módulo já testado |
| T14 | 1 arquivo de documentação | ✅ |

### Diagrama × definições

| Tarefa | Depende de (corpo) | Diagrama mostra | Status |
| --- | --- | --- | --- |
| T1 | — | — | ✅ |
| T2 | T1 | T1 → T2 | ✅ |
| T3 | T1 | T1 → T3 | ✅ |
| T4 | T1 | T1 → T4 | ✅ |
| T5 | T2 | T2 → T5 | ✅ |
| T6 | T1 | T1 → T6 | ✅ |
| T7 | T3, T5, T6 | T3, T5, T6 → T7 | ✅ |
| T8 | T4, T6 | T4, T6 → T8 | ✅ |
| T9 | T4, T5 | T4 → T9, (+T5) | ✅ |
| T10 | T9 | T9 → T10 | ✅ |
| T11 | T7 | T7 → T11 | ✅ |
| T12 | T7, T8 | T7 → T12 (+T8) | ✅ |
| T13 | T7, T9, T10 | T7 → T13 (+T9, T10) | ✅ |
| T14 | T13 | T13 → T14 | ✅ |

Nenhuma dependência aponta para uma fase posterior.

### Testes junto com o código

| Tarefa | Camada | Matriz exige | Tarefa diz | Status |
| --- | --- | --- | --- | --- |
| T1 | Config | none | none | ✅ |
| T2 | Core: utilitários | unit | unit | ✅ |
| T3 | Core: utilitários | unit | unit | ✅ |
| T4 | Core: utilitários | unit | unit | ✅ |
| T5 | Core: cliente + auditoria | unit | unit | ✅ |
| T6 | Extração | unit | unit | ✅ |
| T7 | Core: utilitários | unit | unit | ✅ |
| T8 | Extração | unit | unit | ✅ |
| T9 | Extração | unit | unit | ✅ |
| T10 | Relatório | unit | unit | ✅ |
| T11 | Comandos | unit | unit | ✅ |
| T12 | Comandos | unit | unit | ✅ |
| T13 | Comandos | unit | unit | ✅ |
| T14 | Documentação | none | none | ✅ |

---

## Depois da última tarefa

**Resultado:** o Verifier deu FAIL na 1ª rodada (caso de borda e testes faltando), FAIL leve na iteração 1 e PASS na iteração 2. Correções: `5b76053`, `a789661` e `224f989`.

1. O **Verifier** roda automaticamente, num sub-agente independente: checagem ancorada na spec + sensor de discriminação. O resultado vai para `validation.md`.
2. A **Etapa 5** (execução real na sandbox) não faz parte do gate. Ela depende do token e dos IDs informados pelo usuário e termina no relatório.
