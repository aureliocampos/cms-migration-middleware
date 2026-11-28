# Fase 0 — Validação da API: validação

**Data:** 2026-11-27
**Spec:** [spec.md](spec.md) (61 critérios + 4 casos de borda)
**Intervalo de commits:** `c5eba0b..e30b8f8` no branch `fase-0/validacao-api` (26 commits)
**Verifier:** sub-agente independente (autor ≠ verifier), modo evidence-or-zero
**Restrições respeitadas:** o `.env` e os JSONs de `data/` não foram lidos; nenhuma chamada ao HubSpot; nenhum `npm run fase0:*` fora dos testes; a árvore real não foi alterada (só este arquivo e o registro de lições). As mutações rodaram numa cópia descartável (`git archive HEAD`), apagada no fim.

## Veredito atual (iteração 2 de 3): ✅ PASS

**Intervalo re-verificado:** `a789661..224f989` (só `224f989`, que muda apenas `test/report/field-report.test.js`).

F7 e F8 foram fechadas. Os mutantes N2 e N8 agora morrem, e os 2 mutantes novos (N9 e N10) também morrem. Gate: 132/132. Sensor: 4/4 mortos. As lacunas de precisão da spec (HSC-08 `Date.parse`, HSC-09, HSC-13, REL-14) continuam **pendentes de decisão do usuário** e ficam fora do veredito. Detalhes na seção [Iteração 2](#iteração-2-re-verificação).

## Veredito da iteração 1: ❌ FAIL (Minor)

**Intervalo re-verificado:** `e30b8f8..a789661` (`5b76053` e `a789661`).

As lacunas F1 a F4 e a página `null` foram fechadas. Os mutantes M14, M30 e M48 agora morrem. Restam 2 mutantes novos sobreviventes no código de `5b76053` (N2 e N8). Os dois são Minor e se resolvem com uma asserção cada. Gate: 132/132. Sensor: 11/13 mortos. As lacunas de precisão da spec (HSC-08 `Date.parse`, HSC-09, HSC-13, REL-14) continuam **pendentes de decisão do usuário** e não contam como falha de implementação. Detalhes na seção [Iteração 1](#iteração-1-re-verificação).

## Veredito da iteração 0: ❌ FAIL (sem falha de gate; 3 mutantes sobreviventes e 1 caso de borda não atendido)

| Item | Resultado |
| --- | --- |
| Checagem ancorada na spec | 55/61 critérios confirmados contra o resultado da spec. 6 com ressalva: 4 lacunas de precisão da spec (HSC-08, HSC-09, HSC-13, REL-14) e 3 com mutante sobrevivente (HSC-08, TOK-02, CFG-02). Nenhum critério sem evidência |
| Casos de borda | 3/4. O caso "três estruturas ausentes → `nenhuma estrutura de conteúdo`" não está implementado nem testado |
| Gate | `npm test`: 125 testes, 125 passaram, 0 falharam, 0 pulados. JSONs de config válidos |
| Sensor | 48 mutantes injetados, 45 mortos, 3 sobreviventes (M14, M30, M48) |

A implementação está correta em todos os caminhos críticos pedidos: política de métodos, fixação de origem, máscara do token, espera do 429, 404 × indeterminado, recusa de `.`/`..` e de IDs não numéricos, códigos de saída, determinismo e máscara do relatório. Todos os mutantes nesses alvos foram mortos. O FAIL vem de três testes que não discriminam um comportamento definido pela spec e de um texto literal de caso de borda que não existe no código.

---

## Conclusão das tarefas

| Tarefa | Status | Commit | Observação |
| --- | --- | --- | --- |
| T1 | ✅ | `8245728` | — |
| T2 | ✅ | `c00a10d` | — |
| T3 | ✅ | `752a16d` | `SPEC_DEVIATION` em `src/core/config.js:15` (avaliado abaixo) |
| T4 | ✅ | `7d0f723` | — |
| T5 | ✅ | `106c853` + S1 `9373b7f`, S2 `69086d8` | — |
| T6 | ✅ | `1e21280` | — |
| T7 | ✅ | `1fd46a1` | — |
| T8 | ✅ | `6ffc605` | Inclui a correção S3 |
| T9 | ✅ | `095f072` + S7 `485989c` | — |
| T10 | ✅ | `b377e5c` | Interpretações registradas (avaliadas abaixo) |
| T11 | ✅ | `d3054ce` | `tasks.md` não marca o status |
| T12 | ✅ | `3213e0f` | `tasks.md` não marca o status |
| T13 | ✅ | `b3b34c8` | `tasks.md` não marca o status |
| T14 | ✅ | `e30b8f8` | `tasks.md` não marca o status. O README não menciona `config/.env` e traz `chmod 600 .env` (S6) |

---

## Checagem ancorada na spec

Legenda: ✅ a asserção fixa o resultado que a spec define · ⚠️ ressalva (lacuna de precisão da spec ou mutante sobrevivente) · ❌ sem evidência ou divergente.
Abreviações: `hsc` = `test/core/hubspot-client.test.js`, `ct` = `test/scripts/check-token.test.js`, `ap` = `test/scripts/amostras-pagina.test.js`, `scr` = `test/scripts/source-code-relatorio.test.js`, `fr` = `test/report/field-report.test.js`.

### P1: Cliente HubSpot somente leitura

| Critério | Resultado definido pela spec | Evidência (`arquivo:linha` — asserção) | Resultado |
| --- | --- | --- | --- |
| HSC-01 | Método ≠ GET fora do `inspectToken` → erro de método não permitido, 0 chamadas ao `fetch` | `hsc:28-29` — `rejects(request('POST', '/cms/pages/...'), MethodNotAllowedError)` e `calls.length === 0`; `hsc:34-38` — PUT, PATCH, DELETE e `patch` nos dois caminhos, `calls.length === 0`; `test/seguranca/sem-escrita.test.js:18-30` — auditoria estática sem violações. Fixação de origem (S1): `hsc:44-48` | ✅ |
| HSC-02 | Header `Authorization: Bearer <token>` e base `https://api.hubapi.com` | `hsc:64` — `calls[0].url === 'https://api.hubapi.com/cms/pages/2026-09/site-pages?limit=1'`; `hsc:66` — `headers.Authorization === 'Bearer ' + TOKEN`; `test/core/bootstrap.test.js:71-73` — URL e header com a config real | ✅ |
| HSC-03 | Segundo envio ≥ 300 ms depois do fim da 1ª resposta; no máximo 1 requisição em andamento | `hsc:83-84` — `sleeps` igual a `[300]` e `envios[1] - fins[0] === 300`; `hsc:98-99` — `maximo === 1` com 3 chamadas simultâneas | ✅ |
| HSC-04 | `Retry-After: 2` → espera ≥ 2000 ms e repete | `hsc:106-107` — `sleeps` igual a `[2000]`, `calls.length === 2` | ✅ |
| HSC-05 | `Retry-After` em data HTTP → espera até a data (0 ms se passou) | `hsc:119` — `sleeps` igual a `[5000]`; `hsc:131` — data passada: `sleeps` igual a `[0, 300]` | ✅ |
| HSC-06 | Sem `Retry-After` → `min(30000, 1000·2^(n−1))` + jitter 0–250 ms | `hsc:137` — `random=0,5`: `[1125, 2125, 4125]`; `hsc:144` — teto: `[1000, 2000, 4000, 8000, 16000, 30000]` | ✅ |
| HSC-07 | 429 após a 5ª tentativa → erro com status 429 e 5 tentativas, sem 6ª | `hsc:149-150` — `e.status === 429 && e.attempts === 5`, `calls.length === 5` | ✅ |
| HSC-08 | `policyName: "DAILY"` → erro na hora, sem repetir. `Retry-After` > 60 s ou não interpretável → backoff do HSC-06 | `hsc:155-157` — `policyName === 'DAILY' && attempts === 1`, 1 chamada, `sleeps` vazio; `hsc:163` — `'120'` → `[1000]`; `hsc:169` — `'logo'` → `[1000]` | ⚠️ Mutante M14 sobreviveu: a fronteira de 60 s exatos (que a spec manda respeitar, porque só "acima de 60 s" é ignorado) não é testada. Lacuna de precisão: a spec não define o que é "não pode ser interpretado". O `Date.parse` aceita `-1` e `1.5` como datas de 2001, e o cliente repete em 0 ms em vez de aplicar o backoff (`src/core/hubspot-client.js:81-82`, sondado na cópia) |
| HSC-09 | Status fora de 2xx e ≠ 429 → `HubSpotError` sem repetir, com `status`, `message`, `category`, `correlationId` do corpo e o corpo em `body` | `hsc:177-181` — para 401, 403, 404 e 500: `status`, `category === 'CAT'`, `correlationId === 'abc-123'`, `path`, `message.includes('falha N')`, `body` igual ao corpo e `calls.length === 1`; `hsc:187` — corpo não JSON em `body` | ⚠️ Lacuna de precisão: a spec diz "`message` ... do corpo", mas o `err.message` é composto (`HubSpot respondeu N em <path>: <message>`, `src/core/hubspot-client.js:172`). O teste aceita `includes`. A mensagem literal só existe em `err.body.message` |
| HSC-10 | Erro de rede ou timeout de 30 s → erro sem repetir que identifica a causa e o caminho | `hsc:193-194` — `kind === 'network' && path === '/cms/y'`, 1 chamada; `hsc:202-203` — `kind === 'timeout' && path === '/lento'`, 1 chamada | ✅ |
| HSC-11 | Uma linha no stderr com método, caminho+query, status, duração e tentativa. No 429, também o `Retry-After` bruto (ou `ausente`) e os headers `X-HubSpot-RateLimit-*` | `hsc:213` — linha exata `[info] GET /cms/pages/2026-09/site-pages?limit=1 200 100ms tentativa 1`; `hsc:221-222` — linhas exatas do 429 com `retry-after=120` e os headers, e com `retry-after=ausente`. O stream padrão é o stderr (`src/core/logger.js:14`, só por inspeção) | ✅ |
| HSC-12 | Token em log, mensagem de erro ou stack → `***` | `test/core/logger.test.js:14` — todas as ocorrências; `logger.test.js:25` — linha mascarada; `hsc:229-232` — mensagem e stack do `HubSpotError` sem o token e com `***`; `hsc:237` — `NetworkError` mascarado | ✅ (segredos com menos de 8 caracteres não são mascarados, por decisão do design, `design.md:116`) |
| HSC-13 | `POST /oauth/v2/private-apps/get/access-token-info` com `{"tokenKey": <token>}`, log só com método, caminho e status, nunca o corpo | `hsc:245-250` — URL, `method === 'POST'`, `JSON.parse(body)` igual a `{ tokenKey: TOKEN }`, `Content-Type` e a linha de log exata `[info] POST <path> 200 0ms tentativa 1` | ⚠️ Lacuna de precisão: o "só método, caminho e status" do HSC-13 conflita com o HSC-11, que exige duração e tentativa em toda linha. A implementação segue o HSC-11. O corpo nunca entra no log (M20 morto) |

### P1: Configuração e segredo

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| CFG-01 | Carrega o token do `.env` sem imprimi-lo | `test/core/config.test.js:24-25` — `config.token === TOKEN`; `config.test.js:33-34` — 0 escritas no stdout e no stderr | ✅ |
| CFG-02 | Sem `.env`, ou com a variável vazia ou ausente → qualquer comando `fase0:*` que chama a API sai com 1 e a mensagem exata, sem rede | `config.test.js:38`, `:43`, `:48` — `ConfigError` com a mensagem exata nos 3 casos; `test/core/bootstrap.test.js:35-39` — código 1, stderr exato, `run` e `fetch` com 0 chamadas; `ct:164-167` — `check-token.js` executado direto: status 1, stdout vazio, stderr exato | ⚠️ Mutante M48 sobreviveu: a fiação `runCommand(run)` de `amostras.js:17`, `pagina.js:52` e `source-code.js:61` só é verificada por inspeção. Só o `check-token` é executado direto num teste |
| CFG-03 | `.gitignore` contém `.env`; `.env.example` contém `HUBSPOT_TOKEN_SANDBOX=` sem valor | `.gitignore:3` — `.env*` (`git check-ignore -v .env` confirma que é ignorado, e `.env.example` não é); `.env.example:6` — `HUBSPOT_TOKEN_SANDBOX=`. Sem teste (a matriz define "none") | ✅ (inspeção estática) |
| CFG-04 | `"type": "module"`, `engines.node >= 24`, sem `dependencies`/`devDependencies` | `package.json:6-9`, sem as chaves de dependências. Sem teste (a matriz define "none") | ✅ (inspeção estática) |

### P1: Tipos de conteúdo por adaptador

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| TIP-01 | `site-page` e `landing-page` com `id`, `label`, `adapter`, `enabled` e `basePath` 2026-09 | `config/content-types.json:3-16`; `test/extract/content-types.test.js:26-29` — ids, labels e `listPath` da config real | ✅ |
| TIP-02 | Só os habilitados, na ordem do arquivo, com `listPath = basePath` e `byIdPath(id) = <basePath>/<id>` | `content-types.test.js:30-31` — `byIdPath('123') === '/cms/pages/2026-09/site-pages/123'`; `:37` — `['b', 'c']` com `a` desabilitado no meio | ✅ |
| TIP-03 | Adaptador inexistente → erro com o `id` e o nome do módulo | `content-types.test.js:42-43` — `message.includes('blog-post') && message.includes('nao-existe')` | ✅ |
| TIP-04 | `--tipo` não registrado ou desabilitado → código 1, lista dos válidos, sem API | `content-types.test.js:60-62` — mensagem exata com `Tipos válidos: site-page, landing-page`, inclusive para tipo desabilitado; `ap:101-103` — código 1, 0 chamadas, lista no stderr | ✅ |
| TIP-05 | Terceiro tipo só com adaptador novo e entrada na config, sem mudar o core | `content-types.test.js:80-83` — adaptador falso de blog carregado e `byIdPath` próprio | ✅ |

### P1: Checagem do token

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| TOK-01 | Hub, app (se vier) e escopos em ordem alfabética, sem o token | `ct:68-77` — 7 linhas exatas, com os escopos ordenados e `!includes(TOKEN)`, mesmo com `tokenKey` na resposta; `ct:82` — sem `appId`, sem linha do app | ✅ |
| TOK-02 | GET por tipo (`listPath?limit=1`) e Source Code (`@hubspot`, ambiente padrão); `OK (status)` ou `FALHOU (status): <message>` + escopos exigidos; na Source Code, 200 e 404 contam como OK | `ct:89-95` — chamadas e saída exatas; `ct:101` — `OK (404)` na Source Code; `ct:130-133` — 403 com os escopos ordenados | ⚠️ Mutante M30 sobreviveu: se as sondagens de tipo também aceitassem 404, nenhum teste falharia. A spec restringe essa exceção à Source Code API |
| TOK-03 | `inspectToken` falha → imprime status e mensagem e segue com as sondagens | `ct:109-111` — `FALHOU (400): <message>` e 4 chamadas | ✅ |
| TOK-04 | Qualquer 401 → `Token inválido ou expirado (401)` com a mensagem do HubSpot | `ct:117-119` — linha exata no `inspectToken` e na sondagem | ✅ |
| TOK-05 | Código 0 se todas as sondagens derem OK, 1 caso contrário; o `inspectToken` não altera o código | `ct:96` — 0; `ct:111` — 0 com o `inspectToken` falhando; `ct:120`, `:134`, `:143` — 1 (M28 e M29 mortos) | ✅ |

### P1: Amostras

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| AMO-01 | `listPath?limit=1` → `<tipo>-lista.json`; havendo item, busca por ID → `<tipo>-<id>.json` | `test/extract/pages.test.js:56-59` — sequência exata de chamadas; `pages.test.js:67-68` — os 2 arquivos; `ap:58-59` — os 4 arquivos em `raw/amostras/` e código 0 | ✅ |
| AMO-02 | Corpo reserializado com 2 espaços, sem alteração | `pages.test.js:67-69` — texto igual a `JSON.stringify(corpo, null, 2) + '\n'` e `deepEqual` do parse; `test/core/files.test.js:17-18` | ✅ |
| AMO-03 | Tipo vazio → `<tipo>: nenhuma página encontrada` e segue | `pages.test.js:85-87` — linha exata e os arquivos do próximo tipo gravados | ✅ |
| AMO-04 | Falha num tipo → imprime o erro, segue, mantém os arquivos, código 1 | `pages.test.js:98-102`; `ap:67-70` — código 1, arquivos do outro tipo mantidos, linha `landing-page: FALHOU (500): ...` sem o corpo | ✅ |
| AMO-05 | Stdout: por arquivo, só tipo, ID, nome, caminho e bytes | `pages.test.js:117-124` — formato exato; `pages.test.js:132-134` — uma linha por arquivo e nenhum conteúdo do JSON | ✅ |

### P1: Busca de página por ID

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| PAG-01 | `byIdPath(id)` do tipo → `data/raw/paginas/<tipo>-<id>.json` no formato do AMO-02 | `pages.test.js:141-146` — 1 chamada, texto do AMO-02 e retorno exato; `ap:84-87` — `raw/paginas/landing-page-201.json` | ✅ |
| PAG-02 | Sem `--tipo`: tipos na ordem, salva no 1º 200 e imprime o tipo; 404 → próximo; outro erro interrompe | `pages.test.js:153-155` — `[site/201, landing/201]` e `type === 'landing-page'`; `pages.test.js:162-164` — 500 interrompe sem gravar; `ap:115` — `salvo: landing-page 222 ...` sem `--tipo`; `ap:128-130` — 403 interrompe | ✅ |
| PAG-03 | `Página <id> não encontrada em: <tipos>` | `pages.test.js:169-172` — mensagem exata com 2 tipos e com 1 tipo; `ap:114` — linha exata no stdout | ✅ |
| PAG-04 | ID que não é só dígitos → rejeitado sem API | `pages.test.js:177-180` — `abc`, `12a`, `1/../2`, `''` e `' 12'` rejeitados, 0 chamadas; `ap:93-95` — código 1 e 0 chamadas. A spec não define o texto da rejeição | ✅ |
| PAG-05 | Vários IDs em sequência, segue após falha, código 1 se algum falhar, 0 se todos salvos | `ap:112-115` — código 1 e o 3º ID salvo depois da falha; `ap:121-122` — código 0 | ✅ |
| PAG-06 | Stdout segue o AMO-05 | `ap:87` — `^salvo: landing-page 201 "Oferta" → ` (mesmo `formatSavedLine` do AMO-05, `scripts/fase0/pagina.js:41`) | ✅ |

### P1: Source Code API

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| SRC-01 | GET no `metadataPath` da config; segmentos com `encodeURIComponent`, barras preservadas, barra inicial removida | `test/extract/assets-check.test.js:34-36` — espaço, acentos, `?`, `#` e a `/` inicial; `assets-check.test.js:42` — URL exata | ✅ |
| SRC-02 | 200 → `EXISTE: <caminho>` + tipo e data quando vierem | `assets-check.test.js:48-51` — `existe: true`, status 200 e corpo; `scr:77-80` — `EXISTE: ... (arquivo, atualizado em 2023-11-14T22:13:20.000Z)` | ✅ |
| SRC-03 | 404 → `NÃO EXISTE (404): <caminho>` | `assets-check.test.js:57-59` — `existe === false`; `scr:79` — linha exata | ✅ |
| SRC-04 | Outro erro → `INDETERMINADO (<status>): <caminho> — <message>`, nunca inexistente | `assets-check.test.js:66-68` — 401, 403, 500 e 503 com `existe === null`; `assets-check.test.js:75-77` — rede: `status` e `existe` nulos; `scr:88` — linha exata | ✅ |
| SRC-05 | `data/raw/source-code/<env>--<caminho-sanitizado>.json` com `caminho`, `environment`, `status`, `existe` e `resposta` | `assets-check.test.js:117-124` — nome e conteúdo exatos (`deepEqual`); `scr:103-106` — arquivos em `raw/source-code/` | ✅ |
| SRC-06 | `--env` fora da config → código 1 + valores válidos, sem API; sem `--env` → primeiro da lista | `scr:62-64` — código 1, 0 chamadas, mensagem exata; `scr:71` — `published` por padrão, `draft` com `--env` | ✅ |
| SRC-07 | Mesmo caminho e ambiente 2× → 1 chamada HTTP | `assets-check.test.js:104-108` — 1 chamada, inclusive em chamadas simultâneas; outro ambiente gera nova chamada | ✅ |
| SRC-08 | Vários caminhos; código 1 se algum INDETERMINADO, senão 0; 404 não é falha | `scr:81` — 0 com EXISTE e NÃO EXISTE; `scr:90` — 1 com INDETERMINADO; `scr:98` — 1 com caminho inválido | ✅ |
| SRC-09 | Segmento `.` ou `..` → INDETERMINADO (`status` e `existe` nulos), `Caminho inválido`, sem API; pontos no nome continuam válidos | `assets-check.test.js:84-89` — 4 caminhos, 0 chamadas, nulos e `/^Caminho inválido/`; `assets-check.test.js:96` — `.config` e `..parcial.html` chamam a API; `scr:96-98` | ✅ |

### P1: Relatório de campos

| Critério | Resultado definido pela spec | Evidência | Resultado |
| --- | --- | --- | --- |
| REL-01 | Lê `amostras/`, `paginas/` e `source-code/`; cada item de `results` conta como página; dedup por tipo e ID; grava `data/raw/relatorio-campos.md` | `fr:28-35` — 5 páginas, item só da lista incluído e arquivo por ID prevalecendo; `fr:39-42` — checagens; `scr:147-150` — execução direta grava `data/raw/relatorio-campos.md` | ✅ |
| REL-02 | 7 seções na ordem | `fr:63-64` — todas presentes e na ordem | ✅ |
| REL-03 | Fontes: arquivo, tipo, ID e nome | `fr:68-74` — linhas exatas | ✅ |
| REL-04 | Campos de 1º e 2º nível (sem descer nas 3 estruturas), tipos JS, presença `X/Y` e exemplo truncado em 60 caracteres | `fr:80-90` — linhas exatas e nenhuma linha dentro das estruturas; `fr:95` — exemplo com 60 caracteres + `…` | ✅ |
| REL-05 | Por página: existência, vazio e itens do 1º nível; caminhos com `[]`, profundidade 8, máximo de 200 com aviso, e contagem | `fr:105-111`; `fr:116-135` — caminhos e contagens exatos; `fr:142-146` — aviso e 200 linhas; `fr:155-159` — corte em 8 com aviso só quando há corte | ✅ |
| REL-06 | `language`, `translatedFromId`, chaves de `translations` e outros campos `lang`/`locale`/`transl` | `fr:175-181` — linhas exatas | ✅ |
| REL-07 | `templatePath`, tema inferido com o rótulo "inferido" e outros campos `theme`/`template`/`layout` fora das estruturas | `fr:185-191` — linhas exatas | ✅ |
| REL-08 | Caminho, ambiente, status e existe | `fr:195-198` | ✅ |
| REL-09 | JSON inválido → Arquivos ignorados com o motivo; relatório gerado com os demais | `fr:46-55` | ✅ |
| REL-10 | Sem páginas → código 1 e a mensagem exata | `scr:119-122` — código 1, stderr exato e relatório não gravado | ✅ |
| REL-11 | Duas execuções → idêntico byte a byte (ordem estável, sem data) | `fr:219-225` — igualdade, entrada invertida e nenhuma data no texto (M38 e M39 mortos) | ✅ |
| REL-12 | Stdout só com o caminho e as contagens | `scr:135-138` — 2 linhas exatas, stderr vazio | ✅ |
| REL-13 | Campo com `password`, `token` ou `secret` (sem diferenciar maiúsculas) → só `*** (preenchido)` ou `(vazio)`, em todas as seções | `fr:203-205` — preenchido, vazio e o valor ausente do texto; `fr:212-214` — `langToken` e `templateSecretKey` mascarados em Idioma e Tema (M40, M41 e M42 mortos) | ✅ |
| REL-14 (P2) | Módulos referenciados: valores (strings) de `path`, `module_id` e `type`, com contagem, em ordem decrescente e, no empate, alfabética | `fr:163-171` — tabela exata | ⚠️ Lacuna de precisão: a spec não diz se a ordem é global ou por chave (a implementação agrupa por chave, `src/report/field-report.js:271-273`), nem se `module_id` numérico entra (entra convertido em texto, `field-report.js:175`). Interpretações registradas no T10 |

---

## Casos de borda

- [x] **Escrita atômica:** `test/core/files.test.js:36-41` — nenhum temporário sobra e o arquivo existente é sobrescrito (`src/core/files.js:13-15`, temporário + `rename`).
- [x] **Caminho com espaços ou acentos:** `assets-check.test.js:34-35` — codificação segmento a segmento.
- [ ] **Página com as três estruturas ausentes → "nenhuma estrutura de conteúdo":** ❌ não implementado. O texto não existe em `src/` nem em `test/`. Uma página sem as três estruturas sai como `| site-page | 1 | ausente | ausente | ausente |` (`src/report/field-report.js:189-193` e `:252`, sondado na cópia). O relatório não falha, mas não mostra o texto que a spec define.
- [x] **Pasta `data/raw/<subpasta>` inexistente é criada:** `files.test.js:30-34`; `ap:59` e `scr:103` usam `dataDir` vazio.

---

## Desvios e interpretações do autor

| Registro | Avaliação do Verifier |
| --- | --- |
| `SPEC_DEVIATION` em `src/core/config.js:15`: `util.parseEnv` no lugar de `process.loadEnvFile` | **Aceito.** É compatível com a spec e, na verdade, mais fiel ao CFG-02: o token só vem do `.env`, e uma variável exportada no shell não é aceita sem o arquivo. Também evita estado global entre testes |
| `NetworkError.kind` no lugar de `cause` (`src/core/hubspot-client.js:37`) | **Aceito.** É um desvio do design, não da spec. O HSC-10 é atendido |
| T10: `module_id` numérico convertido em texto no REL-14 | Interpretação razoável, mas registrada como lacuna de precisão (a spec diz "valores (strings)") |
| T10: tabela de módulos agrupada por chave | Interpretação razoável, mas registrada como lacuna de precisão (a ordem pode ser global) |
| T10: o corte de 200 caminhos mantém os primeiros em ordem alfabética | **Aceito.** A spec não define quais caminhos mantém |
| T10: arquivo com nome fora do padrão vai para "Arquivos ignorados" | **Aceito.** É uma extensão coerente do REL-09 |
| Design: segredos com menos de 8 caracteres não são mascarados | **Aceito.** Está no design aprovado (`design.md:116`). O token real é bem mais longo |

---

## Sensor de discriminação (profundidade expandida, caminho crítico)

Cópia descartável criada com `git archive HEAD` (sem `.env` e sem `data/`). Para cada mutante: um único trecho trocado, `node --test` completo e o arquivo restaurado. Depois do último mutante, a cópia restaurada passou em 125/125.

| # | Alvo | `arquivo:linha` | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| M01 | HSC-01 | `src/core/hubspot-client.js:68` | POST liberado em qualquer caminho | ✅ Morto |
| M02 | HSC-01/S1 | `src/core/hubspot-client.js:148` | Remove a checagem `url.origin !== origem` | ✅ Morto |
| M03 | HSC-01/S1 | `src/core/hubspot-client.js:146` | Aceita `path` sem `/` inicial | ✅ Morto |
| M04 | S2 | `src/core/hubspot-client.js:122` | `redirect: 'follow'` | ✅ Morto |
| M05 | HSC-12 | `src/core/hubspot-client.js:62` | Erros do cliente sem máscara | ✅ Morto |
| M06 | HSC-12 | `src/core/logger.js:9` | Mascara só a 1ª ocorrência | ✅ Morto |
| M07 | HSC-04 | `src/core/hubspot-client.js:80` | `Retry-After` em segundos lido como ms | ✅ Morto |
| M08 | HSC-05 | `src/core/hubspot-client.js:82` | Ignora a data do `Retry-After` (espera 0) | ✅ Morto |
| M09 | HSC-06 | `src/core/hubspot-client.js:88` | Expoente `2^n` no lugar de `2^(n−1)` | ✅ Morto |
| M10 | HSC-06 | `src/core/hubspot-client.js:88` | Jitter de até 300 ms | ✅ Morto |
| M11 | HSC-07 | `src/core/hubspot-client.js:179` | `>=` → `>` (faz a 6ª tentativa) | ✅ Morto |
| M12 | HSC-08 | `src/core/hubspot-client.js:175` | Ignora `policyName: DAILY` | ✅ Morto |
| M13 | HSC-08 | `src/core/hubspot-client.js:87` | Sem o teto de 60 s | ✅ Morto |
| M14 | HSC-08 | `src/core/hubspot-client.js:87` | Fronteira `<=` → `<` (60 s exatos viram backoff) | ❌ **Sobreviveu** |
| M15 | HSC-03 | `src/core/hubspot-client.js:74` | Pausa de 299 ms | ✅ Morto |
| M16 | HSC-03 | `src/core/hubspot-client.js:196` | Sem a fila (requisições concorrentes) | ✅ Morto |
| M17 | HSC-09 | `src/core/hubspot-client.js:171` | 5xx entra no retry | ✅ Morto |
| M18 | HSC-10 | `src/core/hubspot-client.js:127` | Timeout classificado como erro de rede | ✅ Morto |
| M19 | HSC-11 | `src/core/hubspot-client.js:102` | Log do 429 com headers de limite incompletos | ✅ Morto |
| M20 | HSC-13 | `src/core/hubspot-client.js:134` | Corpo da requisição no log | ✅ Morto |
| M21 | SRC-03/04 | `src/extract/assets-check.js:45` | Qualquer 4xx vira "não existe" | ✅ Morto |
| M22 | SRC-04 | `src/extract/assets-check.js:47` | Erro de rede vira "não existe" | ✅ Morto |
| M23 | SRC-09 | `src/extract/assets-check.js:18` | Aceita o segmento `.` | ✅ Morto |
| M24 | SRC-09 | `src/extract/assets-check.js:18` | Recusa `.config` (ponto no nome) | ✅ Morto |
| M25 | SRC-07 | `src/extract/assets-check.js:57` | Sem cache | ✅ Morto |
| M26 | PAG-04/S3 | `src/extract/pages.js:9` | Regex de ID sem âncoras | ✅ Morto |
| M27 | PAG-02 | `src/extract/pages.js:74` | Qualquer erro passa ao próximo tipo | ✅ Morto |
| M28 | TOK-05 | `scripts/fase0/check-token.js:54` | Sempre sai com 0 | ✅ Morto |
| M29 | TOK-03/05 | `scripts/fase0/check-token.js:36` | Falha do `inspectToken` aborta com 1 | ✅ Morto |
| M30 | TOK-02/05 | `scripts/fase0/check-token.js:18` | Sondagens de tipo aceitam 404 como OK | ❌ **Sobreviveu** |
| M31 | TOK-02 (E5) | `scripts/fase0/check-token.js:44` | 404 da Source Code vira falha | ✅ Morto |
| M32 | AMO-04 | `scripts/fase0/amostras.js:14` | Falha parcial sai com 0 | ✅ Morto |
| M33 | PAG-05 | `scripts/fase0/pagina.js:49` | Falha sai com 0 | ✅ Morto |
| M34 | PAG-05 | `scripts/fase0/pagina.js:45` | Para no 1º ID com falha | ✅ Morto |
| M35 | SRC-08 | `scripts/fase0/source-code.js:55` | 404 conta como falha | ✅ Morto |
| M36 | SRC-08 | `scripts/fase0/source-code.js:58` | INDETERMINADO sai com 0 | ✅ Morto |
| M37 | REL-10 | `scripts/fase0/relatorio.js:15` | Sem páginas sai com 0 | ✅ Morto |
| M38 | REL-11 | `src/report/field-report.js:309` | Data de geração no cabeçalho | ✅ Morto |
| M39 | REL-11 | `src/report/field-report.js:307` | Páginas sem ordenação | ✅ Morto |
| M40 | REL-13 | `src/report/field-report.js:11` | Só `password` é sensível | ✅ Morto |
| M41 | REL-13 | `src/report/field-report.js:11` | Máscara diferencia maiúsculas | ✅ Morto |
| M42 | REL-13 | `src/report/field-report.js:199` | "Outros campos" sem máscara | ✅ Morto |
| M43 | REL-14 | `src/report/field-report.js:272` | Ordem crescente de ocorrências | ✅ Morto |
| M44 | REL-05 | `src/report/field-report.js:164` | Profundidade 9 | ✅ Morto |
| M45 | REL-01 | `src/report/field-report.js:51` | Sem a prioridade do arquivo por ID | ✅ Morto |
| M46 | TIP-02 | `src/extract/content-types.js:24` | Ignora `enabled` | ✅ Morto |
| M47 | CFG-02 | `src/core/config.js:29` | Mensagem do CFG-02 alterada | ✅ Morto |
| M48 | CFG-02 | `scripts/fase0/amostras.js:17` | Execução direta sem `runCommand` | ❌ **Sobreviveu** |

**Profundidade:** expandida (P0, 48 mutações manuais, sem ferramenta de mutação, por causa do ADR-001).
**Resultado:** 45/48 mortos. ❌ FAIL (3 sobreviventes viram tarefas de correção).

---

## Gate

- **Comando:** `npm test` (`node --test`) na árvore real, mais a checagem de JSON do gate de build (`config/hubspot.json`, `config/content-types.json`, `package.json`).
- **Resultado:** 125 passaram, 0 falharam, 0 pulados. Os JSONs são válidos. Os dois comandos saem com código 0.
- **Testes antes da feature (`c5eba0b`):** 0. **Depois:** 125. **Delta:** +125.
- **Integridade:** nenhum teste removido, pulado ou enfraquecido no intervalo.

---

## Qualidade de código

| Princípio | Status |
| --- | --- |
| Código mínimo, sem abstrações de uso único | ✅ |
| Mudanças cirúrgicas, sem escopo extra | ✅ (as correções S1, S2, S3 e S7 foram aprovadas e registradas) |
| Segue os padrões do projeto (ESM, sem dependências, `run(argv, ctx)` testável) | ✅ |
| Asserções ancoradas na spec | ✅ com as ressalvas da tabela (4 lacunas de precisão) |
| Cobertura por camada (matriz do `tasks.md`) | ⚠️ A camada de comandos não cobre a execução direta de 3 dos 5 comandos (M48) |
| Todo teste mapeia para um critério, caso de borda, item de segurança ou "Pronto quando" | ✅ Os testes de uso (argumento inesperado, sem ID, sem caminho) cobrem a dimensão "Validação de entrada" da spec |
| Diretrizes do projeto | Nenhuma diretriz de teste no repositório; valem os padrões fortes (conforme a matriz) |

---

## Tarefas de correção

### F1 (Major): texto "nenhuma estrutura de conteúdo" no relatório
- **Causa:** `estadoEstrutura` (`src/report/field-report.js:189-193`) e a tabela "Por página" (`:252`) só mostram `ausente` por coluna.
- **Tarefa:** quando as três estruturas forem `undefined`, mostrar `nenhuma estrutura de conteúdo` na linha da página (por exemplo, numa coluna de observação ou no lugar das três células). Adicionar uma página sintética sem as estruturas e um teste que procure o texto exato.
- **Pronto quando:** o teste novo passa e o REL-05 continua passando.

### F2 (Major): teste de 404 nas sondagens de tipo (M30)
- **Onde:** `test/scripts/check-token.test.js`.
- **Tarefa:** com `LISTA_SITE` respondendo 404, afirmar `  site-page: FALHOU (404): <message>` e código 1.
- **Pronto quando:** M30 (`statusAceitos = [404]` em `scripts/fase0/check-token.js:18`) é morto.

### F3 (Minor): fronteira de 60 s do `Retry-After` (M14)
- **Onde:** `test/core/hubspot-client.test.js`.
- **Tarefa:** `Retry-After: 60` → `sleeps` igual a `[60000]`; `Retry-After: 61` → `[1000]`.
- **Pronto quando:** M14 é morto.

### F4 (Minor): execução direta sem `.env` dos outros comandos (M48)
- **Onde:** `test/scripts/amostras-pagina.test.js` e `test/scripts/source-code-relatorio.test.js`.
- **Tarefa:** repetir o teste de `ct:161` (`spawnSync` numa pasta vazia) para `amostras.js`, `pagina.js` e `source-code.js`, com status 1, stdout vazio e o stderr exato do CFG-02.
- **Pronto quando:** M48 é morto.

### F5 (Minor, depende de decisão): `Retry-After` não interpretável
- **Causa:** `Date.parse` (`src/core/hubspot-client.js:81`) aceita `-1`, `1.5` e `2.5` como datas de 2001. Nesses casos o cliente repete em 0 ms (+300 ms de pausa) em vez de aplicar o backoff do HSC-06.
- **Tarefa sugerida:** aceitar só `delay-seconds` (`^\d+$`) ou o formato de data HTTP (IMF-fixdate). Qualquer outro valor cai no backoff. Testes com `-1` e `1.5`.
- **Decisão do usuário:** confirmar que esses valores contam como "não pode ser interpretado" (HSC-08).

### F6 (decisão, sem código): lacunas de precisão da spec
- **HSC-09:** confirmar que `err.message` composto (com a mensagem do HubSpot dentro) atende, ou expor a mensagem literal num campo próprio.
- **HSC-13:** confirmar que a linha do `inspectToken` pode ter duração e tentativa (HSC-11), já que o ponto essencial é não registrar o corpo.
- **REL-14:** confirmar a ordem por chave e a inclusão de `module_id` numérico.

---

## Observações fora dos critérios

1. **Relatório quebra com JSON válido que não é objeto.** Uma página gravada como `null` faz o `buildFieldReport` lançar `TypeError` (`src/report/field-report.js:132` e `:203`, sondado na cópia). Isso é alcançável: uma resposta 200 com corpo vazio vira `null` (`src/core/hubspot-client.js:93`) e é gravada por `src/extract/pages.js:57` e `:77`. Sugestão: tratar página que não é objeto como "Arquivos ignorados", com motivo.
2. **Documentação desatualizada.** O `tasks.md` não marca T11 a T14 como concluídas, e o cabeçalho ainda diz "Lotes 1 e 2 concluídos". O `docs/seguranca/2026-11-27-revisao-core.md:19` e `:72` ainda dão o S7 como "A decidir", mas ele foi corrigido em `485989c` (E8).

---

## Rastreabilidade (proposta; o `spec.md` não foi editado)

| Requisitos | Status proposto |
| --- | --- |
| HSC-01 a 07, HSC-10 a 12 | ✅ Verificado |
| HSC-08 | ❌ Precisa de correção (F3, F5) |
| HSC-09, HSC-13 | ⚠️ Verificado, com decisão pendente (F6) |
| CFG-01, CFG-03, CFG-04 | ✅ Verificado |
| CFG-02 | ❌ Precisa de correção (F4) |
| TIP-01 a 05 | ✅ Verificado |
| TOK-01, TOK-03 a 05 | ✅ Verificado |
| TOK-02 | ❌ Precisa de correção (F2) |
| AMO-01 a 05, PAG-01 a 06, SRC-01 a 09 | ✅ Verificado |
| REL-01 a 13 | ✅ Verificado |
| REL-14 | ⚠️ Verificado, com decisão pendente (F6) |
| Caso de borda "nenhuma estrutura de conteúdo" | ❌ Precisa de correção (F1) |

---

## Resumo

**Geral:** ❌ Não pronto. Faltam 4 tarefas pequenas de teste ou relatório (F1 a F4) e decisões de precisão (F5, F6).

**Checagem ancorada:** 55/61 confirmados; 4 lacunas de precisão; 3 critérios com mutante sobrevivente; 1 caso de borda não atendido.
**Sensor:** 45/48 mutantes mortos.
**Gate:** 125 passaram, 0 falharam.

**O que funciona:** política somente leitura com origem fixa e sem redirecionamento; máscara do token em log, erro e stack; pausa de 300 ms e fila única; toda a lógica de 429 (segundos, data, backoff, teto, limite diário, 5 tentativas); 404 × INDETERMINADO; recusa de `.`/`..` e de IDs não numéricos (inclusive os vindos da API); códigos de saída de todos os comandos; relatório determinístico com máscara de campos sensíveis.

**Próximos passos:** executar F1 a F4, decidir F5 e F6 com o usuário e rodar o Verifier de novo (iteração 1 de 3).

---

## Iteração 1 (re-verificação)

**Data:** 2026-11-27
**Intervalo:** `e30b8f8..a789661` (`5b76053` fix do relatório, `a789661` testes)
**Verifier:** sub-agente independente, sem participação no código
**Restrições respeitadas:** o `.env` e o `data/` não foram lidos. Nenhuma chamada ao HubSpot e nenhum `npm run fase0:*` fora dos testes. Na árvore real, só este arquivo e o registro de lições foram alterados. As mutações rodaram numa cópia descartável (`git archive HEAD`, sem `.env` e sem `data/`), apagada no fim. Os testes de execução direta rodam numa pasta temporária vazia, e o `loadConfig` lê só o arquivo `.env` via `util.parseEnv` (`src/core/config.js:17-29`), não o `process.env`. Por isso não há risco de rede mesmo com o token no shell.

### Veredito: ❌ FAIL (Minor, 2 mutantes novos sobreviventes)

| Item | Resultado |
| --- | --- |
| Checagem ancorada na spec | 57/61 confirmados. HSC-08, TOK-02 e CFG-02 passaram para ✅. Os 4 restantes são lacunas de precisão da spec **pendentes de decisão** (HSC-08 `Date.parse`, HSC-09, HSC-13, REL-14), fora do veredito |
| Casos de borda | 4/4 atendidos. O caso "nenhuma estrutura de conteúdo" tem um mutante sobrevivente (N8), descrito abaixo |
| Gate | `npm test` na árvore real: 132 testes, 132 passaram, 0 falharam, 0 pulados (antes eram 125, +7). JSONs de `config/` válidos |
| Sensor | 13 mutantes: 11 mortos e 2 sobreviventes (N2 e N8) |

### Lacunas da iteração 0

| Lacuna | Commit | Evidência (`arquivo:linha` e asserção) | Resultado |
| --- | --- | --- | --- |
| F1: caso de borda "nenhuma estrutura de conteúdo" | `5b76053` | `src/report/field-report.js:260-262` gera `Nenhuma estrutura de conteúdo em: <tipo id>.` abaixo da tabela "Por página". `test/report/field-report.test.js:228-233`: `assert.match(porPagina, /Nenhuma estrutura de conteúdo em: \`t 1\`\.\n/)` e `doesNotMatch` para a página com `widgets: {}` | ✅ Fechada. Interpretação aceita: o texto da spec aparece numa linha de nota com a inicial maiúscula, e não numa célula da linha da página. A página continua identificada e o relatório não falha |
| F2: 404 na sondagem de tipo (M30) | `a789661` | `test/scripts/check-token.test.js:105-110`: `linhaDe(saida, '  site-page:') === '  site-page: FALHOU (404): …'` e `codigo === 1` | ✅ Fechada. M30 morto |
| F3: `Retry-After` de 60 s exatos (M14) | `a789661` | `test/core/hubspot-client.test.js:166-169`: `deepEqual(clock.sleeps, [60000])`. O lado de 61 s já estava coberto por `'120'` → `[1000]` | ✅ Fechada. M14 morto |
| F4: execução direta sem `.env` (M48) | `a789661` | `test/scripts/execucao-direta.test.js:12-24`, para `amostras.js`, `pagina.js` e `source-code.js`: `status === 1`, `stdout === ''` e `stderr` igual à mensagem exata do CFG-02 | ✅ Fechada. M48 morto nos três comandos |
| Observação 1: página `null` derruba o relatório | `5b76053` | `src/report/field-report.js:43`, `:71` e `:73-75`. `test/report/field-report.test.js:235-251`: `null` vai para `ignored` com o motivo `conteúdo não é um objeto JSON`, o `null` dentro de `results` é descartado, e `doesNotThrow(buildFieldReport)` | ✅ Fechada. Há um mutante sobrevivente (N2), descrito abaixo |
| F5/F6: lacunas de precisão da spec | — | Decididas pelo usuário em 2026-11-28: F5 corrigido em `2d00345` (só segundos inteiros ou data HTTP; teste novo), F6 resolvido só no texto da spec (HSC-09, HSC-13, REL-14) | ✅ Aplicado depois do veredito, 133/133 testes |

### Sensor de discriminação

Para cada mutante: um único trecho trocado na cópia, `node --test` completo e o arquivo restaurado. A cópia restaurada passou em 132/132 depois do último mutante.

| # | Alvo | `arquivo:linha` | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| M14 | HSC-08 | `src/core/hubspot-client.js:87` | `ms <= maxRetryAfterMs` → `<` | ✅ Morto (`hubspot-client.test.js:166`) |
| M30 | TOK-02 | `scripts/fase0/check-token.js:18` | `statusAceitos = [404]` como padrão | ✅ Morto (`check-token.test.js:105`) |
| M48a | CFG-02 | `scripts/fase0/amostras.js:17` | Remove `runCommand(run)` | ✅ Morto (`execucao-direta.test.js:13`) |
| M48b | CFG-02 | `scripts/fase0/pagina.js:52` | Remove `runCommand(run)` | ✅ Morto |
| M48c | CFG-02 | `scripts/fase0/source-code.js:61` | Remove `runCommand(run)` | ✅ Morto |
| N1 | Observação 1 | `src/report/field-report.js:43` | `objeto` aceita `null` | ✅ Morto |
| N2 | Observação 1 | `src/report/field-report.js:43` | `objeto` aceita array (remove `!Array.isArray`) | ❌ **Sobreviveu** |
| N3 | Observação 1 | `src/report/field-report.js:71` | Remove `.filter(objeto)` da lista | ✅ Morto |
| N4 | Borda | `src/report/field-report.js:260` | `every` → `some` | ✅ Morto |
| N5 | Borda | `src/report/field-report.js:261` | Nunca mostra a nota | ✅ Morto |
| N6 | Observação 1 | `src/report/field-report.js:75` | Pula o arquivo sem registrar em `ignored` | ✅ Morto |
| N7 | Borda | `src/report/field-report.js:262` | Troca o texto para `Sem estrutura em:` | ✅ Morto |
| N8 | Borda/REL-05 | `src/report/field-report.js:260` | `p.page[e] === undefined` → `!p.page[e]` (`null` conta como ausente) | ❌ **Sobreviveu** |

**Profundidade:** dirigida (3 reinjeções, com M48 nos três comandos, e 8 mutações novas no código de `5b76053`).
**Resultado:** 11/13 mortos. ❌ FAIL.

**Sondagem do HEAD na cópia:** com um arquivo `[1,2]`, o código atual já o põe em "Arquivos ignorados" com o motivo certo. Com `layoutSections`, `widgets` e `widgetContainers` em `null`, a tabela mostra `vazio | vazio | vazio` e a nota não lista a página, o que é coerente com o REL-05 ("existem e não estão vazios") e com `estadoEstrutura` (`:194-198`). O comportamento está correto. Só falta o teste que o fixe.

### Tarefas de correção (iteração 1)

#### F7 (Minor): teste de página em array (N2)
- **Onde:** `test/report/field-report.test.js:235-251`.
- **Tarefa:** gravar também um arquivo de página com `[]` ou `[1,2]` e afirmar que ele entra em `fontes.ignored` com `motivo: 'conteúdo não é um objeto JSON'`.
- **Pronto quando:** N2 (remover `!Array.isArray(v)` em `src/report/field-report.js:43`) é morto.

#### F8 (Minor): teste de estrutura presente com `null` (N8)
- **Onde:** `test/report/field-report.test.js:228-233`.
- **Tarefa:** adicionar uma página com as três estruturas em `null` e afirmar que ela **não** aparece na nota "Nenhuma estrutura de conteúdo" e que a linha mostra `vazio` (REL-05: ausente ≠ vazio).
- **Pronto quando:** N8 (`=== undefined` → `!p.page[e]` em `src/report/field-report.js:260`) é morto.

#### Pendente de decisão do usuário (fora do veredito)
- **HSC-08:** dizer se `Date.parse` deve continuar aceitando `-1` e `1.5` como data (`src/core/hubspot-client.js:81-82`). Ver F5.
- **HSC-09, HSC-13, REL-14:** ver F6.

### Qualidade de código (diff da iteração)

| Item | Status |
| --- | --- |
| Mudança mínima e cirúrgica | ✅ 2 arquivos de código-fonte (+13/−2) e 4 de teste |
| Segue os padrões do projeto | ✅ Mesmo estilo de `secao()`, `fonteMemoria` e `spawnSync` em pasta vazia que os testes já usavam (`check-token.test.js:161`) |
| Cada teste mapeia para um critério | ✅ HSC-08, TOK-02, CFG-02, o caso de borda e a observação 1 |
| Sem enfraquecer testes | ✅ A contagem subiu de 125 para 132. Nenhuma asserção foi removida |

### Lições

Duas candidatas novas pelo `lessons.py`: **L-010** (N2: testar cada forma que um guarda de tipo rejeita) e **L-011** (N8: testar o vazio ou nulo junto com o ausente). As candidatas L-001 a L-004 foram aplicadas nesta iteração e os mutantes correspondentes morreram. Elas continuam como candidatas, porque o script só promove uma lição quando ela se repete em outra feature, e não tem ação para marcar uma lição como resolvida. L-005 a L-008 seguem ligadas às decisões pendentes.

### Rastreabilidade (proposta; o `spec.md` não foi editado)

| Requisitos | Status proposto |
| --- | --- |
| HSC-08 | ✅ Verificado na fronteira de 60 s. ⏸️ O `Date.parse` depende de decisão (F5) |
| CFG-02, TOK-02 | ✅ Verificado |
| Caso de borda "nenhuma estrutura de conteúdo" | ⚠️ Implementado. Falta o teste de N8 (F8) |
| HSC-09, HSC-13, REL-14 | ⏸️ Pendente de decisão (F6) |
| Demais | ✅ Verificado, sem mudança desde a iteração 0 |

**Próximos passos:** executar F7 e F8, que são dois testes sem mudança no código-fonte, e rodar a iteração 2 de 3.

## Iteração 2 (re-verificação)

**Data:** 2026-11-27
**Intervalo:** `a789661..224f989` (`224f989`, testes). O commit muda só `test/report/field-report.test.js` (+13/−3). Nenhum arquivo de `src/` foi alterado.
**Verifier:** sub-agente independente, sem participação no código
**Restrições respeitadas:** o `.env` e o `data/` não foram lidos. Nenhuma chamada ao HubSpot e nenhum `npm run fase0:*`. Na árvore real, só este arquivo foi alterado. As mutações rodaram numa cópia descartável (`git archive HEAD`, sem `.env` e sem `data/`), apagada no fim.

### Veredito: ✅ PASS

| Item | Resultado |
| --- | --- |
| Checagem ancorada na spec | 57/61 confirmados, sem mudança desde a iteração 1. Os 4 restantes são lacunas de precisão da spec **pendentes de decisão** (HSC-08 `Date.parse`, HSC-09, HSC-13, REL-14), fora do veredito |
| Casos de borda | 4/4 atendidos e agora com teste que discrimina o `null` |
| Gate | `npm test` na árvore real: 132 testes, 132 passaram, 0 falharam, 0 pulados. A contagem não mudou, porque o commit reforçou dois testes existentes |
| Sensor | 4 mutantes: 4 mortos (N2 e N8 reinjetados, N9 e N10 novos) |

### Lacunas da iteração 1

| Lacuna | Evidência (`arquivo:linha` e asserção) | Resultado |
| --- | --- | --- |
| F7: página em array (N2) | `test/report/field-report.test.js:250` grava `site-page-4.json` com `[{"id":"4"}]`. `:254-257`: `deepEqual(fontes.ignored, [... { file: 'paginas/site-page-4.json', motivo: 'conteúdo não é um objeto JSON' }])` | ✅ Fechada. N2 morto |
| F8: estruturas em `null` (N8) | `test/report/field-report.test.js:229-234` acrescenta a página 3 com as três estruturas em `null`. `:236`: `match(porPagina, /Nenhuma estrutura de conteúdo em: \`t 1\`\.\n/)`. `:238`: `linhasTabela(porPagina).includes('\| t \| 3 \| vazio \| vazio \| vazio \|')` | ✅ Fechada. N8 morto |

### Checagem ancorada (REL-05: ausente × vazio)

O REL-05 (`spec.md:216`) pede que a tabela mostre se cada estrutura "existe e não está vazia". Os testes novos afirmam o resultado da spec, e não o da implementação:

- **Ausente:** a página 1 não tem nenhuma das três chaves. Ela é a única listada na nota. A regex termina em `` `t 1`\.\n ``, então uma nota que incluísse `t 2` ou `t 3` falharia.
- **Existe, mas vazia:** a página 3 tem as três chaves com `null`. A linha da tabela tem de ser exatamente `vazio | vazio | vazio`, e a página fica fora da nota. Isso separa "ausente" de "vazio", que é o que o REL-05 distingue.
- **Asserção removida:** o commit tirou `doesNotMatch(porPagina, /\`t 2\`/)`. A regex ancorada da linha 236 já cobre esse caso, porque exige o ponto logo depois de `` `t 1` ``. O teste não ficou mais fraco.

### Sensor de discriminação

Para cada mutante: um único trecho trocado na cópia, `node --test` completo e o arquivo restaurado. A cópia passou em 132/132 antes do primeiro mutante e depois do último.

| # | Alvo | `arquivo:linha` | Mutação | Resultado |
| --- | --- | --- | --- | --- |
| N2 | Observação 1 | `src/report/field-report.js:43` | Remove `!Array.isArray(v)` de `objeto` | ✅ Morto (`field-report.test.js:254`) |
| N8 | Borda/REL-05 | `src/report/field-report.js:260` | `p.page[e] === undefined` → `!p.page[e]` | ✅ Morto (`field-report.test.js:236`) |
| N9 | REL-05 | `src/report/field-report.js:195` | `valor === undefined` → `valor == null` (`null` aparece como `ausente` na tabela) | ✅ Morto (`field-report.test.js:238`) |
| N10 | REL-01 | `src/report/field-report.js:53` | Remove a regra "a página buscada pelo ID prevalece sobre a da listagem" (`!atual \|\| (atual.daLista && !fonte.daLista)` → `!atual`) | ✅ Morto (9 testes falharam, entre eles REL-01, REL-03, REL-04 e REL-05) |

**Profundidade:** dirigida (2 reinjeções e 2 mutações novas no `field-report.js`).
**Resultado:** 4/4 mortos. ✅ PASS.

**Observação:** N9 só morre pela linha 238, que é do teste do caso de borda. Nenhum teste nomeado `REL-05` tem estrutura em `null`. Isso não é uma lacuna, porque a asserção existe e mira o resultado da spec, mas quem procurar a cobertura do `null` pelo nome do requisito não vai achá-la.

### Qualidade de código (diff da iteração)

| Item | Status |
| --- | --- |
| Mudança mínima e cirúrgica | ✅ 1 arquivo de teste, sem mudança no código-fonte |
| Segue os padrões do projeto | ✅ Usa `fonteMemoria`, `secao` e `linhasTabela`, que o arquivo já tinha |
| Cada teste mapeia para um critério | ✅ O caso de borda "nenhuma estrutura de conteúdo", o REL-05 e a observação 1 |
| Sem enfraquecer testes | ✅ 132 testes. A única asserção removida está coberta pela regex ancorada (ver acima) |

### Lições

Nenhuma lição nova. A iteração não teve mutante sobrevivente, lacuna de critério nem desvio. As candidatas L-010 (N2) e L-011 (N8) foram aplicadas e os mutantes morreram. Elas continuam como candidatas, porque o script só promove uma lição quando ela se repete em outra feature. As lacunas de precisão pendentes já estão registradas (L-005 a L-008).

### Rastreabilidade (proposta; o `spec.md` não foi editado)

| Requisitos | Status proposto |
| --- | --- |
| Caso de borda "nenhuma estrutura de conteúdo", REL-05 | ✅ Verificado |
| HSC-08 | ✅ Verificado na fronteira de 60 s. ⏸️ O `Date.parse` depende de decisão (F5) |
| HSC-09, HSC-13, REL-14 | ⏸️ Pendente de decisão (F6) |
| Demais | ✅ Verificado |

**Próximos passos:** a implementação está aprovada. Falta o usuário decidir F5 e F6 (HSC-08 `Date.parse`, HSC-09, HSC-13, REL-14). Se alguma decisão mudar o código, roda-se a iteração 3 de 3 só sobre esse diff.
