# Fase 2 — Transformação para o tema `cortex`: validação (rodada 1)

**Data**: 2026-11-29
**Spec**: `.specs/features/fase-2-transformacao-layout/spec.md` (39 critérios, suposições A1 a A13, casos de borda e emendas E1 a E4)
**Intervalo de commits**: `61f0e4a..e2ef28c` (26 commits, branch `fase-2/transformacao-layout`). Superfície: `src/`, `test/`, `cli.js`, `package.json`, `config/` (59 arquivos, +6.324 −82)
**Verificador**: sub-agente independente (autor ≠ verificador), com a regra evidence-or-zero

## Veredito: FAIL ❌

Nenhum critério reprovou: os 39 critérios e as 4 emendas têm evidência `arquivo:linha`, e o gate está verde (547/547, `exit=0`). O veredito é FAIL porque o sensor de discriminação deixou **17 mutantes sobreviventes** em 115 mutações de comportamento. Entre eles há uma falha crítica: o teste de comando não prende a chamada do validador no caminho do mapa, que é a rota principal e a garantia de "nunca perder conteúdo". Há também 7 lacunas de precisão da spec e 1 defeito de comportamento achado por sonda (colunas de layout obsoletas depois de reextração), sem teste.

| Verificação | Resultado |
| --- | --- |
| Checagem ancorada na spec | 39/39 critérios e 4/4 emendas com evidência. 13 critérios e a E4 têm ressalva (lacuna de teste ou de precisão), listadas abaixo |
| Gate | 547 passando, 0 falhando, 0 pulados, `exit=0` |
| Sensor (nível expandido) | 115 mutações reais + 1 controle neutro: 98 mortas, 17 sobreviventes |
| Lacunas | 1 Critical, 4 Major, 8 Minor |

---

## Conclusão das tarefas

| Tarefa | Status | Notas |
| --- | --- | --- |
| T1 a T24 (Fases A a E) | ✅ Done | `tasks.md`: 24 tarefas, 102 checkboxes marcados e 0 em aberto. A T17 foi marcada pelo orquestrador (nota no cabeçalho do `tasks.md`) |

---

## Gate

- **Comando** (Build gate do `tasks.md`, decidido pelo código de saída): `npm test; echo "exit=$?"`
- **Resultado**: `tests 547`, `pass 547`, `fail 0`, `cancelled 0`, `skipped 0`, `exit=0`
- **Piso antes da feature** (`61f0e4a`, medido numa worktree descartável): 371 testes (371 passando)
- **Depois**: 547. **Delta**: +176 testes. Nenhum teste removido. Nenhum pulado
- A mesma suíte rodou na worktree do sensor antes da primeira mutação (`exit=0`), então a linha de base das mutações é limpa

---

## Execução real pelo `cli.js` (CLI-01, CLI-02, E4)

Pasta temporária no scratchpad, com cópia de `config/`, sem `.env` e sem `data/`. `node --disable-warning=ExperimentalWarning <repo>/cli.js …`, com `ANTHROPIC_API_KEY` e `HUBSPOT_TOKEN` removidas do ambiente. Nenhum comando tocou a rede, e nenhuma pasta `data/` foi criada.

| Comando | Saída | Código | Leitura |
| --- | --- | --- | --- |
| `layout` | `layout: não encontrado: config/module-map.json, config/template-map.json. Rode npm run aprovar-mapas antes.` | 1 | CLI-02 ✅ |
| `layout --limite 3` | `--limite só vale com --agente` + `Uso: npm run layout [-- --agente] [--limite <n>]` | 1 | CLI-01 ✅ |
| `layout --foo` | `Unknown option '--foo'` + uso | 1 | CLI-01 ✅ |
| `aprovar-mapas --x` | `Unknown option '--x'` + `Uso: npm run aprovar-mapas` | 1 | CLI-01 ✅ |
| `mapear` | `HUBSPOT_TOKEN_SANDBOX não definido. …` | 1 | só o `mapear` cobra o token ✅ |
| `bogus` | `Uso: node cli.js <extract \| transform \| report> ou <mapear \| aprovar-mapas \| layout> …` | 1 | CLI-01 ✅ |
| **`layout --agente`** (sem `--limite`, sem `.env`) | **`ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.`** | **1** | **E4: a chave é cobrada antes do uso. A mensagem `--agente exige --limite <n>` não aparece** ⚠ |
| `layout --agente --limite 0` / `abc` / `-3` / `1.5` / `2` (sem `.env`) | a mesma mensagem da chave | 1 | o `--limite` inválido também fica atrás da chave ⚠ |
| `layout --agente` (com `.env` sintético de chave falsa) | `--agente exige --limite <n>` + uso | 1 | E4 ✅ quando a chave existe |
| `layout --agente --limite 0` / `abc` (com `.env` sintético) | `--limite precisa ser um inteiro positivo: 0` / `: abc` + uso | 1 | CLI-01 ✅ |
| `layout --agente --limite 2` (com `.env` sintético) | `layout: não encontrado: … Rode npm run aprovar-mapas antes.` | 1 | CLI-02 ✅ |

**Causa** (`cli.js:25-31`, `src/core/bootstrap.js`): com `--agente`, o `cli.js` pede ao bootstrap a chave (`pedeChaveAnthropic`). O bootstrap a cobra em `loadConfig`, antes de `layout.run()` validar os argumentos. A E4 manda os dois comportamentos (limite obrigatório e chave no bootstrap para o logger mascarar desde o início), mas **não diz qual vem primeiro**. O teste `test/commands/cli.test.js:113-119` grava um `.env` antes de rodar, e por isso só cobre o caso em que a chave existe. O teste `test/commands/layout.test.js:239` ("sem pedir a chave") vale só para `run()` com `ctx` falso. Quem ainda não configurou a chave e esquece o `--limite` vê a mensagem da chave, e a do uso só aparece depois. O código de saída é 1 nos dois casos. Está registrado como lacuna de precisão da E4 (Minor).

---

## Checagem ancorada na spec

Legenda: ✅ PASS · ⚠️ PASS com lacuna (a evidência existe, mas um mutante sobrevive ou falta um trecho do critério) · ⚠️P lacuna de precisão da spec

### P1: Proposta e aprovação dos mapas

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **MAP-01** catálogo só com GET, em `data/catalogo/` e no SQLite; módulo com `fields` inválido fica fora, com aviso | módulos com `nome`, tipo, obrigatório, opções e filhos; templates com áreas; aviso para `fields` inexistente ou inválido | `test/catalog/catalog.test.js:78` `deepEqual(catalogo.modulos, [{caminho:'cortex/modules/a-card', moduleId:'503', campos}, …])`; `:83-91` `deepEqual(catalogo.avisos, ['módulo …: fields não é um JSON válido', '… sem fields', …])`; `:72` percorre as listagens por offset; `:155` o cliente só recebe `get`; `test/commands/mapear.test.js:146-155` grava `data/catalogo/*.json` e `store.lerCatalogo()` | ⚠️P. A spec pede "o tipo de página a que serve" cada template. O catálogo guarda só `{caminho, areas}`, e o design reduziu o tipo a um filtro `templateType: page` (`catalog.test.js:87`). Não está definido se o tipo é `page` ou site/landing |
| **MAP-02** campos observados (caminho com `[]`, tipo inferido, nº de blocos) | tipos texto, HTML, imagem, link, número, booleano, grupo, lista; `existe = nao` entra | `test/maps/observed-fields.test.js:82-88` caminhos `['titulo', …, 'itens[].titulo', …]` e tipos; `:49-64` as 10 regras de tipo; `:140` `blocosPorCampo(hero) == [['titulo',2],['itens',2],…]`; `:102-106` módulo legado com `existe_modulo:'nao'` entra | ✅ |
| **MAP-03** `mapa-modulos.csv`, ordem por usos e depois por módulo, `sem candidato` | colunas e ordem fixadas | `test/maps/proposer.test.js:46-66` `deepEqual(proporModulos(...), [...])` com usos 9, 5, 5 (desempate por nome), 2, `destino:''` e `motivo:'sem candidato'`; `test/commands/mapear.test.js:120-125` linhas lidas do CSV real | ✅ |
| **MAP-04** `mapa-campos.csv`, `sem campo compatível` | uma linha por campo observado | `proposer.test.js:73-87` tabela completa com `'sem campo compatível'` e `descartar`; `mapear.test.js:126-134` | ✅ |
| **MAP-05** `mapa-templates.csv`, inclui os inexistentes, `já no tema novo` | template de `temaNovo` com `existe = sim` vem com ele mesmo | `proposer.test.js:155-166` `destino:'cortex/templates/home.html'`, `motivo:'já no tema novo'`, `existe:'nao'` para o legado; `mapear.test.js:135-140` | ✅ |
| **MAP-06** mescla preserva `destino` e `aprovado`, linhas novas no fim, saídas com `usos = 0` | A13 | `test/maps/csv-io.test.js:108-114` `deepEqual(linhas, […])` (`destino:'cortex/modules/editado', aprovado:'sim'`, `usos:'0'`, novas no fim); `:138-142` chave de duas colunas, `blocos:'0'`; `mapear.test.js:181-185` ponta a ponta, com o separador `;` mantido. Mutantes M06a a M06e mortos | ✅. Ressalva de precisão: a spec diz "`usos = 0`", mas o mapa de campos e o de templates não têm `usos`. O design zera `blocos` e `paginas`, e a spec não diz (Minor) |
| **MAP-07** só `aprovado = sim`, sem diferenciar maiúsculas, com espaços; campo sem módulo aprovado vira aviso | JSONs só com as linhas aprovadas | `test/maps/approve.test.js:80-84` `deepEqual(resultado, {moduleMap: {versao, modulos}, templateMap, avisos:['mapa-campos.csv linha 8: campo botao aprovado sem o módulo … aprovado; ignorado']})`; `test/commands/aprovar-mapas.test.js:85-87` bytes dos dois JSONs. M07a e M07b mortos | ✅ |
| **MAP-08** erros listados (arquivo, linha, motivo), saída 1, nenhum JSON | destino fora do catálogo, `aprovado` inválido, tipo incompatível | `approve.test.js:110-120` os 7 erros com motivos exatos (`'destino fora do catálogo: cortex/modules/inventado'`, `'aprovado inválido: "talvez"'`, `'tipo incompatível: foto (imagem) → titulo (text)'`, `'área inexistente: main em …'`); `aprovar-mapas.test.js:101-109` `codigo == 1` e os dois JSONs não existem; `:121-124` JSONs antigos intactos (mtime). M08a a M08f mortos | ✅ |
| **MAP-09** UTF-8 com/sem BOM, CRLF/LF, `,`/`;`; escrita com a proteção de fórmula | detecção pela primeira linha | `csv-io.test.js:33-37` 4 variantes (`deepEqual(linhas, ESPERADAS)`, `separador`); `:42-44` separador fora de aspas; `:75-82` escrita com BOM, aspas, CRLF e `'=HYPERLINK`, e volta igual. M09a a M09d mortos | ✅ |

### P1: Layout pelo mapa aprovado

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **LAY-01** escopo A2, `md_gerado` e `layout_validado` com entrada mudada, ordem de tipo e id | | `test/store/layout.test.js:49-52` `deepEqual(escopo.map(...), [['landing-page','7',…], ['site-page','1',…], ['site-page','2','layout_validado'], ['site-page','10',…]])` (2 antes de 10); `test/commands/layout.test.js:153` as pendentes na ordem. Mutantes L01a e L01b mortos | ✅ |
| **LAY-02** template = `destino` do mapa; sem mapa vira `template sem mapa: <path>` e o agente não é chamado | | `layout.test.js:154` `['md_gerado','layout: template sem mapa: antigo/templates/sem-mapa.html']`; mutante L02a morto | ⚠️ A parte "o agente não é chamado para ela" não tem teste com `--agente` (só pelo código, `layout.js:195` vem antes do agente) |
| **LAY-03** nativo, só `module_id` e `temaNovo` com `existe = sim` vão iguais | | `test/layout/plan.test.js:33-37` `{origem:'widgets.nativo', modulos:'copiar'}` ×3; `test/layout/validator.test.js:76` nativo alterado reprova; mutantes L03a e Q02a mortos | ✅ |
| **LAY-04** módulo mapeado leva cada valor ao campo aprovado; sem mapa vira `requer agente: <módulo> <campo>`, o primeiro na ordem do MD | | `plan.test.js:49-60` `campos:[{destino:'titulo',origem:'titulo'},{destino:'imagem_fundo',…},{destino:'cards[].titulo',origem:'itens[].titulo'}]`; `:68` `{requerAgente:'antigo/modules/sem-mapa nome'}`; `:79` `'antigo/modules/hero itens[].descricao'`; `:86-88` campo vazio não exige agente; `layout.test.js:155` ponta a ponta. L04a morto | ⚠️P. Módulo fora do mapa e sem campo com conteúdo: o motivo fica sem `<campo>` (`plan.test.js:71` `{requerAgente:'antigo/modules/sem-mapa'}`), formato que a spec não define |
| **LAY-05** grade original (A6/E3), ordem do MD | | `test/layout/builder.test.js:164` `assert.equal(texto, REFERENCIA)` byte a byte; `:233` contra `test/fixtures/layout/grade-8-4.json`; `:245-248` colunas e células aninhadas mantêm `w` e `x`; `layout.test.js:298` `{0:{w:8,x:0},1:{w:4,x:8}}` | ✅ |
| **LAY-06** grava `data/layouts/<idioma>/<tipo>-<id>.json` atômico, mesmos bytes; sem validação nada é gravado | template, estruturas, origem, hashes | `layout.test.js:163-174` `deepEqual(layout, {pagina, templatePath, origem:'mapa', hashes:{entrada, md}, layoutSections, origens})`; `:176` `existsSync(arquivoLayout(id)) == false` para as pendentes; `builder.test.js:167-172` mesmos bytes; `layout.test.js:196` mtime e bytes iguais na 2ª execução. L06a e P07 mortos | ⚠️ **V06a sobrevive**: ver Critical. ⚠️P: o arquivo traz as chaves extras `pagina` e `origens`, fora do contrato do design (`{templatePath, layoutSections, origem, hashes}`). A fase de carga precisa saber que deve ignorá-las |

### P1: Validação do layout

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **VAL-01** | `template fora do catálogo: <caminho>` | `test/layout/validator.test.js:67` `{ok:false, motivo:'template fora do catálogo: antigo/templates/home.html'}`; Q01 morto | ✅ |
| **VAL-02** | `módulo fora do catálogo: <referência>`; nativo copiado passa | `validator.test.js:73` `'módulo fora do catálogo: /cortex/modules/inexistente'`; `:76` nativo alterado reprova com `'… @hubspot/rich_text'` | ✅ |
| **VAL-03** chave existe, tipo compatível, obrigatório, `choice` | motivo traz módulo e caminho | `validator.test.js:92-109` 18 casos com texto exato (`'tipo incompatível: cortex/modules/hero corpo'`, `'opção inválida: … estilo'`, `'campo inexistente: … grupo.inexistente'`, `'… cards[1].titulo'`); `:117-118` `'campo obrigatório vazio: cortex/modules/hero titulo'`. Q03a e Q03b mortos | ✅ |
| **VAL-04** cobertura, `conteúdo perdido: <caminho_no_json do bloco>.<campo>`, da primeira string não encontrada na ordem do MD | restrita ao bloco; ≤3 caracteres só por igualdade (design) | `validator.test.js:124` `'conteúdo perdido: layoutSections.dnd_area.rows[0].0.imagem.alt'`; `:134` `'conteúdo perdido: widgets.outro.titulo'` (mesma string em dois blocos); `:146` e `:149` string curta; V04a, V04b, V04c, V04f mortos | ⚠️ **V04d e V04e sobrevivem**: o limite 3→4 e "a primeira na ordem do MD" (todos os testes têm uma só string faltando) |
| **VAL-05** forma de `layoutSections`, `w`/`x`, área existe | | `validator.test.js:159-175` 11 motivos exatos (`'estrutura inválida: layoutSections.main.rows[0].0: w fora de 1 a 12'`, `'… soma de w maior que 12'`, `'área inexistente: outra em cortex/templates/home.html'`); Q05a a Q05c mortos | ✅ |
| **VAL-06** passa → `layout_validado`, origem, `erro` vazio; falha → `md_gerado`, `layout: <motivo>` | | `layout.test.js:148-151` `{estado_migracao:'layout_validado', erro:null, origem_layout:'mapa', …}`; `:153-157` `['md_gerado','layout: …']`; `test/store/layout.test.js:108-113`, `:126-129` (volta e limpa as colunas); V06b morto | ⚠️ **V06a**: ver Critical |
| **VAL-07** URL e HTML ativo que não estavam no MD, `conteúdo novo do agente: <caminho>` | A11 | `validator.test.js:197-207` 6 casos com motivo exato (`'… params.botao.url.href'`, `'… params.corpo'`); `:209` o mesmo layout pelo mapa passa; `:214` texto novo não é barrado; `:217-225` o que já estava no MD passa. V07a a V07e mortos | ✅ |

### P2: Agente de IA

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **AGT-01** só as páginas que o mapa não resolve, até `--limite`; recebe MD, catálogo, template e linhas dos mapas | E1: plano por referência | `test/agent/layout-agent.test.js:75` `Object.keys(body).sort() == ['fallbacks','max_tokens','messages','model','output_config','system']` (sem `tools`); `:84-85` enums de origem e de módulo; `:89-91` template, motivo, campos e MD na mensagem; `layout.test.js:476-478` `--limite 1` chama o agente para uma página e a outra fica `requer agente`. A01a, A01b, P03 e P04 mortos | ⚠️ **P01 e P02 sobrevivem**: o catálogo no `system` e as linhas aprovadas dos mapas (dicas) não são afirmados por valor |
| **AGT-02** só JSON; resposta fora da forma = tentativa reprovada | | `layout-agent.test.js:132-147` 11 motivos exatos (`'refusal'`, `'max_tokens'`, `'resposta não é JSON'`, `'plano fora do esquema'`, `'origem inexistente: …'`); `test/agent/claude-client.test.js:137` `'resposta da Claude API não é JSON'`. A02a e A02b mortos | ✅ |
| **AGT-03** 2ª tentativa com os motivos; falhando, `layout: agente: <motivo da última>` e `_reprovados` | A8 | `layout.test.js:409` a 2ª requisição contém `'- conteúdo perdido: widgets.galeria.foto.alt'`; `:440` `'layout: agente: conteúdo perdido: widgets.galeria.foto.alt'`; `:444-447` o arquivo `_reprovados` com as duas tentativas e as respostas. A03a, A03b e A03d mortos | ⚠️ **A03c sobrevive**: as duas tentativas têm o mesmo motivo, e trocar "da última" por "da primeira" passa |
| **AGT-04** entrada igual usa a resposta guardada | modelo, instruções, MD, catálogo e mapas | `layout-agent.test.js:163-166` `claude.corpos.length == 1`, `segunda.reaproveitado == true`; `layout.test.js:458-460` 2ª execução: `calls.length == 2` e `'agente: 0 chamadas, 2 respostas reaproveitadas, 0 tokens …'`. C04a, C04b e C04e mortos | ⚠️ **C04c, C04d e C04f sobrevivem**: nenhum teste muda só o modelo, o `system` (instruções e catálogo) ou o esquema e o esforço para ver que a chave do cache muda |
| **AGT-05** 429/529/5xx com espera crescente, até 5, respeita `retry-after`; 401/403 param com 1; outro erro só a página | | `claude-client.test.js:67` `sleeps == [7000]`; `:77` data HTTP `[12000]`; `:84` `[1000,2000,4000,60000]`; `:97-98` `message == 'API indisponível (529)'`, `calls.length == 5`; `:105-106` 401 e 403; `:115` 400 sem repetir; `layout.test.js:487-495` `codigo == 1`, `calls.length == 1`, as outras páginas intactas. R05a a R05j mortos | ✅ |
| **AGT-06** sem `--agente` não chama nem exige a chave | | `layout.test.js:259` `chamadasDeRede == []` e a página fica `requer agente`; `test/core/config.test.js:100-107`; `test/core/bootstrap.test.js:110-117`; A06a morto | ✅ |

### P2: Estado, retomada e relatório

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **EST-01** estado e 3 transições novas; qualquer outra dá erro | | `test/store/estados.test.js:12-37` as 6 válidas e todas as outras com `TransicaoInvalidaError` e mensagem exata; `test/store/schema.test.js:173` migração v2→v3 sem perder linhas; `:200` `CHECK`; `:231` falha no meio deixa o banco em v2. T01a morto | ⚠️ A transição `layout_validado → extraida` só é testada na tabela (`estados.test.js:14`). Nenhum teste a exercita pelo `registrarPagina`. A sonda do verificador mostrou que as colunas do layout ficam obsoletas: ver Major |
| **EST-02** refaz só se mudou o hash do MD, das linhas dos mapas ou do catálogo usados | | `layout.test.js:196-198` mesmo mtime, mesmos eventos, `'… (2 sem mudança …)'`; `:215-224` só a página 5 é refeita ao mudar a linha do mapa; `:312-314` `hash_raw` novo refaz. S02b, S02c, S02h, S02i mortos | ⚠️ **S02a, S02d, S02e, S02f e S02g sobrevivem**: o hash do MD, a linha do `template-map` e as entradas do catálogo (módulo e template) não são discriminados |
| **EST-03** falha de uma página não para as outras; transação por página | | `layout.test.js:153-157` 3 pendentes e a 4ª validada; `test/store/layout.test.js:160` exceção na transação não altera nenhuma página; T03a morto | ✅ |
| **REP-01** colunas "origem do layout" e "caminho do layout" depois de "caminho do MD"; estado `layout_validado` | | `test/report/export-csv.test.js:118-121` `deepEqual(cabecalho.slice(md+1, md+4), ['origem do layout','caminho do layout','strings descartadas'])`; `test/commands/report.test.js:193-197` `['2','layout_validado','mapa','data/layouts/pt-br/site-page-2.json','4']` | ✅ |
| **REP-02** painel: validadas por origem, pendentes por motivo (até o 1º `:`), módulos sem mapa por páginas bloqueadas | | `test/store/layout.test.js:231-233` `{validadas:{mapa:2,agente:1}, pendentes:[{motivo:'requer agente',paginas:2},{motivo:'template sem mapa',paginas:1}]}`; `:262` `[{a,2},{e,1},{z,1}]`; `test/report/dashboard-html.test.js:213-218` HTML com escape; `report.test.js:201-204`. R02a a R02c mortos | ✅ |
| **OBS-01** resumos | totais, 10 motivos mais frequentes, chamadas/reaproveitadas/tokens; contagens por CSV | `layout.test.js:178-184` as 5 linhas exatas; `:424-427` e `:448-453` linha do agente (`'agente: 2 chamadas, 0 respostas reaproveitadas, 2000 tokens de entrada, 400 tokens de saída'`); `mapear.test.js:157-164`; `aprovar-mapas.test.js:88-93`; `test/store/layout.test.js:193-194` tokens só das chamadas pagas. O01c morto | ⚠️ **O01a e O01b sobrevivem**: o corte em 10 motivos e a ordem do mais para o menos frequente não são exercitados (no máximo 3 motivos, todos com contagem 1) |

### P1: Segurança e CLI

| Critério | Resultado definido na spec | Evidência `arquivo:linha` + asserção | Resultado |
| --- | --- | --- | --- |
| **SEG-01** só GET; `layout` e `aprovar-mapas` não acessam a HubSpot | | `catalog.test.js:155` só `get`; `mapear.test.js:199` `client.chamadas == [MODULOS]`; `layout.test.js:145` e `aprovar-mapas.test.js:96` `chamadasDeRede == []`; `test/seguranca/sem-escrita.test.js:49` auditoria estática. W01 a W05 mortos | ✅ |
| **SEG-02** chave só no `.env`, só com `--agente`, mascarada em log, erro e arquivo | | `bootstrap.test.js:119-130` mensagem exata sem a chave; `:132-141` `mask(...) == 'chave *** token ***'`; `cli.test.js:122-142` e `:144-155` pelo `cli.js` real: `'[error] chave no log: ***\n'` e sem `--agente` `undefined`; `claude-client.test.js:119-133` chave fora de erros e logs; `layout.test.js:462-467` chave fora do cache, `_reprovados` e `agente_chamadas`. K02a, K02b, K02d, K02e mortos | ✅ |
| **SEG-03** agente sem ferramentas nem acesso à rede; resposta só lida como JSON | | `layout-agent.test.js:75` o corpo não tem `tools`; `claude-client.test.js:137` e `layout-agent.test.js:152` | ✅ |
| **CLI-01** comandos, argumento desconhecido e `--limite` inválido mostram o uso e saem com 1 | | `cli.test.js:85-89` scripts npm; `:106-111` `--limite` sem `--agente` → `'--limite só vale com --agente\nUso: …'`; `layout.test.js:230-233` `--limite 0`, `2.5`, `--desconhecido`; `mapear.test.js:206`, `aprovar-mapas.test.js:147`. Execução real: ver a tabela do CLI | ⚠️P/Minor: a ordem entre a chave e o uso (E4, abaixo) |
| **CLI-02** sem os JSONs de mapa, manda rodar `aprovar-mapas` e sai com 1 sem processar | | `layout.test.js:269` `erros == ['layout: não encontrado: config/module-map.json, config/template-map.json. Rode npm run aprovar-mapas antes.']`, `:271-275` banco e `data/layouts` intactos; `cli.test.js:102-103`. Execução real: idêntica | ✅ |

### Emendas

| Emenda | Resultado definido | Evidência | Resultado |
| --- | --- | --- | --- |
| **E1** `descartar` só com aprovação; agente não descarta; plano por referência; coluna "strings descartadas" | | `test/layout/content-strings.test.js:72-80` `descartadas: 6`; `builder.test.js:176-179` o bloco `descartar` não aparece; `layout.test.js:221-224` `texto_extra: 'descartar'` gera `strings_descartadas == 1` e o params sem o campo; `layout-agent.test.js:140` `'bloco sem módulo no plano: widgets.banner'` e `:137-138` literal em campo de texto reprova; `approve.test.js:72`; `export-csv.test.js:121`. E1a a E1f, P06 mortos | ✅ |
| **E2** bloco sem módulo: com conteúdo vai ao agente (`bloco sem módulo <caminho>`), sem conteúdo fica fora | | `plan.test.js:96-102` `{requerAgente:'bloco sem módulo widgetContainers.solto'}` e `modulos:'omitir'`; `:138` no plano parcial | ✅ |
| **E3** geometria do JSON bruto só `w`/`x`; hash inclui `hash_raw`; bruto ausente → `JSON bruto inválido: <motivo>` | | `test/layout/geometria.test.js:7`; `layout.test.js:330-331` nenhuma string `SO-NO-BRUTO` no arquivo e `titulo == 'Olá'`; `:346-350` os 5 motivos exatos (`'arquivo não encontrado'`, `'JSON inválido'`, `'hash diferente do inventário'`, `'não foi possível ler (EISDIR)'`, `'fora de data/raw'`); `:312` `hash_raw` novo refaz. E3a a E3c e S02b mortos | ✅. Ressalva: **E3d** (o guarda `MD fora de data/markdown` de `lerMd`) sobrevive |
| **E4** `layout --agente` sem `--limite` mostra o uso e sai com 1; o bootstrap recebe a chave | | `cli.test.js:113-119` `stderr == '--agente exige --limite <n>\nUso: …'` (com `.env`); `layout.test.js:245`. Execução real sem `.env`: a mensagem da chave vem primeiro (tabela do CLI) | ⚠️P: a ordem não está definida |

### Casos de borda e suposições

- Página em branco: `validator.test.js:154` passa só com o template; `builder.test.js:183-188` layout só com a área vazia. ✅
- Template legado inexistente (52 páginas): `proposer.test.js:158` `existe:'nao'` com destino proposto. ✅
- Módulo legado `existe = nao`: `observed-fields.test.js:102-106`. ✅
- Mesma string em dois blocos: `validator.test.js:134` e `:139`. ✅
- MD inválido: `layout.test.js:156` `'layout: MD inválido: bloco 1: JSON inválido'`. ✅
- CSV do Excel (`;`, BOM, CRLF): `csv-io.test.js:33`, `mapear.test.js:180`. ✅
- Tradução e original, cada um na pasta do seu idioma: `caminhoDoLayout` reaproveita o caminho do MD (`layout.js:123-126`), mas todos os testes usam só `pt-br`. Sem evidência por teste (Minor).
- **Agente devolve template diferente → `template trocado pelo agente`**: não há código nem teste (busca por `template trocado` em `src/` e `test/` sem resultado). Pelo design (E1) o agente devolve só o plano, e o esquema (`additionalProperties:false`, `layout-agent.test.js:114-115`) não tem campo de template, então a situação não existe mais. A spec não foi atualizada pela E1 (⚠️P).
- Suposições A1 a A13: A1 e A6 emendadas por E3 (✅); A2 `test/store/layout.test.js:49`; A3 `observed-fields.test.js:94-108` e `plan.test.js:33-37`; A4 `content-strings.test.js:20-28`, `:33`; A5 `mapear.test.js:126-134`; A7 `layout.test.js:259`, `:476`; A8 `layout.test.js:409`; A9 (MD inteiro enviado) `layout-agent.test.js:91`; A10 nenhuma cópia de arquivos (sem código); A11 `validator.test.js:214`; A12 `proposer.test.js:46`; A13 igual ao MAP-06. ✅

**Status**: ✅ evidência para os 39 critérios e as 4 emendas · ⚠️ 13 critérios e a E4 com lacuna · ⚠️P 7 lacunas de precisão da spec.

---

## Sensor de discriminação

Nível **expandido** (feature com perda de conteúdo e segredos). Todas as mutações rodaram numa worktree isolada (`git worktree add --detach … HEAD`, removida ao fim). A árvore real não foi tocada. Cada mutação trocou um trecho do código, rodou a suíte inteira (`npm test`) e restaurou o arquivo. O mutante é "morto" se a suíte sai com código ≠ 0. Antes da primeira mutação, a suíte da worktree saiu com 0. O controle E1g (mutação sem efeito) sobreviveu como esperado, o que descarta falso positivo do harness.

**Total**: 116 injetadas (115 reais + 1 controle). **98 mortas, 17 sobreviventes.** Sensor depth: P0 / full (≥10 exigidas, 115 feitas).

### Sobreviventes (cada um é lacuna)

| # | Critério | Arquivo:linha | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| V06a | VAL-06, LAY-06 | `src/commands/layout.js:215` | apagado `if (!validacao.ok) return { motivo: validacao.motivo };` (caminho do mapa) | ❌ Sobreviveu |
| P01 | AGT-01 | `src/agent/layout-agent.js:58` | `return INSTRUCOES + jsonCanonico(modulos)` → `return INSTRUCOES` (catálogo some do `system`) | ❌ Sobreviveu |
| P02 | AGT-01 | `src/agent/layout-agent.js:87` | removida a linha das dicas dos mapas da mensagem do agente | ❌ Sobreviveu |
| S02a | EST-02 | `src/commands/layout.js:119` | hash de entrada sem o texto do MD | ❌ Sobreviveu |
| S02d | EST-02 | `src/commands/layout.js:119` | hash de entrada sem a linha do `template-map` | ❌ Sobreviveu |
| S02e | EST-02 | `src/commands/layout.js:119` | hash de entrada sem as entradas do catálogo | ❌ Sobreviveu |
| S02f | EST-02 | `src/commands/layout.js:115` | `usados[linha.destino] = null` (hash do módulo do catálogo ignorado) | ❌ Sobreviveu |
| S02g | EST-02 | `src/commands/layout.js:118-119` | hash do template do catálogo ignorado | ❌ Sobreviveu |
| C04c | AGT-04 | `src/agent/layout-agent.js:204` | chave do cache sem o modelo | ❌ Sobreviveu |
| C04d | AGT-04 | `src/agent/layout-agent.js:204` | chave do cache sem o `system` (instruções e catálogo) | ❌ Sobreviveu |
| C04f | AGT-04 | `src/agent/layout-agent.js:204` | chave do cache sem `output_config` (esquema e esforço) | ❌ Sobreviveu |
| A03c | AGT-03 | `src/commands/layout.js:178` | motivo final = o da 1ª tentativa em vez da última | ❌ Sobreviveu |
| V04d | VAL-04 | `src/layout/validator.js:13` | `TAMANHO_CURTO` 3 → 4 | ❌ Sobreviveu |
| V04e | VAL-04 | `src/layout/validator.js:160` | `strings.find` → `strings.findLast` (cita a última string perdida) | ❌ Sobreviveu |
| E3d | E3 | `src/commands/layout.js:72` | guarda `MD fora de data/markdown` desligado | ❌ Sobreviveu |
| O01a | OBS-01 | `src/commands/layout.js:281` | sem o corte em 10 motivos | ❌ Sobreviveu |
| O01b | OBS-01 | `src/commands/layout.js:281` | motivos do menos para o mais frequente | ❌ Sobreviveu |
| E1g | controle | `src/layout/builder.js:240` | mutação sem efeito | sobreviveu como esperado, não conta |

### Mortos (98)

| Área | Mutações mortas (ids) | O que cada uma quebrou |
| --- | --- | --- |
| VAL-04 / A4 | V04a, V04b, V04c, V04f, V04g, V04h | string curta por trecho; cobertura sem restrição ao bloco; limite `<` em vez de `<=`; motivo sem o campo; `alt` como configuração; config de imagem/link como conteúdo |
| E1 | E1a, E1b, E1c, E1d, E1e, E1f, P06 | módulo sem linha tratado como descartado; campo mapeado fora da cobrança; agente omite bloco; agente grava literal em texto; `aprovado` vazio vale como sim; módulo fora do mapa descartado sem aprovação; `strings_descartadas` zerada |
| VAL-07 | V07a, V07b, V07c, V07d, V07e | URL nova, `javascript:`, `<iframe`, VAL-07 rodando para o mapa e não para o agente, `href` fora da conferência |
| MAP-06 | M06a, M06b, M06c, M06d, M06e | proposta sobrescreve a revisão; novas no início; `usos` não zera; só `destino` preservado; separador `;` perdido |
| MAP-07 / MAP-08 / MAP-09 | M07a, M07b, M08a a M08f, M09a a M09d | maiúsculas e espaços; campo sem módulo aprovado; destino fora do catálogo; tipo incompatível; `aprovado` inválido; escrita parcial do `module-map.json`; um erro não bloqueia; template fora do catálogo; BOM, separador, proteção de fórmula, BOM na escrita |
| EST-02 | S02b, S02c, S02h, S02i | hash sem `hash_raw`; sem linhas do `module-map`; página validada nunca refeita; sempre refeita |
| AGT-04 | C04a, C04b, C04e | cache não lido; cache não gravado; chave sem MD, mapas e erros |
| AGT-03 / AGT-01 / AGT-02 / AGT-06 | A03a, A03b, A03d, A01a, A01b, A02a, A02b, A06a, V06b, P03, P04, P05, P07 | 1 tentativa só; 2ª sem os motivos; `_reprovados` não gravado; `--limite` não consumido ou ignorado; plano não conferido; `refusal` aceito; cliente criado sem `--agente`; layout do agente aceito sem validar; template e MD fora da mensagem; reaproveitada contada como paga; origem do agente gravada como mapa |
| AGT-05 | R05a a R05j | 429 e 529 sem retry; `retry-after` sem teto de 60 s ou em ms; 6ª tentativa; 403 não para; 401 só deixa a página pendente ou sai com 0; backoff linear; 400 repetido |
| SEG-02 | K02a, K02b, K02d, K02e | cliente sem máscara; logger do bootstrap sem a chave; chave lida sem pedido; CLI sem pedir a chave ao bootstrap |
| E3 | E3a, E3b, E3c | geometria deixa passar strings do bruto; `hash_raw` não conferido; bruto fora de `data/raw` |
| Auditoria de escrita e SEG-01 | W01, W02, W03, W04, W05 | POST e PUT em `src/` fora do cliente; segunda origem no cliente da Claude; `layout` e `aprovar-mapas` acessando a rede |
| LAY, OBS, REP, EST | L01a, L01b, L02a, L03a, L04a, L06a, O01c, R02a, R02b, R02c, T01a, T03a | ordem e escopo das páginas; motivo sem o `templatePath`; `temaNovo` sem `copiar`; `requer agente` com o último campo; hash do MD fora do arquivo; tokens reaproveitados contados; motivo da pendência com o detalhe; módulos sem mapa em ordem crescente e contando validadas; transição removida; refazer sem voltar a `md_gerado` |
| VAL-01/02/03/05, MAP-03 | Q01, Q02a, Q03a, Q03b, Q05a, Q05b, Q05c, Q06a, Q06b | template não conferido; nativo alterado aceito; obrigatório vazio; opção de `choice`; soma de `w` até 13; área inexistente; `w` acima de 12; limite 0,35 exclusivo e 0,36 |

**Resultado**: 98/115 mortas — FAIL ❌ (17 sobreviventes viram tarefas de correção).

---

## Qualidade do código

| Princípio | Status |
| --- | --- |
| Mínimo de código, sem abstração de uso único | ✅ |
| Mudanças cirúrgicas, arquivos só do escopo | ✅ (o `export-csv.js`, o `dashboard-html.js`, o `md-verify.js` e o `to-markdown.js` mudaram só o que a fase pede) |
| Segue o padrão do repositório (`node:test`, sem dependências, ESM) | ✅ |
| Asserção bate com o valor definido na spec | ⚠️ Os motivos, os códigos de saída, as colunas e os estados batem. As exceções são as lacunas acima |
| Cada teste mapeia para um critério, caso de borda ou "Pronto quando" | ✅ (nenhum teste órfão encontrado. Os rotulados `T18`, `Fase D`, `E2`, `E3` vêm das emendas e tarefas) |
| Diretrizes de teste documentadas | nenhum arquivo próprio (`tasks.md`: padrões fortes da skill). Seguido |
| Observação | `dentroDe` está duplicada em `src/commands/mapear.js` e `src/commands/layout.js`, e `ordenarChaves`/`jsonCanonico` em `src/maps/approve.js` e `src/store/inventory-store.js`. Dívida baixa, não é lacuna |
| SPEC_DEVIATION novas na feature | 2, ambas justificadas no código: `src/layout/validator.js:177` (nativo só por `module_id` não tem `path`) e `src/agent/layout-agent.js:45` (o catálogo enviado leva também `repetidor`) |

---

## Lacunas ranqueadas

### Critical

1. **O validador do caminho do mapa não é preso por nenhum teste de comando (V06a)** — VAL-06, LAY-06, VAL-04. `src/commands/layout.js:215`. Remover `if (!validacao.ok) return { motivo: … }` não reprova nenhum dos 547 testes: o layout inválido seria gravado e a página iria para `layout_validado`. Nos testes de comando, todas as pendentes vêm do plano, do MD, do template ou do JSON bruto (`layout.test.js:153-157`), nunca da reprovação do validador sobre um layout montado pelo mapa. É a rota principal e a garantia de "nunca perder conteúdo". O teste existente do agente (`layout.test.js:409-421`) cobre só a origem `agente`.
   - **Fix**: um teste de comando em que o plano do mapa resolve e o layout montado reprova na VAL-03 ou na VAL-04 (por exemplo, o catálogo marca um campo como obrigatório e o mapa não o preenche). Afirmar `estado_migracao == 'md_gerado'`, `erro == 'layout: campo obrigatório vazio: …'`, nenhum arquivo em `data/layouts/` e a contagem de pendentes.

### Major

2. **A carga do agente não é afirmada por valor (P01 e P02)** — AGT-01. `layout-agent.js:58`, `:87`. O catálogo no `system` e as linhas aprovadas dos mapas (dicas) podem sumir da requisição sem nenhum teste falhar. O agente trabalharia às cegas, sem erro. Os testes só comparam que o `system` é igual entre páginas (`layout-agent.test.js:126`).
   - **Fix**: afirmar que `body.system[0].text` contém os caminhos e campos do catálogo e que `messages[0].content` contém o JSON das dicas.
3. **O hash de entrada do EST-02 não é discriminado (S02a, S02d, S02e, S02f e S02g)** — EST-02. `layout.js:107-119`. Mudar só o texto do MD, a linha do `template-map` ou uma entrada do catálogo (módulo ou template) não refaz a página, e nenhum teste nota. A spec manda refazer nesses três casos. O layout ficaria obsoleto, e a segunda execução diria "sem mudança".
   - **Fix**: 3 testes de comando, cada um mudando só uma dessas entradas (o MD com o mesmo `hash_raw`, a linha do template, um campo do catálogo do módulo usado) e afirmando que a página é refeita e que as outras não.
4. **A chave do cache do agente não é discriminada (C04c, C04d e C04f)** — AGT-04. `layout-agent.js:204`. Trocar o modelo, as instruções ou o catálogo, ou o esquema e o esforço, continuaria devolvendo a resposta antiga. Isso derrota o propósito do cache (a spec lista modelo, instruções, MD, catálogo e mapas na chave).
   - **Fix**: um teste que mude cada componente isoladamente (`agenteConfig.modelo`, o catálogo, `effort`) e afirme `hash` diferente e nova chamada.
5. **Colunas do layout obsoletas depois de reextração (defeito achado por sonda, sem teste)** — EST-01, REP-01. `src/store/inventory-store.js:106-108` e `:231-233`. Uma página `layout_validado` cujo conteúdo muda na extração volta para `extraida` (`conteudo_alterado`), mas o `UPDATE` não limpa `origem_layout`, `arquivo_layout`, `hash_entrada_layout` nem `strings_descartadas`. A sonda (store em memória, código real) devolveu `{"estado_migracao":"extraida","origem_layout":"mapa","arquivo_layout":"data/layouts/pt-br/site-page-1.json","hash_entrada_layout":"hh","strings_descartadas":2}`. Depois de `transform` e de uma falha de layout, a página fica em `md_gerado`, com `erro: layout: requer agente: …` e **ainda com** `origem_layout: mapa` e o caminho de um arquivo obsoleto (o `reprovarLayout` só limpa as colunas quando a página estava em `layout_validado`). O CSV de inventário mostra então "origem do layout = mapa" e um caminho de layout para uma página pendente. A fase de carga lê esse CSV. A spec não diz o que fazer, e o único teste de `conteudo_alterado` parte de `md_gerado` (`test/store/paginas.test.js:77`).
   - **Fix**: limpar as colunas do layout (e `erro`) ao voltar de `layout_validado` para `extraida`, e testar o `registrarPagina` com uma página em `layout_validado`. Se o comportamento atual for o desejado, registrar a decisão numa emenda.

### Minor

6. **Motivo da última tentativa (A03c)** — AGT-03. `layout.js:178`. As duas tentativas do teste (`layout.test.js:440`, `:446-447`) reprovam com o mesmo motivo. Usar motivos diferentes e afirmar que o gravado é o da segunda.
7. **VAL-04: fronteira e ordem (V04d e V04e)** — `validator.js:13` e `:160`. Falta um teste com string de 4 caracteres (o primeiro valor tratado como trecho) e um com duas strings faltando, afirmando que o motivo cita a primeira na ordem do MD.
8. **OBS-01: top 10 e ordem (O01a e O01b)** — `layout.js:281`. Um teste com 11 ou mais motivos de contagens diferentes.
9. **Guarda de caminho do MD (E3d)** — `layout.js:72`. A guarda existe no `layout` e no `mapear` (`mapear.js:45`), mas só a do JSON bruto é testada (`layout.test.js:350`). Falta o teste de `arquivo_md` fora de `data/markdown`.
10. **E4: ordem entre a chave e o uso (lacuna de precisão)** — CLI-01, E4. Ver a tabela do CLI. Definir na spec (ou no bootstrap) se os argumentos são validados antes da chave, e testar sem `.env`.
11. **LAY-02 com `--agente` (sem teste)** — a página sem template mapeado não deve chamar o agente. Hoje a ordem do código garante (`layout.js:195`), mas nenhum teste com `--agente` e um `templatePath` sem mapa afirma `claude.corpos.length == 0`.
12. **Idioma do layout (sem teste)** — LAY-06 e o caso de borda de tradução: nenhum teste com idioma diferente de `pt-br` para o caminho de `data/layouts/<idioma>/`.
13. **Caso de borda obsoleto na spec** — `template trocado pelo agente`: a E1 tornou a situação impossível por construção (o plano não tem campo de template). Atualizar a spec.

### Lacunas de precisão da spec (⚠️P)

| # | Critério | O que falta definir |
| --- | --- | --- |
| P1 | MAP-01 | "o tipo de página a que serve": o catálogo guarda só caminho e áreas, e o design filtra `templateType: page`. Dizer se o tipo é `page` ou site/landing |
| P2 | LAY-04 | formato do motivo `requer agente: <módulo> <campo>` quando o módulo não tem mapa e nenhum campo tem conteúdo (hoje só o módulo, `plan.test.js:71`) |
| P3 | LAY-06 | contrato do arquivo: o design lista `{templatePath, layoutSections, origem, hashes}`, e o arquivo traz também `pagina` e `origens` (`layout.test.js:163-174`) |
| P4 | E4 / CLI-01 | precedência entre a cobrança da chave e a validação dos argumentos |
| P5 | MAP-06 | "`usos = 0`" vale para o `mapa-modulos.csv`. Para o de campos (`blocos`) e o de templates (`paginas`) a spec é omissa |
| P6 | MAP-05 | ordem das linhas do `mapa-templates.csv`: só o `mapa-modulos.csv` tem ordem na spec (MAP-03). O design usa páginas e depois o nome |
| P7 | Caso de borda | "template trocado pelo agente" é obsoleto depois da E1 |

---

## Planos de correção

Fix tasks propostas (a executar por um implementador, depois re-verificar; máximo de 3 rodadas):

- **F1 (Critical)**: teste de comando em que o mapa resolve e o validador reprova (V06a).
- **F2 (Major)**: asserções por valor do catálogo e das dicas na requisição ao agente (P01, P02).
- **F3 (Major)**: três testes de EST-02 (MD, linha do `template-map`, catálogo) (S02a, S02d, S02e, S02f, S02g).
- **F4 (Major)**: testes de chave do cache por modelo, `system` e esquema/esforço (C04c, C04d, C04f).
- **F5 (Major)**: limpar as colunas do layout na volta para `extraida`, com teste (defeito 5).
- **F6 (Minor)**: testes para A03c, V04d, V04e, O01a, O01b, E3d, LAY-02 com `--agente`, idioma. Emenda da spec para P1 a P7 (o orquestrador decide, a spec não é editada sem perguntar).

---

## Atualização da rastreabilidade

| Requisito | Status anterior | Novo status |
| --- | --- | --- |
| MAP-02, MAP-03, MAP-04, MAP-05, MAP-07, MAP-08, MAP-09 | Pendente | ✅ Verificado |
| MAP-01, MAP-06 | Pendente | ✅ Verificado (com lacuna de precisão P1 e P5) |
| LAY-01, LAY-03, LAY-05, VAL-01, VAL-02, VAL-03, VAL-05, VAL-07 | Pendente | ✅ Verificado |
| LAY-02, LAY-04, LAY-06, VAL-04, VAL-06 | Pendente | ❌ Precisa de correção (F1, F6) |
| AGT-02, AGT-05, AGT-06, EST-03, REP-01, REP-02, SEG-01, SEG-02, SEG-03, CLI-02 | Pendente | ✅ Verificado |
| AGT-01, AGT-03, AGT-04, EST-01, EST-02, OBS-01, CLI-01 | Pendente | ❌ Precisa de correção (F2 a F6) |

(A tabela de `spec.md` não foi editada por este verificador.)

---

## Resumo

**Overall**: ❌ Not Ready

**Checagem ancorada na spec**: 39/39 critérios e 4/4 emendas com evidência; 13 critérios e a E4 com lacuna; 7 lacunas de precisão
**Sensor**: 98/115 mutações mortas (17 sobreviventes)
**Gate**: 547 passando, 0 falhando, `exit=0` (371 antes da feature, +176)

**O que funciona**: o gate; os motivos, os códigos de saída, as colunas e os estados afirmados pelos testes batem com a spec onde ela define o resultado; a auditoria de escrita e a máscara da chave resistiram a todas as mutações; o `aprovar-mapas` é tudo ou nada de fato; o retry e a parada em 401 estão presos por valor; as 4 emendas têm teste, inclusive a E3 (nenhuma string do bruto entra).

**Problemas**: ver as lacunas ranqueadas. O principal é a ligação do validador no caminho do mapa sem teste de comando (Critical), seguido pela carga do agente, pelo hash do EST-02 e pela chave do cache do AGT-04.

**Próximos passos**: executar F1 a F5, decidir sobre as emendas de precisão (F6) e pedir a rodada 2 de verificação.

---
---

# Rodada 2

**Data**: 2026-11-30
**Intervalo de commits**: `e2ef28c..1ee55a4` (a rodada 1 cobriu `61f0e4a..e2ef28c`). Em `5aba0cb..HEAD`: `0eb498c` (lições), `530103a` e `1ee55a4` (emenda E5), e as correções F1 a F8 em `837204f`, `d281355`, `fd4f542`, `e60ebbb`, `5f621ff`, `b4c70c8`, `58dfefc` e `2ce6981`.
**Superfície nova**: 9 arquivos (+441 −7). Só 2 de produção: `src/store/inventory-store.js` (F5: o `UPDATE` de `atualizarPagina` limpa `origem_layout`, `arquivo_layout`, `hash_entrada_layout`, `strings_descartadas` e `erro`) e `cli.js` (F7: `layoutPedeChave` só pede a chave com `--agente` e `--limite` inteiro positivo). O resto são testes.
**Verificador**: sub-agente independente, mesmas regras da rodada 1 (sem `.env`, sem `data/`, sem rede, árvore real intocada, mutações numa worktree nova criada do HEAD e removida ao fim)

## Veredito da rodada 2: PASS ✅ (com 2 lacunas Minor abertas)

| Verificação | Resultado |
| --- | --- |
| Gate | 567 passando, 0 falhando, 0 pulados, `exit=0` (547 na rodada 1, +20) |
| Mutantes sobreviventes da rodada 1 | 17/17 mortos (V06a, P01, P02, S02a, S02d, S02e, S02f, S02g, C04c, C04d, C04f, A03c, V04d, V04e, E3d, O01a, O01b) |
| Amostra dos 98 mortos (26, de VAL-04, VAL-07, E1, MAP-06, MAP-08, AGT-05, SEG-02, E3, auditoria de escrita, EST-02, AGT-04, LAY-01) | 26/26 continuam mortos: as correções não enfraqueceram nada |
| Mutações novas nos trechos alterados (F2 a F7) | 23 injetadas: 21 mortas, 2 sobreviventes (N14 e N22, Minor) |
| `cli.js` real | `layout --agente` sem `--limite` e com `--limite` inválido mostram o uso (exit 1), sem a mensagem da chave. `--limite 3` sem `.env` cobra a chave (exit 1) |
| E5 e `tasks.md` | P1 a P7 cobertas pela E5. `tasks.md` coerente |
| Lacunas | 0 Critical, 0 Major, 2 Minor novas + 3 Minor remanescentes da rodada 1 (ver abaixo) |

## Gate

`npm test; echo "exit=$?"` → `tests 567`, `pass 567`, `fail 0`, `cancelled 0`, `skipped 0`, `exit=0`. Nenhum teste removido (547 → 567). A suíte da worktree de mutação também saiu com `exit=0` antes da primeira mutação.

## Sensor da rodada 2

66 mutações em worktree nova (`git worktree add --detach … HEAD`, removida ao fim; a árvore real ficou limpa, `git status --short` vazio).

### Os 17 sobreviventes da rodada 1: todos mortos

| Mutante | Critério | Teste que agora mata | Resultado |
| --- | --- | --- | --- |
| V06a | VAL-06, LAY-06 | `test/commands/layout.test.js:268` `deepEqual(reprovada, {estado_migracao:'md_gerado', erro:'layout: campo obrigatório vazio: cortex/modules/hero subtitulo', origem_layout:null, …})` e arquivo inexistente | ✅ Morto |
| P01 | AGT-01 | `test/agent/layout-agent.test.js:190-203` `deepEqual(JSON.parse(texto.slice(texto.indexOf('[{"caminho"'))), [{caminho:'cortex/modules/cta', campos:[…]}, …])` | ✅ Morto |
| P02 | AGT-01 | `layout-agent.test.js:205-214` `includes('(dica): {"antigo/modules/banner":{"campos":{"foto":"imagem_fundo","titulo":"titulo"},"destino":"cortex/modules/hero"},…}\n')` | ✅ Morto |
| S02a | EST-02 | `layout.test.js:394` muda só o MD (mesmo `hash_raw`); refaz só a página 1 e `hashes.md == sha256(novoMd)` | ✅ Morto |
| S02d | EST-02 | `layout.test.js:413` muda só a área do `template-map`; refaz só a página 20 | ✅ Morto |
| S02e, S02f, S02g | EST-02 | `layout.test.js:429` muda um campo do módulo do catálogo e depois as áreas do template; cada mudança refaz só a página que usa a entrada | ✅ Mortos |
| C04c, C04d, C04f | AGT-04 | `layout-agent.test.js:221-244` varia só modelo, só catálogo do `system` e só o esforço: `hashes.size == 4`, nova chamada a cada variação, e o corpo difere só no componente | ✅ Mortos |
| A03c | AGT-03 | `layout.test.js:645-657` motivos diferentes (`…foto.alt` e `…foto.src`); o erro da página é `'layout: agente: conteúdo perdido: widgets.galeria.foto.src'` | ✅ Morto |
| V04d | VAL-04 | `test/layout/validator.test.js:154` string de 4 caracteres pode ser trecho; uma de 3 só por igualdade | ✅ Morto |
| V04e | VAL-04 | `validator.test.js:170` duas strings faltando: o motivo cita `….corpo` (a primeira na ordem do MD) | ✅ Morto |
| E3d | E3 | `layout.test.js:309` `arquivo_md` fora de `data/markdown` (`fora.md` e `data/fora.md` existentes) → `'layout: MD inválido: fora de data/markdown'` | ✅ Morto |
| O01a, O01b | OBS-01 | `layout.test.js:332` 11 motivos: `linhas.length == 10`, as 2 primeiras `3 ×` e `2 ×` e o resto `1 ×` | ✅ Mortos |

### Amostra dos mortos da rodada 1 (26/26 continuam mortos)

V04a, V04b, V04c, V04f (VAL-04); V07a (VAL-07); E1b, E1c, E1f (E1); M06a, M06c (MAP-06); M08a, M08d (MAP-08); R05a, R05f, R05i (AGT-05); K02a, K02b (SEG-02); E3a, E3b (E3); W01, W02 (auditoria de escrita); S02b, S02c (EST-02); C04a, C04e (AGT-04); L01a (LAY-01).

### Mutações novas

| Id | Alvo | Mutação | Resultado |
| --- | --- | --- | --- |
| N01 | F5, `inventory-store.js` | `UPDATE` sem `origem_layout = NULL` | ✅ Morto (`paginas.test.js:197`) |
| N02 | F5 | sem `arquivo_layout = NULL` | ✅ Morto (`paginas.test.js:197`) |
| N03 | F5 | sem `hash_entrada_layout = NULL` | ✅ Morto (`paginas.test.js:197`) |
| N04 | F5 | sem `strings_descartadas = NULL` | ✅ Morto (`paginas.test.js:197`) |
| N05 | F5 | sem `erro = NULL` | ✅ Morto (`paginas.test.js:215`) |
| N06 | F5 | sem nenhuma limpeza (estado da rodada 1) | ✅ Morto (`paginas.test.js:197` e `:215`) |
| N07 | F7, `cli.js` | `layoutPedeChave` sempre verdadeiro | ✅ Morto (`cli.test.js` CLI-01, SEG-01/CLI-02, E5) |
| N08 | F7 | sempre falso | ✅ Morto (`cli.test.js:122`, `:144`, E5) |
| N09 | F7 | sem a regex do inteiro positivo | ✅ Morto (`cli.test.js:158`) |
| N10 | F7 | sem exigir `--agente` | ✅ Morto (`cli.test.js:106`) |
| N11 | F7 | regex `/^\d+$/` (aceita 0) | ✅ Morto (`cli.test.js:158`) |
| N12 | F7 | `parseArgs` estrito no `cli.js` | ✅ Morto (`cli.test.js:158`) |
| N13 | F7 | CLI nunca pede a chave ao bootstrap | ✅ Morto (`cli.test.js:122`, `:144`, E5) |
| N14 | F3, `layout.js:116` | hash do catálogo do módulo de `temaNovo` copiado ignorado (`usados[modulo] = null`) | ❌ **Sobreviveu** |
| N15 | F2, `layout-agent.js` | dicas sempre `{}` | ✅ Morto (`layout-agent.test.js:205`) |
| N16 | F6, `proposer.js:205` | ordem dos templates por texto (9 antes de 10) | ✅ Morto (`proposer.test.js:187`) |
| N17 | F6, `mapear.js:29` | templates fora do escopo não zeram `paginas` | ✅ Morto (`mapear.test.js:212`) |
| N18 | F6, `mapear.js:28` | campos fora do escopo não zeram `blocos` | ✅ Morto (`mapear.test.js:212`) |
| N19 | F6, `validator.js:13` | `TAMANHO_CURTO` 3 → 2 | ✅ Morto (`validator.test.js:154` e o teste antigo de 3 caracteres) |
| N20 | F6, `layout.js:33` | resumo com 9 motivos | ✅ Morto (`layout.test.js:347`) |
| N21 | F6 | resumo com 11 motivos | ✅ Morto (`layout.test.js:347`) |
| N22 | F6, `mapear.js:45` | guarda `MD fora de data/markdown` do **`mapear`** desligada | ❌ **Sobreviveu** |
| N23 | F6, `layout.js:125` | layout sempre na pasta `pt-br` | ✅ Morto (`layout.test.js:354`) |

**Resultado**: 17/17 + 26/26 + 21/23 = **64/66 mortas, 2 sobreviventes** (N14 e N22). Os dois são Minor (abaixo).

## `cli.js` real (CLI-01, CLI-02, E4, E5/P4)

Pasta temporária no scratchpad com cópia de `config/`, sem `.env`, sem `data/`, com `ANTHROPIC_API_KEY` e `HUBSPOT_TOKEN` fora do ambiente. Nenhuma pasta `data/` foi criada.

| Comando | Saída (stderr) | Código |
| --- | --- | --- |
| `layout --agente` | `--agente exige --limite <n>` + `Uso: npm run layout [-- --agente] [--limite <n>]` | 1 ✅ (sem a mensagem da chave) |
| `layout --agente --limite 0` | `--limite precisa ser um inteiro positivo: 0` + uso | 1 ✅ |
| `layout --agente --limite abc` | `--limite precisa ser um inteiro positivo: abc` + uso | 1 ✅ |
| `layout --agente --limite 1.5` | `--limite precisa ser um inteiro positivo: 1.5` + uso | 1 ✅ |
| `layout --agente --limite -3` | mensagem do `parseArgs` do Node (`Option '--limite' argument is ambiguous. …`) + uso | 1 ✅ (sem a chave) |
| **`layout --agente --limite 3`** (sem `.env`) | `ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.` | 1 ✅ |
| `layout --limite 3` | `--limite só vale com --agente` + uso | 1 ✅ |
| `layout --foo` | `Unknown option '--foo'` + uso | 1 ✅ |
| `layout` (CLI-02) | `layout: não encontrado: config/module-map.json, config/template-map.json. Rode npm run aprovar-mapas antes.` | 1 ✅ |
| `layout --agente --limite 3` (com `.env` de chave falsa, CLI-02) | a mesma mensagem de CLI-02 | 1 ✅ |
| `layout --agente` (com `.env` de chave falsa) | `--agente exige --limite <n>` + uso | 1 ✅ |

A divergência da rodada 1 (a chave era cobrada antes do uso) foi corrigida e está presa pelos testes `cli.test.js:158` (6 casos sem `.env`, mais o do `--limite -3`) e `cli.test.js:183` (a chave só é cobrada com `--limite` correto, nas formas `--limite 3` e `--limite=3`).

## E5, `tasks.md` e releitura por amostragem

**P1 a P7 cobertas pela E5** (`spec.md:243-252`): P1 (MAP-01: só templates de página, o "tipo de página" é esse), P2 (LAY-04: `requer agente: <módulo>` sem campo com conteúdo), P3 (LAY-06: o arquivo traz `pagina`, `templatePath`, `layoutSections`, `origens`, `origem`, `hashes`), P4 (argumentos antes da chave, e o `cli.js` confere), P5 (MAP-06: `usos`, `blocos`, `paginas` zerados, e `mapear.test.js:212` confere nos 3 CSVs), P6 (MAP-05: ordem decrescente de `paginas` e, no empate, pelo template legado, e `proposer.test.js:187` confere), P7 (caso de borda riscado em `spec.md:191`). Mais a regra de EST-01, EST-02 e REP-01 (limpeza na reextração), que o código e os testes de F5 confirmam. O cabeçalho da spec ganhou "E1 a E5".

**`tasks.md`**: um só `## Tarefas` (linha 84), 24 tarefas T1 a T24, 102 `[x]` e 0 `[ ]`. Coerente. As tarefas F1 a F8 não aparecem no `tasks.md`; os commits delas estão no log.

**Releitura por amostragem dos critérios mexidos**:

| Critério | Evidência da rodada 2 | Resultado |
| --- | --- | --- |
| EST-01 | `test/store/paginas.test.js:197` e `:215` `deepEqual(colunasDoLayout(store), {estado:'extraida', origem_layout:null, arquivo_layout:null, hash_entrada_layout:null, strings_descartadas:null, erro:null})`, partindo de `layout_validado` e de `md_gerado` com erro; evento `de:'layout_validado', para:'extraida', detalhe:'conteudo_alterado'` | ✅ (a lacuna Major da rodada 1 fechou) |
| EST-02 | `layout.test.js:394`, `:413`, `:429` (MD, `template-map`, módulo e template do catálogo); `:215-224` e `:312-314` da rodada 1 | ✅ (ressalva N14) |
| AGT-01 | `layout-agent.test.js:190`, `:205` (catálogo e dicas por valor); `layout.test.js:668` `claude.corpos.length == 0` para o template sem mapa com `--agente` (LAY-02) | ✅ |
| AGT-03 | `layout.test.js:645` o erro da página é o motivo da última tentativa; `_reprovados` com `[1, '…alt'], [2, '…src']` | ✅ |
| AGT-04 | `layout-agent.test.js:221` variação isolada de modelo, `system` e esforço | ✅ |
| OBS-01 | `layout.test.js:332` 10 de 11 motivos, em ordem decrescente de contagem | ✅ |
| CLI-01 | `cli.test.js:158` e `:183`, e a execução real acima | ✅ |
| VAL-04 | `validator.test.js:154`, `:170` (fronteira 3 e 4; primeira string perdida na ordem do MD) | ✅ |
| VAL-06 | `layout.test.js:268` o validador do caminho do mapa reprova e nada é gravado; a página 5 continua validada | ✅ (a lacuna Critical fechou) |
| LAY-06 | `layout.test.js:354` `arquivo_layout == 'data/layouts/en/site-page-30.json'` e a pasta `pt-br` não existe | ✅ |
| MAP-05, MAP-06 | `proposer.test.js:187`, `mapear.test.js:212` | ✅ |

## Lacunas restantes, ranqueadas

**Critical**: nenhuma.
**Major**: nenhuma.

**Minor**:
1. **N14: hash de entrada ignora o catálogo do módulo de `temaNovo` copiado** — EST-02. `src/commands/layout.js:116` (`else if (classe === CLASSES.TEMA_NOVO) usados[modulo] = …`). Mudar só os campos de um módulo `cortex` copiado sem mudança não refaz a página, e o `validarLayout` confere esses campos no catálogo (VAL-03). A spec manda refazer pela mudança das "entradas do catálogo que ela usa". O teste de `layout.test.js:429` cobre o módulo mapeado e o template, não o copiado. Fix: um caso com um bloco `cortex` copiado e a mudança de um campo dele.
2. **N22: guarda de caminho do MD no `mapear` sem teste** — `src/commands/mapear.js:45`. A guarda do `layout` ganhou teste (`layout.test.js:309`), a do `mapear` não. Fix: teste de `arquivo_md` fora de `data/markdown` no `mapear` (a página fica fora da proposta, com `MD fora de data/markdown` no resumo).
3. **O arquivo de layout antigo fica em disco** depois da reextração (F5 limpa só as colunas do banco). `data/layouts/<idioma>/<tipo>-<id>.json` obsoleto continua lá até a página ser refeita. O CSV já não aponta para ele (coluna limpa), então a fase de carga, que lê o CSV, não o usa. Não é defeito da spec (a E5 fala só das colunas). Registrar na carga: ignorar arquivos sem página em `layout_validado`.
4. **Sem teste para `--limite -3` por espaço no `layout.run`**: o `parseArgs` do Node recusa o valor com traço e a mensagem é a dele (`Option '--limite' argument is ambiguous…`), não a do `layout.js`. `cli.test.js:158` cobre o resultado (uso e exit 1). Aceitável, só o texto da mensagem difere.
5. **Duplicação** de `dentroDe` (`mapear.js` e `layout.js`) e de `ordenarChaves`/`jsonCanonico` (`approve.js` e `inventory-store.js`): dívida baixa, sem efeito no comportamento.

## Lições (rodada 2)

Os mutantes N14 e N22 repetem lições já registradas (mesma regra de "cada entrada do hash" e "cada guarda de caminho, em cada comando"), na mesma feature. O `lessons.py` conta recorrência por features distintas, então nada a promover. Nenhuma lição nova (nenhuma falha de critério, nem lacuna de precisão, nem SPEC_DEVIATION nova na rodada 2).

## Resumo da rodada 2

**Overall**: ✅ Ready, com 2 lacunas Minor abertas (N14 e N22) que não bloqueiam
**Checagem ancorada na spec**: 39/39 critérios e 4/4 emendas (E1 a E4) com evidência, mais a E5. As 7 lacunas de precisão da rodada 1 estão cobertas pela E5. Os 13 critérios com ressalva da rodada 1 foram refeitos nos pontos mexidos e passam, salvo a ressalva N14 em EST-02.
**Sensor**: 64/66 mutações mortas (17/17 sobreviventes da rodada 1, 26/26 da amostra, 21/23 das novas)
**Gate**: 567 passando, 0 falhando, `exit=0`

---

## Fechamento depois da rodada 2 (orquestrador, sem nova verificação independente)

A rodada 2 deu PASS, com 2 mutantes Minor sobreviventes (N14 e N22). Fechei os dois com testes novos, sem mudar código de produção, e confirmei numa worktree descartável que cada teste mata o seu mutante. Nenhum Verifier independente conferiu esse fechamento, como na Fase 1.

| Mutante | Teste novo | Resultado |
| --- | --- | --- |
| N14: hash de entrada sem o módulo do tema novo copiado (`layout.js`, `usados[modulo] = null`) | `test/commands/layout.test.js`: "EST-02: mudar um campo do módulo do tema novo copiado sem mudança refaz só a página que o copia" | morto |
| N22: guarda "MD fora de data/markdown" do `mapear` desligada | `test/commands/mapear.test.js`: "E3: arquivo_md fora de data/markdown deixa a página fora da proposta, mesmo que o arquivo exista" | morto |

Gate depois do fechamento: 569 testes, 0 falhando, exit=0.

As 3 lacunas Minor restantes da rodada 2 não bloqueiam e ficam registradas:
- o arquivo de layout antigo continua em disco depois da reextração (a fase de carga deve ignorar arquivos sem página em `layout_validado`);
- o texto de `--limite -3` (com espaço) vem do `parseArgs` do Node;
- `dentroDe`, `ordenarChaves` e `jsonCanonico` estão duplicadas.

