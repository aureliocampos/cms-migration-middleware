# Fase 2 — Transformação para o tema `cortex`: design

**Spec:** [spec.md](spec.md) (com a emenda E1 deste design) · **Contexto:** [context.md](context.md)
**Status:** Rascunho, aguardando aprovação (parada 2)
**ADRs novos:** [ADR-011](../../../docs/adr/011-agente-de-layout-pela-claude-api.md) e [ADR-012](../../../docs/adr/012-mapas-revisados-por-pessoa-em-csv.md)

As decisões de arquitetura foram tomadas com o usuário em 2026-11-29:
- o agente devolve um **plano por referência**;
- a Claude API é chamada por **`fetch` nativo**, mantendo a AD-001;
- o destino **`descartar` é aprovado por campo** no CSV.

---

## Achados da pesquisa (sandbox, 2026-11-29, só GET)

| # | Achado | Consequência |
| --- | --- | --- |
| P1 | A listagem `GET /content/api/v4/custom_widgets` traz, em cada item, o `fields` completo do módulo (`name`, `type`, `required`, `occurrence`, `children`, `choices`, `default`…). Os 136 módulos `cortex` somam 2.068 campos. | O catálogo de módulos sai da mesma listagem da Fase 1 (ADR-009), em umas 6 chamadas. Não há uma chamada por módulo. |
| P2 | `GET /cms/source-code/2026-09/published/content/<arquivo>` respondeu **406** para `fields.json` e para `module.html`. A rota `metadata` responde 200. | A Source Code API não é usada para o conteúdo dos arquivos. Isso fica registrado aqui, para não ser tentado de novo. |
| P3 | A listagem `GET /content/api/v2/templates` traz `source`, `template_type`, `has_dnd_area` e `is_available_for_new_content`. Há 51 templates em `cortex/templates/`. Destes, 19 são do tipo `page` (`template_type` 4) com área drag and drop. 11 usam a área `dnd_area`, e os outros usam nomes próprios (`cx_lp`, `cx_lpp`, `main`, `cs_area_1…8`). | O catálogo de templates sai da listagem v2. O nome da área vem do `source` (`{% dnd_area "<nome>" %}`). O `source` é lido na hora e descartado (como na ADR-009). Só o nome das áreas é guardado. |
| P4 | O tipo de campo no `cortex` tem 32 valores, sendo os mais comuns: `text` 459, `group` 428, `choice` 287, `richtext` 211, `boolean` 162, `number` 145, `color` 111 e `image` 99. Um `image` tem `default {src, alt}`. Um `link` tem `{url: {type, href, content_id}, open_in_new_tab, no_follow, …}`. Um repetidor tem `occurrence {min, max, default}`. | Esta é a base da tabela de tipos da VAL-03 e da compatibilidade da proposta. |
| P5 | Os blocos em `widgets` aparecem em 1.245 das 1.381 páginas do escopo, com 4.353 usos. Os mais frequentes: `header-simple-menu` (1.070 páginas), `color-theme-config` (739), `form-content-sticky` (369). Só 59 páginas não têm `layoutSections`. | O cabeçalho e a configuração de cores do template antigo estão nos `widgets`. É aqui que entra o `descartar` aprovado por pessoa (emenda E1). |
| P6 | O CSV de campos deve ter cerca de 834 linhas, de uns 81 módulos legados com texto, com mediana de 8 campos por módulo e máximo de 68. Pela forma, as strings se dividem em: texto ~13.100, valor curto de configuração ~9.700, HTML ~4.900, URL ~3.400 e cor ~1.800. | A revisão é viável. Sem o `descartar`, os ~11.500 valores de configuração reprovariam páginas na VAL-04. |
| P7 | Pela referência da Claude API (skill `claude-api`, 2026-11-03): o modelo padrão é `claude-opus-5-5`, a $4/MTok de entrada, $20/MTok de saída e $0,20/MTok de leitura de cache. A saída estruturada vai em `output_config.format = {type: "json_schema", schema}`, e o esquema não aceita recursão e exige `additionalProperties: false` em todo objeto. O pensamento é adaptativo e não pode ser desligado, e o esforço padrão é `medium`. O cache de prompt é por prefixo, com mínimo de 512 tokens. A troca automática de modelo em caso de recusa usa `fallbacks: "default"` com o beta `server-side-fallback-2026-07-01`. Os erros que podem ser repetidos são 429, 500 e 529. | É a base do ADR-011 e do componente `claude-client`. |

**Incerto (marcado para verificar na execução):**
- O formato exato aceito pela API de páginas para alguns tipos de campo menos comuns (`form`, `cta`, `menu`, `videoplayer`, `embed`, `file`). A VAL-03 só confere que a chave existe e que o valor é um objeto ou uma string, como na tabela abaixo.
- Se um template `cortex` com várias áreas (`cs_area_1…8`) aceita o layout numa área só. A proposta prefere os templates com uma área só.

---

## Emenda E1 à spec (aprovada pelo usuário em 2026-11-29, na escolha de arquitetura)

1. **`descartar` aprovado por pessoa (altera A4, MAP-03, MAP-04, MAP-08 e VAL-04):**
   - no `mapa-modulos.csv` e no `mapa-campos.csv`, a coluna `destino` aceita o valor `descartar`;
   - com `aprovado = sim`, as strings daquele campo, ou de todos os campos daquele módulo, saem da cobrança da VAL-04 e não vão para o layout;
   - só uma linha aprovada no CSV descarta algo. O mapa automático não descarta nada sozinho, e o agente também não;
   - o CSV de inventário ganha a coluna "strings descartadas", com quantas strings de conteúdo da página saíram por descarte aprovado. O motivo é deixar isso visível para a revisão na carga.
2. **Plano por referência (altera AGT-01 e AGT-02):**
   - o agente não devolve o layout. Ele devolve um **plano**: para cada bloco do MD, que módulo(s) do catálogo usar e, para cada campo de destino, o caminho do campo de origem do bloco;
   - um valor literal só é aceito para campos de configuração do catálogo (`choice`, `boolean`, `number`, `color`, `alignment`, `textalignment`, `spacing`, `border`, `gradient`, `font`);
   - o script monta o layout com o mesmo montador do mapa (LAY-04 e LAY-05), e o resultado passa pelo mesmo validador. A VAL-07 continua como defesa.

---

## Visão geral

```mermaid
graph TD
    subgraph mapear
      HS[HubSpot GET v4 + v2] --> CAT[catalog/catalog.js]
      MD[(MDs da Fase 1)] --> OBS[maps/observed-fields.js]
      CAT --> PROP[maps/proposer.js]
      OBS --> PROP
      PROP --> CSV[maps/csv-io.js: mescla e escreve data/mapas/*.csv]
    end
    CSV -->|pessoa edita no Excel| CSV2[(CSVs revisados)]
    subgraph aprovar-mapas
      CSV2 --> APR[maps/approve.js] --> JSON[(config/module-map.json + template-map.json)]
    end
    subgraph layout
      JSON --> PLANO[layout/plan.js: plano pelo mapa]
      MD --> PLANO
      PLANO -->|resolve| MONT[layout/builder.js]
      PLANO -->|não resolve e --agente| AG[agent/layout-agent.js] --> CC[agent/claude-client.js: fetch, retry, cache]
      AG -->|plano por referência| MONT
      MONT --> VAL[layout/validator.js: VAL-01..07]
      VAL -->|passa| OUT[(data/layouts/idioma/tipo-id.json)]
      VAL -->|falha e agente| AG
      VAL --> ST[(SQLite: estado, erro, origem)]
    end
    ST --> REP[report: CSV e painel]
```

**Uma ideia central:** o mapa e o agente produzem o mesmo objeto, o **plano**. Só existe um montador e um validador. O agente nunca escreve conteúdo: ele só aponta de onde cada valor vem.

---

## Reaproveitamento

| Existente | Local | Uso na Fase 2 |
| --- | --- | --- |
| `listarPorOffset` | `src/extract/modules-index.js` | Percorre as listagens v4 e v2 do catálogo |
| Cliente HubSpot (GET, pausa, retry 429) | `src/core/hubspot-client.js` | Monta o catálogo (SEG-01) |
| `runCommand`, `lerArgumentos`, `descreverErro` | `src/core/bootstrap.js`, `src/commands/comum.js` | Base dos 3 comandos novos |
| `writeFileAtomic`, `writeJsonAtomic` | `src/core/files.js` | Escreve layouts, mapas JSON, CSVs e o cache do agente |
| `exportCsv` (BOM, CRLF, proteção contra fórmula) | `src/report/export-csv.js` | Escreve os CSVs de mapa. A função `celula` é exportada para isso |
| `verifyMarkdown` e a leitura dos blocos | `src/transform/md-verify.js` | Lê os blocos do MD e confere o MD antes do layout (caso de borda "MD inválido") |
| `pastaDoIdioma` | `src/transform/to-markdown.js` | Monta a pasta de idioma de `data/layouts/` |
| Chaves técnicas da MD-03 e de layout da VAL-04 | `src/transform/to-markdown.js`, `src/transform/coverage.js` | Base da definição de conteúdo (A4) |
| Mascaramento do logger | `src/core/logger.js` | Recebe também a `ANTHROPIC_API_KEY` (SEG-02) |
| Estados e transições | `src/store/estados.js` | Ganha `layout_validado` (EST-01) |

---

## Componentes

### `src/catalog/catalog.js`
- **Objetivo:** montar o catálogo de `temaNovo` (MAP-01).
- **Interfaces:**
  - `montarCatalogo({ client, config, temaNovo }): Promise<{ modulos, templates, avisos }>`. Lê as listagens v4 e v2. Só guarda o que está abaixo, e descarta `source`, `css`, `js` e `body`.
  - `normalizarCampos(fields): Campo[]`, que é recursivo (`children`): `{ nome, tipo, obrigatorio, multiplo, repetidor: {min,max}|null, opcoes: string[]|null, filhos: Campo[] }`.
  - `areasDnd(source): string[]`, com a regex `\{%-?\s*dnd_area\s+["']([^"']+)["']`.
- **Regras:**
  - módulo de `temaNovo`, não excluído e com `fields` em lista;
  - template em `<temaNovo>/templates/`, fora de `partials/`, com `templateType: page` no cabeçalho, `is_available_for_new_content` verdadeiro e pelo menos uma área drag and drop;
  - um item fora dessas regras não entra, e o motivo vai para `avisos`.
- **Saída:** `data/catalogo/modulos.json` e `data/catalogo/templates.json`, ordenados por caminho e com as chaves ordenadas (o hash é estável), mais as tabelas do SQLite.

### `src/maps/observed-fields.js`
- **Objetivo:** levantar os campos observados dos módulos legados (MAP-02).
- **Interface:** `camposObservados(paginas: {blocos}[], { temaNovo, temasNativos }): Map<modulo, Map<caminho, {tipo, blocos}>>`.
- **Inferência de tipo pelo valor**, nesta ordem:
  1. booleano;
  2. número;
  3. objeto com `src` → `imagem`;
  4. objeto com `url` ou `href` → `link`;
  5. lista → `lista`, com os filhos no caminho `campo[]`;
  6. outro objeto → `grupo`, com os filhos no caminho `campo.filho`;
  7. string com `<letra` → `html`;
  8. string `#hex` ou `rgb(` → `cor`;
  9. string sem espaço, com até 24 caracteres, de `[a-z0-9_-]` → `config`;
  10. o resto → `texto`.

  Um campo com tipos diferentes em blocos diferentes fica com o tipo mais frequente, e os outros vão para o motivo.
- As chaves técnicas da MD-03 e as de configuração de imagem e link (A4) não entram.

### `src/maps/proposer.js`
- **Objetivo:** propor o destino de módulos, campos e templates (MAP-03 a MAP-05), sem IA (A12).
- **Módulo:**
  - `pontuacao = 0,4 × nome + 0,6 × campos`;
  - `nome` é o Jaccard dos tokens do nome-base. Os tokens saem de separar por `-`, `_`, `/` e espaço, em minúsculas, sem `module`, `modules`, `sections` nem o tema;
  - `campos` é a fração dos campos observados com um campo compatível no candidato, pelo nome e pelo tipo;
  - o melhor candidato com pontuação ≥ 0,35 vira `destino`, e o motivo traz a pontuação e os 2 seguintes. Abaixo disso, `destino` fica vazio e o motivo é `sem candidato`;
  - um módulo cujos campos observados são todos `config` ou `cor` vem com `destino = descartar` proposto e o motivo `só configuração`. Isso é só proposta: vale apenas se a pessoa aprovar (E1).
- **Campo:** no módulo proposto, escolhe o campo compatível de nome mais parecido (Jaccard dos tokens). Empate: o primeiro na ordem do `fields`. Um campo `config` ou `cor` sem compatível vem com `descartar` proposto.
- **Template:**
  - o destino é o template de página do catálogo com maior Jaccard de nome-base;
  - em empate, o que tem uma área drag and drop só, e depois a ordem alfabética;
  - um template legado de página `landing` prefere os nomes com `lp`, `landing` ou `cx_lp`. Isso é só desempate.
- **Compatibilidade (legado → catálogo):**
  - `texto` → `text`, `richtext`, `html`, `email` e `url`;
  - `html` → `richtext` e `html`;
  - `imagem` → `image` e `backgroundimage`;
  - `link` → `link` e `url`;
  - `número` → `number`;
  - `booleano` → `boolean`;
  - `cor` → `color`;
  - `config` → `choice` (se o valor está nas opções), `text` e `alignment`;
  - `grupo` → `group`;
  - `lista` → qualquer campo com `occurrence`.

### `src/maps/csv-io.js`
- **Interfaces:**
  - `lerCsv(texto): {cabecalho, linhas}`: aceita com e sem BOM, CRLF e LF, e `,` ou `;`. O separador é o que aparece mais vezes fora de aspas na primeira linha (MAP-09).
  - `escreverCsv(cabecalho, linhas, separador)`: reaproveita a `celula` da Fase 1.
  - `mesclarCsv(existente, proposto, { chave, colunasDaPessoa: ['destino','aprovado'] })` (MAP-06).
- **Mescla:**
  - uma linha cuja chave já existia mantém `destino` e `aprovado`, e as outras colunas vêm da proposta;
  - as linhas novas vão para o fim, na ordem da proposta;
  - as que saíram do escopo ficam com `usos = 0`.
- O separador de um CSV que já existe é mantido na escrita.

### `src/maps/approve.js`
- **Interface:** `aprovarMapas({ csvs, catalogo }): { moduleMap, templateMap, avisos } | { erros }` (MAP-07, MAP-08). É tudo ou nada.
- **`module-map.json`:**
  - `{ versao: <hash>, modulos: { "<legado>": { destino: "<cortex>" | "descartar", campos: { "<campo legado>": "<campo destino>" | "descartar" } } } }`;
  - chaves ordenadas;
  - `versao` é o sha256 do conteúdo canônico.
- **`template-map.json`:** `{ versao, templates: { "<templatePath legado>": { destino, area } } }`, com `area` = a primeira área drag and drop do destino.

### `src/layout/plan.js`
- **Objetivo:** gerar o plano de uma página pelo mapa (LAY-03 e LAY-04).
- **Interface:** `planoPorMapa({ blocos, moduleMap, temaNovo, temasNativos, catalogo }): { plano } | { requerAgente: motivo }`.
- **Plano:**
  - `{ blocos: [{ origem: caminho_no_json, modulos: [{ modulo, campos: [{destino, origem}], valores: [{destino, valor_json}] }] | 'copiar' | 'descartar' }] }`;
  - um nativo ou um módulo de `temaNovo` vira `'copiar'` (LAY-03);
  - um módulo com destino `descartar` aprovado vira `'descartar'`.
- **Caminhos com `[]`:** a correspondência é item a item, e o número de `[]` tem de bater dos dois lados (`itens[].titulo` → `cards[].titulo`).

### `src/layout/builder.js`
- **Objetivo:** montar o layout a partir do plano (LAY-05 e LAY-06), com A6.
- **Interface:** `montarLayout({ pagina, blocos, plano, template: {caminho, area} }): Layout`.
- **Regras:**
  - os blocos de `layoutSections` mantêm a grade: o módulo trocado fica no mesmo nó, com a mesma linha, coluna, `w` e `x`. Se um bloco virou mais de um módulo, a célula recebe linhas internas de coluna única, uma por módulo;
  - cada bloco de `widgets` e `widgetContainers` vira uma linha de `w = 12`, na área do template, depois das linhas que vieram de `layoutSections`, na ordem do MD;
  - as seções de `layoutSections` são reunidas sob a chave da área do destino, na ordem do MD;
  - o JSON é serializado com as chaves ordenadas, o que garante os mesmos bytes.

### `src/layout/content-strings.js`
- **Interface:** `stringsDeConteudo(blocos, moduleMap): { caminho, valor }[]` (A4 com a E1). Devolve toda string não vazia dos `campos`, exceto:
  - as chaves técnicas da MD-03;
  - as chaves de configuração de imagem e link (A4);
  - os campos e módulos com `descartar` aprovado.

  O caminho vem como `<caminho_no_json>.<campo>`.

### `src/layout/validator.js`
- **Interface:** `validarLayout({ layout, blocos, catalogo, moduleMap, origem, mdTexto }): { ok: true } | { ok: false, motivo }`. As regras rodam na ordem VAL-01 a VAL-05, e depois VAL-07 só quando `origem = agente`. Para na primeira falha.
- **Tabela de tipos da VAL-03:**

  | Tipo no catálogo | Valor aceito |
  | --- | --- |
  | `text`, `richtext`, `html`, `email` | string |
  | `image`, `backgroundimage` | objeto com `src` string |
  | `link` | objeto com `url` objeto |
  | `url` | objeto com `href` string, ou string |
  | `boolean` | booleano |
  | `number` | número |
  | `choice` | string nas opções (ou lista delas, com `multiple`) |
  | `color` | objeto com `color` string, ou string |
  | `group` | objeto, com os filhos conferidos de forma recursiva |
  | campo com `occurrence` | lista, com cada item conferido pelo tipo |
  | outros (`form`, `cta`, `menu`, `file`, `embed`, `videoplayer`, `date`, `datetime`, `font`, `spacing`, `border`, `gradient`, `alignment`, `textalignment`, `icon`, `page`, `meeting`, `followupemail`, `salesforcecampaign`) | qualquer valor que não seja `null` (incerto, ver Achados) |

- **VAL-04:** cada string de `stringsDeConteudo` precisa ser um trecho (`includes`) de alguma string do layout, comparada só com os módulos que vieram do mesmo bloco de origem. É assim que se cumpre o caso de borda "mesma string em dois blocos".
- **VAL-07:** compara as URLs (`src`, `href`, `url`) e os marcadores de HTML ativo do layout com o texto do MD.

### `src/agent/claude-client.js`
- **Objetivo:** fazer um POST na Messages API usando `fetch` (ADR-011).
- **Interface:** `createClaudeClient({ apiKey, fetch, sleep, now, config }).criarMensagem(body): Promise<{ resposta, usage }>`.
- **Requisição:**
  - `POST https://api.anthropic.com/v1/messages`;
  - headers `x-api-key`, `anthropic-version: 2026-10-21`, `content-type: application/json` e `anthropic-beta: server-side-fallback-2026-07-01`;
  - URL fixa. Qualquer outra origem é bloqueada, como no cliente HubSpot.
- **Retry (AGT-05):**
  - 429, 500 e 529 são repetidos com o `retry-after` (segundos ou data) ou com espera exponencial e jitter, até 5 tentativas e com teto de 60 s;
  - 401 e 403 viram `AutenticacaoClaudeError`, que interrompe a execução;
  - os outros 4xx viram `ClaudeError`, e só a página falha.
- Timeout de 10 min com `AbortSignal.timeout`. A chave nunca entra em mensagem de erro.

### `src/agent/layout-agent.js`
- **Objetivo:** pedir o plano ao agente (AGT-01 a AGT-04).
- **Interface:** `pedirPlano({ claude, cacheDir, modelo, md, catalogo, template, dicas, errosAnteriores }): Promise<{ plano, usage, reaproveitado }>`.
- **Montagem da requisição:**
  - **`system`:** as instruções fixas mais o catálogo compacto. O catálogo vai em JSON canônico, só com `nome`, `tipo`, `obrigatorio`, `opcoes` e `filhos` de cada campo. O bloco leva `cache_control: {type: "ephemeral"}`. É o prefixo que se repete entre as páginas;
  - **`messages[0]` (user):** o MD da página, o template escolhido, as linhas aprovadas dos mapas como dica (com os `descartar` aprovados), a lista dos campos com conteúdo que o plano precisa cobrir e, na 2ª tentativa, os motivos da reprovação;
  - **outros parâmetros:** `model` vem de `config/agente.json` (padrão `claude-opus-5-5`), `max_tokens: 16000`, `output_config: { effort, format: { type: "json_schema", schema: ESQUEMA_PLANO } }` e `fallbacks: "default"`. O `thinking` fica de fora, porque é adaptativo e não pode ser desligado no Opus 5.5.
- **`ESQUEMA_PLANO`:**
  - fixo, sem recursão;
  - `modulo` como `enum` dos caminhos do catálogo, e `origem` como `enum` dos `caminho_no_json` da página;
  - `destino` e `origem` dos campos são strings, conferidas pelo script depois.
- **Resposta:**
  - `stop_reason` igual a `refusal` ou `max_tokens` → tentativa reprovada, com o motivo `agente: <stop_reason>`;
  - o texto é lido com `JSON.parse` e conferido contra o plano: caminhos de origem existentes no bloco, destinos existentes no módulo e literais só em campos de configuração.
- **Cache (AGT-04):**
  - a chave é o sha256 do corpo canônico da requisição;
  - a resposta fica em `data/agente/respostas/<hash>.json`, gravada só depois de lida com sucesso, inclusive quando o layout é reprovado depois. Assim a 2ª execução não paga de novo.

### Comandos

| Comando | Arquivo | Resumo |
| --- | --- | --- |
| `npm run mapear` | `src/commands/mapear.js` | Monta o catálogo, os campos observados e a proposta, e mescla os CSVs. Exige o token da HubSpot. Se o catálogo falhar, sai com 1 sem escrever CSV. |
| `npm run aprovar-mapas` | `src/commands/aprovar-mapas.js` | Lê os 3 CSVs e o catálogo salvo e escreve os 2 JSONs. Não exige token e não acessa a rede. |
| `npm run layout [-- --agente] [--limite <n>]` | `src/commands/layout.js` | Gera e valida os layouts. A HubSpot não é acessada. A chave da Claude API só é exigida com `--agente`. |
| `npm run report` | `src/commands/report.js` | Ganha as colunas e o painel da REP-01, da REP-02 e da E1. |

---

## Modelos de dados

### SQLite, schema v3

```sql
-- O CHECK de estado_migracao muda: o SQLite não altera CHECK, então paginas é recriada
-- (CREATE paginas_nova, INSERT SELECT, DROP, RENAME) dentro da transação da migração.
estado_migracao TEXT NOT NULL CHECK (estado_migracao IN ('extraida','md_gerado','layout_validado'))
-- Colunas novas em paginas:
origem_layout TEXT CHECK (origem_layout IN ('mapa','agente')),
arquivo_layout TEXT,
hash_entrada_layout TEXT,          -- EST-02: sha256(MD + linhas do mapa usadas + entradas do catálogo usadas)
strings_descartadas INTEGER,       -- E1

CREATE TABLE catalogo_modulos (caminho TEXT PRIMARY KEY, module_id TEXT, campos TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE catalogo_templates (caminho TEXT PRIMARY KEY, areas TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE agente_chamadas (execucao_id INTEGER, tipo TEXT, pagina_id TEXT, tentativa INTEGER,
  hash_requisicao TEXT, reaproveitada INTEGER, input_tokens INTEGER, output_tokens INTEGER,
  cache_read_tokens INTEGER, resultado TEXT);  -- OBS-01
```

### Arquivos

| Caminho | Conteúdo | Versionado |
| --- | --- | --- |
| `data/catalogo/modulos.json`, `templates.json` | Catálogo derivado, sem `source`, `css` e `js` | sim (ADR-005) |
| `data/mapas/mapa-modulos.csv`, `mapa-campos.csv`, `mapa-templates.csv` | Proposta mais a revisão da pessoa | sim |
| `config/module-map.json`, `config/template-map.json` | Só as linhas aprovadas | sim |
| `config/agente.json` | `{ modelo, effort, maxTokens, fallbacks }`, com o padrão `claude-opus-5-5`, `medium`, `16000` e `"default"` | sim |
| `data/layouts/<idioma>/<tipo>-<id>.json` | `{ templatePath, layoutSections, origem, hashes }` | sim |
| `data/layouts/_reprovados/<tipo>-<id>.json` | As respostas reprovadas do agente (AGT-03) | sim |
| `data/agente/respostas/<hash>.json` | O cache do agente (AGT-04) | sim |

**Colunas dos CSVs:**
- **`mapa-modulos.csv`:** `modulo_legado, tema, usos, paginas, destino, pontuacao, motivo, aprovado`.
- **`mapa-campos.csv`:** `modulo_legado, campo_legado, tipo_legado, blocos, exemplo, destino, tipo_destino, motivo, aprovado`. O `exemplo` traz os 60 primeiros caracteres de um valor, para ajudar a decidir o `descartar`.
- **`mapa-templates.csv`:** `template_legado, tema, existe, paginas, tipo_pagina, destino, area, motivo, aprovado`.

---

## Tratamento de erros

| Cenário | Tratamento | O que a pessoa vê |
| --- | --- | --- |
| A listagem v4 ou a v2 falha no `mapear` | O comando sai com 1. Nenhum CSV nem o catálogo são escritos | Mensagem com o status e a rota |
| O CSV tem uma linha com erro | O `aprovar-mapas` não escreve nada (MAP-08) | Lista com arquivo, linha e motivo |
| Os JSONs de mapa estão ausentes | O `layout` sai com 1 (CLI-02) | "Rode `npm run aprovar-mapas`" |
| O MD está ausente ou não passa na verificação | A página fica pendente, e as outras seguem | `layout: MD inválido: …` |
| A Claude API devolve 401 ou 403 | A execução para e sai com 1 | Mensagem sem a chave |
| A Claude API devolve 429, 529 ou 5xx | Repete até 5 vezes, depois a página fica pendente | `layout: agente: API indisponível (529)` |
| O agente recusa ou corta a resposta (`refusal`, `max_tokens`) | Conta como tentativa reprovada | `layout: agente: refusal` |
| O plano do agente é inválido | Conta como tentativa reprovada, e os motivos vão para a 2ª tentativa | O motivo da VAL ou do plano |
| A execução é interrompida (Ctrl+C) | Cada página é uma transação, então basta rodar de novo (EST-03) | Nada se perde |

---

## Riscos e pontos de atenção

| Ponto | Local | Impacto | Mitigação |
| --- | --- | --- | --- |
| O `CHECK` de `estado_migracao` não pode ser alterado no SQLite | `src/store/schema.js:16` | A migração v3 precisa recriar `paginas` | A migração faz recriar, copiar e renomear na mesma transação. O teste confere que as 1.841 linhas e os índices sobrevivem, num banco de fixture com a v2 |
| O formato aceito pela API de páginas para tipos raros (P4) | `validator.js` | Um layout pode passar aqui e falhar na carga | Esses tipos só passam com aceitação ampla, e o relatório da execução real conta quantos layouts usam cada um. A carga, na fase seguinte, faz um teste em rascunho |
| A VAL-04 por `includes` pode aceitar uma string curta encontrada por acaso dentro de outra | `validator.js` | Um conteúdo perdido pode passar sem ser notado | A busca é restrita aos módulos do mesmo bloco de origem. Uma string de até 3 caracteres exige igualdade com o valor inteiro de um campo |
| A proposta pode errar o destino com nome parecido e campos diferentes | `proposer.js` | Mais trabalho de revisão | 60% da pontuação vem dos campos, e o motivo mostra os 2 candidatos seguintes. A revisão humana é obrigatória |
| O custo do agente é desconhecido antes de rodar | `layout-agent.js` | Um gasto inesperado | O `--limite` é obrigatório, o OBS-01 informa os tokens e o cache evita pagar de novo. Recomendação: um piloto com `--limite 5` |
| O texto das páginas vai para um serviço externo (A9) | `layout-agent.js` | Exposição de rascunhos | Já foi aceito na A9. Só as páginas que vão para o agente são enviadas, e nenhum segredo vai junto |
| O cabeçalho antigo (`header-simple-menu`, 1.070 páginas) | `widgets` | Viraria uma linha no corpo da página, além do cabeçalho do template novo | A decisão é da pessoa no CSV: `descartar` aprovado ou o módulo de destino |
| Os testes de borda da Fase 1 dependem de `estado_migracao` só com 2 valores | `test/store/*` | Testes antigos podem quebrar | A tarefa da migração v3 roda a suíte inteira, e os testes que fixam a lista de estados são ajustados pela EST-01 |

---

## Custo estimado do agente (incerto até o piloto)

O cálculo usa os preços do `claude-opus-5-5` (P7):
- **Catálogo em cache:** uns 30 mil tokens. A primeira página paga a escrita do cache (1,25 × $4), e as seguintes pagam a leitura ($0,20/MTok), cerca de $0,006 por página.
- **MD da página e dicas:** de 5 mil a 15 mil tokens, cerca de $0,02 a $0,06 por página.
- **Saída com o pensamento adaptativo:** de 3 mil a 8 mil tokens, cerca de $0,06 a $0,16 por página.

**Total: algo entre $0,09 e $0,23 por página, por tentativa.** Para 300 páginas no agente, dá de $27 a $70. O piloto com `--limite 5` mede o número real antes de qualquer lote grande.

---

## Decisões técnicas

| Decisão | Escolha | Motivo |
| --- | --- | --- |
| Fonte do catálogo | Listagens v4 e v2 (ADR-009), e não a Source Code | P1, P2 e P3: os dados vêm completos em ~8 chamadas, e a rota de conteúdo responde 406 |
| Modelo do agente | `claude-opus-5-5`, com `effort` `medium` explícito e configurável em `config/agente.json` | O padrão indicado pela referência da Claude API. Trocar de modelo é uma decisão sua, e basta mudar a config |
| Saída do agente | Plano por referência com JSON Schema fixo | Decisão do usuário. O agente não consegue inventar conteúdo, e o esquema cabe nas limitações da API |
| Troca de modelo em caso de recusa | `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) | Recomendado pela referência para o Opus 5.5. Uma recusa vira resposta de outro modelo, e não uma página pendente |
| Ordem do layout | Grade original e depois os widgets como linhas de coluna única | A6, sem decisão de design pelo agente |
| Hash estável | JSON canônico (chaves ordenadas) para o catálogo, os mapas, a requisição do agente e o layout | LAY-06, EST-02 e AGT-04 |

**Decisões de projeto** (vão para o `STATE.md`):
- **AD-012** (ADR-011): agente de layout pela Claude API, com `fetch` e plano por referência;
- **AD-013** (ADR-012): mapas revisados por pessoa em CSV, com descarte só por aprovação explícita.
