# Fase 1 — Design

**Spec:** [spec.md](spec.md) (aprovada em 2026-11-28) · **Contexto:** [context.md](context.md)
**Status:** Aprovado em 2026-11-28, com as emendas E1 a E3
**Abordagem escolhida pelo usuário:** três etapas, com o SQLite no centro. As alternativas descartadas foram "arquivos como fonte, SQLite derivado" e "passada única por página".

Restrições ativas do `STATE.md`, respeitadas sem substituir nenhuma:
- AD-001, sem dependências;
- AD-002, somente leitura;
- AD-003, adaptadores;
- AD-004, segredos no `.env`;
- AD-005, `data/` versionado;
- AD-006, determinismo;
- AD-007, versão 2026-09.

Lições confirmadas: nenhuma.

---

## Achados da pesquisa (2026-11-28)

As sondas foram descartáveis e só fizeram GET. Ficaram no scratchpad e não entram no repositório. O que está marcado como "documentação" vem do site do HubSpot. O resto foi observado na sandbox.

| # | Achado | Fonte | Efeito no design |
| --- | --- | --- | --- |
| P1 | A sandbox tem 221 site pages e 1.620 landing pages. A listagem traz o JSON completo de cada página, e a paginação usa `paging.next.after` | Sandbox | O `extract` não busca página por página. São cerca de 19 chamadas para todas as páginas |
| P2 | `limit` acima de 100 responde 400 ("Limit must be between 0 and 100") | Sandbox | `pageSize = 100` na config |
| P3 | A listagem normal inclui páginas com `archivedInDashboard: true`. Com `archived=true`, os totais não mudam (221 e 1.620) | Sandbox e [documentação](https://developers.hubspot.com/docs/api-reference/latest/cms/pages/website-pages/get-website-pages), que diverge entre versões | A2 confirmada. Não encontrei acesso às páginas da lixeira, e elas seguem fora |
| P4 | `GET /content/api/v4/custom_widgets` lista 572 módulos, com `id` (da sandbox), `moduleId` (o que as páginas usam), `path` e `deleted`. A paginação é por `offset`. Nenhum módulo listado tem `deleted=true` | Sandbox e [documentação](https://developers.hubspot.com/docs/api-reference/legacy/cms/legacy-modules/get-ModuleBy-id) | Mapa `moduleId → path` (DEP-04) |
| P5 | `GET /content/api/v2/templates` lista 693 templates, com `path` (sem a `/` inicial, no mesmo formato do `templatePath`) e `deleted`. Filtrar por `deleted` dá 400 | Sandbox | A8 resolvida: essa listagem é a fonte dos templates órfãos (REP-04) |
| P6 | Na listagem existe `cortex-intelligence/templates/levantada-de-mao__excluido.html`, mas não `levantada-de-mao.html`, que responde 404 | Sandbox | Um template "excluído" pode ter sido só renomeado. Isso fica registrado como risco R6 |
| P7 | `node --disable-warning=ExperimentalWarning` desliga só o aviso do `node:sqlite`, e funciona também com `--test` | Node v24.11.1 | A9 resolvida (ADR-008) |
| P8 | Os templates trazem os campos `body` (HubL) e `global_block_references` | Sandbox | Um template pode usar módulos que não aparecem no JSON da página (risco R5) |

---

## Arquitetura

```mermaid
graph TD
  CLI[cli.js extract/transform/report] --> EX[commands/extract.js]
  CLI --> TR[commands/transform.js]
  CLI --> RP[commands/report.js]

  EX --> HC[core/hubspot-client.js<br/>só GET, 300 ms, 429]
  EX --> PG[extract/pages.js<br/>listAllPages]
  EX --> MI[extract/modules-index.js]
  EX --> TI[extract/templates-index.js]
  EX --> CP[extract/content-parser.js]
  EX --> DP[extract/dependencies.js]
  EX --> AC[extract/assets-check.js]
  EX --> ST[(store/inventory-store.js<br/>data/migracao.db)]
  EX --> RAW[data/raw/paginas/*.json]

  TR --> ST
  TR --> RAW
  TR --> CP
  TR --> MD[transform/to-markdown.js]
  TR --> VF[transform/md-verify.js]
  TR --> MDF[data/markdown/&lt;idioma&gt;/*.md]

  RP --> ST
  RP --> CSV[report/export-csv.js]
  RP --> HT[report/dashboard-html.js]
  CSV --> OUT1[data/relatorios/inventario.csv]
  HT --> OUT2[data/relatorios/painel.html]
```

- **`extract`**, a única etapa que usa a rede:
  1. abre o banco e cria ou migra o schema;
  2. monta o índice de módulos (DEP-04) e o de templates (P5);
  3. lista todas as páginas de cada tipo, grava o JSON bruto e as linhas;
  4. resolve as dependências com o parser;
  5. checa a existência de cada template e de cada módulo **único**, com cache;
  6. calcula o `depende_de_legado`.
- **`transform`** roda offline. Para cada página em `extraida`: lê o JSON bruto, confere o hash, monta os blocos, renderiza e verifica o MD, e então muda o estado para `md_gerado`.
- **`report`** roda offline: lê o banco e gera o CSV e o painel.

**Custo de rede estimado:** cerca de 19 chamadas de páginas, 6 de módulos, 7 de templates, mais uma por template ou módulo único na Source Code API (algumas centenas). Com a pausa de 300 ms, a execução leva poucos minutos.

---

## O que é reaproveitado

| Componente | Local | Uso |
| --- | --- | --- |
| Cliente HubSpot | `src/core/hubspot-client.js` | Como está: só GET, pausa, retry e mascaramento |
| Logger e mascaramento | `src/core/logger.js` | Como está |
| Escrita atômica | `src/core/files.js` (`writeFileAtomic`, `writeJsonAtomic`) | JSON bruto, MD, CSV e painel |
| Registro de tipos e adaptador `cms-page` | `src/extract/content-types.js` e `adapters/cms-page.js` | `listPath` de cada tipo. O blog continua sendo só uma entrada nova |
| Checagem na Source Code API | `src/extract/assets-check.js` (`createAssetsChecker`, `encodeSourcePath`, regra S7) | Templates e módulos, com o cache por execução que já existe |
| Bootstrap e `stdio` | `src/core/bootstrap.js` | Ganha `requireToken` (ver "Mudanças") |
| Leitura de argumentos e execução direta | `scripts/fase0/comum.js` (`lerArgumentos`, `descreverErro`) | Passam para `src/commands/comum.js`. Os scripts da Fase 0 importam de lá, sem mudar de comportamento |
| Padrão de testes | `test/helpers/fake-fetch.js` e o cliente falso de `test/scripts/*` | Mesmo padrão, mais o banco em `:memory:` |

**Mudanças em código existente** (o mínimo necessário):
- `loadConfig` ganha a opção `requireToken = true`. O `transform` e o `report` passam `false` (CLI-02). Os testes atuais continuam válidos.
- `createContext` repassa `requireToken` e acrescenta `migracao` (de `config/migracao.json`) e `db`.
- `config/hubspot.json` ganha `pageSize: 100`, `modulesListPath: "/content/api/v4/custom_widgets"` e `templatesListPath: "/content/api/v2/templates"`.
- `package.json`: os scripts novos e o `test` passam a rodar `node --disable-warning=ExperimentalWarning`.

---

## Componentes

### `src/store/schema.js` e `src/store/inventory-store.js`

- **Para que serve:** abrir `data/migracao.db` com `node:sqlite`, aplicar as migrações (a versão fica em `PRAGMA user_version`) e expor as operações do inventário.
- **Interface:**
  - `openStore(caminho | ':memory:') → store` (EST-04)
  - `store.transacao(fn)`: roda `BEGIN`, `fn` e `COMMIT`, ou `ROLLBACK` se `fn` lançar erro
  - `store.iniciarExecucao(comando) → execucaoId` e `store.finalizarExecucao(id, resultado)`
  - `store.upsertModulo({...})`, `store.upsertTemplateListado({...})`
  - `store.registrarPagina({ tipo, id, hash, meta, arquivoRaw, execucaoId }) → 'nova' | 'alterada' | 'inalterada'`. Aplica as INV-04 e INV-05 e a transição de estado dentro de uma transação
  - `store.substituirDependencias(tipo, id, refs[])`
  - `store.gravarChecagem('template' | 'modulo', caminho, { existe, status, mensagem })`
  - `store.marcarAusentes(tipo, execucaoId) → n` (INV-06)
  - `store.recalcularLegado(temaNovo, temasNativos)` (DEP-09)
  - `store.paginasEm(estado)`, `store.mudarEstado(tipo, id, para, detalhe, extras)` (EST-01, EST-02)
  - consultas para o relatório: `listarPaginas()`, `usoPorTema()`, `candidatosExclusao()`, `totais()`
- **Depende de:** `node:sqlite`.
- **Estado:** `src/store/estados.js` define o mapa de transições permitidas (EST-01) e `assertTransicao(de, para)`, que lança `TransicaoInvalidaError`.

### `src/extract/pages.js`: nova função `listAllPages`

- `async function* listAllPages({ client, type, pageSize })` devolve `{ pagina, numeroPagina, total }`. Segue `paging.next.after` até que ele não venha mais.
- A deduplicação por `(tipo, id)` é feita por quem chama (caso de borda da spec).
- Erros depois dos retries do cliente sobem com o número da página da paginação, para a INV-07.

### `src/extract/modules-index.js` e `src/extract/templates-index.js`

- `listModules({ client, path, pageSize })` e `listTemplates({ client, path, pageSize })` percorrem por `offset` até `objects.length === 0` ou até que o total já lido alcance `total`.
- O retorno tem só os campos que o inventário usa:
  - módulo: `{ moduleId, idSandbox, caminho, deleted }`;
  - template: `{ caminho, deleted }`.

  O `source`, o `css` e o `body` não são guardados nem logados.
- **Falha:** a função lança o erro. O `extract` captura e segue: as referências por `module_id` ficam `indeterminado` (caso de borda da spec), e a lista de templates órfãos fica marcada como indisponível.

### `src/extract/content-parser.js`

- **Para que serve:** transformar as três estruturas em blocos ordenados (PAR-01 a PAR-04). É usado pelo `extract`, para as dependências, e pelo `transform`, para o MD.
- **Interface:** `parseContent(pagina) → Bloco[]`
- **Regras:**
  - **`layoutSections`:** percorre em profundidade, na ordem das chaves de cada seção e de cada array.
    - Nos objetos com chaves numéricas (`rows[].{n}`), as chaves são ordenadas como número.
    - Um nó vira **bloco** quando tem um objeto `params` e `type` diferente de `cell`.
    - Nós `cell`, linhas e seções são só contêineres. A descida continua em `rows`, `cells` e nas chaves numéricas.
  - **`widgets`:** cada entrada `widgets[nome]` é um bloco. A ordem segue `order` (número) e, depois, o nome da chave (PAR-03). `campos` recebe `body`. A referência sai de `module_id` (da entrada ou de `body.module_id`), `body.path`, `type`, `name` e `label`.
  - **`widgetContainers`:** veio vazio em todas as páginas da amostra, então o formato real não é conhecido. Para cada contêiner, os itens de `widgets` (array ou objeto) viram blocos pela regra de `widgets`. Qualquer formato inesperado vira **um bloco com o objeto original inteiro** em `campos`, para não perder nada.
  - **`caminho_no_json`:** o caminho exato até o nó, como `layoutSections.dnd_area.rows[0].0.cells[1]...`. É o que permite comparar e recriar o conteúdo depois.
- **Puro:** sem rede e sem disco. A saída é determinística.

### `src/extract/dependencies.js`

- `temaDe(caminho) → string | 'ausente'` (regra A3; ignora a `/` inicial)
- `resolverReferencia(bloco, templatePath, mapaModulos) → { referencia, tipoReferencia, caminhoResolvido | null, moduleId | null, existe?, motivo? }` (DEP-05, DEP-06, DEP-08 e DEP-10):
  - **caminho relativo:** `path.posix.normalize(path.posix.join(dirname(templatePath), ref))`. É inválido se o resultado começa com `..` ou contém um segmento `.` ou `..` (S7);
  - **sufixo `.module`:** é acrescentado na hora da checagem, se ainda não estiver no caminho.
- `dependeDeLegado({ temaTemplate, templateExiste, modulos }, { temaNovo, temasNativos }) → boolean` (DEP-09, com a emenda E2).

### `src/transform/to-markdown.js`

- `renderMarkdown({ pagina, linha, dependencias, blocos }) → string` (MD-01 a MD-04)
- **Front matter:**
  - entre `---` e `---`, uma linha por chave, na ordem fixa da MD-02;
  - cada valor é escrito em **JSON** (`chave: <JSON.stringify(valor)>`), sempre numa linha só;
  - um leitor YAML lê isso de forma correta, porque o YAML 1.2 aceita JSON, e o `md-verify` lê com `JSON.parse` (ADR-010).
- **Corpo:** para cada bloco, `## <ordem>. <name || type || 'bloco'>`, seguido da parte legível (MD-03) e do bloco cercado.
  - A cerca usa uma crase a mais que a maior sequência de crases dentro do JSON, com no mínimo 3.
  - O info string é sempre `json bloco`.
- **Parte legível** (tem função de leitura; quem decide a verificação é o bloco JSON):
  - percorre `campos` na ordem das chaves;
  - pula as chaves técnicas: `css`, `css_class`, `schema_version`, `path`, `module_id`, `id`, `type`, `styles`, `child_css`, `order` e `id_secao`;
  - títulos viram `###`;
  - string com tag HTML (`/<[a-z][\s\S]*>/i`) entra como está (A5);
  - outras strings viram parágrafo;
  - objeto com `src` vira `![alt](src)`;
  - objeto com `href` ou `url` vira `[texto](url)`, com o texto vindo de `text`, `texto`, `link_text`, `label` ou da própria URL.
- **Sem blocos:** o corpo fica só com "Nenhum bloco de conteúdo.".

### `src/transform/md-verify.js`

- `verifyMarkdown(md, { blocosEsperados, frontMatterEsperado }) → { ok: true } | { ok: false, motivo }` (VER-01)
- Lê o front matter linha a linha, com `JSON.parse` em cada valor, e compara com o esperado em profundidade.
- Extrai, em ordem, os blocos cercados com o info string `json bloco` e compara com `blocosEsperados` usando `assert.deepStrictEqual`.
- O `motivo` aponta a primeira divergência: `bloco 7 (widgets.header): campo body.title diferente` ou `front matter: chave idioma diferente`.

### `src/report/export-csv.js` e `src/report/dashboard-html.js`

- `exportCsv(linhas) → string`: UTF-8 com BOM, todas as células entre aspas, aspas duplicadas e o prefixo `'` contra injeção de fórmula (REP-01 e REP-02).
- `renderDashboard(dados) → string`: um HTML único (REP-03 a REP-05).
  - Os dados entram num `<script type="application/json">`, com `<`, `>` e `&` trocados por `<`, `>` e `&`, para o conteúdo não fechar a tag.
  - O JS inline monta as tabelas com `textContent`, nunca com `innerHTML`, a partir dos dados.
  - O resumo e a seção de candidatos também saem pré-renderizados, com escape HTML, para funcionar sem JS.
  - O aviso da REP-04 é texto fixo.

### `src/commands/{extract,transform,report}.js` e `cli.js`

- Cada comando exporta `run(argv, ctx)`, como os scripts da Fase 0. O `cli.js` despacha pelo primeiro argumento e usa `runCommand`, com `requireToken` ligado só no `extract`.
- `npm run extract | transform | report` → `node --disable-warning=ExperimentalWarning cli.js <comando>`.
- **Códigos de saída:**
  - **`extract`:** 0 se tudo foi listado e checado. 1 se alguma listagem falhou (INV-07), se o índice de módulos falhou, ou se alguma checagem ficou `indeterminado`.
  - **`transform`:** 0 se todas as páginas em `extraida` chegaram a `md_gerado`. 1 se alguma falhou na verificação.
  - **`report`:** 0, ou 1 se não houver páginas (REP-06).

---

## Modelo de dados (schema v1)

```sql
CREATE TABLE execucoes (
  id INTEGER PRIMARY KEY, comando TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT, resultado TEXT
);
CREATE TABLE paginas (
  tipo TEXT NOT NULL, id TEXT NOT NULL,
  nome TEXT, slug TEXT, url TEXT, dominio TEXT, idioma TEXT, id_original TEXT,
  template_path TEXT, tema TEXT NOT NULL, tema_legado INTEGER NOT NULL,
  estado_hubspot TEXT, publicada INTEGER, arquivada INTEGER NOT NULL DEFAULT 0,
  criada_em TEXT, atualizada_em TEXT, publicada_em TEXT,
  estado_migracao TEXT NOT NULL CHECK (estado_migracao IN ('extraida','md_gerado')),
  depende_de_legado INTEGER NOT NULL DEFAULT 1,
  hash_raw TEXT NOT NULL, arquivo_raw TEXT NOT NULL, arquivo_md TEXT, erro TEXT,
  vista_em_execucao INTEGER NOT NULL REFERENCES execucoes(id),
  ausente_na_listagem INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tipo, id)
);
CREATE TABLE templates (
  caminho TEXT PRIMARY KEY, tema TEXT NOT NULL,
  na_listagem INTEGER NOT NULL DEFAULT 0, deleted_na_listagem INTEGER,
  existe TEXT CHECK (existe IN ('sim','nao','indeterminado')), status INTEGER, mensagem TEXT, checado_em TEXT
);
CREATE TABLE modulos (
  caminho TEXT PRIMARY KEY, tema TEXT NOT NULL, module_id TEXT UNIQUE, id_sandbox TEXT,
  na_listagem INTEGER NOT NULL DEFAULT 0,
  existe TEXT CHECK (existe IN ('sim','nao','indeterminado')), status INTEGER, mensagem TEXT, checado_em TEXT
);
CREATE TABLE pagina_modulos (
  tipo TEXT NOT NULL, pagina_id TEXT NOT NULL, ordem INTEGER NOT NULL,
  estrutura TEXT NOT NULL, caminho_no_json TEXT NOT NULL,
  tipo_referencia TEXT NOT NULL CHECK (tipo_referencia IN ('absoluto','relativo','module_id')),
  referencia TEXT NOT NULL, module_id TEXT, modulo_caminho TEXT,
  existe TEXT NOT NULL CHECK (existe IN ('sim','nao','indeterminado','nao_encontrado')), motivo TEXT,
  PRIMARY KEY (tipo, pagina_id, ordem),
  FOREIGN KEY (tipo, pagina_id) REFERENCES paginas(tipo, id)
);
CREATE TABLE eventos (
  id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, pagina_id TEXT NOT NULL,
  de TEXT, para TEXT NOT NULL, quando TEXT NOT NULL, detalhe TEXT
);
CREATE INDEX idx_pm_modulo ON pagina_modulos(modulo_caminho);
CREATE INDEX idx_paginas_template ON paginas(template_path);
```

- Os IDs são `TEXT`, porque os IDs do HubSpot passam de `Number.MAX_SAFE_INTEGER` em alguns recursos.
- O "relógio" é injetável no store, para os testes. Fora dos testes, as datas são ISO 8601 em UTC.
- O hash é o SHA-256 dos bytes gravados em `data/raw/paginas/<tipo>-<id>.json` (`JSON.stringify(pagina, null, 2) + '\n'`, o mesmo formato da Fase 0).

---

## Tratamento de erros

| Cenário | Tratamento | O que o usuário vê |
| --- | --- | --- |
| Listagem de um tipo falha no meio | Mantém o que foi gravado, não marca ausentes nesse tipo, e segue para o próximo tipo | Linha com o tipo, a página da paginação e o erro. Saída com código 1 |
| Índice de módulos falha | Referências por `module_id` ficam `indeterminado` (motivo: listagem de módulos indisponível) | Aviso no resumo. Saída com código 1 |
| Índice de templates falha | Segue normalmente. A seção de templates órfãos do painel diz "lista de templates indisponível" | Aviso no resumo. O código de saída não muda |
| Source Code responde 5xx, timeout ou rede | `existe = indeterminado`, com a mensagem mascarada | Contagem de indeterminados no resumo. Saída com código 1 |
| Página que não é um objeto JSON | Não é gravada, e o motivo vai para o resumo | Linha de aviso |
| JSON bruto alterado fora do `extract` (o hash não bate) | O `transform` não gera o MD e grava o erro "JSON bruto difere do hash; rode extract" | A página fica `extraida`, com `erro` |
| A verificação do MD falha | O MD temporário é apagado, o estado fica `extraida` e o `erro` guarda o motivo (VER-02) | A contagem e as 10 primeiras falhas no resumo |
| Transição de estado inválida | `TransicaoInvalidaError` dentro da transação, com rollback | Erro de programação; um teste cobre o caso |
| Ctrl+C no meio | O arquivo é gravado antes do estado, numa transação, e a próxima execução retoma de onde parou (EST-03) | Nada se perde |

---

## Riscos e preocupações

| # | Preocupação | Local | Impacto | Mitigação |
| --- | --- | --- | --- | --- |
| R1 | O `node:sqlite` é experimental no Node 24 | `src/store/` | A API pode mudar numa versão futura do Node | Isolar todo o uso em `src/store/`. `engines.node` fica `>=24` e os testes cobrem o store. Detalhes no ADR-008 |
| R2 | As APIs legadas (v4 de módulos e v2 de templates) não têm data de desativação documentada | `modules-index.js`, `templates-index.js` | Se forem desativadas, deixa de ser possível resolver `module_id` e listar os órfãos | Os caminhos ficam na config. A falha cai em `indeterminado` ou "indisponível", sem derrubar o inventário (ADR-009) |
| R3 | O formato de `widgetContainers` é desconhecido | `content-parser.js` | Conteúdo mal fatiado | O formato inesperado vira um bloco com o objeto inteiro, e a VER-01 garante que esse objeto chega ao MD |
| R4 | Cobertura do parser: um texto fora de qualquer bloco (por exemplo, numa linha que não é módulo) não iria para o MD, e a VER-01 não perceberia, porque compara MD com parser | `content-parser.js` | Perda silenciosa de conteúdo no MD (o JSON bruto continua guardado) | Emenda E1: a verificação de cobertura VER-04 |
| R5 | Templates usam módulos no próprio código (HubL `body`) e em `global_block_references` | REP-04 | Um módulo aparece como órfão, mas está em uso | O aviso fixo da REP-04 já cobre isso. Analisar o HubL fica para uma fase de limpeza (ideia adiada) |
| R6 | Um template "excluído" pode ter sido só renomeado (`levantada-de-mao__excluido.html`) | REP-04 e DEP-02 | Uma página com template inexistente pode ter o template recuperável com outro nome | O painel lista, ao lado de cada template inexistente, os templates listados com o mesmo nome-base. É só informativo, não muda o `existe` |
| R7 | Tamanho do repositório: cerca de 1.841 JSONs de ~20 KB, mais o MD de cada um, dá dezenas de MB no git (ADR-005) | `data/` | O `clone` fica mais lento | Aceitável no repositório privado. Se o histórico crescer demais, reavaliar o ADR-005 |
| R8 | Dados sensíveis no JSON bruto (`password` de páginas protegidas) | `data/raw/` | Já é um risco aceito no ADR-005 | O MD e o painel **não** incluem `password` nem `publicAccessRules`. Um teste cobre isso |
| R9 | `loadConfig` exige o token sempre | `src/core/config.js:26` | O `transform` e o `report` falhariam sem `.env` | A opção `requireToken`, com testes |
| R10 | Injeção de conteúdo no HTML, YAML, CSV e caminhos | `report/`, `to-markdown.js` | XSS no painel, fórmula no Excel, arquivo fora de `data/` | REP-02, REP-05, valores do front matter em JSON, sanitização da A6, a regra S7, e testes com cargas maliciosas |

---

## Emendas à spec (aprovadas em 2026-11-28 e aplicadas na spec)

| # | Emenda | Motivo |
| --- | --- | --- |
| E1 | **VER-04 (nova):** WHEN o `transform` gera um MD THEN o sistema SHALL conferir que toda string não vazia das três estruturas está dentro do `campos` de algum bloco ou num caminho de layout permitido (`cssClass`, `cssId`, `cssStyle`, `styles`, `name`, `label`, `type`, `w`, `x`, `rowMetaData`). Uma string fora dos dois SHALL reprovar a página, como na VER-02 | Fecha o risco R4. Sem isso, "nunca perder conteúdo" depende de o parser estar certo |
| E2 | **DEP-09 (ajuste):** módulos com caminho em `temasNativos` (padrão `["@hubspot"]`, em `config/migracao.json`) SHALL não contar como legado. A existência deles continua sendo checada e gravada | Os módulos nativos do HubSpot não podem ser excluídos nem fazem parte da limpeza. Sem esse ajuste, toda página com rich text nativo apareceria como dependente de legado. Módulos de `@marketplace` continuam contando como legado, porque estão no Design Manager |
| E3 | **REP-04 (ajuste):** a lista de templates órfãos vem de `GET /content/api/v2/templates`, considerando só os templates com `deleted=false` que nenhuma página usa | Resolve a A8 com a fonte confirmada (P5) |

---

## Decisões técnicas

| Decisão | Escolha | Motivo |
| --- | --- | --- |
| Banco de dados | `node:sqlite` com `--disable-warning=ExperimentalWarning` nos scripts (ADR-008) | Mantém zero dependências (ADR-001). O aviso é desligado só para esse tipo de warning |
| Resolver `module_id` | Listagem da API legada v4, com o mapa `moduleId → path` (ADR-009) | É a única fonte encontrada. A busca por ID usa o `id` da sandbox, não o `moduleId` |
| Formato do MD | Front matter com valores em JSON, mais blocos ` ```json bloco ` (ADR-010) | Dá para ler de volta sem parser YAML próprio e verificar de forma determinística |
| Ordem dos `widgets` sem `order` | Nome da chave em ordem alfabética, depois dos que têm `order` | Determinística. Decisão minha, como prevê o contexto |
| Checagem de módulo resolvido pelo mapa | Também passa pela Source Code API (DEP-07) | A mesma fonte de verdade de existência para todos os caminhos |
| Recalcular dependências | Em toda execução do `extract`, para todas as páginas | É barato (sem rede além das checagens em cache) e reflete módulos e templates que mudaram desde a última execução |

---

## Adendo: emendas E4 a E6 (rodada 1 do Verifier, 2026-11-28)

- **E4. Front matter esperado independente.** Um módulo novo, `src/transform/front-matter-esperado.js`, exporta `frontMatterEsperado({ paginaRaw, linha, store })`.
  - Ele lê os campos da página do JSON bruto com o seu próprio mapeamento.
  - Ele lê os campos derivados direto do SQLite (`paginas`, `templates`, `pagina_modulos` e `pagina_estilos`).
  - Ele **não** importa nada de `to-markdown.js`.
  - O `transform` passa esse resultado como `frontMatterEsperado` para a `verifyMarkdown`, no lugar de `montarFrontMatter`.
- **E6. Folhas de estilo.**
  - **Schema v2:** uma migração `user_version` 1 → 2 cria a tabela abaixo.

    ```sql
    CREATE TABLE pagina_estilos (
      tipo TEXT NOT NULL, pagina_id TEXT NOT NULL, ordem INTEGER NOT NULL,
      referencia TEXT NOT NULL, caminho TEXT, tema TEXT,
      existe TEXT NOT NULL CHECK (existe IN ('sim','nao','indeterminado')), motivo TEXT,
      PRIMARY KEY (tipo, pagina_id, ordem),
      FOREIGN KEY (tipo, pagina_id) REFERENCES paginas (tipo, id)
    );
    ```

    `referencia` é o item original em JSON.
  - **Store:** ganha `substituirEstilos(tipo, id, estilos[])`. O `recalcularLegado` e o `dependeDeLegado`, que é puro e recebe `estilos: [{ tema, existe }]`, passam a considerar as folhas de estilo, e o teste de consistência entre os dois cobre os casos novos.
  - **Extração:** `extrairEstilos(pagina) → [{ ordem, referencia, caminho | null, tema | null, existe?, motivo? }]` em `src/extract/dependencies.js`, com as regras da DEP-11.
    - O `extract` checa cada caminho único com o mesmo `createAssetsChecker`, sem acrescentar nenhum sufixo.
    - O resumo do `extract` ganha a linha `folhas de estilo checadas: N (…)`.
  - **Saídas:** `folhas_estilo` no front matter, logo depois de `template_existe`; a coluna "folhas de estilo com problema" no CSV, que passa a ter 23 colunas; e `paginasEstilo` no `usoPorTema`, mostrado no painel.
