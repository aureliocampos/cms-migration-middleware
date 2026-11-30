# LESSONS — auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Specify/Design)

Corroborated across multiple features. Safe to apply as guidance.

### L-001 — Teste o valor exato de cada fronteira numérica da spec (o último aceito e o primeiro rejeitado), não só valores bem acima ou abaixo.
- signal: `surviving_mutant` · recurrence: 2 feature(s) · scope: `core/hubspot-client` · harmful: 0
- features: fase-0-validacao-api, fase-2-transformacao-layout
- evidence: M14 src/core/hubspot-client.js:87 (HSC-08) (core/hubspot-client) (+1 more)
- last seen: 2026-11-30T03:00:38Z

## Candidates (under observation — do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-002 — Quando a spec abre uma exceção de status para um único alvo, teste que os demais alvos não herdam a exceção.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `scripts` · harmful: 0
- features: fase-0-validacao-api
- evidence: M30 scripts/fase0/check-token.js:18 (TOK-02) (scripts)
- last seen: 2026-11-27T20:35:26Z

### L-003 — Quando a spec exige um comportamento de todos os comandos, teste a execução direta de cada comando, não só a função compartilhada.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `scripts` · harmful: 0
- features: fase-0-validacao-api
- evidence: M48 scripts/fase0/amostras.js:17 (CFG-02) (scripts)
- last seen: 2026-11-27T20:35:26Z

### L-004 — Todo caso de borda da spec que define um texto de saída precisa de um teste que procure esse texto literal.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `report` · harmful: 0
- features: fase-0-validacao-api
- evidence: Caso de borda 'nenhuma estrutura de conteúdo' — src/report/field-report.js:189 (report)
- last seen: 2026-11-27T20:35:26Z

### L-005 — Valide headers HTTP pelo formato estrito da RFC antes de usar Date.parse, que aceita valores como -1 e 1.5.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `core/hubspot-client` · harmful: 0
- features: fase-0-validacao-api
- evidence: HSC-08 src/core/hubspot-client.js:81 (core/hubspot-client)
- last seen: 2026-11-27T20:35:26Z

### L-006 — Guarde a mensagem original da API num campo próprio do erro, além da mensagem composta, e teste o valor literal.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `core/hubspot-client` · harmful: 0
- features: fase-0-validacao-api
- evidence: HSC-09 src/core/hubspot-client.js:172 (core/hubspot-client)
- last seen: 2026-11-27T20:35:26Z

### L-007 — Quando dois critérios definem a mesma linha de log, documente qual prevalece e teste a linha exata.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `core/logging` · harmful: 0
- features: fase-0-validacao-api
- evidence: HSC-13 test/core/hubspot-client.test.js:250 (core/logging)
- last seen: 2026-11-27T20:35:26Z

### L-008 — Em tabelas agrupadas, documente no código e fixe no teste se a ordenação é global ou por grupo.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `report` · harmful: 0
- features: fase-0-validacao-api
- evidence: REL-14 src/report/field-report.js:271 (report)
- last seen: 2026-11-27T20:35:26Z

### L-009 — Leia o .env com util.parseEnv em vez de process.loadEnvFile, para não alterar process.env nem aceitar token vindo do shell.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `core/config` · harmful: 0
- features: fase-0-validacao-api
- evidence: SPEC_DEVIATION src/core/config.js:15 (core/config)
- last seen: 2026-11-27T20:35:26Z

### L-010 — Quando um guarda de tipo rejeita várias formas de entrada, teste cada forma rejeitada (null, array, escalar), não só uma.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `report` · harmful: 0
- features: fase-0-validacao-api
- evidence: N2 src/report/field-report.js:43 (report)
- last seen: 2026-11-27T20:39:02Z

### L-011 — Quando a spec distingue ausente de vazio, teste o caso vazio ou nulo junto com o ausente.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `report` · harmful: 0
- features: fase-0-validacao-api
- evidence: N8 src/report/field-report.js:260 (report)
- last seen: 2026-11-27T20:39:02Z

### L-012 — Para cada regra de ordem entre arquivo e estado, injete uma falha na escrita do arquivo e confira que o estado não mudou.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `commands` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: M38 src/commands/extract.js:124-130 (EST-03) (commands)
- last seen: 2026-11-28T16:29:25Z

### L-013 — Numa lista de chaves permitidas, teste cada chave com uma string direta sob ela, sem outra chave permitida no caminho.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `transform` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: M11 test/transform/coverage.test.js:39-43 (VER-04) (transform)
- last seen: 2026-11-28T16:29:25Z

### L-014 — Quando várias entradas compartilham um recurso checado uma vez, afirme também as contagens do resumo, não só as chamadas à API.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `commands` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: M40 test/commands/extract.test.js:165-168 (OBS-01) (commands)
- last seen: 2026-11-28T16:29:25Z

### L-015 — Quando a spec manda tratar uma entrada como inválida, defina na spec o valor gravado e o motivo exatos.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-1 spec.md casos de borda (caminho com . ou ..) (spec)
- last seen: 2026-11-28T16:29:25Z

### L-016 — Uma verificação de round-trip deve montar o valor esperado por um caminho independente da função que gera a saída.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `transform` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-2 VER-01, src/commands/transform.js:85 (transform)
- last seen: 2026-11-28T16:29:25Z

### L-017 — Quando a spec agrupa estados sob um rótulo como ausente ou não encontrado, liste na spec quais valores entram.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-3 MD-02 modulos_ausentes, src/transform/to-markdown.js:150 (spec)
- last seen: 2026-11-28T16:29:25Z

### L-018 — Para cada total de relatório, defina na spec se ele conta itens distintos ou ocorrências.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `report` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-4 REP-03 totais, src/store/inventory-store.js:203-206 (report)
- last seen: 2026-11-28T16:29:25Z

### L-019 — Quando a spec define uma saída derivada ou um resumo, liste na spec as exclusões e as categorias exibidas.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-5 MD-03 parte legível e OBS-01 resumo, src/transform/to-markdown.js:153-155 (spec)
- last seen: 2026-11-28T16:29:25Z

### L-020 — Carregue a configuração específica de uma fase sob demanda, para não quebrar comandos de fases anteriores que não a usam.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `core/config` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPEC_DEVIATION src/core/bootstrap.js:301-303 (core/config)
- last seen: 2026-11-28T16:29:25Z

### L-021 — Ao classificar uma referência por formato, trate qualquer esquema de URI fora da lista aceita como formato não reconhecido e teste um esquema fora da lista.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `extract` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: DEP-11 src/extract/dependencies.js:96-109 (rodada 2, lacuna 1) (extract)
- last seen: 2026-11-28T19:09:41Z

### L-022 — Teste pelo comando que ele repassa à camada de dados cada parâmetro de configuração, sem depender de um valor padrão que esconda a omissão.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `commands` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: R01-c src/commands/report.js:21 (REP-01) (commands)
- last seen: 2026-11-28T19:09:41Z

### L-023 — Quando uma regra de exclusão vale para um critério, diga na spec se ela vale também para as colunas e totais derivados dele.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-6 REP-01 folhas de estilo com problema, src/store/inventory-store.js:284-293 (spec)
- last seen: 2026-11-28T19:09:41Z

### L-024 — Numa emenda que fixa o comportamento atual, confira cada valor do texto contra o código e os testes antes de aprovar.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: SPG-7 E5 caminho inválido, src/extract/dependencies.js:47 (spec)
- last seen: 2026-11-28T19:09:41Z

### L-025 — Ao testar um regex que reconhece uma gramática, inclua casos com maiúsculas e com cada classe de caractere permitida, não só exemplos minúsculos de letras.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `extract` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: D11-l e D11-o src/extract/dependencies.js:82 (DEP-11, rodada 3) (extract)
- last seen: 2026-11-28T19:19:48Z

### L-026 — Quando uma verificação compara uma lista de campos da spec, teste a divergência de cada campo numa tabela, não só de alguns.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `transform` · harmful: 0
- features: fase-1-inventario-extracao
- evidence: OLD-h src/transform/md-verify.js:35 (VER-01, rodada 3) (transform)
- last seen: 2026-11-28T19:19:48Z

### L-027 — Teste no comando, para cada origem do resultado (mapa e agente), que um resultado reprovado pelo validador não é gravado nem avança o estado.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutante V06a, src/commands/layout.js:215 (layout)
- last seen: 2026-11-30T03:00:38Z

### L-028 — Afirme por valor cada parte do contexto que a spec manda enviar a um serviço externo, não só a forma do corpo da requisição.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `agent` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutantes P01 e P02, src/agent/layout-agent.js:58 e :87 (agent)
- last seen: 2026-11-30T03:00:38Z

### L-029 — Para cada entrada que compõe um hash de invalidação, teste que mudar só essa entrada refaz o item e que as outras não são refeitas.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutantes S02a, S02d, S02e, S02f e S02g, src/commands/layout.js:119 (layout) (+1 more)
- last seen: 2026-11-30T03:18:52Z

### L-030 — Para cada componente da chave de um cache, teste que mudar só esse componente gera uma nova chamada.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `agent` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutantes C04c, C04d e C04f, src/agent/layout-agent.js:204 (agent)
- last seen: 2026-11-30T03:00:38Z

### L-031 — Quando várias tentativas podem falhar, use motivos diferentes em cada uma e afirme qual deles é gravado.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutante A03c, src/commands/layout.js:178 (layout)
- last seen: 2026-11-30T03:00:38Z

### L-032 — Quando a spec manda reportar o primeiro item de uma ordem, teste com dois itens falhando e afirme que o reportado é o primeiro.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutante V04e, src/layout/validator.js:160 (layout)
- last seen: 2026-11-30T03:00:38Z

### L-033 — Quando a spec limita um resumo aos N mais frequentes ou fixa a ordem dele, teste com mais de N itens de contagens diferentes.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutantes O01a e O01b, src/commands/layout.js:281 (layout)
- last seen: 2026-11-30T03:00:38Z

### L-034 — Para cada guarda que impede ler fora da pasta permitida, teste com um caminho que escapa da pasta, em cada comando que tem a guarda.
- signal: `surviving_mutant` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: mutante E3d, src/commands/layout.js:72 (layout) (+1 more)
- last seen: 2026-11-30T03:18:52Z

### L-035 — Quando a spec exige uma credencial só com uma flag e também validação de argumentos, defina qual vem primeiro e teste a ordem sem a credencial.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `cli` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: E4 e CLI-01, cli.js:25-31, execução real de layout --agente sem .env (cli)
- last seen: 2026-11-30T03:00:38Z

### L-036 — Quando a spec define um motivo com partes variáveis, defina o formato para o caso em que uma das partes não existe.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: LAY-04, test/layout/plan.test.js:71 (layout)
- last seen: 2026-11-30T03:00:38Z

### L-037 — Quando a spec lista os atributos que um catálogo deve guardar, defina os valores possíveis de cada um, para o design não os reduzir a um filtro.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `catalog` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: MAP-01, src/catalog/catalog.js (templates guardam só caminho e áreas) (catalog)
- last seen: 2026-11-30T03:00:38Z

### L-038 — Quando uma emenda muda o contrato de uma etapa, revise na spec os casos de borda que dependiam do contrato antigo.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: caso de borda template trocado pelo agente, spec.md (obsoleto depois da E1) (spec)
- last seen: 2026-11-30T03:00:38Z

### L-039 — Ao voltar um item a um estado anterior por mudança de conteúdo, limpe os campos derivados das etapas seguintes e teste o relatório desse item.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `store` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: EST-01 e REP-01, sonda do verificador, src/store/inventory-store.js:232 (store)
- last seen: 2026-11-30T03:00:39Z

### L-040 — Em validação de forma, aceite a referência por identificador quando a spec manda copiar o bloco com a mesma referência e ele não tem caminho.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `layout` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: SPEC_DEVIATION src/layout/validator.js:177 (layout)
- last seen: 2026-11-30T03:00:39Z

### L-041 — Ao listar no design o que se envia a um modelo, inclua tudo de que ele precisa para escrever referências válidas, como quais campos são listas.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `agent` · harmful: 0
- features: fase-2-transformacao-layout
- evidence: SPEC_DEVIATION src/agent/layout-agent.js:45 (agent)
- last seen: 2026-11-30T03:00:39Z

## Quarantined (failed when applied — ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
