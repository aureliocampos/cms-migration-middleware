# Fase 0 — Validação da API: design

**Spec:** [spec.md](spec.md) · **Contexto:** [context.md](context.md)
**Status:** Aprovado em 2026-11-27 (Parada 2). Emendas aplicadas na spec

---

## Visão geral

Uma camada `core` (configuração, log com mascaramento, cliente HubSpot com política de métodos e fila de chamadas) sustenta módulos de extração e relatório que só dependem de interfaces. Os comandos da Fase 0 (`scripts/fase0/*.js`) são finos: montam o contexto, chamam uma função `run()` testável e definem o código de saída. Todos os caminhos de API vêm de `config/`, para trocar a versão da API ou incluir o blog sem mexer no código.

```mermaid
graph TD
    subgraph scripts/fase0
        CT[check-token] ; AM[amostras] ; PG[pagina] ; SC[source-code] ; RL[relatorio]
    end
    subgraph src/core
        BOOT[bootstrap] --> CFG[config]
        BOOT --> LOG[logger + mascaramento]
        BOOT --> HSC[hubspot-client]
        FS[files: escrita atômica]
    end
    subgraph src/extract
        REG[content-types] --> AD[adapters/cms-page]
        PAGES[pages: amostras e busca por ID]
        ASSETS[assets-check + cache]
    end
    subgraph src/report
        FR[field-report]
    end
    CT & AM & PG & SC --> BOOT
    AM & PG --> PAGES --> REG
    PAGES --> FS
    SC --> ASSETS --> FS
    HSC -->|GET, ou POST só em inspectToken| API[(api.hubapi.com)]
    PAGES & ASSETS --> HSC
    RL --> FR -->|lê| DATA[(data/raw/)]
    FS -->|grava| DATA
```

### Abordagens consideradas

| Abordagem | Resumo | Veredito |
| --- | --- | --- |
| **A. Core com política central + comandos finos com `run()` testável** | Toda chamada passa por `client.request()`, que aplica a política de métodos, a fila e o retry. Os comandos recebem as dependências por parâmetro. | **Recomendada.** Um único ponto de controle para leitura e limite de taxa, e testes sem rede. |
| B. Um script por tarefa, com `fetch` direto | Mais rápido de escrever. | Duplica pausa, retry e mascaramento, e não serve para as fases seguintes. |
| C. CLI única (`cli.js fase0 ...`) já agora | Antecipa o `cli.js` das diretrizes. | Prematuro: os comandos da Fase 0 são descartáveis, e o `cli.js` deve nascer com `extract`. |

---

## Achados da pesquisa (Knowledge Verification Chain)

O Context7 não está autenticado, então a verificação foi feita na documentação oficial em developers.hubspot.com, em 2026-11-27. O que não foi confirmado está marcado.

| Tema | Achado | Fonte |
| --- | --- | --- |
| Versões da API | Desde 30/03/2026 o HubSpot usa versões por data (`2026-03`, `2026-09`), com 18 meses de suporte cada. As rotas `v1`–`v4` continuam funcionando. Pelo changelog, as `v1`–`v3` deixam de ter suporte em setembro de 2027, e o HubSpot recomenda a versão datada mais recente para integrações novas. | [Versioning](https://developers.hubspot.com/docs/developer-tooling/platform/versioning), [Legacy migration guide](https://developers.hubspot.com/docs/api-reference/legacy/migration-guide) |
| Páginas (2026-09) | `GET /cms/pages/2026-09/site-pages` e `/landing-pages` (lista: `limit`, `after`, `archived`, `property`, `sort`) e `.../{objectId}` (busca por ID). Paginação em `paging.next.after`. | [Get website page](https://developers.hubspot.com/docs/api-reference/latest/cms/pages/website-pages/get-website-page), [Get landing pages](https://developers.hubspot.com/docs/api-reference/latest/cms/pages/landing-pages/get-landing-pages) |
| Objeto de página (2026-09) | Tem `layoutSections`, `widgets`, `widgetContainers`, `language`, `translatedFromId`, `translations`, `templatePath`, `themeSettingsValues`, `state`, `currentState`, `url`, `slug`, `domain`, `created`, `updated`, `publishDate`, `password` e outros (mais de 50 campos). Na `v3`, o exemplo usa `createdAt`/`updatedAt`, ou seja, **os nomes mudam entre versões**. | idem, [CMS Pages v3 guide](https://developers.hubspot.com/docs/api-reference/cms-pages-v3/guide) |
| Escopos de páginas | `content` ou os granulares `cms.pages.site_pages.read` e `cms.pages.landing_pages.read` (interpretados como alternativas). | idem |
| Source Code (2026-09) | `GET /cms/source-code/2026-09/{environment}/metadata/{path}`. Resposta: `id`, `name`, `folder`, `createdAt`, `updatedAt`, `children`, `hash`. Escopo `cms.source_code.read` ou `content`. A doc da 2026-09 descreve `environment` como "staging/production", e a da `v3` como `draft`/`published`. **Os valores aceitos na 2026-09 não estão confirmados.** **O 404 para arquivo inexistente não está confirmado.** | [Get file metadata](https://developers.hubspot.com/docs/api-reference/latest/cms/source-code/get-file-metadata), [v3 metadata](https://developers.hubspot.com/docs/api-reference/cms-source-code-v3/metadata/get-cms-v3-source-code-environment-metadata-path) |
| Token de private app | `POST /oauth/v2/private-apps/get/access-token-info`, com corpo `{"tokenKey": ...}`. Resposta: `userId`, `hubId`, `appId`, `scopes`. **Desde 26/10/2026 não é possível criar novas private apps legadas.** | [Legacy private apps](https://developers.hubspot.com/docs/apps/legacy-apps/private-apps/overview) |
| Service keys | Enviadas como `Authorization: Bearer`, com escopos granulares. **Não há confirmação de que o `access-token-info` aceite service keys**, nem de que elas possam ser criadas numa sandbox de desenvolvedor. | [Service keys](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys) |
| 429 | Headers `X-HubSpot-RateLimit-Max`, `-Remaining`, `-Interval-Milliseconds`, `-Daily` e `-Daily-Remaining`. O corpo tem `policyName` (`DAILY` ou de intervalo). **O `Retry-After` não está documentado para a API**, e a doc se contradiz sobre a unidade (segundos na tabela de erros, milissegundos na seção de webhooks). Limite de apps privadas: de 100 a 190 chamadas por 10 s, conforme o plano. | [Error handling](https://developers.hubspot.com/docs/api-reference/error-handling), [Usage guidelines](https://developers.hubspot.com/docs/developer-tooling/platform/usage-guidelines) |
| Formato de erro | `status`, `message`, `category`, `correlationId` e `errors[].context` (todos opcionais). **Não há confirmação oficial de que o 403 de escopo traga `requiredGranularScopes`.** A informação vem de relatos na comunidade. | [Error handling](https://developers.hubspot.com/docs/api-reference/error-handling) |

---

## Emendas à spec (aprovadas e aplicadas)

| Requisito | Hoje | Proposta | Motivo |
| --- | --- | --- | --- |
| SRC-01, TIP-02 | Caminho `v3` fixo no texto | Os caminhos vêm de `config/hubspot.json` e `config/content-types.json`. O padrão é a versão `2026-09` (ADR-007) | A `v3` perde suporte em set/2027, e a migração e o blog podem passar dessa data |
| SRC-06 | `--env` aceita `published` ou `draft` | Os valores aceitos vêm de `config/hubspot.json` (padrão `published`, `draft`) | Os valores da 2026-09 não estão confirmados. Se a API recusar, muda-se a config, sem mexer no código |
| SRC-05 | `<caminho-sanitizado>.json` | `<env>--<caminho-sanitizado>.json` | Evita que o mesmo caminho em `published` e `draft` sobrescreva o outro arquivo |
| HSC-08 | `Retry-After` > 60 s → falha na hora | (a) Se o corpo do 429 trouxer `policyName: "DAILY"`, falha na hora e informa o limite diário. (b) Se o `Retry-After` passar de 60 s, ignora o header, usa o backoff do HSC-06 e registra o valor bruto no log | A unidade do `Retry-After` não é confiável. Com a regra atual, `Retry-After: 2000` (ms) faria o comando desistir sem motivo |
| HSC-11 | Uma linha por chamada | No 429, a linha também traz o valor bruto do `Retry-After` e os headers `X-HubSpot-RateLimit-*` | Assim a Fase 0 descobre o comportamento real do limite |
| TOK-02 | Sondagem da Source Code API sem caminho definido | A sondagem consulta o caminho `@hubspot`. **200 ou 404 contam como acesso OK**, e só 401/403 contam como falha | Não existe um caminho garantido em toda conta. O que se quer provar aqui é a autorização |
| REL-04, REL-06, REL-07 (novo REL-13) | Exemplos truncados em 60 caracteres | Em campos cujo nome contenha `password`, `token` ou `secret`, o relatório mostra só `*** (preenchido)` ou `(vazio)` | O objeto de página tem o campo `password` (páginas protegidas). O relatório é lido por mais pessoas |
| Novo REL-14 (P2) | — | Subseção **Módulos referenciados**: valores distintos das chaves `path`, `module_id` e `type` dentro das três estruturas, com contagem | Alimenta os campos "módulos usados/ausentes" das diretrizes e o `module-map.json` da fase seguinte. É barato, porque usa os mesmos dados |

---

## Reuso de código

O repositório ainda não tem código. O reuso aqui é de APIs nativas do Node 24, o que dispensa dependências:

| Recurso nativo | Uso |
| --- | --- |
| `fetch` + `AbortSignal.timeout()` | Cliente HTTP e timeout de 30 s |
| `process.loadEnvFile()` | Leitura do `.env` sem o `dotenv` |
| `node:util` `parseArgs` | Argumentos dos comandos (`--tipo`, `--env` e posicionais) |
| `node:fs/promises` (`mkdir`, `writeFile`, `rename`) | Escrita atômica |
| `node:test` + `node:assert/strict` | Testes, com `node --test` como gate |

### Pontos de integração

| Sistema | Integração |
| --- | --- |
| HubSpot CMS Pages API | `GET` com caminho base vindo de `config/content-types.json` |
| HubSpot Source Code API | `GET` com o template de caminho vindo de `config/hubspot.json` |
| HubSpot token info | Um único `POST`, em `inspectToken()` |
| Disco (`data/raw/`) | Escrita atômica de JSON, e leitura pelo relatório |

---

## Componentes

### `src/core/config.js`
- **Propósito:** carregar o token e a configuração do HubSpot.
- **Interface:** `loadConfig({ envPath = '.env', env = process.env, configDir = 'config' }) → { token, hubspot }`. Lança `ConfigError` com a mensagem exata do CFG-02.
- **Detalhe:** chama `process.loadEnvFile(envPath)` dentro de um `try`, e um `ENOENT` não é erro por si só. Depois valida `env.HUBSPOT_TOKEN_SANDBOX`. Nunca imprime o token.

### `src/core/logger.js`
- **Propósito:** log simples, em uma linha, no stderr, com mascaramento.
- **Interface:** `createLogger({ secrets = [], stream = process.stderr }) → { info, warn, error, mask }` e `maskSecrets(texto, secrets) → texto`. Ignora segredos vazios ou com menos de 8 caracteres, para não mascarar texto comum por acidente.

### `src/core/hubspot-client.js`
- **Propósito:** o único ponto de saída para o HubSpot.
- **Interface:**
  - `createHubSpotClient({ token, baseUrl, logger, fetch, sleep, now, random, minIntervalMs=300, maxAttempts=5, maxBackoffMs=30000, maxRetryAfterMs=60000, timeoutMs=30000 })`
  - `client.request(method, path, { query, body }) → { status, headers, body }`. **Política:** `GET` em qualquer caminho, `POST` só em `TOKEN_INFO_PATH`, qualquer outro caso lança `MethodNotAllowedError` antes do `fetch` (HSC-01).
  - `client.get(path, query)` é um atalho para `request('GET', ...)`.
  - `client.inspectToken()` faz `request('POST', TOKEN_INFO_PATH, { body: { tokenKey: token } })`, e o corpo nunca vai para o log (HSC-13).
- **Fila:** uma cadeia de promises serializa as requisições, uma por vez. Antes de cada envio, espera `max(0, minIntervalMs − (now() − fimDaÚltimaResposta))` (HSC-03). Cada nova tentativa também passa pela fila.
- **429:** se `policyName === 'DAILY'`, lança `RateLimitError` na hora. Senão, usa o `Retry-After` (segundos, ou data HTTP) se estiver entre 0 e 60 s. Fora disso, ou sem o header, aplica `min(maxBackoffMs, 1000·2^(n−1)) + random()·250`. Depois de `maxAttempts`, lança `RateLimitError` com `attempts` (HSC-04 a HSC-08 emendados).
- **Erros:** `HubSpotError { status, message, category, correlationId, body, path }`, `RateLimitError extends HubSpotError { attempts, policyName }`, `NetworkError { cause: 'network' | 'timeout', path }` e `MethodNotAllowedError`. Todas as mensagens passam por `maskSecrets`.
- **Corpo da resposta:** se o `content-type` for JSON, faz o parse. Senão, guarda o texto bruto.
- **Dependências injetáveis:** `fetch`, `sleep`, `now` e `random`, para testar tudo sem rede e sem espera real.

### `src/core/files.js`
- **Interface:** `writeJsonAtomic(caminho, dados) → bytes` (cria a pasta, grava `.<nome>.tmp-<pid>` e faz o `rename`) e `sanitizeFileName(texto) → string` (troca `/` por `__` e todo caractere fora de `[A-Za-z0-9._-]` por `_`).
- **Formato:** `JSON.stringify(dados, null, 2) + '\n'` (AMO-02).

### `src/core/bootstrap.js`
- **Interface:** `createContext({ root }) → { config, logger, client, contentTypes, dataDir }`. Monta tudo que um comando precisa.
- **Função `runCommand(run)`:** chama `createContext`, executa `run(argv, ctx)` e define `process.exitCode`. Se receber `ConfigError`, imprime a mensagem e sai com código 1 (CFG-02).

### `config/content-types.json` + `src/extract/content-types.js` + `src/extract/adapters/cms-page.js`
- **Config:**
  ```json
  { "types": [
    { "id": "site-page", "label": "Site page", "adapter": "cms-page", "enabled": true, "basePath": "/cms/pages/2026-09/site-pages" },
    { "id": "landing-page", "label": "Landing page", "adapter": "cms-page", "enabled": true, "basePath": "/cms/pages/2026-09/landing-pages" }
  ] }
  ```
- **Registro:** `loadContentTypes({ configPath, adaptersDir }) → ContentType[]` só com os tipos habilitados, na ordem do arquivo (TIP-02). Valida o nome do adaptador com `/^[a-z0-9-]+$/`, para evitar path traversal, e importa `adaptersDir/<adapter>.js`. Se o módulo não existir, lança erro com o `id` e o nome do adaptador (TIP-03). `getContentType(types, id)` lança `UnknownContentTypeError` com a lista de tipos válidos (TIP-04).
- **Adaptador:** `createAdapter(entry) → { id, label, listPath, byIdPath(id) }`. Site pages e landing pages têm o mesmo formato, então **compartilham um adaptador genérico `cms-page`** e só mudam o `basePath`. O blog, no futuro, será `{ "id": "blog-post", "adapter": "cms-page" ou "blog-post", "basePath": "/cms/blogs/2026-09/posts" }` (TIP-05).
- *Mudança em relação ao plano:* o plano previa `site-page.js` e `landing-page.js`. Um adaptador genérico evita duplicar código, e o TIP-05 continua valendo.

### `config/hubspot.json`
```json
{
  "baseUrl": "https://api.hubapi.com",
  "sourceCode": {
    "metadataPath": "/cms/source-code/2026-09/{environment}/metadata/{path}",
    "environments": ["published", "draft"],
    "probePath": "@hubspot"
  },
  "client": { "minIntervalMs": 300, "maxAttempts": 5, "maxBackoffMs": 30000, "maxRetryAfterMs": 60000, "timeoutMs": 30000 }
}
```
O primeiro valor de `environments` é o padrão. Para voltar à `v3`, basta trocar os caminhos nos dois JSONs.

### `src/extract/pages.js`
- `fetchSamples({ client, types, outDir, out }) → { saved[], failures[] }` (AMO-01 a AMO-05).
- `fetchPageById({ client, types, id, typeId?, outDir }) → { type, file, bytes, name }`. Sem `typeId`, tenta os tipos em ordem: um 404 passa para o próximo, e qualquer outro erro interrompe (PAG-02). Lança `PageNotFoundError` com a lista de tipos (PAG-03).
- `formatSavedLine({ type, id, name, file, bytes })`: a linha do AMO-05.

### `src/extract/assets-check.js`
- `createAssetsChecker({ client, metadataPath }) → { check(caminho, env) }`. Cache em memória por `env:caminho`, guardando a promise, o que também cobre chamadas simultâneas (SRC-07).
- `encodeSourcePath(caminho)`: remove a `/` inicial, aplica `encodeURIComponent` em cada segmento e junta com `/` (SRC-01).
- Resultado: `{ caminho, environment, status, existe, resposta }`. 200 → `true`, 404 → `false`, qualquer outro erro → `null` (SRC-02 a SRC-05).

### `src/report/field-report.js`
- `collectSources(rawDir) → { pages[], checks[], ignored[] }`: lê `amostras/`, `paginas/` e `source-code/` em ordem alfabética. Tipo e ID saem do nome do arquivo (`^(.+)-(lista|\d+)\.json$`). Nas listagens, usa cada item de `results`. Deduplica por `tipo:id` (REL-01).
- `buildFieldReport(sources) → string`: função pura e determinística, com as seções do REL-02 a REL-14 e ordenação estável (REL-11).
- **Regras de caminho nas estruturas de conteúdo:** índices de array viram `[]`, as chaves do primeiro nível de `layoutSections`, `widgets` e `widgetContainers` viram `{nome}` (são nomes dinâmicos de áreas e widgets), e chaves só com dígitos viram `{n}`. Profundidade máxima de 8 e no máximo 200 caminhos por estrutura, com aviso quando há corte (REL-05).
- **Renderização de valores:** strings truncadas em 60 caracteres, com quebras de linha e `|` escapados para tabelas Markdown. Objetos aparecem como `{N chaves}` e arrays como `[N itens]`. Campos sensíveis aparecem como `***` (REL-13).

### `scripts/fase0/*.js`
Cada arquivo exporta `run(argv, ctx) → exitCode` e só executa quando chamado direto (`import.meta.url === pathToFileURL(process.argv[1]).href`). Os testes importam o `run` com um `ctx` falso.

| Script | `npm run` | Requisitos |
| --- | --- | --- |
| `check-token.js` | `fase0:check-token` | TOK-01 a TOK-05 |
| `amostras.js` | `fase0:amostras` | AMO-01 a AMO-05 |
| `pagina.js` | `fase0:pagina -- <id...> [--tipo]` | PAG-01 a PAG-06 |
| `source-code.js` | `fase0:source-code -- <caminho...> [--env]` | SRC-01 a SRC-08 |
| `relatorio.js` | `fase0:relatorio` | REL-01 a REL-14 (não precisa de token) |

---

## Modelos de dados

```js
// ContentType (registro)
{ id: 'site-page', label: 'Site page', listPath: '/cms/pages/2026-09/site-pages', byIdPath: (id) => `${listPath}/${id}` }

// data/raw/source-code/<env>--<caminho>.json
{ caminho: 'Cortex/templates/home.html', environment: 'published', status: 404, existe: false, resposta: { /* corpo bruto */ } }

// Fonte do relatório
{ file: 'amostras/site-page-123.json', type: 'site-page', id: '123', name: 'Home', page: { /* objeto bruto */ } }
```

---

## Tratamento de erros

| Cenário | Tratamento | O que o usuário vê |
| --- | --- | --- |
| `.env` ou token ausente | `ConfigError` antes de qualquer chamada | Mensagem do CFG-02, código 1 |
| Método de escrita | `MethodNotAllowedError`, zero chamadas | Erro de programação (só acontece se o código tiver bug) |
| 401 | `HubSpotError` | `Token inválido ou expirado (401)` |
| 403 (escopo) | `HubSpotError` com o corpo | `FALHOU (403)` + mensagem + escopos exigidos, se existirem em `errors[].context` |
| 404 na busca por ID | Passa para o próximo tipo | `Página <id> não encontrada em: ...` |
| 404 na Source Code API | Resultado `existe: false` | `NÃO EXISTE (404)` |
| 429 de intervalo | Retry com espera (até 5 tentativas no total) | Linhas de log com o `Retry-After` bruto e os headers |
| 429 diário | `RateLimitError` na hora | Limite diário atingido, com o horário em que reinicia |
| 5xx, rede, timeout | Sem retry | `FALHOU` + causa, e o comando continua com os próximos itens quando houver vários |
| JSON inválido no relatório | Arquivo ignorado | Seção "Arquivos ignorados" |

---

## Riscos e pontos de atenção

| Ponto | Local | Impacto | Mitigação |
| --- | --- | --- | --- |
| Private apps não podem mais ser criadas (desde 26/10/2026) e o `access-token-info` pode não aceitar service key | `inspectToken` | O TOK-01 pode nunca mostrar os escopos | O TOK-03 já prevê seguir com as sondagens. **Decisão sua:** manter ou retirar a exceção POST (veja a Parada 2) |
| Unidade do `Retry-After` incerta | `hubspot-client.js` | Esperas erradas ou desistência sem motivo | Emenda do HSC-08 e log do valor bruto |
| Valores de `environment` na Source Code 2026-09 incertos | `config/hubspot.json` | `source-code` pode receber 400 | Os valores ficam na config. A sondagem do `check-token` detecta o problema logo |
| 404 para arquivo inexistente não confirmado | `assets-check.js` | Premissa central da diretriz ("404 = excluído") | Exatamente o que a Fase 0 testa com os 2 caminhos. Qualquer status diferente de 200/404 vira INDETERMINADO, nunca "não existe" |
| Nomes de campo mudam entre `v3` e 2026-09 | Relatório e fases seguintes | Schema e planilha baseados na versão errada | O relatório não depende de nomes fixos. O ADR-007 fixa a 2026-09 |
| O campo `password` (e possivelmente `headHtml`, com scripts de terceiros) vai para o `data/` versionado | `data/raw/` | Senha de página protegida fica no git, visível para quem acessa o repo | O relatório mascara (REL-13). Os JSONs brutos continuam completos, como a spec exige (AMO-02). **Decisão sua:** aceitar, ou mascarar `password` também no bruto |
| Dados da cliente no git | `data/` | Exposição se o repo deixar de ser privado | ADR-005 registra que é temporário. Remover ao fim da migração |

---

## Decisões técnicas

| Decisão | Escolha | Justificativa |
| --- | --- | --- |
| Versão da API | `2026-09`, com os caminhos na config | Recomendação do HubSpot. A `v3` perde suporte em set/2027 (ADR-007) |
| Adaptador | Um genérico `cms-page` para os dois tipos | Mesmo formato de recurso, sem duplicar código |
| Testes | `node --test`, com dependências injetadas | Zero dependências, e o HSC-03 a HSC-08 são testados sem esperas reais |
| Localização dos testes | `test/**/*.test.js`, espelhando `src/` | Padrão que o `node --test` descobre sozinho |
| Saída | Resultados no stdout, logs no stderr | Permite redirecionar um sem o outro |

As decisões de nível de projeto estão em [STATE.md](../../STATE.md) e nos ADRs em [docs/adr/](../../../docs/adr/).
