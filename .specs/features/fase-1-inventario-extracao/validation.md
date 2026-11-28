# Fase 1 — Inventário, extração e Markdown: validação (rodada 2)

**Data:** 2026-11-28
**Spec:** `.specs/features/fase-1-inventario-extracao/spec.md`, com 44 critérios e as emendas E1 a E6
**Faixa de commits:** `31f9c71..def7303`, a feature inteira. O foco foi `4664eaa..def7303`, que traz as correções da rodada 1 e a Fase E (T21 a T24).
**Verificador:** sub-agente independente (quem escreveu não verifica). A fonte da verdade foi a spec. O `design.md` (com o adendo) e o `tasks.md` serviram só de contexto.

## Veredito: FAIL ❌

O gate passa: 354 de 354. As três lacunas da rodada 1 (M11, M38 e M40) estão fechadas, e os três mutantes agora morrem. O sensor rodou 34 mutações, e 33 morreram.

O veredito é FAIL por quatro motivos:

1. **DEP-11 contrariada num formato.** Um item com outro esquema, como `ftp://…` ou `data:…`, é tratado como caminho do Design Manager e vai para a Source Code API. A spec manda esse item para "qualquer outro formato", ou seja, `indeterminado` com o motivo `folha de estilo sem caminho`. Nenhum teste cobre esse caso.
2. **Um mutante sobreviveu (R01-c).** O `report` pode deixar de repassar o `temasNativos` para o `listarPaginas`, e nenhum teste percebe.
3. **Spec-precision gap SPG-6.** A REP-01 não diz se as folhas nativas ficam fora da coluna "folhas de estilo com problema".
4. **Spec-precision gap SPG-7.** O texto da E5 se contradiz no valor de `existe` de um módulo com caminho inválido.

Os itens 1 e 2 pedem correção de código e teste. Os itens 3 e 4 pedem uma decisão na spec.

---

## Tarefas

| Tarefa | Status | Observação |
| --- | --- | --- |
| T1 a T20 | ✅ Concluídas | Iguais à rodada 1 |
| F1 a F3 (`d26b9da`, `f994a83`, `bb6891a`) | ✅ | Os testes das lacunas M38, M11 e M40. Os três mutantes morrem (ver o sensor) |
| `357ed6b` (`published`) | ✅ | Coberto por `test/store/paginas.test.js:41` (`publicada: 1`) |
| `06bc8df` (emendas E4 a E6) | ✅ | Só texto da spec, do design e das tarefas |
| T21 a T24 (`2101961`, `480c7b9`, `8bd5055`, `92880ce`, `8549809`) | ✅ Marcadas em `def7303` | O `tasks.md` não tem nenhuma caixa aberta |

---

## Gate

- **Comando:** `npm test`, que roda `node --disable-warning=ExperimentalWarning --test`.
- **Resultado:** 354 testes: 354 passaram, 0 falharam, 0 pulados e 0 `todo`.
- **Contagem de testes:**

  | Momento | Testes |
  | --- | --- |
  | Antes da feature (`31f9c71`) | 133 |
  | Rodada 1 (`2aac93e`) | 318 |
  | Agora (`def7303`) | 354 |

  A rodada 2 tem +36 testes em relação à rodada 1, e a feature inteira tem +221.
- O piso de 354 foi atingido. Nenhum teste foi removido. Os testes que mudaram só trocaram o índice das colunas do CSV (22 → 23) e acrescentaram `paginasEstilo` e `folhas_estilo`. Nenhuma asserção ficou mais fraca.

---

## Checagem ancorada na spec

**Legenda dos status:**

- ✅: a asserção confere o valor que a spec define.
- ❌: a spec é contrariada.
- ⚠️ M: há um mutante sobrevivente.
- ⚠️ SPG: há um spec-precision gap.

### P1: Inventário (INV)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| INV-01 | Uma linha por página, em `extraida`, seguindo toda a paginação | `test/commands/extract.test.js:105`: `COUNT(*) … estado_migracao = 'extraida'` igual a `250`. `test/extract/listar-paginas.test.js:42-48`: os 250 IDs | ✅ |
| INV-02 | O JSON completo em `data/raw/paginas/<tipo>-<id>.json`, com o SHA-256 gravado | `test/commands/extract.test.js:110`: conteúdo `=== JSON.stringify(pagina(7), null, 2) + '\n'`. `:111`: `hash_raw` e `arquivo_raw` | ✅ |
| INV-03 | `arquivada = 1` | `test/store/paginas.test.js:49` (o teste INV-03): `1` com `archivedInDashboard: true`, `0` sem o campo | ✅ |
| INV-04 | Mesmo SHA: o estado e os arquivos ficam como estão | `test/commands/extract.test.js:123` (`250 inalteradas`), `:126-127` (o `mtimeMs` e o hash) e `:129` (os eventos iguais) | ✅ |
| INV-05 | Sobrescreve o JSON, volta para `extraida` e grava `conteudo_alterado` | `test/commands/extract.test.js:140` e `:147`. `test/store/paginas.test.js:76` (o teste INV-05, com `de: 'md_gerado', para: 'extraida'`) | ✅ |
| INV-06 | `ausente_na_listagem = 1`, sem apagar nada | `test/commands/extract.test.js:141-146`. `test/store/paginas.test.js:140` | ✅ |
| INV-07 | Mantém o gravado, não marca ausentes, imprime o tipo, a página e o erro, e sai com 1 | `test/commands/extract.test.js:231` (`codigo` 1), `:234-235` (`/página 2/` e `/FALHOU \(503\)/`), `:236` (150 linhas) e `:237` (0 ausentes) | ✅ |
| INV-08 | Uma linha por tipo, com listadas, novas, alteradas, inalteradas e ausentes | `test/commands/extract.test.js:103`, `:123` e `:139`: as linhas literais | ✅ |

### P1: Dependências (DEP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| DEP-01 | `templatePath`, o tema (A3) e `tema_legado = 1` fora de `temaNovo` | `test/commands/extract.test.js:205-211`: `{ template_path: 'antigo/templates/x.html', tema: 'antigo', tema_legado: 1 }` | ✅ |
| DEP-02 | Uma consulta por `templatePath`: `sim` (200), `nao` (404) ou `indeterminado` com a mensagem | `test/commands/extract.test.js:168` (uma chamada para várias páginas), `:172` (`existe: 'sim', status: 200`) e `:279` (`indeterminado`, 503, a mensagem). `test/store/dependencias.test.js:72` (`nao`) | ✅ |
| DEP-03 | Sem `templatePath`: tema `ausente`, a página conta como dependente e não há chamada | `test/commands/extract.test.js:205-211` (`tema: 'ausente', depende_de_legado: 1`) e `:218` | ✅ |
| DEP-04 | O mapa `moduleId → path` pela v4 paginada, gravado em `modulos` | `test/commands/extract.test.js:175`. `test/extract/indices.test.js:34` | ✅ |
| DEP-05 | Uma linha por referência: absoluta, relativa (contra a pasta) ou por `module_id` | `test/extract/dependencies.test.js:36`, `:43`, `:46` e `:50`. `test/store/dependencias.test.js:90` | ✅ |
| DEP-06 | Resolve pelo `path` e grava o `module_id` | `test/extract/dependencies.test.js:63`: `moduleId: '777', caminhoResolvido: 't/modules/Y'` | ✅ |
| DEP-07 | Uma consulta por caminho de módulo (`<caminho>.module`) | `test/commands/extract.test.js:168` e `:175` | ✅ |
| DEP-08 | `nao_encontrado` com o motivo exato, sem chamar a API | `test/extract/dependencies.test.js:56` (`'module_id fora da listagem'`) e `:70` (`'caminho relativo inválido'`). `test/commands/extract.test.js:212` e `:218` | ✅ |
| DEP-09 + E2 + E6 | `0` só com template, módulos e folhas em `temaNovo` com `existe = sim`. Nativos não contam, nem pelo tema nem pela existência | Módulos: `test/store/dependencias.test.js:106`, `:123` e `:130-131`. Folhas: `:193` (legado, `nao` e `indeterminado` dão `1`), `:198` e `:202` (a folha em ordem não muda o resultado) e `:208-209` (nativa com `sim`, `nao` e `indeterminado` não conta). `test/extract/dependencies.test.js:172-173`: a função pura e o SQL concordam em 8 casos com folhas. Fluxo completo: `test/commands/extract.test.js:388` (`[{ id: '1', depende_de_legado: 1 }, { id: '2', depende_de_legado: 0 }]`) | ✅ |
| DEP-10 | Sem `path` nem `module_id`: nenhuma linha | `test/extract/dependencies.test.js:85-86`: `null` | ✅ |
| DEP-11 (E6) | Uma linha por item, na ordem e com a referência original. String ou `path`/`url`/`href` (nessa ordem). Caminho do Design Manager **sem esquema**: canônico, com tema e uma checagem por execução. `.`/`..`: `indeterminado`, `caminho inválido`. `http://`, `https://` e `//`: `indeterminado`, `URL absoluta: origem não verificável`. **Qualquer outro formato:** `indeterminado`, `folha de estilo sem caminho` | Teste unitário: `test/extract/dependencies.test.js:184` (string canônica com tema), `:196` (preferência `path` > `url` > `href`, e `path` vazio cai para `url`), `:207` (5 URLs absolutas, inclusive `HTTPS://`), `:212` (8 formatos sem caminho) e `:217` (4 caminhos com `.`/`..`). Fluxo completo: `test/commands/extract.test.js:371` (uma chamada para a folha usada em duas páginas), `:372` (o resumo) e `:373-378` (as 4 linhas exatas de `pagina_estilos`), e `:405-409` (`nao`, e `indeterminado` com a mensagem `'HubSpot respondeu 503 em instavel'`). Store: `test/store/dependencias.test.js:160` e `:174` | ❌ Um item com outro esquema (`ftp://cdn.test/a.css`, `data:text/css,…`) vai para a API e é gravado como `nao`, com o tema `ftp:` ou `data:text`. A sonda está na lacuna 1. Nenhum teste cobre o caso |

### P1: Conteúdo e Markdown (PAR, MD e VER)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| PAR-01 | Lista única de blocos, com `campos` sem alteração | `test/extract/content-parser.test.js:45`, `:84` e `:122` (deep-equal, sem mexer na entrada) | ✅ |
| PAR-02 | Profundidade primeiro, sem limite | `test/extract/content-parser.test.js:17` (mais de 8 níveis). `test/transform/to-markdown.test.js:175` | ✅ |
| PAR-03 | `order` primeiro e, sem ele, ordem alfabética | `test/extract/content-parser.test.js:63` | ✅ |
| PAR-04 | Estrutura ausente, `null` ou vazia: sem erro e sem blocos | `test/extract/content-parser.test.js:103` | ✅ |
| MD-01 | `data/markdown/<idioma>/<tipo>-<id>.md`, com escrita atômica | `test/commands/transform.test.js:75`. `test/transform/to-markdown.test.js:199` e `:214`. Nenhum temporário sobra: `test/commands/transform.test.js:140` e `:221` | ✅ |
| MD-02 + E6 | O front matter com a lista fixa. `folhas_estilo` traz `referencia`, `caminho`, `tema`, `existe` e `motivo`, na ordem de `attachedStylesheets`. Os valores são escapados | `test/transform/to-markdown.test.js:66` (todas as chaves, na ordem, inclusive `['folhas_estilo', ESTILOS]`), `:89` (os vazios, com `folhas_estilo: []`) e `:102` (o escape). `test/commands/transform.test.js:257` (`folhas_estilo` logo depois de `template_existe`) e `:258` (o valor lido de volta, com a `referencia` como objeto) | ✅ |
| MD-03 + E5 | `## <ordem>. <name/type>`, a parte legível e o bloco `json bloco`. As chaves técnicas da E5 ficam fora da parte legível | `test/transform/to-markdown.test.js:125-152` (as linhas literais e `lerBlocos(md)` igual aos blocos) | ✅ |
| MD-04 | O mesmo JSON gera os mesmos bytes | `test/transform/to-markdown.test.js:122`: `Buffer.compare(...)` igual a `0` | ✅ |
| VER-01 + E4 | Os blocos são deep-equal. O front matter esperado vem por um caminho independente: os campos da página do JSON bruto, e os derivados do SQLite. Um erro no mapeamento do gerador reprova a página no `transform` | Ver a seção E4 abaixo | ✅ |
| VER-02 | Passa: `md_gerado`, com o caminho. Falha: fica `extraida`, com o `erro` no primeiro divergente, e o MD não é promovido | `test/commands/transform.test.js:77`, `:139`, `:155`, `:220-221` e `:233-235` | ✅ |
| VER-03 | Processa só `extraida` | `test/commands/transform.test.js:91-92` | ✅ |
| VER-04 (E1) | Toda string fica dentro de `campos` ou sob uma das 10 chaves permitidas. Senão, reprova com o caminho | `test/transform/coverage.test.js:47` (uma string direta sob `rowMetaData` dá `{ ok: true }`; fecha a M11), `:42`, `:54`, `:64` e `:73`. `test/commands/transform.test.js:138-139` | ✅ |

**E4 em detalhe.** A VER-01 agora monta o front matter esperado pelo `src/transform/front-matter-esperado.js`, chamado em `src/commands/transform.js:91`. Esse módulo não importa nada do `to-markdown.js`.

| O que a E4 pede | Evidência |
| --- | --- |
| Os campos da página vêm do JSON bruto lido do disco | `test/transform/front-matter-esperado.test.js:71`. O SQLite tem `name: 'Nome antigo no banco'` e `language: 'en'`, mas o esperado traz `nome: 'Home'` e `idioma: 'pt-br'`, que vêm do JSON |
| Os campos derivados vêm do SQLite | `:71` (`template_existe`, `modulos` sem repetição, `modulos_ausentes` só com `nao` e `nao_encontrado`, e `folhas_estilo` com a `referencia` interpretada) e `:98-100` (o `template_existe` e o `tema_legado` acompanham o SQLite) |
| A independência no código | `:18` (nenhum import de `to-markdown`) e `:28-30` (o `transform` usa o `frontMatterEsperado`, e não o `montarFrontMatter`) |
| Um erro de mapeamento reprova a página no `transform` | `test/commands/transform.test.js:219-220`: o gerador lê o idioma do `slug`, e a página reprova com `'front matter: chave idioma diferente'`. `:233`: um `template_existe` errado reprova. `:253`: um `folhas_estilo` alterado reprova |

### P2: Planilha e painel (REP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| REP-01 + E6 | CSV em UTF-8 com BOM, com **23 colunas** na ordem: …, "módulos não encontrados", **"folhas de estilo com problema"**, "estado HubSpot", … | `test/report/export-csv.test.js:48` (o BOM), `:51` (`length` igual a `23`) e `:52` (o cabeçalho deep-equal às 23 colunas, na ordem). `:57` (os valores na ordem) e `:107` (a coluna logo depois de "módulos não encontrados"). `test/commands/report.test.js:129` (`23`) e `:131` (o índice `14`). `test/store/relatorio.test.js:234` (a contagem por página) | ⚠️ M (R01-c) e ⚠️ SPG-6 |
| REP-02 | O prefixo `'` em `= + - @`, tab e CR. Tudo entre aspas, com `""` | `test/report/export-csv.test.js:71`, `:82-86` e `:93-94` | ✅ |
| REP-03 + E6 | Painel autocontido, com os totais, o uso por tema (inclusive as páginas por folha de estilo), a tabela filtrável e os candidatos | `test/report/dashboard-html.test.js:130` (os totais e o uso com 4 colunas) e `:194` (o cabeçalho da coluna nova e o escape). `test/store/relatorio.test.js:223` (`paginasEstilo` conta páginas, não ocorrências: `cortex` dá `3` com uma folha repetida na página 2). `test/commands/report.test.js:135-136` | ✅ |
| REP-04 (E3) | Módulos e templates sem uso, agrupados por tema, sem os nativos, com o aviso fixo | `test/store/relatorio.test.js:64-71` e `:77-78`. `test/commands/report.test.js:68-70` | ✅ |
| REP-05 | O escape de `& < > " '` | `test/report/dashboard-html.test.js:71`, `:75`, `:81` e `:92`. A nova coluna também é escapada (`&lt;b&gt;7&lt;/b&gt;`) | ✅ |
| REP-06 | Sem páginas: a mensagem, código 1 e nenhum arquivo | `test/commands/report.test.js:76-79`, `:84-86` e `:92-94` | ✅ |

### P1: Comandos e estado (CLI, EST e OBS)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| CLI-01 | `node cli.js <cmd>`. O que for inválido mostra o uso e sai com 1, sem chamar a API | `test/commands/cli.test.js:32`, `:38` e `:72`. `test/commands/extract.test.js:333-335` (`client.chamadas` igual a `[]`) | ✅ |
| CLI-02 | `extract` sem token: a CFG-02. `transform` e `report` rodam sem token | `test/commands/cli.test.js:48`, `:56` e `:65` | ✅ |
| EST-01 | Só as três transições. As outras lançam erro, sem gravar | `test/store/estados.test.js:5` e as linhas seguintes. `test/store/paginas.test.js:113` | ✅ |
| EST-02 | O evento na mesma transação | `test/store/paginas.test.js:34`, `:103` e `:113` | ✅ |
| EST-03 | O arquivo vem antes e o estado depois, em transação | `test/commands/extract.test.js:301`: com a escrita bloqueada (`EACCES`), `arquivosRaw()`, `paginas` e `eventos` ficam iguais a `[]`. Fecha a M38. `test/commands/transform.test.js:164` e `:169`. `test/store/dependencias.test.js:174` (o rollback de `substituirEstilos`) | ✅ |
| EST-04 + E6 | `data/migracao.db`. O schema é criado ou migrado, com a versão gravada | `test/store/schema.test.js:27-29` (`2` e as 7 tabelas), `:44-45` e `:120-126` (um banco v1 com dados migra para v2 e mantém todas as linhas). `test/commands/extract.test.js:323` | ✅ |
| OBS-01 + E5 | O resumo de cada comando, nas categorias da E5, e o log com o token mascarado | Templates e módulos: `test/commands/extract.test.js:170-171` (`templates checados: 1 (…)` e `módulos checados: 1 (…)` com várias páginas; fecha a M40). Folhas de estilo: `:372` e `:405`. Legado: `:392`. `transform`: `test/commands/transform.test.js:74` e `:193-196` (as 10 primeiras falhas). `report`: `test/commands/report.test.js:54`. O token: `test/commands/extract.test.js:354-355` | ✅ (observação O1) |

### Escolhas fixadas pela E5

| Escolha | Evidência | Status |
| --- | --- | --- |
| Folha de estilo com `.`/`..`: `indeterminado`, `caminho inválido`, sem API | `test/extract/dependencies.test.js:217`. `test/commands/extract.test.js:371` e `:377` (`'../fora.css'`, sem chamada) | ✅ |
| `templatePath` com `.`/`..`: `indeterminado`, `caminho inválido`, sem API | `test/extract/assets-check.test.js:80-89`: `existe` igual a `null` (vira `indeterminado`), sem chamadas, com `mensagem` em `/^Caminho inválido/` | ⚠️ SPG-7 (o texto gravado é `Caminho inválido: "…" (segmentos …)`) |
| Módulo com `.`/`..`: o texto da E5 diz `existe = indeterminado` | `test/extract/dependencies.test.js:79`: `ref.existe` igual a `'nao_encontrado'`, com o motivo `'caminho inválido'` em `:81` | ⚠️ SPG-7 (contradição dentro da E5) |
| `modulos_ausentes` = `nao` ou `nao_encontrado` | `test/transform/front-matter-esperado.test.js:71` (o `indeterminado` fica fora) | ✅ |
| Totais do painel: caminhos distintos, com `nao` e `nao_encontrado` | `test/store/relatorio.test.js:113` e `:127` | ✅ |
| Chaves técnicas fora da parte legível | `test/transform/to-markdown.test.js:125-152` | ✅ |
| Os resumos de `extract`, `transform` e `report` | Ver a OBS-01 | ✅ (O1) |

### Casos de borda

| Caso | Evidência | Status |
| --- | --- | --- |
| A mesma página duas vezes na listagem | `test/commands/extract.test.js:286-287` | ✅ |
| `.` ou `..` depois de resolvido | `test/extract/dependencies.test.js:70` e `:79-81`. `test/extract/assets-check.test.js:80`. `test/extract/dependencies.test.js:217` | ✅ (ver SPG-7) |
| `---`, crases e controle no MD | `test/transform/to-markdown.test.js:102`, `:160` e `:167` | ✅ |
| `<script>` e `=cmd` no painel e no CSV | `test/commands/report.test.js:64` e `:71` | ✅ |
| `language` com `/` ou `..` | `test/transform/to-markdown.test.js:199` | ✅ |
| Falha da API de módulos | `test/commands/extract.test.js:255-261` | ✅ |
| Página sem blocos | `test/transform/to-markdown.test.js:195`. `test/transform/md-verify.test.js:25` | ✅ |

**Resultado:** 42 de 44 critérios têm o outcome conferido sem ressalva. A DEP-11 contraria a spec num formato. A REP-01 tem um mutante sobrevivente e um SPG. Há ainda 2 SPGs novos (SPG-6 e SPG-7) e uma observação (O1).

---

## Gaps declarados pelo autor da Fase E

Cada gap foi conferido contra a spec. Ele só vira lacuna se a spec contradisser o comportamento.

| Gap declarado | O que a spec diz | Avaliação |
| --- | --- | --- |
| A folha nativa não conta para o legado | DEP-09 (E6): "tema diferente de `temaNovo` (fora de `temasNativos`)" | ✅ Consistente na DEP-09. Mas a mesma escolha aplicada à coluna da REP-01 não tem apoio no texto: ver o SPG-6 |
| `caminho` e `tema` ficam `null` nas folhas que não chamam a API | A DEP-11 só manda gravar o tema para o caminho do Design Manager | ✅ Não há contradição |
| O motivo de um `indeterminado` vem da mensagem da Source Code | DEP-11: "como na DEP-02", que diz "com a mensagem" | ✅ Consistente (`test/commands/extract.test.js:408`) |
| O texto da linha do resumo (`folhas de estilo checadas: N (… indeterminadas)`) | A E5 lista as categorias, não o texto literal | ✅ As categorias batem. A linha só conta as folhas checadas na API, o mesmo critério das linhas de templates e módulos |
| Código de saída 1 só para `indeterminado` vindo da API | A spec não define o código de saída para as folhas | ✅ Não há contradição, e o critério é o mesmo de templates e módulos |
| A `referencia` vai para o MD como o item interpretado | DEP-11: "a referência original". MD-02: `referencia` | ✅ O item original é exatamente o que vai para o MD |
| `attachedStylesheets` que não é array é ignorado | DEP-11: "WHEN uma página tem itens em `attachedStylesheets`" | ✅ Um valor que não é array não tem itens |

---

## Sensor de discriminação

**Como rodou:**

- **Profundidade:** expandida (caminho crítico).
- **Worktree isolada:** `git worktree add --detach …/scratchpad/verif2-wt def7303`.
- **Ciclo:** a cada mutação, `npm test` e depois `git checkout -- .`. A worktree foi removida no fim (`git worktree remove --force`).
- **Árvore real:** não foi tocada.

O número entre parênteses é a quantidade de testes que falharam com o mutante.

### Sobreviventes da rodada 1

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| R1-M11 | VER-04 | `src/transform/coverage.js:8` | Tira `rowMetaData` das chaves permitidas | ✅ Morto (1) |
| R1-M38 | EST-03 | `src/commands/extract.js:85` | Grava o estado antes do arquivo | ✅ Morto (1) |
| R1-M40 | OBS-01 | `src/commands/extract.js:174` | Tira a deduplicação dos `templatePath` | ✅ Morto (1) |

### E4 (VER-01 independente)

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| E4-a | E4 | `src/commands/transform.js:91` | O `template_existe` esperado vem do mesmo `dependencias` do gerador | ✅ Morto (1)\* |
| E4-b | E4 | `src/commands/transform.js:91` | O `idioma` esperado vem do SQLite, não do JSON bruto | ✅ Morto (1)\* |
| E4-c | E4 | `src/transform/front-matter-esperado.js` | Os `modulos` esperados ficam sem a deduplicação | ✅ Morto (1) |
| E4-d | E4 e E6 | `src/transform/front-matter-esperado.js` | O `folhas_estilo` esperado só traz a primeira folha | ✅ Morto (1) |
| E4-e | E4 | `src/transform/front-matter-esperado.js` | O `idioma` vem de `linha.idioma` (SQLite) | ✅ Morto (1) |
| E4-f | E4 | `src/transform/front-matter-esperado.js` | O `template_existe` esperado vira `'sim'` fixo | ✅ Morto (8) |
| E4-g | VER-01 e E6 | `src/transform/md-verify.js` | A verificação deixa de comparar `folhas_estilo` | ✅ Morto (1) |

\* As mutações E4-a e E4-b só morrem pela guarda de texto (`test/transform/front-matter-esperado.test.js:29`). No `transform`, o `dependencias` também sai do SQLite, então a E4-a é equivalente em comportamento. A versão em comportamento da E4-b é a E4-e, que morre num teste de valor.

### DEP-11

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| D11-a | DEP-11 | `src/extract/dependencies.js` | O regex deixa `//` de fora (só `http(s)://`) | ✅ Morto (1) |
| D11-b | DEP-11 | `src/extract/dependencies.js` | O regex passa a diferenciar caixa | ✅ Morto (1) |
| D11-c | DEP-11 | `src/extract/dependencies.js` | A preferência vira `href` > `url` > `path` | ✅ Morto (1) |
| D11-d | DEP-11 e E5 | `src/extract/dependencies.js` | Aceita caminho com `.` ou `..` | ✅ Morto (2) |
| D11-e | DEP-11 | `src/commands/extract.js` | O `indeterminado` da API fica sem a mensagem | ✅ Morto (1) |
| D11-f | OBS-01 | `src/commands/extract.js` | O `indeterminado` das folhas não muda o código de saída | ✅ Morto (1) |
| D11-g | DEP-11 | `src/extract/dependencies.js` | A `ordem` passa a começar em 0 | ✅ Morto (7) |
| D11-h | DEP-11 | `src/commands/extract.js` | Tira a deduplicação das folhas antes da checagem | ✅ Morto (1) |

### DEP-09 com a E6

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| D09-a | DEP-09 e E6 | `src/store/inventory-store.js` | O `recalcularLegado` ignora as folhas | ✅ Morto (9) |
| D09-b | DEP-09 e E6 | `src/store/inventory-store.js` | Tira a isenção das folhas nativas | ✅ Morto (4) |
| D09-c | DEP-09 e E6 | `src/store/inventory-store.js` | O `existe` da folha deixa de contar | ✅ Morto (3) |
| D09-d | DEP-09 e E6 | `src/extract/dependencies.js` | O `dependeDeLegado` puro ignora as folhas | ✅ Morto (1) |

### REP-01 e REP-03

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| R01-a | REP-01 | `src/report/export-csv.js` | Troca a ordem de "módulos não encontrados" e "folhas de estilo com problema" | ✅ Morto (4) |
| R01-b | REP-01 | `src/report/export-csv.js` | Tira a 23ª coluna | ✅ Morto (6) |
| R01-c | REP-01 | `src/commands/report.js:21` | **O `report` deixa de repassar o `temasNativos` ao `listarPaginas`** | ❌ **Sobreviveu** |
| R01-d | REP-01 | `src/store/inventory-store.js` | A coluna só conta `existe ≠ sim` e ignora o tema legado | ✅ Morto (2) |
| R03-a | REP-03 | `src/store/inventory-store.js` | `paginasEstilo` conta ocorrências, não páginas | ✅ Morto (1) |

### Schema v2 e migração v1 → v2

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| S-a | EST-04 | `src/store/schema.js` | A migração sempre começa da versão 0 | ✅ Morto (5) |
| S-b | EST-04 e DEP-11 | `src/store/schema.js` | Tira o `CHECK` de `pagina_estilos.existe` | ✅ Morto (2) |
| S-c | EST-04 | `src/store/schema.js` | O `user_version` para em 1 | ✅ Morto (6) |

### Regressão em áreas antigas

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| OLD-a | REP-02 | `src/report/export-csv.js` | O `@` fica sem o prefixo `'` | ✅ Morto (1) |
| OLD-b | INV-06 e INV-07 | `src/commands/extract.js` | Marca ausentes com a listagem incompleta | ✅ Morto (1) |
| OLD-c | EST-01 | `src/store/estados.js` | Permite `md_gerado → md_gerado` | ✅ Morto (2) |
| OLD-d | EST-01 | `src/store/estados.js` | Permite `extraida → extraida` | ✅ Morto (1) |

**Resultado:** 34 mutações, 33 mortas e 1 sobrevivente. **FAIL ❌**

**Análise do sobrevivente R01-c.** O `listarPaginas(temaNovo, temasNativos = [])` tem um valor padrão. Sem o segundo argumento, uma folha `@hubspot` passa a contar como "com problema" no CSV. O teste do store (`test/store/relatorio.test.js:232`) passa o `NATIVOS` direto. O teste do comando (`test/commands/report.test.js:115`) não tem nenhuma folha nativa. Por isso, nenhum teste confere a ligação entre o comando e a configuração.

**Sonda (não é mutação).** Um teste temporário na worktree, já desfeito, rodou o `extract` com `attachedStylesheets: ['ftp://cdn.test/a.css', 'data:text/css,body{}']`. O resultado foi este:

- **Chamadas à API:** `["cortex/templates/a.html", "data:text/css,body{}", "ftp://cdn.test/a.css"]`.
- **Linhas gravadas:** `existe: 'nao'`, com `tema: 'ftp:'` e `tema: 'data:text'`.
- **Saída:** código 0 e `folhas de estilo checadas: 2 (0 existem, 2 não existem, 0 indeterminadas)`.

---

## Spec-precision gaps

- **SPG-6 (REP-01 e as folhas nativas).** A coluna "folhas de estilo com problema" conta, pela spec, "quantas folhas da página têm tema legado ou `existe` diferente de `sim`". A spec não diz que as folhas de `temasNativos` ficam fora. Pela DEP-01, "tema legado" é qualquer tema diferente de `temaNovo`, o que inclui `@hubspot`. A implementação exclui as nativas (`src/store/inventory-store.js:284-293`, `test/store/relatorio.test.js:232`), seguindo a DEP-09 (E6). A escolha é razoável, mas falta fixá-la na REP-01.
- **SPG-7 (E5 e o caminho inválido).** O primeiro trecho da E5 diz que um "`templatePath`, módulo ou folha de estilo com segmento `.` ou `..` … SHALL ser gravado com `existe = indeterminado` e o motivo `caminho inválido`". O trecho seguinte diz que, para um módulo, o motivo "se soma aos dois da DEP-08", que são de `nao_encontrado`. A implementação, que a E5 diz fixar, grava assim:
  - **o módulo:** `nao_encontrado` (`src/extract/dependencies.js:47`, `test/extract/dependencies.test.js:79`);
  - **o template:** `indeterminado`, com a mensagem `Caminho inválido: "…" (segmentos "." e ".." não são aceitos)` (`src/extract/assets-check.js:9`), e não o texto `caminho inválido`.

  Falta alinhar o texto da E5 a um dos dois comportamentos.
- **Observação O1 (OBS-01 e E5).** A E5 diz que o `extract` imprime, por tipo, "listadas, novas, alteradas, inalteradas, ausentes e ignoradas". Hoje, a parte `, N ignoradas` só aparece quando N > 0 (`src/commands/extract.js:152`). Não é uma lacuna: com zero, não há o que mostrar. Mesmo assim, vale citar na spec se esse é o formato desejado.

Os SPG-1 a SPG-5 da rodada 1 foram resolvidos pela E4 e pela E5. O SPG-1 ficou resolvido em parte, por causa do SPG-7.

---

## Qualidade do código

| Princípio | Status |
| --- | --- |
| Código mínimo, sem escopo extra | ✅ O `alvo` do `migrar` e o `ctx.renderMarkdown` só existem para os testes, e os dois estão comentados |
| Mudanças cirúrgicas | ✅ O `recalcularLegado` passou a compartilhar o `emOrdem` com o `listarPaginas`, sem mudar a regra |
| Segue os padrões do projeto | ✅ O SQL usa só parâmetros, a troca das folhas é transacional e a migração é aditiva (v2) |
| Os testes mapeiam para a spec e não são rasos | ✅ Os títulos citam o ID, e as asserções conferem valores exatos (linhas inteiras de `pagina_estilos` e o cabeçalho completo) |
| SPEC_DEVIATION | Nenhum novo. O da rodada 1 (`src/core/bootstrap.js`) continua coberto |

---

## Lacunas ranqueadas (tarefas de correção)

1. **DEP-11: item com outro esquema (Major).**
   - **Problema:** um item como `ftp://…`, `data:…` ou qualquer `<esquema>:` que não seja `http(s)` nem `//` deve ir para "qualquer outro formato": `indeterminado`, `folha de estilo sem caminho`, sem chamar a API. Hoje ele vai para a Source Code e é gravado como `nao`, com um tema falso (`ftp:`), que depois aparece no "uso por tema" do painel.
   - **Onde:** `src/extract/dependencies.js:96-109` (`extrairEstilos`). Não há teste.
   - **Correção:** detectar um esquema no começo do texto (`^[a-z][a-z0-9+.-]*:`) e tratar o item como sem caminho. Acrescentar ao `test/extract/dependencies.test.js:212` e ao fluxo do `extract` casos com `ftp://`, `data:` e `mailto:`, e afirmar que `metadataChamadas` não traz a folha.
2. **REP-01: ligação do `temasNativos` no `report` (mutante R01-c, Minor).**
   - **Onde:** `src/commands/report.js:21`.
   - **Correção:** acrescentar ao `test/commands/report.test.js:115` uma folha `@hubspot` com `existe = nao` e afirmar a contagem da página no CSV. Se o SPG-6 mantiver a exclusão das nativas, também vale tirar o valor padrão `temasNativos = []` de `listarPaginas` (`src/store/inventory-store.js:284`), para que a omissão quebre o código.
3. **SPG-6 (decisão na spec).** Dizer na REP-01 se as folhas de `temasNativos` ficam fora da coluna "folhas de estilo com problema". A recomendação é manter a exclusão, como na DEP-09.
4. **SPG-7 (decisão na spec).** Corrigir o texto da E5:
   - para o módulo com caminho inválido, `nao_encontrado` (como hoje) ou `indeterminado`;
   - se o motivo do template é o texto exato `caminho inválido` ou basta conter essa frase.

   Se a decisão for `indeterminado` para o módulo, ou o texto exato para o template, isso vira mudança de código.

---

## Rastreabilidade

| IDs | Status anterior | Status novo |
| --- | --- | --- |
| INV-01 a INV-08, DEP-01 a DEP-10, PAR-01 a PAR-04, MD-01 a MD-04, VER-01 a VER-04, REP-02 a REP-06, CLI-01, CLI-02 e EST-01 a EST-04 | ✅ ou ⚠️ (rodada 1) | ✅ Verificado |
| OBS-01 | ⚠️ M40 | ✅ Verificado (O1 é só observação) |
| DEP-11 | novo (E6) | ❌ Precisa de correção (lacuna 1) |
| REP-01 | ✅ | ⚠️ Mutante R01-c e SPG-6 |

---

## Histórico

- **Rodada 1 (`31f9c71..2aac93e`, 43 critérios):** FAIL. O gate passou com 318 testes. O sensor rodou 52 mutações e 3 sobreviveram: M11 (VER-04 e `rowMetaData`), M38 (EST-03 no `extract`) e M40 (resumo das checagens). Havia ainda 5 spec-precision gaps (SPG-1 a SPG-5).
- **Correções:** os testes F1 a F3 (`d26b9da`, `f994a83` e `bb6891a`) mataram os três mutantes, e a `357ed6b` passou a usar `published` no lugar de `currentlyPublished`. As emendas E4 a E6 (`06bc8df`) resolveram os SPGs: a E4 trata da VER-01 independente, a E5 fixa as escolhas e a E6 acrescenta as folhas de estilo. A Fase E, com as tarefas T21 a T24, implementou as emendas.
- **Rodada 2 (`31f9c71..def7303`, 44 critérios):** FAIL. O gate passou com 354 testes. O sensor rodou 34 mutações e 1 sobreviveu (R01-c). Há uma lacuna na DEP-11 (item com outro esquema) e 2 SPGs novos (SPG-6 e SPG-7).

## Resumo

- **Spec-anchored:** 42 de 44 critérios sem ressalva. A DEP-11 contraria a spec num formato, e a REP-01 tem um mutante sobrevivente e o SPG-6. Há ainda o SPG-7 na E5.
- **Gate:** 354 passaram e 0 falharam.
- **Sensor:** 34 mutações, 33 mortas e 1 sobrevivente.
- **O que funciona:** os pontos abaixo foram confirmados por mutantes mortos.
  - as três lacunas da rodada 1;
  - a VER-01 independente (E4);
  - a DEP-09 com as folhas e os nativos;
  - as 23 colunas na ordem;
  - o `paginasEstilo` por página;
  - a migração v1 → v2;
  - o `CHECK` de `pagina_estilos`;
  - a deduplicação das folhas.
- **Próximo passo:**
  - corrigir a lacuna 1 (código e teste) e a lacuna 2 (teste);
  - decidir o SPG-6 e o SPG-7 na spec;
  - rodar o Verifier, na rodada 3, a última antes de escalar.
