# Fase 2 — Transformação para o tema `cortex`: tarefas

## Protocolo de execução (OBRIGATÓRIO, não pular)

Implemente estas tarefas com a skill `tlc-spec-driven`: **ative-a pelo nome e siga o fluxo Execute e as Critical Rules.** Não procure os arquivos da skill pelo caminho no disco. A skill é a fonte oficial do fluxo completo: o ciclo por tarefa, a delegação a sub-agentes, a revisão de adequação, o Verifier e o sensor de discriminação.

**Se a skill não puder ser ativada, PARE e avise o usuário. Não siga sem ela.**

---

**Spec:** [spec.md](spec.md) (com a E1) · **Design:** [design.md](design.md) · **Contexto:** [context.md](context.md)
**Status:** Rascunho, aguardando aprovação (parada 3)

---

## Test Coverage Matrix

> Gerada a partir da spec, do design, do ADR-001 (`node:test`, sem dependências) e dos 37 arquivos de teste das Fases 0 e 1, que servem de **piso** de estilo e de local. O repositório não tem diretrizes de teste próprias (não há `CLAUDE.md`, `CONTRIBUTING.md` nem limite de cobertura), então valem os padrões fortes da skill. Confirmar antes do Execute.

| Camada | Tipo de teste | Cobertura esperada | Local | Comando |
| --- | --- | --- | --- | --- |
| Core: config e logger (`src/core/config.js`, `logger.js`) | unit | `config/agente.json` válido e inválido. Chave da Claude API exigida só quando pedida e mascarada (SEG-02) | `test/core/*.test.js` | `npm test` |
| Store: estados, schema v3 e repositório (`src/store/**`) | unit (SQLite em `:memory:` e num arquivo temporário de fixture v2) | Todas as transições da EST-01, válidas e inválidas. Migração v2 → v3 preservando as linhas. Cada consulta nova: escopo da A2, hash de entrada (EST-02) e registro de chamadas do agente | `test/store/*.test.js` | `npm test` |
| Catálogo e mapas (`src/catalog/**`, `src/maps/**`) | unit | 1:1 com MAP-01 a MAP-09 e com a E1 (`descartar`). Cliente falso e fixtures sintéticas, sem nenhum dado real da Cortex. CSV do Excel (BOM, `;` e CRLF), mescla que preserva a revisão e o tudo ou nada da aprovação | `test/catalog/*.test.js`, `test/maps/*.test.js` | `npm test` |
| Layout (`src/layout/**`) | unit | 1:1 com LAY-03 a LAY-06, VAL-01 a VAL-05, VAL-07 e A4 com a E1. Todos os casos de borda da spec: página em branco, mesma string em dois blocos, `[]` item a item, string curta e o mesmo byte na segunda vez | `test/layout/*.test.js` | `npm test` |
| Agente (`src/agent/**`) | unit | 1:1 com AGT-01 a AGT-06 e SEG-02/SEG-03, com `fetch` falso. Retry em 429, 500 e 529 com e sem `retry-after`. Parada em 401 e 403. `refusal`, `max_tokens`, JSON inválido, cache e a chave ausente das mensagens | `test/agent/*.test.js` | `npm test` |
| Relatório (`src/report/**`) | unit | REP-01 (colunas novas e "strings descartadas") e REP-02 (totais por origem, motivos e módulos que bloqueiam), com escape HTML | `test/report/*.test.js` | `npm test` |
| Comandos e CLI (`src/commands/**`, `cli.js`) | unit | `run()` com `ctx` falso: caminho feliz, falha parcial, códigos de saída, retomada e segunda execução idempotente. Um teste com `spawn` do `cli.js` cobre CLI-01 e CLI-02 | `test/commands/*.test.js` | `npm test` |
| Auditoria de escrita | unit (estática) | `test/seguranca/sem-escrita.test.js` continua valendo para a HubSpot. A T18 libera o `POST` só em `src/agent/claude-client.js`, e o teste passa a exigir que a única origem nesse arquivo seja `https://api.anthropic.com` | `test/seguranca/` | `npm test` |
| Config e docs (`config/*.json`, `package.json`, `README.md`) | none | Só o gate de build | — | gate de build |

## Gate Check Commands

> Vêm do `package.json`. O gate é decidido pelo **código de saída** do comando, e não por `grep` na saída (lição da Fase 1, `80ae60f`). Confirmar antes do Execute.

| Nível | Quando usar | Comando |
| --- | --- | --- |
| Quick | Depois de cada tarefa com testes unitários | `npm test; echo "exit=$?"` (tem que ser `exit=0`) |
| Full | Igual ao quick: não há testes de integração. As chamadas reais ficam na Etapa final, fora do gate | `npm test; echo "exit=$?"` |
| Build | Tarefas de config e docs, e o fim de cada fase | `npm test && node -e "for (const f of ['config/hubspot.json','config/content-types.json','config/migracao.json','config/agente.json','package.json']) JSON.parse(require('fs').readFileSync(f,'utf8'))"; echo "exit=$?"` |

**Piso de testes:** a Fase 1 terminou com 371 testes. Nenhuma tarefa pode baixar esse total, e cada tarefa registra o total ao terminar.

**Dados reais:** nenhum teste lê `data/` nem o `.env`. As fixtures são sintéticas (ADR-006).

---

## Plano de execução

As fases rodam em sequência, e as tarefas de cada fase também, na ordem. Cada fase vai para um sub-agente, e o orquestrador valida a borda antes da fase seguinte (ver [Validação de borda entre lotes](#validação-de-borda-entre-lotes)).

### Fase A: Fundação (config, estado, schema e CSV)

```
T1 → T2 → T3 → T4 → T5
```

### Fase B: Catálogo e mapas

```
T6 → T7 → T8 → T9 → T10 → T11 → T12
```

### Fase C: Layout pelo mapa e validação

```
T13 → T14 → T15 → T16 → T17
```

### Fase D: Agente

```
T18 → T19 → T20
```

### Fase E: Relatório, CLI e documentação

```
T21 → T22 → T23
```

---

## Tarefas

### Fase A: Fundação

### T1: Config do agente e chave da Claude API

- **O quê:**
  - criar `config/agente.json` com `{ "modelo": "claude-opus-5-5", "effort": "medium", "maxTokens": 16000, "fallbacks": "default" }`;
  - `loadAgente({ configDir })` valida os quatro campos (texto não vazio, `effort` em `low|medium|high|xhigh|max`, `maxTokens` inteiro positivo e `fallbacks` = `"default"` ou `null`);
  - `loadConfig({ requireAnthropicKey = false })` lê `ANTHROPIC_API_KEY` do `.env` só quando pedido, com a mesma mensagem clara de ausência da CFG-02;
  - o logger mascara as duas chaves;
  - o `.env.example` ganha `ANTHROPIC_API_KEY=` com um comentário.
- **Onde:** `config/agente.json`, `src/core/config.js`, `src/core/logger.js`, `src/core/bootstrap.js`, `.env.example`
- **Depende de:** nada
- **Reaproveita:** `loadConfig`, `loadMigracao` e o mascaramento do logger
- **Requisitos:** SEG-02, AGT-06 (a chave só com `--agente`)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices`
- **Pronto quando:**
  - [x] Sem `ANTHROPIC_API_KEY`, `loadConfig()` funciona e `loadConfig({ requireAnthropicKey: true })` lança `ConfigError` com a mensagem
  - [x] Um log que contém a chave sai com `***`. O teste usa uma chave sintética
  - [x] `agente.json` inválido em cada campo lança `ConfigError`
  - [x] Total ≥ 371 mais os novos
- **Testes:** unit · **Gate:** build
- **Commit:** `feat(config): adiciona config do agente e a chave da Claude API`

### T2: Estado `layout_validado`

- **O quê:** `ESTADOS.LAYOUT_VALIDADO` e as transições da EST-01: `md_gerado → layout_validado`, `layout_validado → md_gerado` e `layout_validado → extraida`.
- **Onde:** `src/store/estados.js`
- **Depende de:** T1
- **Requisitos:** EST-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] As 6 transições válidas passam: as 3 da Fase 1 e as 3 novas
  - [x] Todas as outras combinações lançam `TransicaoInvalidaError`, inclusive `extraida → layout_validado` e `layout_validado → layout_validado`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona o estado layout_validado`

### T3: Schema v3

- **O quê:** a migração v2 → v3, numa transação:
  - recria `paginas` com o novo `CHECK` e as colunas `origem_layout`, `arquivo_layout`, `hash_entrada_layout` e `strings_descartadas`, copiando as linhas e recriando os índices;
  - cria `catalogo_modulos`, `catalogo_templates` e `agente_chamadas` (design, Modelos de dados).
- **Onde:** `src/store/schema.js`
- **Depende de:** T2
- **Reaproveita:** o mecanismo `migrar` com `user_version`
- **Requisitos:** EST-01 e a base de LAY-06, EST-02, OBS-01 e E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um banco novo abre em `user_version = 3`
  - [x] Um banco de fixture em v2 com 3 páginas, dependências e estilos migra para v3 com as 3 páginas e os mesmos valores, e as outras tabelas ficam intactas
  - [x] `estado_migracao = 'layout_validado'` é aceito, e um estado desconhecido é rejeitado pelo `CHECK`
  - [x] Uma falha no meio da migração deixa o banco em v2, sem mudança
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona schema v3 da Fase 2`

### T4: Repositório da Fase 2

- **O quê:** funções do store:
  - `paginasDoEscopo()`, com a regra da A2, em ordem de tipo e de `id`;
  - `substituirCatalogo({ modulos, templates })` e `lerCatalogo()`;
  - `registrarLayout(tipo, id, { origem, arquivo, hash, stringsDescartadas })`, que leva a página para `layout_validado` e limpa o `erro`;
  - `reprovarLayout(tipo, id, motivo)`, que deixa ou volta a página para `md_gerado` com `erro = 'layout: <motivo>'`;
  - `registrarChamadaAgente(...)` e `totaisAgente(execucaoId)`.

  Cada escrita de página é feita na sua própria transação (EST-03).
- **Onde:** `src/store/inventory-store.js`
- **Depende de:** T3
- **Reaproveita:** `transacao`, `mudarEstado` e `gravarEvento`
- **Requisitos:** LAY-01, VAL-06, EST-02, EST-03, OBS-01 e E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] O escopo exclui a página arquivada, a ausente, a sem legado e a que não está em `md_gerado` nem em `layout_validado`
  - [x] `registrarLayout` muda o estado e grava um evento. `reprovarLayout` numa página em `layout_validado` a leva de volta para `md_gerado` com o erro
  - [x] Uma exceção dentro da transação de uma página não altera nem ela nem as outras
  - [x] `totaisAgente` soma as chamadas, as reaproveitadas e os tokens
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona repositório de catálogo, layout e agente`

### T5: Leitura e escrita de CSV

- **O quê:** `lerCsv(texto)`, `escreverCsv(cabecalho, linhas, separador)` e `mesclarCsv(existente, proposto, { chave, colunasDaPessoa })`. A `celula` da Fase 1 passa a ser exportada.
- **Onde:** `src/maps/csv-io.js`, `src/report/export-csv.js` (só o `export`)
- **Depende de:** T4
- **Reaproveita:** `celula` (BOM, CRLF e proteção contra fórmula)
- **Requisitos:** MAP-06, MAP-09
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Lê igual o mesmo conteúdo em 4 variantes: com e sem BOM, `,` e `;`, CRLF e LF. Também lê aspas com o separador e com quebra de linha dentro
  - [x] `escreverCsv` → `lerCsv` devolve os mesmos valores, inclusive um valor que começa com `=`
  - [x] A mescla mantém o `destino` e o `aprovado` editados, atualiza as colunas informativas, põe as linhas novas no fim e deixa as que saíram com `usos = 0`
  - [x] Uma linha com número errado de colunas gera um erro com o número da linha
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): adiciona leitura, escrita e mescla de CSV`

### Fase B: Catálogo e mapas

### T6: Catálogo do tema novo

- **O quê:** `montarCatalogo({ client, config, temaNovo })`, `normalizarCampos(fields)` e `areasDnd(source)`, com as regras de inclusão do design. Os campos `source`, `css`, `js` e `body` não são retidos.
- **Onde:** `src/catalog/catalog.js`
- **Depende de:** T5
- **Reaproveita:** `listarPorOffset` e o caminho canônico (sem a `/` inicial)
- **Requisitos:** MAP-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com um cliente falso de 2 páginas de v4 e v2, só entram os módulos de `temaNovo` não excluídos e com `fields`, e os templates de página com área drag and drop, disponíveis e fora de `partials/`. Cada exclusão vai para `avisos` com o motivo
  - [x] `normalizarCampos` mantém `group` com filhos, `occurrence`, `choices` e `required`
  - [x] `areasDnd` acha `dnd_area`, `cx_lp` e várias áreas num mesmo template, com aspas simples e duplas e com `{%-`
  - [x] O resultado serializado não contém nenhum valor de `source`, `css` ou `body` da fixture
  - [x] O cliente falso só recebe `get`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(catalog): monta o catálogo do tema novo pelas listagens v4 e v2`

### T7: Campos observados

- **O quê:** `camposObservados(paginas, { temaNovo, temasNativos })`, com a inferência de tipo pelo valor, os caminhos com `[]` e `.` e a exclusão das chaves técnicas e de configuração (A4).
- **Onde:** `src/maps/observed-fields.js`
- **Depende de:** T6
- **Reaproveita:** a lista de chaves técnicas da MD-03 (`to-markdown.js`)
- **Requisitos:** MAP-02, A3, A4
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Cada uma das 10 regras de tipo tem um caso de teste
  - [x] Os blocos nativos, os só por `module_id` sem caminho e os de `temaNovo` ficam fora
  - [x] Um campo com tipos diferentes fica com o mais frequente
  - [x] As contagens de blocos estão certas
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): levanta os campos observados dos módulos legados`

### T8: Proposta de módulos e campos

- **O quê:** `proporModulos(observados, catalogo, usos)` e `proporCampos(...)`, com a pontuação, o limite de 0,35, a tabela de compatibilidade e o `descartar` proposto para os módulos e campos só de `config` e `cor` (E1).
- **Onde:** `src/maps/proposer.js`
- **Depende de:** T7
- **Requisitos:** MAP-03, MAP-04, A12, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Os casos de teste dão valores de pontuação esperados e calculados à mão
  - [x] Abaixo de 0,35, o resultado é `sem candidato`
  - [x] O motivo traz os 2 candidatos seguintes
  - [x] A ordem é por usos e depois pelo nome
  - [x] Um módulo só de cor vem com `descartar` proposto e `aprovado` vazio
  - [x] Os tipos incompatíveis nunca são propostos
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): propõe destino de módulos e campos`

### T9: Proposta de templates

- **O quê:** `proporTemplates(templatesUsados, catalogo)`, com o Jaccard de nome-base, os desempates do design e `já no tema novo`.
- **Onde:** `src/maps/proposer.js`
- **Depende de:** T8
- **Requisitos:** MAP-05
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um template inexistente entra com `existe = nao`
  - [x] Um template `cortex` existente vem com ele mesmo como destino
  - [x] Os desempates (uma área só, depois `lp` para landing, depois a ordem alfabética) têm um caso de teste cada
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): propõe destino de templates`

### T10: Aprovação dos mapas

- **O quê:** `aprovarMapas({ csvs, catalogo })`, que devolve `{ moduleMap, templateMap, avisos }` ou `{ erros }`. É tudo ou nada, aceita `descartar` (E1) e tem `versao` = sha256 canônico.
- **Onde:** `src/maps/approve.js`
- **Depende de:** T9
- **Reaproveita:** `lerCsv`
- **Requisitos:** MAP-07, MAP-08, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Só as linhas com `sim` entram, com `Sim` e ` SIM ` aceitos
  - [x] Um campo aprovado com o módulo não aprovado vira aviso
  - [x] Cada erro da MAP-08 tem um caso de teste com arquivo, linha e motivo: destino fora do catálogo, campo inexistente, tipo incompatível e `aprovado` inválido
  - [x] Com qualquer erro, o resultado não traz mapa nenhum
  - [x] A mesma entrada dá o mesmo `versao`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): converte as linhas aprovadas em module-map e template-map`

### T11: Comando `mapear`

- **O quê:** `run(argv, ctx)`:
  - monta o catálogo, grava-o em `data/catalogo/` e no SQLite;
  - lê os MDs do escopo e levanta os campos observados;
  - propõe e mescla os 3 CSVs em `data/mapas/`;
  - imprime as contagens (OBS-01).

  Se o catálogo falhar, sai com 1 e não escreve nada.
- **Onde:** `src/commands/mapear.js`
- **Depende de:** T10
- **Reaproveita:** `runCommand`, `lerArgumentos`, a leitura dos blocos de `md-verify.js` e `writeFileAtomic`
- **Requisitos:** MAP-01 a MAP-06, OBS-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com um `ctx` falso (cliente falso, MDs sintéticos num diretório temporário), gera os 3 CSVs e o catálogo com o conteúdo esperado
  - [x] Uma segunda execução depois de editar `aprovado` preserva a edição
  - [x] Uma falha da listagem v4 sai com 1 e não cria CSV
  - [x] Um argumento desconhecido mostra o uso
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona o comando mapear`

### T12: Comando `aprovar-mapas`

- **O quê:** `run(argv, ctx)` lê os 3 CSVs e o catálogo do SQLite, escreve `config/module-map.json` e `config/template-map.json` de forma atômica ou lista os erros e sai com 1, e imprime as contagens. Não usa a rede e não exige o token.
- **Onde:** `src/commands/aprovar-mapas.js`
- **Depende de:** T11
- **Requisitos:** MAP-07, MAP-08, OBS-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] O caminho feliz grava os 2 JSONs
  - [x] Com uma linha com erro, sai com 1 e nenhum JSON é criado nem alterado, inclusive quando já existiam
  - [x] Sem CSV, mostra a mensagem dizendo para rodar `mapear`
  - [x] O `ctx` não tem cliente e o teste confere que nada foi chamado
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona o comando aprovar-mapas`

### Fase C: Layout pelo mapa e validação

### T13: Strings de conteúdo

- **O quê:** `stringsDeConteudo(blocos, moduleMap)`, com a A4 e a E1, e a contagem de strings descartadas.
- **Onde:** `src/layout/content-strings.js`
- **Depende de:** T12
- **Reaproveita:** as chaves técnicas da MD-03
- **Requisitos:** A4, VAL-04, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] `src` e `alt` de imagem e a URL de link entram
  - [x] `loading`, `width` e `open_in_new_tab` não entram
  - [x] As chaves técnicas da MD-03 não entram
  - [x] Um campo e um módulo com `descartar` aprovado saem e entram na contagem
  - [x] Cada string vem com o caminho `<caminho_no_json>.<campo>`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): extrai as strings de conteúdo cobradas pela VAL-04`

### T14: Plano pelo mapa

- **O quê:** `planoPorMapa({ blocos, moduleMap, temaNovo, temasNativos, catalogo })`, com `'copiar'`, `'descartar'` e a correspondência com `[]` item a item. Devolve `requerAgente` com o primeiro motivo, na ordem do MD.
- **Onde:** `src/layout/plan.js`
- **Depende de:** T13
- **Requisitos:** LAY-03, LAY-04, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um bloco nativo, um de `temaNovo` e um só por `module_id` sem caminho viram `'copiar'`
  - [x] Um módulo sem mapa e um campo com conteúdo sem destino aprovado dão `requerAgente: <módulo> <campo>`
  - [x] Um campo vazio sem mapa não exige o agente
  - [x] Um `[]` desigual dos dois lados dá erro de plano
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): gera o plano de uma página pelo mapa aprovado`

### T15: Montador do layout

- **O quê:** `montarLayout({ pagina, blocos, plano, template })`, com A6:
  - a grade das `layoutSections` é mantida, com linhas internas quando um bloco vira vários módulos;
  - os widgets viram linhas de `w = 12` no fim, na ordem do MD;
  - a chave da área é a do destino;
  - o JSON é canônico.
- **Onde:** `src/layout/builder.js`
- **Depende de:** T14
- **Requisitos:** LAY-05, LAY-06, A6
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Uma página com seção de 2 colunas e 2 widgets dá o layout esperado, com o arquivo de referência comparado byte a byte
  - [x] A mesma entrada dá os mesmos bytes duas vezes
  - [x] Uma página em branco dá um layout só com o template
  - [x] Um bloco `'descartar'` não aparece no layout
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): monta o layout no tema novo a partir do plano`

### T16: Validador

- **O quê:** `validarLayout({ layout, blocos, catalogo, moduleMap, origem, mdTexto })`, com VAL-01 a VAL-05 e VAL-07 (só quando `origem = agente`), a tabela de tipos do design e a VAL-04 restrita ao bloco de origem, com igualdade exata para strings de até 3 caracteres.
- **Onde:** `src/layout/validator.js`
- **Depende de:** T15
- **Requisitos:** VAL-01 a VAL-05, VAL-07, A11
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Cada regra tem um caso que passa e um que reprova, com o motivo exato da spec
  - [x] Cada linha da tabela de tipos tem um caso
  - [x] A mesma string em dois blocos é cobrada por bloco
  - [x] Um `alt` faltando é reprovado com o caminho
  - [x] A VAL-07 pega uma URL nova, um `<script`, um `onclick=` e um `javascript:` que não estavam no MD, e aceita os que já estavam
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): valida o layout contra o catálogo e o conteúdo da página`

### Fase D: Agente

```
T18 → T19 → T20
```

### Fase E: Relatório, CLI e documentação

```
T21 → T22 → T23
```

---

## Tarefas

### Fase A: Fundação

### T1: Config do agente e chave da Claude API

- **O quê:**
  - criar `config/agente.json` com `{ "modelo": "claude-opus-5-5", "effort": "medium", "maxTokens": 16000, "fallbacks": "default" }`;
  - `loadAgente({ configDir })` valida os quatro campos (texto não vazio, `effort` em `low|medium|high|xhigh|max`, `maxTokens` inteiro positivo e `fallbacks` = `"default"` ou `null`);
  - `loadConfig({ requireAnthropicKey = false })` lê `ANTHROPIC_API_KEY` do `.env` só quando pedido, com a mesma mensagem clara de ausência da CFG-02;
  - o logger mascara as duas chaves;
  - o `.env.example` ganha `ANTHROPIC_API_KEY=` com um comentário.
- **Onde:** `config/agente.json`, `src/core/config.js`, `src/core/logger.js`, `src/core/bootstrap.js`, `.env.example`
- **Depende de:** nada
- **Reaproveita:** `loadConfig`, `loadMigracao` e o mascaramento do logger
- **Requisitos:** SEG-02, AGT-06 (a chave só com `--agente`)
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices`
- **Pronto quando:**
  - [x] Sem `ANTHROPIC_API_KEY`, `loadConfig()` funciona e `loadConfig({ requireAnthropicKey: true })` lança `ConfigError` com a mensagem
  - [x] Um log que contém a chave sai com `***`. O teste usa uma chave sintética
  - [x] `agente.json` inválido em cada campo lança `ConfigError`
  - [x] Total ≥ 371 mais os novos
- **Testes:** unit · **Gate:** build
- **Commit:** `feat(config): adiciona config do agente e a chave da Claude API`

### T2: Estado `layout_validado`

- **O quê:** `ESTADOS.LAYOUT_VALIDADO` e as transições da EST-01: `md_gerado → layout_validado`, `layout_validado → md_gerado` e `layout_validado → extraida`.
- **Onde:** `src/store/estados.js`
- **Depende de:** T1
- **Requisitos:** EST-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] As 6 transições válidas passam: as 3 da Fase 1 e as 3 novas
  - [x] Todas as outras combinações lançam `TransicaoInvalidaError`, inclusive `extraida → layout_validado` e `layout_validado → layout_validado`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona o estado layout_validado`

### T3: Schema v3

- **O quê:** a migração v2 → v3, numa transação:
  - recria `paginas` com o novo `CHECK` e as colunas `origem_layout`, `arquivo_layout`, `hash_entrada_layout` e `strings_descartadas`, copiando as linhas e recriando os índices;
  - cria `catalogo_modulos`, `catalogo_templates` e `agente_chamadas` (design, Modelos de dados).
- **Onde:** `src/store/schema.js`
- **Depende de:** T2
- **Reaproveita:** o mecanismo `migrar` com `user_version`
- **Requisitos:** EST-01 e a base de LAY-06, EST-02, OBS-01 e E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um banco novo abre em `user_version = 3`
  - [x] Um banco de fixture em v2 com 3 páginas, dependências e estilos migra para v3 com as 3 páginas e os mesmos valores, e as outras tabelas ficam intactas
  - [x] `estado_migracao = 'layout_validado'` é aceito, e um estado desconhecido é rejeitado pelo `CHECK`
  - [x] Uma falha no meio da migração deixa o banco em v2, sem mudança
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona schema v3 da Fase 2`

### T4: Repositório da Fase 2

- **O quê:** funções do store:
  - `paginasDoEscopo()`, com a regra da A2, em ordem de tipo e de `id`;
  - `substituirCatalogo({ modulos, templates })` e `lerCatalogo()`;
  - `registrarLayout(tipo, id, { origem, arquivo, hash, stringsDescartadas })`, que leva a página para `layout_validado` e limpa o `erro`;
  - `reprovarLayout(tipo, id, motivo)`, que deixa ou volta a página para `md_gerado` com `erro = 'layout: <motivo>'`;
  - `registrarChamadaAgente(...)` e `totaisAgente(execucaoId)`.

  Cada escrita de página é feita na sua própria transação (EST-03).
- **Onde:** `src/store/inventory-store.js`
- **Depende de:** T3
- **Reaproveita:** `transacao`, `mudarEstado` e `gravarEvento`
- **Requisitos:** LAY-01, VAL-06, EST-02, EST-03, OBS-01 e E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] O escopo exclui a página arquivada, a ausente, a sem legado e a que não está em `md_gerado` nem em `layout_validado`
  - [x] `registrarLayout` muda o estado e grava um evento. `reprovarLayout` numa página em `layout_validado` a leva de volta para `md_gerado` com o erro
  - [x] Uma exceção dentro da transação de uma página não altera nem ela nem as outras
  - [x] `totaisAgente` soma as chamadas, as reaproveitadas e os tokens
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(store): adiciona repositório de catálogo, layout e agente`

### T5: Leitura e escrita de CSV

- **O quê:** `lerCsv(texto)`, `escreverCsv(cabecalho, linhas, separador)` e `mesclarCsv(existente, proposto, { chave, colunasDaPessoa })`. A `celula` da Fase 1 passa a ser exportada.
- **Onde:** `src/maps/csv-io.js`, `src/report/export-csv.js` (só o `export`)
- **Depende de:** T4
- **Reaproveita:** `celula` (BOM, CRLF e proteção contra fórmula)
- **Requisitos:** MAP-06, MAP-09
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Lê igual o mesmo conteúdo em 4 variantes: com e sem BOM, `,` e `;`, CRLF e LF. Também lê aspas com o separador e com quebra de linha dentro
  - [x] `escreverCsv` → `lerCsv` devolve os mesmos valores, inclusive um valor que começa com `=`
  - [x] A mescla mantém o `destino` e o `aprovado` editados, atualiza as colunas informativas, põe as linhas novas no fim e deixa as que saíram com `usos = 0`
  - [x] Uma linha com número errado de colunas gera um erro com o número da linha
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): adiciona leitura, escrita e mescla de CSV`

### Fase B: Catálogo e mapas

### T6: Catálogo do tema novo

- **O quê:** `montarCatalogo({ client, config, temaNovo })`, `normalizarCampos(fields)` e `areasDnd(source)`, com as regras de inclusão do design. Os campos `source`, `css`, `js` e `body` não são retidos.
- **Onde:** `src/catalog/catalog.js`
- **Depende de:** T5
- **Reaproveita:** `listarPorOffset` e o caminho canônico (sem a `/` inicial)
- **Requisitos:** MAP-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com um cliente falso de 2 páginas de v4 e v2, só entram os módulos de `temaNovo` não excluídos e com `fields`, e os templates de página com área drag and drop, disponíveis e fora de `partials/`. Cada exclusão vai para `avisos` com o motivo
  - [x] `normalizarCampos` mantém `group` com filhos, `occurrence`, `choices` e `required`
  - [x] `areasDnd` acha `dnd_area`, `cx_lp` e várias áreas num mesmo template, com aspas simples e duplas e com `{%-`
  - [x] O resultado serializado não contém nenhum valor de `source`, `css` ou `body` da fixture
  - [x] O cliente falso só recebe `get`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(catalog): monta o catálogo do tema novo pelas listagens v4 e v2`

### T7: Campos observados

- **O quê:** `camposObservados(paginas, { temaNovo, temasNativos })`, com a inferência de tipo pelo valor, os caminhos com `[]` e `.` e a exclusão das chaves técnicas e de configuração (A4).
- **Onde:** `src/maps/observed-fields.js`
- **Depende de:** T6
- **Reaproveita:** a lista de chaves técnicas da MD-03 (`to-markdown.js`)
- **Requisitos:** MAP-02, A3, A4
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Cada uma das 10 regras de tipo tem um caso de teste
  - [x] Os blocos nativos, os só por `module_id` sem caminho e os de `temaNovo` ficam fora
  - [x] Um campo com tipos diferentes fica com o mais frequente
  - [x] As contagens de blocos estão certas
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): levanta os campos observados dos módulos legados`

### T8: Proposta de módulos e campos

- **O quê:** `proporModulos(observados, catalogo, usos)` e `proporCampos(...)`, com a pontuação, o limite de 0,35, a tabela de compatibilidade e o `descartar` proposto para os módulos e campos só de `config` e `cor` (E1).
- **Onde:** `src/maps/proposer.js`
- **Depende de:** T7
- **Requisitos:** MAP-03, MAP-04, A12, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Os casos de teste dão valores de pontuação esperados e calculados à mão
  - [x] Abaixo de 0,35, o resultado é `sem candidato`
  - [x] O motivo traz os 2 candidatos seguintes
  - [x] A ordem é por usos e depois pelo nome
  - [x] Um módulo só de cor vem com `descartar` proposto e `aprovado` vazio
  - [x] Os tipos incompatíveis nunca são propostos
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): propõe destino de módulos e campos`

### T9: Proposta de templates

- **O quê:** `proporTemplates(templatesUsados, catalogo)`, com o Jaccard de nome-base, os desempates do design e `já no tema novo`.
- **Onde:** `src/maps/proposer.js`
- **Depende de:** T8
- **Requisitos:** MAP-05
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um template inexistente entra com `existe = nao`
  - [x] Um template `cortex` existente vem com ele mesmo como destino
  - [x] Os desempates (uma área só, depois `lp` para landing, depois a ordem alfabética) têm um caso de teste cada
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): propõe destino de templates`

### T10: Aprovação dos mapas

- **O quê:** `aprovarMapas({ csvs, catalogo })`, que devolve `{ moduleMap, templateMap, avisos }` ou `{ erros }`. É tudo ou nada, aceita `descartar` (E1) e tem `versao` = sha256 canônico.
- **Onde:** `src/maps/approve.js`
- **Depende de:** T9
- **Reaproveita:** `lerCsv`
- **Requisitos:** MAP-07, MAP-08, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Só as linhas com `sim` entram, com `Sim` e ` SIM ` aceitos
  - [x] Um campo aprovado com o módulo não aprovado vira aviso
  - [x] Cada erro da MAP-08 tem um caso de teste com arquivo, linha e motivo: destino fora do catálogo, campo inexistente, tipo incompatível e `aprovado` inválido
  - [x] Com qualquer erro, o resultado não traz mapa nenhum
  - [x] A mesma entrada dá o mesmo `versao`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(maps): converte as linhas aprovadas em module-map e template-map`

### T11: Comando `mapear`

- **O quê:** `run(argv, ctx)`:
  - monta o catálogo, grava-o em `data/catalogo/` e no SQLite;
  - lê os MDs do escopo e levanta os campos observados;
  - propõe e mescla os 3 CSVs em `data/mapas/`;
  - imprime as contagens (OBS-01).

  Se o catálogo falhar, sai com 1 e não escreve nada.
- **Onde:** `src/commands/mapear.js`
- **Depende de:** T10
- **Reaproveita:** `runCommand`, `lerArgumentos`, a leitura dos blocos de `md-verify.js` e `writeFileAtomic`
- **Requisitos:** MAP-01 a MAP-06, OBS-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Com um `ctx` falso (cliente falso, MDs sintéticos num diretório temporário), gera os 3 CSVs e o catálogo com o conteúdo esperado
  - [x] Uma segunda execução depois de editar `aprovado` preserva a edição
  - [x] Uma falha da listagem v4 sai com 1 e não cria CSV
  - [x] Um argumento desconhecido mostra o uso
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona o comando mapear`

### T12: Comando `aprovar-mapas`

- **O quê:** `run(argv, ctx)` lê os 3 CSVs e o catálogo do SQLite, escreve `config/module-map.json` e `config/template-map.json` de forma atômica ou lista os erros e sai com 1, e imprime as contagens. Não usa a rede e não exige o token.
- **Onde:** `src/commands/aprovar-mapas.js`
- **Depende de:** T11
- **Requisitos:** MAP-07, MAP-08, OBS-01, SEG-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] O caminho feliz grava os 2 JSONs
  - [x] Com uma linha com erro, sai com 1 e nenhum JSON é criado nem alterado, inclusive quando já existiam
  - [x] Sem CSV, mostra a mensagem dizendo para rodar `mapear`
  - [x] O `ctx` não tem cliente e o teste confere que nada foi chamado
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona o comando aprovar-mapas`

### Fase C: Layout pelo mapa e validação

### T13: Strings de conteúdo

- **O quê:** `stringsDeConteudo(blocos, moduleMap)`, com a A4 e a E1, e a contagem de strings descartadas.
- **Onde:** `src/layout/content-strings.js`
- **Depende de:** T12
- **Reaproveita:** as chaves técnicas da MD-03
- **Requisitos:** A4, VAL-04, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] `src` e `alt` de imagem e a URL de link entram
  - [x] `loading`, `width` e `open_in_new_tab` não entram
  - [x] As chaves técnicas da MD-03 não entram
  - [x] Um campo e um módulo com `descartar` aprovado saem e entram na contagem
  - [x] Cada string vem com o caminho `<caminho_no_json>.<campo>`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): extrai as strings de conteúdo cobradas pela VAL-04`

### T14: Plano pelo mapa

- **O quê:** `planoPorMapa({ blocos, moduleMap, temaNovo, temasNativos, catalogo })`, com `'copiar'`, `'descartar'` e a correspondência com `[]` item a item. Devolve `requerAgente` com o primeiro motivo, na ordem do MD.
- **Onde:** `src/layout/plan.js`
- **Depende de:** T13
- **Requisitos:** LAY-03, LAY-04, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Um bloco nativo, um de `temaNovo` e um só por `module_id` sem caminho viram `'copiar'`
  - [x] Um módulo sem mapa e um campo com conteúdo sem destino aprovado dão `requerAgente: <módulo> <campo>`
  - [x] Um campo vazio sem mapa não exige o agente
  - [x] Um `[]` desigual dos dois lados dá erro de plano
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): gera o plano de uma página pelo mapa aprovado`

### T15: Montador do layout

- **O quê:** `montarLayout({ pagina, blocos, plano, template })`, com A6:
  - a grade das `layoutSections` é mantida, com linhas internas quando um bloco vira vários módulos;
  - os widgets viram linhas de `w = 12` no fim, na ordem do MD;
  - a chave da área é a do destino;
  - o JSON é canônico.
- **Onde:** `src/layout/builder.js`
- **Depende de:** T14
- **Requisitos:** LAY-05, LAY-06, A6
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Uma página com seção de 2 colunas e 2 widgets dá o layout esperado, com o arquivo de referência comparado byte a byte
  - [x] A mesma entrada dá os mesmos bytes duas vezes
  - [x] Uma página em branco dá um layout só com o template
  - [x] Um bloco `'descartar'` não aparece no layout
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): monta o layout no tema novo a partir do plano`

### T16: Validador

- **O quê:** `validarLayout({ layout, blocos, catalogo, moduleMap, origem, mdTexto })`, com VAL-01 a VAL-05 e VAL-07 (só quando `origem = agente`), a tabela de tipos do design e a VAL-04 restrita ao bloco de origem, com igualdade exata para strings de até 3 caracteres.
- **Onde:** `src/layout/validator.js`
- **Depende de:** T15
- **Requisitos:** VAL-01 a VAL-05, VAL-07, A11
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [x] Cada regra tem um caso que passa e um que reprova, com o motivo exato da spec
  - [x] Cada linha da tabela de tipos tem um caso
  - [x] A mesma string em dois blocos é cobrada por bloco
  - [x] Um `alt` faltando é reprovado com o caminho
  - [x] A VAL-07 pega uma URL nova, um `<script`, um `onclick=` e um `javascript:` que não estavam no MD, e aceita os que já estavam
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(layout): valida o layout contra o catálogo e o conteúdo da página`

### T17: Comando `layout` (sem agente)

- **O quê:** `run(argv, ctx)`:
  - aceita `--agente` e `--limite <n>`, com o uso e o código 1 para os casos da CLI-01;
  - exige os 2 JSONs de mapa (CLI-02);
  - para cada página do escopo:
    1. lê e confere o MD (o caso de borda do MD inválido);
    2. pula a página se o hash de entrada não mudou (EST-02);
    3. resolve o template (LAY-02);
    4. faz o plano pelo mapa, monta e valida o layout;
    5. grava o arquivo e o estado, ou reprova a página.
  - sem `--agente`, uma página que precisaria do agente fica pendente com `requer agente` (A7);
  - imprime o resumo da OBS-01.
- **Onde:** `src/commands/layout.js`
- **Depende de:** T16
- **Reaproveita:** `verifyMarkdown`, `pastaDoIdioma` e `writeFileAtomic`
- **Requisitos:** LAY-01, LAY-02, LAY-06, VAL-06, EST-02, EST-03, CLI-01, CLI-02, OBS-01, AGT-06, casos de borda
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [ ] Com 4 páginas sintéticas (mapeada, template sem mapa, campo sem mapa e MD adulterado), o resultado é 1 `layout_validado` e 3 pendentes com os motivos exatos
  - [ ] Uma segunda execução sem mudança não regrava nada: o `mtime` e o conteúdo são os mesmos
  - [ ] Mudar uma linha do mapa usada pela página refaz só ela
  - [ ] `--limite 3` sem `--agente` e `--limite 0` saem com 1
  - [ ] Sem os JSONs de mapa, sai com 1 e a mensagem
  - [ ] Nenhuma chamada de rede acontece, pelo `fetch` falso
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): adiciona o comando layout pelo mapa aprovado`

### Fase D: Agente

### T18: Cliente da Claude API

- **O quê:** `createClaudeClient({ apiKey, fetch, sleep, now, config }).criarMensagem(body)`, com:
  - URL fixa e os headers do design;
  - retry em 429, 500 e 529, respeitando o `retry-after` (segundos ou data) ou com espera exponencial e jitter, até 5 tentativas e com teto de 60 s;
  - `AutenticacaoClaudeError` para 401 e 403, e `ClaudeError` para os outros;
  - timeout.

  A auditoria de escrita passa a liberar o `'POST'` só neste arquivo e a exigir que `https://api.anthropic.com` seja a única origem nele.
- **Onde:** `src/agent/claude-client.js`, `test/seguranca/sem-escrita.test.js`
- **Depende de:** T17
- **Reaproveita:** o padrão de retry e de `Retry-After` de `hubspot-client.js` e o `test/helpers/fake-fetch.js`
- **Requisitos:** AGT-05, SEG-02, SEG-03, ADR-011
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `security-best-practices`, `claude-api` (referência dos headers, erros e corpo)
- **Pronto quando:**
  - [x] O corpo e os headers enviados batem com o design
  - [x] Cada status (200, 400, 401, 403, 429 com e sem `retry-after`, 500 e 529) tem um caso
  - [x] A 6ª falha não é tentada
  - [x] A chave não aparece em nenhuma mensagem de erro nem no log
  - [x] A auditoria reprova um `'POST'` em qualquer outro arquivo de `src/`, e uma outra URL dentro do `claude-client.js`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(agent): adiciona cliente da Claude API com fetch e retry`

### T19: Agente de layout

- **O quê:** `pedirPlano({ claude, cacheDir, agenteConfig, md, blocos, catalogo, template, dicas, errosAnteriores })`:
  - monta o `system` (instruções e catálogo compacto canônico, com `cache_control`), o `user` e o `output_config` com o `ESQUEMA_PLANO` e os `enum` da página;
  - trata `stop_reason`;
  - confere o plano: origens que existem, destinos que existem e literais só em campos de configuração (E1);
  - guarda o cache por sha256 da requisição.
- **Onde:** `src/agent/layout-agent.js`
- **Depende de:** T18
- **Requisitos:** AGT-01, AGT-02, AGT-04, E1, SEG-03
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`, `claude-api` (saída estruturada e cache de prompt)
- **Pronto quando:**
  - [ ] O esquema não tem recursão e todo objeto tem `additionalProperties: false`, conferido por um teste que percorre o esquema
  - [ ] O `system` é idêntico, byte a byte, para duas páginas diferentes (o prefixo do cache)
  - [ ] `refusal`, `max_tokens`, um JSON inválido, uma origem inexistente e um literal num campo `text` reprovam a tentativa com o motivo
  - [ ] A mesma requisição na segunda vez não chama o cliente e devolve `reaproveitado: true`
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(agent): pede ao agente o plano por referência, com cache`

### T20: `layout --agente`

- **O quê:** ligar o agente ao comando `layout`:
  - só as páginas com `requerAgente`, no máximo `--limite`;
  - 2 tentativas, a segunda com os motivos (AGT-03);
  - o mesmo montador e o mesmo validador, com `origem = agente` (VAL-07);
  - as respostas reprovadas vão para `_reprovados`;
  - `AutenticacaoClaudeError` para a execução e sai com 1;
  - o registro em `agente_chamadas` e o resumo dos tokens (OBS-01).
- **Onde:** `src/commands/layout.js`
- **Depende de:** T19
- **Requisitos:** AGT-01, AGT-03, AGT-05, AGT-06, VAL-07, OBS-01
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [ ] Com o cliente falso, uma página reprovada na 1ª tentativa (falta um `alt`) passa na 2ª
  - [ ] Uma página reprovada nas duas fica pendente com `layout: agente: <motivo>` e o arquivo em `_reprovados`
  - [ ] `--limite 1` com 2 páginas candidatas chama o agente para uma só
  - [ ] Um 401 para com código 1 e não marca as páginas restantes
  - [ ] A segunda execução usa o cache e mostra 0 chamadas
  - [ ] Sem `--agente`, a chave não é exigida
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(commands): liga o agente ao comando layout`

### Fase E: Relatório, CLI e documentação

### T21: Relatório da Fase 2

- **O quê:**
  - o CSV ganha "origem do layout", "caminho do layout" e "strings descartadas" depois de "caminho do MD" (REP-01 com a E1);
  - o painel ganha a seção da REP-02: validadas por origem, pendentes por motivo e módulos legados sem mapa aprovado, ordenados pelas páginas que bloqueiam;
  - as consultas ficam no store.
- **Onde:** `src/store/inventory-store.js`, `src/report/export-csv.js`, `src/report/dashboard-html.js`
- **Depende de:** T20
- **Requisitos:** REP-01, REP-02, E1
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [ ] O CSV tem 26 colunas, na ordem da spec
  - [ ] O motivo é extraído até o primeiro `:` depois de `layout: `
  - [ ] Um nome de módulo malicioso sai escapado no painel
  - [ ] Os testes do relatório da Fase 1 continuam passando, ajustados só pelas colunas novas
- **Testes:** unit · **Gate:** quick
- **Commit:** `feat(report): adiciona layout e pendências ao CSV e ao painel`

### T22: `cli.js` e scripts npm

- **O quê:** registrar `mapear`, `aprovar-mapas` e `layout` no `cli.js` e criar os scripts `npm run mapear`, `npm run aprovar-mapas` e `npm run layout`, com a flag do ADR-008. Só o `mapear` exige o token da HubSpot.
- **Onde:** `cli.js`, `package.json`
- **Depende de:** T21
- **Requisitos:** CLI-01, CLI-02, SEG-01, AGT-06
- **Ferramentas:** MCP nenhum. Skills: `coding-guidelines`
- **Pronto quando:**
  - [ ] Pelo `spawn` do `cli.js` numa pasta temporária sem `.env`, o `aprovar-mapas` e o `layout` não cobram o token. O `layout` sem mapas sai com 1 e a mensagem da CLI-02, e o `layout --limite 2` sai com 1 e o uso
- **Testes:** unit · **Gate:** build
- **Commit:** `feat(cli): registra os comandos mapear, aprovar-mapas e layout`

### T23: README da Fase 2

- **O quê:** a seção da Fase 2 no README:
  - o fluxo `mapear` → revisão do CSV → `aprovar-mapas` → `layout` → `report`;
  - as colunas dos CSVs e o significado de `descartar`;
  - o `--agente` e o `--limite`, com o aviso de custo, a recomendação de um piloto com `--limite 5` e o que é enviado à Anthropic (A9);
  - a `ANTHROPIC_API_KEY` no `.env`;
  - os links para os ADRs 011 e 012.

  Não alterar `docs/diretrizes-iniciais.md`.
- **Onde:** `README.md`
- **Depende de:** T22
- **Requisitos:** documentação de CLI-01, A7, A9 e ADR-011/012
- **Ferramentas:** MCP nenhum. Skills: `docs-writer`
- **Pronto quando:**
  - [ ] Todos os comandos do README existem no `package.json`, e os links relativos apontam para arquivos que existem
- **Testes:** none · **Gate:** build
- **Commit:** `docs: documenta a Fase 2 no README`

---

## Etapa final: execução real na sandbox (depois do Verifier)

1. `npm run mapear`: só GET, umas 8 chamadas. Leio só o resumo impresso e as contagens dos CSVs, e não as linhas.
2. **Parada para a sua revisão dos CSVs** em `data/mapas/`. Commit da proposta.
3. Depois da sua revisão:
   - `npm run aprovar-mapas`;
   - `npm run layout` sem agente;
   - `npm run report`.

   Commit de `data/` e apresentação dos números.
4. **O agente só roda com o seu OK, a `ANTHROPIC_API_KEY` no `.env` e um piloto com `--limite 5`.** Mostro os tokens e o custo real antes de qualquer lote maior.

---

## Mapa de execução

```
Fase A → Fase B → Fase C → Fase D → Fase E → Verifier → Etapa final

A:  T1 ──→ T2 ──→ T3 ──→ T4 ──→ T5
B:  T6 ──→ T7 ──→ T8 ──→ T9 ──→ T10 ──→ T11 ──→ T12
C:  T13 ──→ T14 ──→ T15 ──→ T16 ──→ T17
D:  T18 ──→ T19 ──→ T20
E:  T21 ──→ T22 ──→ T23
```

A execução é sequencial, com um sub-agente por fase: são 5 sub-agentes, conforme a decisão de execução da Fase 1. Depois da última tarefa, o Verifier roda automaticamente.

### Validação de borda entre lotes

Antes de disparar o lote seguinte, o orquestrador confere sozinho, sem confiar só no resumo do sub-agente, que a fase anterior entregou o contrato de que a próxima depende. As checagens rodam por scripts no scratchpad, com dados sintéticos, e nunca com os dados de `data/`. Se alguma falhar, o lote seguinte não começa: a falha vira tarefa de correção.

| Borda | Checagens |
| --- | --- |
| Comum a todas | `git log` mostra um commit por tarefa do lote, com a mensagem planejada. A árvore está limpa. O gate de build sai com código 0, conferido pelo código de saída. O total de testes não baixou em relação à borda anterior (piso 371) |
| A → B | `openStore(':memory:')` abre em `user_version = 3`. Uma cópia do banco de fixture v2 migra sem perder linhas. `ESTADOS.LAYOUT_VALIDADO` existe e `md_gerado → layout_validado` passa. O store expõe `paginasDoEscopo`, `substituirCatalogo`, `lerCatalogo`, `registrarLayout`, `reprovarLayout`, `registrarChamadaAgente` e `totaisAgente`. `lerCsv` de um CSV com BOM, `;` e CRLF devolve as linhas certas. `loadAgente()` lê o `config/agente.json` |
| B → C | `montarCatalogo` com cliente falso devolve `{ modulos, templates, avisos }`. `aprovarMapas` exportado. O `run` do `mapear` com `ctx` falso escreve os 3 CSVs. Marcando `sim` em linhas sintéticas, o `run` do `aprovar-mapas` escreve os 2 JSONs com `versao` |
| C → D | `planoPorMapa`, `montarLayout`, `validarLayout` e `stringsDeConteudo` exportados. Uma página sintética mapeada vai para `layout_validado` pelo `run` do `layout`. A mesma página com um `alt` removido do mapa é reprovada com `conteúdo perdido` |
| D → E | `createClaudeClient` e `pedirPlano` exportados. Com o `fetch` falso, o `layout --agente --limite 1` valida uma página na 2ª tentativa. A auditoria de escrita passa e reprova um `'POST'` posto de propósito em outro arquivo, numa cópia descartável |
| E → Verifier | O CSV tem 26 colunas. `node cli.js layout --limite 3` sai com 1 e o uso. `npm run aprovar-mapas` numa pasta sem CSVs sai com 1 e a mensagem, sem cobrar token |

---

## Checagem de granularidade

| Tarefa | Escopo | Status |
| --- | --- | --- |
| T1 | Config do agente e chave (config, logger, bootstrap e exemplo do `.env`) | ⚠️ 2-3 arquivos coesos (o mesmo segredo) |
| T2 | 1 módulo (estados) | ✅ |
| T3 | 1 migração | ✅ |
| T4 | Funções do repositório num arquivo | ⚠️ Coesas (mesmo arquivo e mesma camada) |
| T5 | 1 módulo de CSV | ✅ |
| T6 | 1 módulo (catálogo) | ✅ |
| T7 | 1 função principal | ✅ |
| T8 | 2 funções irmãs (módulos e campos) | ⚠️ Coesas: a proposta de campo depende do módulo escolhido |
| T9 | 1 função | ✅ |
| T10 | 1 função | ✅ |
| T11 | 1 comando | ✅ |
| T12 | 1 comando | ✅ |
| T13 | 1 função | ✅ |
| T14 | 1 função | ✅ |
| T15 | 1 função | ✅ |
| T16 | 1 módulo (validador) | ✅ |
| T17 | 1 comando | ✅ |
| T18 | 1 cliente e o ajuste da auditoria | ⚠️ A auditoria muda por causa deste cliente, então vai no mesmo commit |
| T19 | 1 módulo (agente) | ✅ |
| T20 | 1 mudança no comando | ✅ |
| T21 | 1 relatório em 3 arquivos | ⚠️ Coeso (a mesma coluna e a mesma seção) |
| T22 | 1 registro de CLI | ✅ |
| T23 | 1 documento | ✅ |

Nenhuma tarefa ❌.

---

## Checagem diagrama × definição

| Tarefa | Depende de (no corpo) | No diagrama | Status |
| --- | --- | --- | --- |
| T1 | nada | início de A | ✅ |
| T2 | T1 | T1 → T2 | ✅ |
| T3 | T2 | T2 → T3 | ✅ |
| T4 | T3 | T3 → T4 | ✅ |
| T5 | T4 | T4 → T5 | ✅ |
| T6 | T5 | A → B | ✅ |
| T7 | T6 | T6 → T7 | ✅ |
| T8 | T7 | T7 → T8 | ✅ |
| T9 | T8 | T8 → T9 | ✅ |
| T10 | T9 | T9 → T10 | ✅ |
| T11 | T10 | T10 → T11 | ✅ |
| T12 | T11 | T11 → T12 | ✅ |
| T13 | T12 | B → C | ✅ |
| T14 | T13 | T13 → T14 | ✅ |
| T15 | T14 | T14 → T15 | ✅ |
| T16 | T15 | T15 → T16 | ✅ |
| T17 | T16 | T16 → T17 | ✅ |
| T18 | T17 | C → D | ✅ |
| T19 | T18 | T18 → T19 | ✅ |
| T20 | T19 | T19 → T20 | ✅ |
| T21 | T20 | D → E | ✅ |
| T22 | T21 | T21 → T22 | ✅ |
| T23 | T22 | T22 → T23 | ✅ |

Nenhuma dependência aponta para uma fase posterior.

---

## Checagem de testes junto com o código

| Tarefa | Camada | A matriz exige | A tarefa diz | Status |
| --- | --- | --- | --- | --- |
| T1 | Core (config e logger) e config | unit | unit | ✅ |
| T2 a T4 | Store | unit | unit | ✅ |
| T5 | Mapas (CSV) | unit | unit | ✅ |
| T6 | Catálogo | unit | unit | ✅ |
| T7 a T10 | Mapas | unit | unit | ✅ |
| T11, T12 | Comandos | unit | unit | ✅ |
| T13 a T16 | Layout | unit | unit | ✅ |
| T17 | Comandos | unit | unit | ✅ |
| T18 | Agente e auditoria | unit | unit | ✅ |
| T19 | Agente | unit | unit | ✅ |
| T20 | Comandos | unit | unit | ✅ |
| T21 | Store e relatório | unit | unit | ✅ |
| T22 | CLI | unit | unit | ✅ |
| T23 | Docs | none | none | ✅ |

---

## Rastreabilidade

| Requisito | Tarefas |
| --- | --- |
| MAP-01 | T6, T11 |
| MAP-02 | T7, T11 |
| MAP-03, MAP-04 (com a E1) | T8, T11 |
| MAP-05 | T9, T11 |
| MAP-06, MAP-09 | T5, T11 |
| MAP-07, MAP-08 (com a E1) | T10, T12 |
| LAY-01, LAY-02 | T4, T17 |
| LAY-03, LAY-04 | T14 |
| LAY-05, LAY-06 | T15, T17 |
| VAL-01 a VAL-05 | T16 |
| VAL-04 com a A4 e a E1 | T13, T16 |
| VAL-06 | T4, T17 |
| VAL-07 | T16, T20 |
| AGT-01, AGT-02 (plano por referência, E1) | T19, T20 |
| AGT-03 | T20 |
| AGT-04 | T19 |
| AGT-05 | T18, T20 |
| AGT-06 | T1, T17, T20, T22 |
| EST-01 | T2, T3 |
| EST-02, EST-03 | T4, T17 |
| REP-01, REP-02 (com a E1) | T21 |
| OBS-01 | T4, T11, T12, T17, T20 |
| SEG-01 | T6, T11, T12, T22 |
| SEG-02 | T1, T18 |
| SEG-03 | T18, T19 |
| CLI-01, CLI-02 | T17, T22 |

**Cobertura:** os 39 critérios e a E1 estão ligados a tarefas. Nenhum ficou sem tarefa.
