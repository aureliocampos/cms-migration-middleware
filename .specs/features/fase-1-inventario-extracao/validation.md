# Fase 1 — Inventário, extração e Markdown: validação (rodada 3)

**Data:** 2026-11-28
**Spec:** `.specs/features/fase-1-inventario-extracao/spec.md`, com 44 critérios e as emendas E1 a E7
**Faixa de commits:** `31f9c71..ae7552e`, a feature inteira. O foco foi `def7303..ae7552e`, com as correções da rodada 2: `e2a2415` (DEP-11), `005ff24` (REP-01) e `ae7552e` (E7).
**Verificador:** sub-agente independente (quem escreveu não verifica). A fonte da verdade foi a spec. O `design.md` e o `tasks.md` serviram só de contexto.

## Veredito: FAIL ❌

O gate passa: 356 de 356. As quatro lacunas da rodada 2 e a O1 estão fechadas, tanto pelo texto atual da spec quanto pelos testes. O mutante R01-c agora morre, e a sonda da DEP-11 com `ftp:` e `data:` foi coberta.

Os 44 critérios têm o outcome conferido, e nenhum regrediu. O veredito é FAIL só por causa do sensor: 3 mutantes válidos sobreviveram, todos por fraqueza de teste e não por erro do código.

1. **D11-l e D11-o (DEP-11).** O regex novo `OUTRO_ESQUEMA` pode perder o `i` ou ficar restrito a letras (`/^[a-z]+:/i`), e nenhum teste percebe. O código atual está certo: a sonda mostrou que `FTP://…` e `Data:…` caem em `folha de estilo sem caminho`. Mas, com o mutante, esses itens vão para a Source Code API com um tema falso (`FTP:`, `Data:text`), o que contraria a DEP-11.
2. **OLD-h (VER-01).** A VER-01 pode deixar de comparar a chave `nome` do front matter, e nenhum teste percebe. Os testes de divergência cobrem só `idioma`, `template_existe` e `folhas_estilo`, além da chave removida ou injetada.

As duas correções são só de teste. Esta é a rodada 3, a última do ciclo de correção e nova verificação, então o caso vai para o responsável.

---

## Tarefas

| Tarefa | Status | Observação |
| --- | --- | --- |
| T1 a T24 e F1 a F3 | ✅ Concluídas | Iguais à rodada 2. O `tasks.md` não tem nenhuma caixa aberta |
| `e2a2415` (lacuna 1, DEP-11) | ✅ | `OUTRO_ESQUEMA` em `src/extract/dependencies.js:82` e `:106`, com o teste em `test/extract/dependencies.test.js:215-218` |
| `005ff24` (lacuna 2, R01-c) | ✅ | O teste em `test/commands/report.test.js:139-150`. O mutante R01-c morre |
| `ae7552e` (lacunas 3 e 4 e a O1, emenda E7) | ✅ | Só texto da spec: a REP-01, a E5 e a E7 nova |

---

## Gate

- **Comando:** `npm test`, que roda `node --disable-warning=ExperimentalWarning --test`.
- **Resultado:** 356 testes: 356 passaram, 0 falharam, 0 pulados e 0 `todo`.
- **Contagem de testes:**

  | Momento | Testes |
  | --- | --- |
  | Antes da feature (`31f9c71`) | 133 |
  | Rodada 1 (`2aac93e`) | 318 |
  | Rodada 2 (`def7303`) | 354 |
  | Agora (`ae7552e`) | 356 |

- O piso de 356 foi atingido. Os 2 testes novos são o da DEP-11 com outro esquema e o da folha nativa na REP-01. Nenhum teste foi removido, e nenhuma asserção ficou mais fraca: o diff de `def7303..ae7552e` em `test/` só acrescenta linhas.

---

## Lacunas da rodada 2: como foram fechadas

| # | Lacuna | Texto atual da spec | Evidência | Status |
| --- | --- | --- | --- | --- |
| 1 | DEP-11: item com outro esquema ia para a API | DEP-11: "qualquer outro formato: `indeterminado`, `folha de estilo sem caminho`". A E7 diz que `ftp:`, `data:` etc. caem nesse caso | `src/extract/dependencies.js:106`. `test/extract/dependencies.test.js:217`: `folhas('ftp://x.test/a.css', 'data:text/css,body{}', 'file:///etc/a.css', { href: 'javascript:alert(1)' })` deep-equal a 4 itens `indeterminada(…, 'folha de estilo sem caminho')`, com `caminho: null` e `tema: null`. A ordem `URL_ABSOLUTA` antes de `OUTRO_ESQUEMA` está fixada (o mutante D11-k morre) | ✅ Fechada. Mas o regex ficou com teste fraco (D11-l e D11-o) |
| 2 | R01-c: o `report` sem o `temasNativos` | REP-01 (E7): "as folhas de `temasNativos` ficam fora dessa contagem" | `test/commands/report.test.js:149`: com uma folha `@hubspot` e `existe = nao` na página 1, `[['1', '0'], ['2', '0']]` na coluna "folhas de estilo com problema". O R01-c morre (1 teste) | ✅ Fechada |
| 3 | SPG-6: as folhas nativas na coluna da REP-01 | O mesmo texto da E7 na REP-01 | `test/commands/report.test.js:149` e `test/store/relatorio.test.js:234` | ✅ Fechada |
| 4 | SPG-7: a E5 se contradizia no caminho inválido | E5 (texto corrigido pela E7): o `templatePath` e a folha ficam `indeterminado`, com a mensagem começando por `Caminho inválido` (template) ou com o motivo `caminho inválido` (folha). O módulo fica `nao_encontrado`, com o motivo `caminho inválido` para o caminho absoluto | Template: `test/extract/assets-check.test.js:87` (`existe` igual a `null`, que vira `indeterminado`) e `:89` (`/^Caminho inválido/`). Folha: `test/extract/dependencies.test.js:222`. Módulo: `test/extract/dependencies.test.js:79` (`'nao_encontrado'`) e `:81` (`'caminho inválido'`). O relativo inválido continua com `'caminho relativo inválido'` (`:70`). O mutante SPG7-a, que troca o módulo para `indeterminado`, morre | ✅ Fechada |
| O1 | As ignoradas no resumo do `extract` | E5 (E7): "e as ignoradas quando houver alguma" | Com zero: `test/commands/extract.test.js:103` procura a linha literal sem `ignoradas`. Com 4: `:298` procura `…, 0 ausentes, 4 ignoradas`. O mutante O1-a, que sempre imprime as ignoradas, morre (3 testes) | ✅ Fechada |

---

## Checagem ancorada na spec

**Legenda dos status:**

- ✅: a asserção confere o valor que a spec define.
- ⚠️ M: o critério está conferido, mas um mutante válido sobreviveu.

As citações de linha das rodadas anteriores foram conferidas de novo em `ae7552e`. Só o `test/extract/dependencies.test.js` mudou de numeração depois da linha 214 (+5 linhas).

### P1: Inventário (INV)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| INV-01 | Uma linha por página, em `extraida`, seguindo toda a paginação | `test/commands/extract.test.js:105`: `COUNT(*) … estado_migracao = 'extraida'` igual a `250` | ✅ |
| INV-02 | O JSON completo em `data/raw/paginas/<tipo>-<id>.json`, com o SHA-256 gravado | `test/commands/extract.test.js:110`: conteúdo `=== JSON.stringify(pagina(7), null, 2) + '\n'`. `:111`: `hash_raw` e `arquivo_raw` | ✅ |
| INV-03 | `arquivada = 1` | `test/store/paginas.test.js:49` (o teste INV-03): `1` com `archivedInDashboard: true`, `0` sem o campo | ✅ |
| INV-04 | Mesmo SHA: o estado e os arquivos ficam como estão | `test/commands/extract.test.js:123` (`250 inalteradas`) e `:126` (o `mtimeMs` igual). Os mutantes OLD-e e OLD-g morrem | ✅ |
| INV-05 | Sobrescreve o JSON, volta para `extraida` e grava `conteudo_alterado` | `test/commands/extract.test.js:140` e `:147`. `test/store/paginas.test.js:76` | ✅ |
| INV-06 | `ausente_na_listagem = 1`, sem apagar nada | `test/commands/extract.test.js:141`. `test/store/paginas.test.js:140`. O mutante OLD-f morre | ✅ |
| INV-07 | Mantém o gravado, não marca ausentes, imprime o tipo, a página e o erro, e sai com 1 | `test/commands/extract.test.js:231` (`codigo` 1), `:234` (`/página 2/`) e `:237` (0 ausentes) | ✅ |
| INV-08 | Uma linha por tipo, com listadas, novas, alteradas, inalteradas e ausentes | `test/commands/extract.test.js:103` e `:123`: as linhas literais | ✅ |

### P1: Dependências (DEP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| DEP-01 | `templatePath`, o tema (A3) e `tema_legado = 1` fora de `temaNovo` | `test/commands/extract.test.js:205`: `template_path`, `tema` e `tema_legado` exatos. O mutante DEP01-a morre | ✅ |
| DEP-02 | Uma consulta por `templatePath`: `sim` (200), `nao` (404) ou `indeterminado` com a mensagem | `test/commands/extract.test.js:168` (uma chamada para várias páginas), `:172` (`existe: 'sim', status: 200`) e `:279` (`indeterminado`, 503, a mensagem). `test/store/dependencias.test.js:72` (`nao`) | ✅ |
| DEP-03 | Sem `templatePath`: tema `ausente`, a página conta como dependente e não há chamada | `test/commands/extract.test.js:205` (`tema: 'ausente', depende_de_legado: 1`) | ✅ |
| DEP-04 | O mapa `moduleId → path` pela v4 paginada, gravado em `modulos` | `test/commands/extract.test.js:175`. `test/extract/indices.test.js:34` | ✅ |
| DEP-05 | Uma linha por referência: absoluta, relativa (contra a pasta) ou por `module_id` | `test/extract/dependencies.test.js:36` e as linhas seguintes | ✅ |
| DEP-06 | Resolve pelo `path` e grava o `module_id` | `test/extract/dependencies.test.js:63`: `moduleId: '777'` e o caminho resolvido | ✅ |
| DEP-07 | Uma consulta por caminho de módulo (`<caminho>.module`) | `test/commands/extract.test.js:168`: `'cortex/modules/hero.module'` uma vez | ✅ |
| DEP-08 + E5 | `nao_encontrado` com o motivo exato, sem chamar a API | `test/extract/dependencies.test.js:56` (`'module_id fora da listagem'`), `:70` (`'caminho relativo inválido'`) e `:79-81` (absoluto: `'nao_encontrado'`, `'caminho inválido'`) | ✅ |
| DEP-09 + E2 + E6 | `0` só com template, módulos e folhas em `temaNovo` com `existe = sim`. Nativos não contam | `test/store/dependencias.test.js:106`, `:193` e `:208`. `test/extract/dependencies.test.js:172` (a função pura e o SQL concordam). `test/commands/extract.test.js:388`. Os mutantes D09-e e D09-f morrem | ✅ |
| DEP-10 | Sem `path` nem `module_id`: nenhuma linha | `test/extract/dependencies.test.js:85`: `null` | ✅ |
| DEP-11 (E6, E7) | Uma linha por item, na ordem. String ou `path`/`url`/`href` (nessa ordem). Caminho sem esquema: canônico, com tema e uma checagem por execução. `.`/`..`: `caminho inválido`. `http://`, `https://` e `//`: `URL absoluta: origem não verificável`. Outro esquema e qualquer outro formato: `folha de estilo sem caminho` | `test/extract/dependencies.test.js:184` (string canônica), `:196` (a preferência), `:207` (URL absoluta, inclusive `HTTPS://`), `:212` (sem caminho), `:217` (outro esquema, novo) e `:222` (`.`/`..`). Fluxo: `test/commands/extract.test.js:371` (uma chamada só para a folha válida), `:373` (as linhas de `pagina_estilos`), `:405` e `:408` | ⚠️ M (D11-l e D11-o) |

### P1: Conteúdo e Markdown (PAR, MD e VER)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| PAR-01 | Lista única de blocos, com `campos` sem alteração | `test/extract/content-parser.test.js:45` e as linhas seguintes | ✅ |
| PAR-02 | Profundidade primeiro, sem limite | `test/extract/content-parser.test.js:17` (mais de 8 níveis) | ✅ |
| PAR-03 | `order` primeiro e, sem ele, ordem alfabética | `test/extract/content-parser.test.js:63` | ✅ |
| PAR-04 | Estrutura ausente, `null` ou vazia: sem erro e sem blocos | `test/extract/content-parser.test.js:103` | ✅ |
| MD-01 | `data/markdown/<idioma>/<tipo>-<id>.md`, com escrita atômica | `test/commands/transform.test.js:75`: `['pt-br/site-page-1.md', …]`. `test/transform/to-markdown.test.js:199` | ✅ |
| MD-02 + E6 | O front matter com a lista fixa, inclusive `folhas_estilo`, com os valores escapados | `test/transform/to-markdown.test.js:66` e `:102`. `test/commands/transform.test.js:257` | ✅ |
| MD-03 + E5 | `## <ordem>. <name/type>`, a parte legível e o bloco `json bloco` | `test/transform/to-markdown.test.js:125` | ✅ |
| MD-04 | O mesmo JSON gera os mesmos bytes | `test/transform/to-markdown.test.js:122`: `Buffer.compare(...)` igual a `0` | ✅ |
| VER-01 + E4 | Os blocos são deep-equal. O front matter esperado vem por um caminho independente. Um erro de mapeamento reprova a página | `test/transform/front-matter-esperado.test.js:18` (sem import de `to-markdown`) e `:71` (o objeto esperado inteiro). `test/commands/transform.test.js:220` (`'front matter: chave idioma diferente'`), `:233` (`template_existe`) e `:253` (`folhas_estilo`). Os mutantes E4-h, E4-j e OLD-h2 morrem | ⚠️ M (OLD-h) |
| VER-02 | Passa: `md_gerado`, com o caminho. Falha: fica `extraida`, com o `erro` no primeiro divergente | `test/commands/transform.test.js:77` e `:139` | ✅ |
| VER-03 | Processa só `extraida` | `test/commands/transform.test.js:91`: `['transform: 0 em extraida, 0 com md_gerado, 0 com erro']` | ✅ |
| VER-04 (E1) | Toda string fica dentro de `campos` ou sob uma das 10 chaves. Senão, reprova com o caminho | `test/transform/coverage.test.js:47` e os testes seguintes, até a linha 80. `test/commands/transform.test.js:139` (`'conteúdo fora dos blocos em widgets.x.css'`) | ✅ (ver a observação O2) |

### P2: Planilha e painel (REP)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| REP-01 + E6 + E7 | CSV em UTF-8 com BOM, com 23 colunas na ordem. A coluna "folhas de estilo com problema" fica sem as nativas | `test/report/export-csv.test.js:48` (o BOM), `:51` (`23`), `:52` (o cabeçalho) e `:107` (a posição). `test/commands/report.test.js:129` e `:149` (a nativa fora, novo). `test/store/relatorio.test.js:234`. Os mutantes R01-c e R01-e morrem | ✅ |
| REP-02 | O prefixo `'` em `= + - @`, tab e CR. Tudo entre aspas, com `""` | `test/report/export-csv.test.js:71` e `:82`. O mutante OLD-j (sem o CR) morre | ✅ |
| REP-03 + E6 | Painel autocontido, com os totais, o uso por tema, a tabela filtrável e os candidatos | `test/report/dashboard-html.test.js:130` e `:194`. `test/store/relatorio.test.js:223` | ✅ |
| REP-04 (E3) | Módulos e templates sem uso, sem os nativos, com o aviso fixo | `test/store/relatorio.test.js:64`. `test/commands/report.test.js:68`. O mutante OLD-l morre | ✅ |
| REP-05 | O escape de `& < > " '` | `test/report/dashboard-html.test.js:71`. O mutante OLD-k (sem o `'`) morre | ✅ |
| REP-06 | Sem páginas: a mensagem, código 1 e nenhum arquivo | `test/commands/report.test.js:76` e `:84` | ✅ |

### P1: Comandos e estado (CLI, EST e OBS)

| Critério | Outcome da spec | `arquivo:linha` com a asserção | Status |
| --- | --- | --- | --- |
| CLI-01 | `node cli.js <cmd>`. O que for inválido mostra o uso e sai com 1, sem chamar a API | `test/commands/cli.test.js:32`. `test/commands/extract.test.js:333` | ✅ |
| CLI-02 | `extract` sem token: a CFG-02. `transform` e `report` rodam sem token | `test/commands/cli.test.js:48`. Os mutantes OLD-m (o `requireToken` ignorado) e OLD-o (o `report` passa a exigir o token) morrem | ✅ |
| EST-01 | Só as três transições. As outras lançam erro, sem gravar | `test/store/estados.test.js:5` e as linhas seguintes | ✅ |
| EST-02 | O evento na mesma transação | `test/store/paginas.test.js:34` | ✅ |
| EST-03 | O arquivo vem antes e o estado depois, em transação | `test/commands/extract.test.js:301`. O mutante OLD-n (`COMMIT` no lugar do `ROLLBACK`) morre (5 testes) | ✅ |
| EST-04 + E6 | `data/migracao.db`. O schema é criado ou migrado, com a versão gravada | `test/store/schema.test.js:27` (`2`) e `:120` (v1 → v2). O mutante S-d morre | ✅ |
| OBS-01 + E5 + E7 | O resumo de cada comando, nas categorias da E5, e o log com o token mascarado | `test/commands/extract.test.js:103`, `:170`, `:298` e `:405`. `test/commands/transform.test.js:74`. `test/commands/report.test.js:54`. O token: `test/commands/extract.test.js:354` | ✅ |

### Casos de borda

| Caso | Evidência | Status |
| --- | --- | --- |
| A mesma página duas vezes na listagem | `test/commands/extract.test.js:286` | ✅ |
| `.` ou `..` depois de resolvido | `test/extract/dependencies.test.js:70`, `:79-81` e `:222`. `test/extract/assets-check.test.js:80-89` | ✅ |
| `---`, crases e controle no MD | `test/transform/to-markdown.test.js:102` | ✅ |
| `<script>` e `=cmd` no painel e no CSV | `test/commands/report.test.js:64` e `:71` | ✅ |
| `language` com `/` ou `..` | `test/transform/to-markdown.test.js:199` | ✅ |
| Falha da API de módulos | `test/commands/extract.test.js:255` | ✅ |
| Página sem blocos | `test/transform/md-verify.test.js:25` | ✅ |

**Resultado:** os 44 critérios têm o outcome conferido, e a spec não contradiz o comportamento em nenhum. Não há spec-precision gap aberto. A DEP-11 e a VER-01 estão corretas no código, mas têm um mutante válido sobrevivente.

---

## Sensor de discriminação

**Como rodou:**

- **Profundidade:** expandida (caminho crítico).
- **Worktree isolada:** `git worktree add --detach …/scratchpad/verif3-wt ae7552e`.
- **Ciclo:** a cada mutação, `npm test` e depois `git checkout -- .`. A worktree foi removida no fim (`git worktree remove --force`).
- **Árvore real:** não foi tocada.

O número entre parênteses é a quantidade de testes que falharam com o mutante.

### Lacunas da rodada 2

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| R01-c | REP-01 (E7) | `src/commands/report.js:21` | O `report` deixa de repassar o `temasNativos` ao `listarPaginas` | ✅ Morto (1) |
| D11-i | DEP-11 (E7) | `src/extract/dependencies.js:106` | Tira a regra de outro esquema | ✅ Morto (1) |
| SPG7-a | DEP-08 e E5 | `src/extract/dependencies.js:69` | O módulo com caminho absoluto inválido vira `indeterminado` | ✅ Morto (1) |
| O1-a | OBS-01 (E7) | `src/commands/extract.js:152` | Sempre imprime as ignoradas, inclusive `0 ignoradas` | ✅ Morto (3) |

### DEP-11

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| D11-j | DEP-11 | `src/extract/dependencies.js:82` | O esquema só conta com `://` (`data:` e `javascript:` passam) | ✅ Morto (1) |
| D11-k | DEP-11 | `src/extract/dependencies.js:105-106` | Testa outro esquema antes da URL absoluta (o `http://` perde o motivo próprio) | ✅ Morto (2) |
| D11-l | DEP-11 | `src/extract/dependencies.js:82` | **Tira o `i` do regex (`FTP://` e `Data:` passam)** | ❌ **Sobreviveu** |
| D11-o | DEP-11 | `src/extract/dependencies.js:82` | **O esquema só aceita letras (`/^[a-z]+:/i`, então `git+https:` e `svn+ssh:` passam)** | ❌ **Sobreviveu** |
| D11-c | DEP-11 | `src/extract/dependencies.js:83` | A preferência vira `href` > `url` > `path` | ✅ Morto (1) |
| D11-n | DEP-11 | `src/commands/extract.js:184` | As folhas já decididas também vão para a checagem | ✅ Morto (1) |
| D11-m | DEP-11 | `src/commands/extract.js:184` | Troca o filtro `existe === undefined` por `caminho` não nulo | ➖ Equivalente |

### E4 e VER-01

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| E4-h | E4 e E6 | `src/transform/front-matter-esperado.js:50` | O `folhas_estilo` esperado perde o `motivo` | ✅ Morto (1) |
| E4-j | E4 | `src/transform/front-matter-esperado.js:47` | O `tema_legado` esperado vem do JSON bruto, não do SQLite | ✅ Morto (9) |
| E4-i | E4 | `src/transform/front-matter-esperado.js:47` | O `tema_legado` esperado vira `linha.tema !== 'cortex'` | ➖ Equivalente |
| OLD-h2 | VER-01 | `src/transform/md-verify.js:38` | Deixa de reprovar uma chave inesperada | ✅ Morto (1) |
| OLD-h | VER-01 | `src/transform/md-verify.js:35` | **A comparação pula a chave `nome`** | ❌ **Sobreviveu** |

### DEP-09 com a E6, as 23 colunas e o schema v2

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| D09-e | DEP-09 e E6 | `src/store/inventory-store.js:34` | O `emOrdem` aceita `existe` diferente de `nao` (o `indeterminado` passa) | ✅ Morto (3) |
| D09-f | DEP-09 e E2 | `src/extract/dependencies.js:118` | O `dependeDeLegado` puro perde a isenção dos nativos | ✅ Morto (2) |
| R01-e | REP-01 | `src/report/export-csv.js:23` | A coluna das folhas vira 0 ou 1, em vez da contagem | ✅ Morto (2) |
| S-d | EST-04 e DEP-11 | `src/store/schema.js:54` | O `CHECK` de `pagina_estilos.existe` aceita `nao_encontrado` | ✅ Morto (1) |

### Regressão em áreas antigas

| # | Critério | Arquivo | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| DEP01-a | DEP-01 e DEP-03 | `src/commands/extract.js:90` | O tema `ausente` deixa de ser legado | ✅ Morto (1) |
| OLD-e | INV-04 | `src/store/inventory-store.js:167` | O mesmo hash nunca dá `inalterada` | ✅ Morto (4) |
| OLD-f | INV-06 | `src/commands/extract.js:201` | Não marca as ausentes | ✅ Morto (1) |
| OLD-g | INV-04 | `src/commands/extract.js:85` | Reescreve o JSON bruto mesmo com o hash igual | ✅ Morto (1) |
| OLD-j | REP-02 | `src/report/export-csv.js:36` | O CR fica sem o prefixo `'` | ✅ Morto (1) |
| OLD-k | REP-05 | `src/report/dashboard-html.js:31` | O `'` deixa de ser escapado | ✅ Morto (1) |
| OLD-l | REP-04 | `src/store/inventory-store.js:327` | Os módulos nativos entram nos candidatos | ✅ Morto (2) |
| OLD-m | CLI-02 | `src/core/config.js:30` | O `requireToken` é ignorado | ✅ Morto (10) |
| OLD-o | CLI-02 | `cli.js:12` | O `report` passa a exigir o token | ✅ Morto (2) |
| OLD-n | EST-02 e EST-03 | `src/store/inventory-store.js:68` | `COMMIT` no lugar do `ROLLBACK` | ✅ Morto (5) |
| OLD-i | VER-04 | `src/transform/coverage.js:8` | Acrescenta `text` às chaves permitidas | ➖ Sonda fora do modelo (ver a O2) |

**Resultado:** 31 mutações: 25 mortas, 3 sobreviventes válidas (D11-l, D11-o e OLD-h), 2 equivalentes (D11-m e E4-i) e 1 sonda fora do modelo (OLD-i). **FAIL ❌**

**Equivalentes:**

- **D11-m:** uma folha decidida sempre tem `caminho: null`, e uma folha sem decisão sempre tem caminho. Os dois filtros escolhem as mesmas folhas.
- **E4-i:** o `linha.tema` também vem do SQLite. A DEP-01 grava `tema_legado` como `tema !== temaNovo`, e o `temaNovo` dos testes e da configuração é `cortex`, então os dois valores nunca divergem. A versão não equivalente é a E4-j, que morre.

**Sonda fora do modelo (OLD-i).** Acrescentar uma chave à lista de permitidas é uma família de mutantes sem fim: um teste de caixa-preta só mata a chave que ele usa. Os testes já provam que chaves fora da lista reprovam (`css`, `texto_perdido`, `titulo_secao` e `perdido`), e a remoção de uma chave da lista morre (R1-M11, rodada 2). Por isso a sonda não conta no veredito.

**Sonda dos sobreviventes da DEP-11 (não é mutação).** Na worktree, com o código real, `extrairEstilos({ attachedStylesheets: ['FTP://x.test/a.css', 'Data:text/css,a{}'] })` deu as duas folhas como `indeterminado`, com `folha de estilo sem caminho`. Com o D11-l, as duas saíram com caminho e com os temas `FTP:` e `Data:text`, ou seja, iriam para a Source Code API. O código está certo, e só o teste não fixa isso.

---

## Spec-precision gaps

Nenhum aberto. O SPG-6 e o SPG-7 foram resolvidos pela E7, e os SPG-1 a SPG-5, pela E4 e pela E5.

**Observação O2 (VER-04, não é lacuna).** A lista de chaves permitidas é exata na spec, mas nenhum teste impede que ela ganhe uma chave nova (sonda OLD-i). Um teste opcional seria uma tabela de chaves comuns de conteúdo (`text`, `html`, `value`, `src`, `href` e `alt`) fora de qualquer bloco, com a reprovação esperada para cada uma.

---

## Qualidade do código

| Princípio | Status |
| --- | --- |
| Código mínimo, sem escopo extra | ✅ A correção da DEP-11 tem 3 linhas: o regex, o comentário e o `if` |
| Mudanças cirúrgicas | ✅ O diff de `def7303..ae7552e` em `src/` só toca `src/extract/dependencies.js` |
| Segue os padrões do projeto | ✅ O mesmo formato do `URL_ABSOLUTA` e o mesmo `decidida(MOTIVOS.SEM_CAMINHO)` |
| Os testes mapeiam para a spec e não são rasos | ✅ Os títulos citam o ID, e as asserções são deep-equal com os valores exatos |
| SPEC_DEVIATION | Nenhum novo |

---

## Lacunas ranqueadas (tarefas de correção)

1. **DEP-11: o regex `OUTRO_ESQUEMA` sem teste discriminante (D11-l e D11-o, Minor).**
   - **Problema:** o teste em `test/extract/dependencies.test.js:216` só usa esquemas minúsculos e só de letras. Um esquema de URI não diferencia caixa e pode ter dígitos, `+`, `-` e `.` (RFC 3986). O código atual trata tudo isso certo, mas uma regressão passaria.
   - **Correção (só teste):** acrescentar aos `itens` de `:216` casos como `'FTP://x.test/a.css'`, `'Data:text/css,a{}'`, `'git+https://x.test/a.css'` e `'svn+ssh://x.test/a.css'`, todos com `folha de estilo sem caminho`.
2. **VER-01: a comparação de cada campo da MD-02 sem teste discriminante (OLD-h, Minor).**
   - **Problema:** os testes de divergência do front matter cobrem só `idioma`, `template_existe` e `folhas_estilo`. Se a VER-01 deixasse de comparar outra chave, como `nome`, nada falharia.
   - **Correção (só teste):** em `test/transform/md-verify.test.js`, um teste de tabela que, para cada chave da MD-02, altera o valor no MD válido e espera `front matter: chave <chave> diferente`.

---

## Rastreabilidade

| IDs | Status anterior | Status novo |
| --- | --- | --- |
| INV-01 a INV-08, DEP-01 a DEP-10, PAR-01 a PAR-04, MD-01 a MD-04, VER-02 a VER-04, REP-02 a REP-06, CLI-01, CLI-02, EST-01 a EST-04 e OBS-01 | ✅ Verificado | ✅ Verificado |
| REP-01 | ⚠️ Mutante R01-c e SPG-6 | ✅ Verificado |
| DEP-11 | ❌ Precisa de correção | ⚠️ Correto, com mutantes sobreviventes (D11-l e D11-o) |
| VER-01 | ✅ Verificado | ⚠️ Correto, com um mutante sobrevivente (OLD-h) |

---

## Histórico

- **Rodada 1 (`31f9c71..2aac93e`, 43 critérios):** FAIL. O gate passou com 318 testes, e o sensor rodou 52 mutações. Sobreviveram M11, M38 e M40, e havia 5 spec-precision gaps (SPG-1 a SPG-5).
- **Correções da rodada 1:** os testes F1 a F3 mataram os três mutantes. As emendas E4 a E6 resolveram os SPGs, e a Fase E (T21 a T24) implementou as emendas, inclusive as folhas de estilo da DEP-11.
- **Rodada 2 (`31f9c71..def7303`, 44 critérios):** FAIL. O gate passou com 354 testes, e o sensor rodou 34 mutações, com 1 sobrevivente (R01-c). A DEP-11 mandava itens com outro esquema para a API, e havia os SPG-6 e SPG-7 e a observação O1.
- **Correções da rodada 2:** a `e2a2415` corrigiu a DEP-11, a `005ff24` acrescentou o teste da folha nativa e a `ae7552e` aplicou a emenda E7 (a REP-01, o texto da E5 e as ignoradas).
- **Rodada 3 (`31f9c71..ae7552e`):** FAIL só por teste fraco. Os 44 critérios estão conferidos, e o gate passou com 356 testes. Das 31 mutações, sobreviveram D11-l, D11-o e OLD-h.

## Resumo

- **Spec-anchored:** 44 de 44 critérios conferidos, sem spec-precision gap aberto.
- **Gate:** 356 passaram e 0 falharam.
- **Sensor:** 31 mutações: 25 mortas, 3 sobreviventes válidas, 2 equivalentes e 1 sonda fora do modelo.
- **O que funciona:** as lacunas 1 a 4 e a O1 da rodada 2. Nenhuma regressão nas áreas antigas: os INV-04 e INV-06, a VER-01, o escape do CSV e do HTML, os candidatos, o `requireToken` e o rollback.
- **Próximo passo:** esta foi a terceira rodada, então o caso vai para o responsável. As duas lacunas pedem só testes, sem mudança de código. O responsável pode pedir essas duas correções e uma última conferência dos 3 mutantes, ou aceitar o risco como Minor.

---

## Fechamento depois da rodada 3 (orquestrador, sem nova verificação independente)

As 3 rodadas de verificação se esgotaram com 2 lacunas Minor, só de teste. Para fechá-las, o orquestrador seguiu a autorização do responsável de ir até a execução real sem parar.

- **D11-l e D11-o (DEP-11):** `937c5dd` acrescenta ao teste de outro esquema `FTP://`, `Data:`, `git+https:`, `svn+ssh:` e `a.b-c:`.
- **OLD-h (VER-01):** `1e239a1` traz um teste de tabela que altera cada chave do front matter e espera `front matter: chave <chave> diferente`.
- **Discriminação conferida numa worktree isolada (removida no fim), em `1e239a1`:**
  - D11-l, sem a flag `i`: morto (1 falha);
  - D11-o, com o esquema só de letras: morto (1 falha);
  - OLD-h, pulando `nome`: morto (2 falhas).
- **Gate:** 357 testes passaram e 0 falharam.

**Ressalva:** este fechamento foi feito pelo orquestrador, e não por um Verifier novo. Os mutantes equivalentes (D11-m, E4-i) e a sonda OLD-i (O2) continuam como estão no relatório acima.
