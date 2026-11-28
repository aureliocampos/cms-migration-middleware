# Fase 1 — Inventário, extração e Markdown: validação

**Data:** 2026-11-28
**Spec:** `.specs/features/fase-1-inventario-extracao/spec.md` (43 critérios, com as emendas E1 a E3)
**Faixa de commits:** `31f9c71..2aac93e` (T1 a T20, mais a correção `edaaf58`)
**Verificador:** sub-agente independente (o autor não é o verificador). A spec foi a fonte da verdade; o `design.md` e o `tasks.md` serviram só de contexto.

## Veredito: FAIL ❌

Os 43 critérios têm evidência com o outcome conferido, e o gate passa: 318 de 318 testes. Mesmo assim, o veredito é FAIL: o sensor de discriminação deixou **3 mutantes sobreviventes**, e o `validate.md` manda criar tarefas de correção antes de dar a feature como concluída. Nenhum sobrevivente indica um defeito no código atual. Eles mostram trechos em que os testes não detectariam uma regressão. Dois deles tocam critérios do caminho crítico: a EST-03 no `extract` e a VER-04 (`rowMetaData`).

---

## Tarefas

| Tarefa | Status | Observação |
| --- | --- | --- |
| T1 a T20 | ✅ Concluídas | As 20 estão marcadas no `tasks.md` (commit `2aac93e`), e não há nenhuma caixa aberta. |
| `edaaf58` | ✅ | Corrige as datas para `createdAt` e `updatedAt`. Está coberta em `test/store/paginas.test.js:42` e em `test/store/relatorio.test.js:177`. |

---

## Gate

- **Comando:** `npm test`, que roda `node --disable-warning=ExperimentalWarning --test`.
- **Resultado:** 318 testes, 318 passaram, 0 falharam, 0 pulados e 0 todo.
- **Antes da feature (`31f9c71`):** 133 testes. **Depois (`2aac93e`):** 318 testes. **Delta:** +185 testes.
- O piso de 318 foi atingido. Nenhum teste foi removido nem enfraquecido: a contagem só subiu.

---

## Checagem ancorada na spec

Legenda: ✅ o outcome da spec é afirmado pelo valor · ⚠️ coberto, mas com lacuna de discriminação (ver o sensor) · ⚠️ SPG = spec-precision gap (ver a seção própria).

### P1: Inventário completo (INV)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| INV-01 | uma linha por página, em `extraida`, com toda a paginação | `test/commands/extract.test.js:105`: `COUNT(*) … estado_migracao = 'extraida'` igual a `250`. `test/extract/listar-paginas.test.js:42-48`: os 250 IDs, com `after` 100 e 200 | ✅ |
| INV-02 | JSON completo em `data/raw/paginas/<tipo>-<id>.json`, com o SHA-256 gravado | `test/commands/extract.test.js:110`: conteúdo `=== JSON.stringify(pagina(7), null, 2) + '\n'`. `:111-113`: `hash_raw: sha256(conteudo)` e `arquivo_raw: 'data/raw/paginas/site-page-7.json'`. A escrita atômica vem do `writeFileAtomic` da Fase 0 (`test/core/files.test.js:36`) | ✅ |
| INV-03 | `arquivada = 1` com `archivedInDashboard: true` | `test/store/paginas.test.js:55`: `arquivada` igual a `1`, e `:56` dá `0` sem o campo. O mutante M43 morreu | ✅ |
| INV-04 | mesmo SHA: o estado e os arquivos ficam como estão | `test/commands/extract.test.js:123-129`: `250 inalteradas`, com o `mtimeMs` e o hash de cada arquivo iguais e a contagem de eventos igual. `test/store/paginas.test.js:71-72`: a linha fica igual, exceto `vista_em_execucao` | ✅ |
| INV-05 | SHA novo: sobrescreve o JSON, volta para `extraida` e grava o evento `conteudo_alterado` | `test/commands/extract.test.js:140` (o JSON novo) e `:147` (o evento). `test/store/paginas.test.js:85` (`'extraida'`) e `:90` (`de: 'md_gerado', para: 'extraida', detalhe: 'conteudo_alterado'`) | ✅ |
| INV-06 | `ausente_na_listagem = 1` sem apagar a linha nem o arquivo | `test/commands/extract.test.js:141-146` (`ausente_na_listagem: 1` e `existsSync(site-page-3.json)`). `test/store/paginas.test.js:149-156` | ✅ |
| INV-07 | mantém o gravado, não marca ausentes, imprime o tipo, a página e o erro, e sai com 1 | `test/commands/extract.test.js:228` (`codigo` 1), `:229-232` (`site-page`, `/página 2/` e `/FALHOU \(503\)/`), `:233` (150 linhas mantidas) e `:234` (0 ausentes) | ✅ |
| INV-08 | uma linha por tipo, com listadas, novas, alteradas, inalteradas e ausentes | `test/commands/extract.test.js:103`, `:123` e `:139`: as linhas exatas (`'site-page: 2 listadas, 0 novas, 1 alteradas, 1 inalteradas, 1 ausentes'`) | ✅ |

### P1: Dependências (DEP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| DEP-01 | `templatePath`, tema pela A3 e `tema_legado = 1` fora de `temaNovo` | `test/commands/extract.test.js:202-208`: `{ template_path: 'antigo/templates/x.html', tema: 'antigo', tema_legado: 1 }` | ✅ |
| DEP-02 | uma consulta por `templatePath`, gravando `sim` (200), `nao` (404) ou `indeterminado` com a mensagem | `test/commands/extract.test.js:168` (uma chamada para 4 páginas) e `:170` (`existe: 'sim', status: 200`), `:276` (`indeterminado`, 503, a mensagem). O `nao` com 404 está em `test/store/dependencias.test.js:72` | ✅ |
| DEP-03 | sem `templatePath`: tema `ausente`, a página conta como dependente e não há chamada | `test/commands/extract.test.js:205` (`tema: 'ausente', depende_de_legado: 1`) e `:215` (nenhuma chamada para a página 3) | ✅ |
| DEP-04 | mapa `moduleId → path` pela v4 paginada, gravado em `modulos` | `test/commands/extract.test.js:172-174` (`module_id: '555', id_sandbox: '9001', caminho, tema`). `test/extract/indices.test.js:34` (paginação por offset) | ✅ |
| DEP-05 | uma linha em `pagina_modulos` por referência, resolvida como absoluta, relativa (contra a pasta do template) ou por `module_id` | `test/extract/dependencies.test.js:36-52` (`caminhoResolvido: 't/modules/X'` e similares). `test/commands/extract.test.js:176-181`. `test/store/dependencias.test.js:90` (a linha inteira, com `estrutura`, `ordem` e `referencia`) | ✅ |
| DEP-06 | com `path` e `module_id`, resolve pelo `path` e grava o `module_id` | `test/extract/dependencies.test.js:63-65`: `tipoReferencia: 'relativo', moduleId: '777', caminhoResolvido: 't/modules/Y'` | ✅ |
| DEP-07 | uma consulta por caminho de módulo (`<caminho>.module`, `published`) | `test/commands/extract.test.js:168` (uma chamada a `cortex/modules/hero.module` para 4 referências) e `:173` (`existe: 'sim'`) | ✅ |
| DEP-08 | `nao_encontrado` com o motivo exato, sem chamar a API | `test/extract/dependencies.test.js:56-59` (`'module_id fora da listagem'`) e `:70-73` (`'caminho relativo inválido'`). `test/commands/extract.test.js:210` e `:215` | ✅ |
| DEP-09 + E2 | `0` só com tudo em `temaNovo` e `existe = sim`. Nativos não contam, mas são checados | `test/store/dependencias.test.js:106` (`0`), `:123` (9 casos com `1`) e `:130-131` (`@hubspot` com `sim`, `nao` e `indeterminado`). `test/extract/dependencies.test.js:144-145` (13 casos, na função pura e no SQL). A checagem dos nativos está em `test/commands/extract.test.js:211` e `:215` | ✅ |
| DEP-10 | sem `path` nem `module_id`: nenhuma linha | `test/extract/dependencies.test.js:85-86`: `resolverReferencia(...)` igual a `null` | ✅ |

### P1: Conteúdo e Markdown (PAR, MD e VER)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| PAR-01 | lista única de blocos `{estrutura, ordem, caminho_no_json, referência, campos}`, com `campos` sem alteração | `test/extract/content-parser.test.js:56-60` (o bloco inteiro), `:94-100` (a lista única) e `:132-136` (deep-equal, sem mexer no original) | ✅ |
| PAR-02 | profundidade primeiro, na ordem dos arrays, sem limite | `test/extract/content-parser.test.js:34` (`['um','dois','dez','fundo','depois','rodape']`) e `:39` (10 níveis) | ✅ |
| PAR-03 | `order` primeiro e, sem ele, a chave em ordem alfabética | `test/extract/content-parser.test.js:74`: `['widgets.header','widgets.rodape','widgets.Beta','widgets.alfa','widgets.zeta']` | ✅ |
| PAR-04 | estrutura ausente, `null` ou vazia: sem erro e sem blocos | `test/extract/content-parser.test.js:104-107`: `parseContent(...)` igual a `[]` | ✅ |
| MD-01 | `data/markdown/<idioma>/<tipo>-<id>.md`, com escrita atômica | `test/commands/transform.test.js:75` (`['pt-br/site-page-1.md', …]`). `test/transform/to-markdown.test.js:196-205` (A6, A7 e a sanitização). Nenhum temporário sobra: `test/commands/transform.test.js:140` e `:156` | ✅ |
| MD-02 | front matter com a lista fixa e os valores do JSON bruto, escapados | `test/transform/to-markdown.test.js:63-80` (todas as chaves, na ordem, com os valores). `:88-92` (os valores `null`, `[]` e `false`). `:103-107` (`---`, crases, controle e `<script>` voltam iguais) | ✅ (⚠️ SPG-3 em `modulos_ausentes`) |
| MD-03 | `## <ordem>. <name ou type>`, a parte legível (`###`, parágrafo, HTML, `![alt](src)`, `[texto](url)`) e o bloco `json bloco` | `test/transform/to-markdown.test.js:137-146`: as linhas literais e `lerBlocos(md)` igual aos `blocos` | ✅ (⚠️ SPG-5) |
| MD-04 | o mesmo JSON gera os mesmos bytes | `test/transform/to-markdown.test.js:116`: `Buffer.compare(...)` igual a `0` | ✅ |
| VER-01 | os blocos lidos de volta são deep-equal ao parser, e o front matter tem os valores do JSON bruto | `test/transform/md-verify.test.js:36` (campo removido dá `'bloco 1 (widgets.header): campo campos.title diferente'`), `:41`, `:47`, `:52`, `:58`, `:65` (`'front matter: chave idioma diferente'`) e `:71-73`. `test/commands/transform.test.js:155` (`-0` reprovado) | ✅ (⚠️ SPG-2) |
| VER-02 | passa: `md_gerado` com o caminho. Falha: fica `extraida`, com o `erro` no primeiro divergente e o MD não promovido | `test/commands/transform.test.js:77` (`{ estado: 'md_gerado', arquivoMd: 'data/markdown/pt-br/site-page-1.md', erro: null }`), `:139`, `:155` e `:156` (`markdown()` igual a `[]`) | ✅ |
| VER-03 | processa só `extraida`, e `md_gerado` fica como está | `test/commands/transform.test.js:91` (`'transform: 0 em extraida, …'`) e `:92` (o `mtime` igual) | ✅ |
| VER-04 (E1) | toda string não vazia fica dentro de `campos` ou sob uma das 10 chaves permitidas. Senão, reprova com o caminho da primeira string | `test/transform/coverage.test.js:36` (passa), `:42` (as chaves permitidas), `:49-52` (o caminho `'layoutSections.dnd_area.params.titulo_secao'`), `:59` e `:68`. `test/commands/transform.test.js:138-139` | ⚠️ `rowMetaData` não é discriminado (M11) |

### P2: Planilha e painel (REP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| REP-01 | CSV em UTF-8 com BOM, uma linha por página, 22 colunas na ordem | `test/report/export-csv.test.js:48-52` (o BOM e o cabeçalho deep-equal às 22 colunas) e `:57` (os valores na ordem). `test/commands/report.test.js:62-63` | ✅ |
| REP-02 | prefixo `'` em `= + - @`, tab e CR. Tudo entre aspas, com `""` | `test/report/export-csv.test.js:71` (as 6 cargas com `'`), `:82-84` e `:92-94` | ✅ |
| REP-03 | painel autocontido, com os totais, o uso por tema, a tabela filtrável e os candidatos | `test/report/dashboard-html.test.js:134` (`<dt>…</dt><dd>${valor}</dd>`), `:137-138`, `:160-169` (os filtros) e `:98-105` (sem `src` nem `href`, com CSP). `test/store/relatorio.test.js:105-110` e `:127-129` | ✅ (⚠️ SPG-4 nos totais) |
| REP-04 (E3) | módulos sem referência e templates com `deleted=false` sem uso, agrupados por tema, sem os nativos, com o aviso fixo | `test/store/relatorio.test.js:64-71` (exclui o uso por `module_id`, os nativos e os `deleted`) e `:77-78`. `test/report/dashboard-html.test.js:110` e `:112` (o aviso literal) e `:114-115` (os grupos) | ✅ |
| REP-05 | escape de `& < > " '` | `test/report/dashboard-html.test.js:71` (as mesmas tags com a carga XSS), `:75`, `:81` (`&quot;&gt;&lt;img … &#39;&amp;`) e `:92` | ✅ |
| REP-06 | sem páginas: a mensagem exata, código 1 e nenhum arquivo | `test/commands/report.test.js:76-79` (`erros` deep-equal a `[REP06]`, sem `relatorios`) e `:86`. `test/commands/cli.test.js:60` | ✅ |

### P1: Comandos e estado (CLI, EST e OBS)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| CLI-01 | os três scripts chamam `node cli.js <cmd>`. Comando ou argumento inválido mostra o uso e sai com 1, sem chamar a API | `test/commands/cli.test.js:34`, `:41-43` e `:74-75`. `test/commands/extract.test.js:313-315` (`client.chamadas` igual a `[]`) | ✅ |
| CLI-02 | `extract` sem token: a mensagem da CFG-02. `transform` e `report` rodam sem token | `test/commands/cli.test.js:52` (`stderr` igual a `CFG02`), `:60` e `:68-69`. `test/core/bootstrap.test.js:88-92` (`client` `null`, sem `fetch`). Os mutantes M32 a M34 morreram | ✅ |
| EST-01 | só nova → `extraida`, `extraida` → `md_gerado` e `md_gerado` → `extraida`. Qualquer outra lança erro sem gravar nada | `test/store/estados.test.js:14` e `:25-29` (todas as transições inválidas, com a mensagem exata). `test/store/paginas.test.js:121-128` | ✅ |
| EST-02 | o evento (página, de, para, quando, detalhe) na mesma transação | `test/store/paginas.test.js:46`, `:90` e `:110` (o evento deep-equal com os 5 campos) e `:126-127` (rollback sem evento) | ✅ |
| EST-03 | o arquivo vem antes e o estado depois, e a retomada parte do estado gravado | `test/commands/transform.test.js:164` e `:169`. `test/store/schema.test.js:58` e `:78`. `test/store/dependencias.test.js:101-102` | ⚠️ ordem no `extract` não discriminada (M38) |
| EST-04 | `data/migracao.db`, com o schema e a versão gravados | `test/store/schema.test.js:27-28` (`user_version` 1 e as 6 tabelas) e `:43-46`. `test/commands/extract.test.js:303` | ✅ |
| OBS-01 | resumo final com as contagens e o log por requisição com o token mascarado | `test/commands/extract.test.js:334-335` (`***`, sem o token na saída, nos erros nem no log), `:277`. `test/commands/transform.test.js:74` e `:193-196`. `test/commands/report.test.js:54` | ⚠️ resumo das checagens não discriminado com dedupe (M40) e SPG-1 |

### Casos de borda

| Caso | Evidência | Status |
| --- | --- | --- |
| A mesma página duas vezes na listagem | `test/commands/extract.test.js:283-284` | ✅ |
| Caminho com `.` ou `..` depois de resolvido | `test/extract/dependencies.test.js:70-81`. O `templatePath` vai como `indeterminado`, sem chamada: `test/extract/assets-check.test.js:81-89` | ✅ (⚠️ SPG-1) |
| `---`, crases e controle no MD | `test/transform/to-markdown.test.js:103-110`, `:157-158` e `:165-166` | ✅ |
| `<script>` e `=cmd` no painel e no CSV | `test/commands/report.test.js:64` e `:71`. `test/report/dashboard-html.test.js:71-75` | ✅ |
| `language` com `/` ou `..` | `test/transform/to-markdown.test.js:197-205` | ✅ |
| Falha da API de módulos | `test/commands/extract.test.js:252-258`: `indeterminado` com o motivo e código 1. O mutante M51 morreu | ✅ |
| Página sem blocos | `test/transform/to-markdown.test.js:189`: `'\nNenhum bloco de conteúdo.\n'`. `test/transform/md-verify.test.js:29` | ✅ |

### Dimensões implícitas

As dimensões da varredura da spec estão cobertas. A segurança aparece em três frentes: o ADR-002 (`test/seguranca/sem-escrita.test.js`), o R8 (sem `password` nem `publicAccessRules`) nos três artefatos e os caminhos sanitizados. A idempotência está na INV-04, na VER-03 e na MD-04, e a falha parcial na INV-07 e na DEP-02. A concorrência é N/A, como a própria spec justifica.

**Resultado:** 40 de 43 critérios têm o outcome conferido sem ressalva. A VER-04, a EST-03 e a OBS-01 têm evidência, mas com lacunas de discriminação. Há 5 spec-precision gaps.

---

## Sensor de discriminação

**Profundidade:** expandida (caminho crítico). As mutações rodaram numa worktree isolada (`git worktree add --detach … 2aac93e`) e foram desfeitas com `git checkout -- .` depois de cada `npm test`. A worktree foi removida no fim. A árvore real não foi tocada.

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| M01 | DEP-09/E2 | `src/store/inventory-store.js` | remove a isenção de `temasNativos` | ✅ Morto (5) |
| M02 | DEP-09/E2 | `src/store/inventory-store.js` | o nativo passa a contar pela existência | ✅ Morto (4) |
| M03 | DEP-09 | `src/store/inventory-store.js` | ignora o `template_existe` | ✅ Morto (3) |
| M04 | DEP-09 | `src/store/inventory-store.js` | ignora o `existe` do módulo | ✅ Morto (2) |
| M05 | DEP-09 | `src/store/inventory-store.js` | `every` → `some` | ✅ Morto (14) |
| M06 | VER-01 | `src/transform/md-verify.js` | `isDeepStrictEqual` → comparação por `JSON.stringify` | ✅ Morto (1) |
| M07 | VER-01 | `src/transform/md-verify.js` | não compara o `campos` dos blocos | ✅ Morto (3) |
| M08 | VER-01 | `src/transform/md-verify.js` | não compara o front matter | ✅ Morto (2) |
| M09 | VER-01 | `src/transform/md-verify.js` | aceita blocos a mais | ✅ Morto (1) |
| M10 | VER-04 | `src/transform/coverage.js` | acrescenta `css` às chaves permitidas | ✅ Morto (2) |
| M11 | VER-04 | `src/transform/coverage.js` | **remove `rowMetaData` das chaves permitidas** | ❌ **Sobreviveu** |
| M12 | VER-04 | `src/transform/coverage.js` | o nome de um widget igual a uma chave permitida fica liberado | ✅ Morto (3) |
| M13 | VER-04 | `src/commands/transform.js` | o `transform` ignora a cobertura | ✅ Morto (1) |
| M14 | INV-04 | `src/commands/extract.js` | sempre reescreve o JSON bruto | ✅ Morto (1) |
| M15 | INV-04 | `src/store/inventory-store.js` | o mesmo hash grava um evento | ✅ Morto (3) |
| M16 | INV-05 | `src/store/inventory-store.js` | não grava o `conteudo_alterado` | ✅ Morto (3) |
| M17 | INV-05 | `src/store/inventory-store.js` | o hash novo não volta para `extraida` | ✅ Morto (2) |
| M18 | INV-06/07 | `src/commands/extract.js` | marca ausentes com a listagem incompleta | ✅ Morto (1) |
| M19 | INV-06 | `src/store/inventory-store.js` | marca ausentes sem o filtro de tipo | ✅ Morto (2) |
| M20 | INV-07 | `src/commands/extract.js` | a listagem incompleta não muda o código de saída | ✅ Morto (1) |
| M21 | DEP-05 | `src/extract/dependencies.js` | o relativo resolve contra o arquivo, não a pasta | ✅ Morto (4) |
| M22 | DEP-05/08 | `src/extract/dependencies.js` | aceita relativo que sai da raiz (`..`) | ✅ Morto (1) |
| M23 | S7 | `src/extract/dependencies.js` | aceita absoluto com `.` ou `..` | ✅ Morto (1) |
| M24 | REP-02 | `src/report/export-csv.js` | tab e CR sem o prefixo `'` | ✅ Morto (1) |
| M25 | REP-02 | `src/report/export-csv.js` | não duplica as aspas internas | ✅ Morto (3) |
| M26 | REP-05 | `src/report/dashboard-html.js` | o escape HTML deixa `<` de fora | ✅ Morto (2) |
| M27 | REP-05 | `src/report/dashboard-html.js` | o JSON embutido deixa `<` sem escape | ✅ Morto (3) |
| M28 | REP-05 | `src/report/dashboard-html.js` | o escape HTML deixa o apóstrofo de fora | ✅ Morto (1) |
| M29 | REP-04 | `src/store/inventory-store.js` | a referência por `module_id` não conta como uso | ✅ Morto (2) |
| M30 | REP-04 | `src/store/inventory-store.js` | os nativos entram nos candidatos | ✅ Morto (2) |
| M31 | REP-04/E3 | `src/store/inventory-store.js` | os templates com `deleted` entram nos candidatos | ✅ Morto (1) |
| M32 | CLI-02 | `cli.js` | o `transform` passa a exigir token | ✅ Morto (1) |
| M33 | CLI-02 | `cli.js` | o `extract` deixa de exigir token | ✅ Morto (1) |
| M34 | CLI-02 | `cli.js` | o `report` passa a exigir token | ✅ Morto (2) |
| M35 | EST-03 | `src/store/inventory-store.js` | a transação faz `COMMIT` no erro, em vez de `ROLLBACK` | ✅ Morto (4) |
| M36 | EST-03/DEP-05 | `src/store/inventory-store.js` | `substituirDependencias` roda fora da transação | ✅ Morto (1) |
| M37 | EST-02 | `src/store/inventory-store.js` | o evento do `mudarEstado` sai da transação | ✅ Morto (2) |
| M38 | EST-03 | `src/commands/extract.js` | **o `extract` grava o estado antes do arquivo** | ❌ **Sobreviveu** |
| M39 | VER-02 | `src/commands/transform.js` | o MD reprovado é promovido | ✅ Morto (1) |
| M40 | DEP-02/OBS-01 | `src/commands/extract.js` | **tira a deduplicação dos `templatePath` antes de `checar`** | ❌ **Sobreviveu** |
| M41 | E2 | `src/commands/extract.js` | a existência dos nativos deixa de ser checada | ✅ Morto (1) |
| M42 | MD-02 | `src/transform/to-markdown.js` | `nome` vem do `slug` | ✅ Morto (3) |
| M43 | INV-03 | `src/store/inventory-store.js` | `arquivada` fica sempre 0 | ✅ Morto (3) |
| M44 | VER-03 | `src/commands/transform.js` | o `transform` reprocessa as páginas em `md_gerado` | ✅ Morto (1) |
| M45 | DEP-03 | `src/extract/dependencies.js` | sem `templatePath`, o tema vira `cortex` | ✅ Morto (2) |
| M46 | DEP-08 | `src/extract/dependencies.js` | `module_id` fora do mapa vira `indeterminado` | ✅ Morto (2) |
| M47 | PAR-03 | `src/extract/content-parser.js` | ignora o campo `order` | ✅ Morto (2) |
| M48 | borda (cerca) | `src/transform/to-markdown.js` | cerca fixa de 3 crases | ✅ Morto (1) |
| M49 | VER-04 | `src/transform/coverage.js` | remove `cssId` das chaves permitidas | ✅ Morto (4) |
| M50 | VER-04 | `src/transform/coverage.js` | remove `w` das chaves permitidas | ✅ Morto (1) |
| M51 | borda (módulos) | `src/commands/extract.js` | a falha da listagem de módulos não muda o código de saída | ✅ Morto (1) |
| M52 | OBS-01 | `src/commands/extract.js` | a contagem do resumo de checagens fica dobrada | ✅ Morto (1) |

O número entre parênteses é a quantidade de testes que falharam com o mutante.

**Resultado:** 52 mutações, 49 mortas e 3 sobreviventes. **FAIL ❌**

### Análise dos sobreviventes

- **M11, VER-04 (`rowMetaData`).** O teste de `test/transform/coverage.test.js:39-43` só põe em `rowMetaData` strings que já ficam sob outra chave permitida (`cssClass` e `styles`). Por isso, tirar `rowMetaData` da lista não muda nada. Uma string direta sob `rowMetaData` (ex.: `rowMetaData: [{ foo: 'x' }]`) nunca é exercitada. O efeito real de uma regressão: páginas reprovadas sem motivo no `transform`. Não há perda de conteúdo.
- **M38, EST-03 no `extract`.** A ordem "arquivo antes, estado depois" no `gravarPagina` (`src/commands/extract.js:124-130`) não tem teste que interrompa a escrita do arquivo. Só o `transform` tem um teste de interrupção (`test/commands/transform.test.js:159`). Com o mutante, uma falha na escrita deixaria uma página `extraida` com um `hash_raw` sem o arquivo correspondente. Hoje o código está certo: a lacuna é só no teste.
- **M40, DEP-02 e OBS-01.** É um mutante equivalente para a DEP-02: o cache do `createAssetsChecker` (SRC-07) continua garantindo uma única chamada à API, e o upsert grava uma linha só. O que muda é o resumo `templates checados: N`, que passa a contar uma vez por página. Nenhum teste com várias páginas sobre o mesmo template afirma essa linha: `test/commands/extract.test.js:150-183` não a confere.

---

## Spec-precision gaps

1. **SPG-1, caminho inválido e o valor de `existe`.** O caso de borda diz que um `templatePath` ou módulo com `.` ou `..` deve ser "tratado como inválido", mas a spec não define o valor gravado. A tabela `templates` não aceita `nao_encontrado`, e a implementação grava `indeterminado`, com a mensagem `Caminho inválido`. Para um módulo absoluto, o motivo gravado é `caminho inválido`, que não está entre os dois motivos da DEP-08.
2. **SPG-2, VER-01 e a fonte dos campos derivados.** A spec manda o front matter ter "os mesmos valores do JSON bruto", mas `tema`, `tema_legado`, `template_existe`, `modulos` e `modulos_ausentes` vêm do SQLite, não do JSON. A implementação compara com o próprio `montarFrontMatter`, a mesma função que gera o MD (`src/commands/transform.js:85`). A VER-01 só detecta erros de serialização e leitura. Um valor errado vindo do `montarFrontMatter` só é pego pelos testes da MD-02 (M42 morto), não pela verificação em tempo de execução.
3. **SPG-3, `modulos_ausentes`.** A spec não diz quais valores de `existe` contam como ausentes. A implementação usa `nao` e `nao_encontrado` e deixa `indeterminado` de fora (`src/transform/to-markdown.js:150`).
4. **SPG-4, os totais do painel (REP-03).** A spec não define se "templates inexistentes" e "módulos não encontrados" contam caminhos distintos ou referências, nem se "não encontrado" inclui `existe = nao`. A implementação conta caminhos distintos, com `nao` e `nao_encontrado` (`src/store/inventory-store.js:203-206`).
5. **SPG-5, a parte legível da MD-03 e o resumo da OBS-01.** A spec não lista as chaves técnicas que ficam fora da parte legível. A implementação omite `css`, `css_class`, `path`, `module_id`, `id`, `type`, `styles`, `child_css`, `order` e `id_secao` (`src/transform/to-markdown.js:153-155`). A spec também não fixa as categorias do resumo final de `transform` e `report` ("contagens por resultado").

---

## Qualidade do código

| Princípio | Status |
| --- | --- |
| Código mínimo, sem escopo extra | ✅ R6 (mesmo nome-base) e R10 (CSP) vêm do design, não são invenção |
| Mudanças cirúrgicas | ✅ Os scripts da Fase 0 só mudaram para usar o `comum.js` compartilhado |
| Segue os padrões do projeto | ✅ SQL só com parâmetros, nomes de coluna e tabela em listas fixas e escrita atômica |
| Os testes mapeiam para a spec e não são rasos | ✅ Os títulos citam o ID do critério, e as asserções conferem os valores |
| SPEC_DEVIATION | ⚠️ Um, no design (não na spec): `src/core/bootstrap.js:301-303` lê o `migracao` sob demanda. Está justificado e coberto (`test/core/bootstrap.test.js:95`) |

**Observação (não é lacuna):** quando uma página volta de `md_gerado` para `extraida` e o MD novo é reprovado, o MD antigo fica no disco, e o `arquivo_md` continua apontando para ele. A VER-02 é atendida ("não promovido"), mas o CSV mostra o caminho de um MD desatualizado ao lado do estado `extraida`.

---

## Lacunas ranqueadas (tarefas de correção)

1. **EST-03 no `extract` (M38).** Falta um teste que faça a escrita do JSON bruto falhar e confira que a página não ganha linha nem estado novo. Referência: `src/commands/extract.js:124-130`, sem evidência de teste.
2. **VER-04 com `rowMetaData` (M11).** Falta um caso com uma string direta sob `rowMetaData`, sem outra chave permitida no caminho, afirmando `{ ok: true }`. Referência: `test/transform/coverage.test.js:39-43`.
3. **Resumo das checagens com o mesmo template em várias páginas (M40, OBS-01).** Falta afirmar `templates checados: 1 (…)` e `módulos checados: 1 (…)` no teste de várias páginas. Referência: `test/commands/extract.test.js:165-168`.
4. **SPG-2 (VER-01).** É preciso decidir na spec qual é a fonte autoritativa dos campos derivados do front matter. Se for o JSON bruto e o SQLite, a verificação deve montar o esperado por um caminho independente do renderizador.
5. **SPG-1, SPG-3, SPG-4 e SPG-5.** Basta fixar na spec os valores que a implementação já escolheu: `indeterminado` para o caminho inválido; `nao` e `nao_encontrado` para os ausentes; caminhos distintos nos totais; a lista de chaves técnicas e o formato dos resumos.

---

## Rastreabilidade

| IDs | Status anterior | Status novo |
| --- | --- | --- |
| INV-01 a INV-08, DEP-01 a DEP-10, PAR-01 a PAR-04, MD-01 a MD-04, VER-01 a VER-03, REP-01 a REP-06, CLI-01, CLI-02, EST-01, EST-02 e EST-04 | Pending | ✅ Verificado |
| VER-04, EST-03 e OBS-01 | Pending | ⚠️ Verificado, com uma lacuna de teste cada (M11, M38 e M40) |

## Resumo

- **Spec-anchored:** 40 de 43 critérios com o outcome conferido sem ressalva, 3 com lacuna de discriminação e 5 spec-precision gaps.
- **Gate:** 318 passaram e 0 falharam (eram 133 antes da feature).
- **Sensor:** 52 mutações, 49 mortas e 3 sobreviventes.
- **O que funciona:** o inventário com retomada, o DEP-09 com a E2, a VER-01, a VER-04 (exceto `rowMetaData`), os escapes do CSV e do painel, os candidatos com `module_id`, o `requireToken` só no `extract` e o rollback das transações. Todos esses pontos foram confirmados por mutantes mortos.
- **Próximo passo:** criar as tarefas de correção 1 a 3 (só testes) e decidir na spec os itens 4 e 5. Depois, rodar o verificador de novo (rodada 1 de no máximo 3).
