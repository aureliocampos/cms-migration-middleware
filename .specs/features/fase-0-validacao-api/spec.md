# Fase 0 — Validação da API HubSpot na sandbox: especificação

**Tamanho:** Large (vários componentes, primeira integração externa, base para as fases seguintes)
**Status:** Aprovada em 2026-11-27 · **Contexto:** [context.md](context.md) · **Diretrizes:** [docs/diretrizes-iniciais.md](../../../docs/diretrizes-iniciais.md)

## Problema

O desenho da migração (inventário, extração, transformação e carga) parte de hipóteses sobre como a API do HubSpot entrega as páginas da Cortex. Ninguém confirmou ainda onde o conteúdo aparece em cada tipo de página, como idioma e tradução são representados, onde ficam tema e template, nem se a Source Code API distingue com segurança um template existente de um excluído. Construir o pipeline sem essa confirmação arrisca perder conteúdo ou refazer o schema depois.

## Objetivos

- [ ] Confirmar que o token da sandbox funciona e quais escopos ele tem, ou qual erro o HubSpot retorna.
- [ ] Salvar o JSON bruto completo de 1 site page, 1 landing page e das 4 páginas indicadas pelo usuário, sem nenhuma alteração.
- [ ] Confirmar, com 2 caminhos reais, que a Source Code API responde 200 para o que existe e 404 para o que foi excluído.
- [ ] Gerar `data/raw/relatorio-campos.md` por script, com os campos por tipo de página, onde aparece o conteúdo, os campos de idioma e tradução e onde ficam tema e template.
- [ ] Deixar o cliente HubSpot e o registro de tipos de conteúdo prontos para as fases seguintes, incluindo o blog sem mudar o core.

## Fora do escopo

| Item | Motivo |
| --- | --- |
| Blog | Fora do escopo atual. A estrutura de adaptadores permite incluir depois. |
| Paginação completa e inventário de todas as páginas | Fase seguinte (extract). A Fase 0 usa `limit=1` e busca por ID. |
| SQLite, estados por página, transform, backup, load e report de migração | Fases seguintes. Dependem do resultado desta. |
| Qualquer escrita no HubSpot | Regra do projeto. A única exceção é o POST de leitura de informações do token (TOK). |
| Leitura de produção | O token desta fase é só da sandbox. |
| Edição de `docs/diretrizes-iniciais.md` | Só com autorização do usuário, depois do relatório. |
| Cache persistente da checagem de assets | Fase seguinte, junto com o SQLite. Aqui o cache é em memória. |

---

## Revisão do desenho das diretrizes

A revisão compara as diretrizes com o pedido da Fase 0 e as respostas do usuário. Nada foi editado nas diretrizes.

| # | Ponto nas diretrizes | Situação | Encaminhamento |
| --- | --- | --- | --- |
| R1 | "`config/`: `.env` com tokens" | Diverge: o usuário decidiu `.env` na raiz | Usar a raiz. Atualizar as diretrizes quando o usuário autorizar. |
| R2 | `pages.js` usa `config/content-types.json`, mas a lista de `config/` não o inclui | Lacuna | Criar o arquivo nesta fase. |
| R3 | "Extração é 100% leitura" | Mantida. A exceção POST fica no comando de checagem do token, fora da extração | Registrar no ADR do cliente somente leitura. |
| R4 | `data/` não diz se é versionado | Lacuna: o usuário decidiu versionar | Registrar em ADR. |
| R5 | Estados: "revertida" sem estado de origem definido | Lacuna, sem impacto na Fase 0 | Resolver na spec de backup/load. |
| R6 | Fase 0, passo 6: "confirmar que a sandbox preserva o conteúdo órfão como em produção" | Exige ler produção, que o pedido da Fase 0 não cobre | Fora do escopo, por decisão do usuário (P1). |
| R7 | Fase 0, passo 7: revisar diretrizes, schema SQLite e planilha | O usuário pediu para parar no relatório | Fora desta entrega. |
| R8 | "Criar o app ou service key" | `access-token-info` é um endpoint de private app. Não há confirmação de que aceite service key | O comando de checagem cai nos GETs de sondagem quando o endpoint falhar (TOK-03). |
| R9 | `assets-check.js` "com cache" | Cache em memória nesta fase | Cache persistente na fase de extract. |

## Premissas e perguntas abertas

| Premissa / decisão | Valor padrão | Justificativa | Confirmada? |
| --- | --- | --- | --- |
| Local do `.env` | Raiz do projeto | Decisão do usuário (R1) | s |
| Exceção de escrita | Só `POST /oauth/v2/private-apps/get/access-token-info` | Decisão do usuário | s |
| `data/` versionado | Sim | Decisão do usuário (R4) | s |
| Quando o Claude lê dados | Só o relatório final | Decisão do usuário | s |
| Retry | Só em 429. Erros 5xx, de rede e timeout falham na hora, com mensagem clara | Foi o que o pedido especificou. Repetir erros de servidor pode esconder problemas na sandbox | s |
| Limite de tentativas no 429 | 5 tentativas no total. Sem `Retry-After`, a espera é `min(30 s, 1 s × 2^(n−1))` mais um jitter de 0 a 250 ms | Padrão comum, com tempo total de espera abaixo de 1 min | s |
| `Retry-After` muito longo | Acima de 60 s, o header é ignorado, o cliente usa o backoff do HSC-06 e registra o valor bruto. Um 429 com `policyName: "DAILY"` falha na hora | A unidade do `Retry-After` não é confiável na doc do HubSpot (emenda E4) | s |
| Timeout por requisição | 30 s | Evita que o comando fique pendurado | s |
| Pausa entre chamadas | Pelo menos 300 ms entre o fim de uma resposta e o envio da próxima, com uma requisição por vez | É a leitura mais conservadora de "~300 ms entre chamadas" | s |
| Ambiente da Source Code API | Valores em `config/hubspot.json` (`published`, `draft`), com o primeiro como padrão | O que importa para as páginas é a versão publicada do tema. Os valores aceitos na 2026-09 não estão confirmados (emenda E2) | s |
| Versão da API | 2026-09, com os caminhos na config | ADR-007 (emenda E1) | s |
| Campo `password` no JSON bruto | Mantido sem alteração (AMO-02). Mascarado só no relatório (REL-13) | Decisão do usuário. Ver ADR-005 | s |
| `pagina <id>` sem `--tipo` | Tenta os tipos na ordem de `content-types.json` e para no primeiro 200 | O usuário pode não saber se o ID é site ou landing | s |
| Amostras | Salva a resposta da listagem (`limit=1`) e a resposta da busca pelo ID do primeiro item | A listagem pode omitir campos que a busca por ID traz. Custa 2 chamadas por tipo | s |
| Arquivo já existente | Sobrescreve, com escrita atômica (arquivo temporário + rename) | O git guarda o histórico, e a escrita atômica evita arquivo pela metade | s |
| Páginas arquivadas | Usa o padrão da API (não arquivadas) | Sem pedido em contrário | s |
| Log | Uma linha por chamada no stderr, sem arquivo de log. Os resultados vão para o stdout | Atende "log simples" sem criar arquivo com dados sensíveis | s |
| Limites do relatório | Exemplos truncados em 60 caracteres. Nas estruturas de conteúdo, os caminhos têm os índices colapsados (`[]`), profundidade até 8 e no máximo 200 caminhos por estrutura, com aviso quando há corte | Mantém o relatório legível e barato de ler | s |
| Tema da página | Inferido do primeiro segmento de `templatePath` e marcado como "inferido" | A API de páginas pode não ter um campo de tema. Será confirmado no relatório | s |

**Perguntas abertas:** nenhuma. Todas foram resolvidas ou registradas acima.

- **P1 (R6), resolvida em 2026-11-27:** a confirmação de que a sandbox preserva o conteúdo órfão como produção fica **fora do escopo** desta entrega, por decisão do usuário.

---

## Histórias de usuário

### P1: Cliente HubSpot somente leitura ⭐ MVP

**História:** como desenvolvedor da migração, quero um cliente HubSpot que só faça leitura, respeite o limite de taxa e nunca exponha o token, para rodar a Fase 0 e as seguintes sem risco de alterar a conta ou vazar segredo.

**Por que P1:** todas as outras histórias dependem dele.

**Critérios de aceite:**

1. **HSC-01:** WHEN o código pede ao cliente uma requisição com método diferente de GET (por exemplo, POST, PUT, PATCH ou DELETE) por qualquer caminho que não seja `inspectToken` THEN o cliente SHALL lançar um erro de método não permitido sem chamar o `fetch` (zero chamadas de rede).
2. **HSC-02:** WHEN o cliente envia qualquer requisição THEN ele SHALL incluir o header `Authorization: Bearer <token>` e usar a base `https://api.hubapi.com`.
3. **HSC-03:** WHEN duas requisições são feitas em sequência THEN o envio da segunda SHALL ocorrer pelo menos 300 ms depois do fim da primeira resposta, e o cliente SHALL ter no máximo uma requisição em andamento por vez.
4. **HSC-04:** WHEN a resposta é 429 com `Retry-After` em segundos (por exemplo, `2`) THEN o cliente SHALL esperar pelo menos esse tempo (2000 ms) antes de repetir a mesma requisição.
5. **HSC-05:** WHEN a resposta é 429 com `Retry-After` em data HTTP THEN o cliente SHALL esperar até essa data (ou 0 ms, se ela já passou) antes de repetir.
6. **HSC-06:** WHEN a resposta é 429 sem `Retry-After` THEN o cliente SHALL esperar `min(30000, 1000 × 2^(n−1))` ms mais um jitter entre 0 e 250 ms, onde `n` é o número da tentativa que falhou (1, 2, 3…).
7. **HSC-07:** WHEN o 429 continua depois da 5ª tentativa THEN o cliente SHALL lançar um erro com status 429 e o número de tentativas (5), sem fazer uma 6ª.
8. **HSC-08:** WHEN o corpo do 429 traz `policyName: "DAILY"` THEN o cliente SHALL lançar na hora um erro de limite diário, sem repetir. WHEN o `Retry-After` pede mais de 60 s ou não pode ser interpretado (só valem segundos inteiros ou uma data HTTP; `-1` e `1.5` não valem) THEN o cliente SHALL ignorá-lo e esperar o backoff do HSC-06.
9. **HSC-09:** WHEN a resposta é um status fora da faixa 2xx e diferente de 429 (incluindo 401, 403, 404 e 5xx) THEN o cliente SHALL lançar, sem repetir, um erro `HubSpotError` com `status`, `category` e `correlationId` do corpo (quando existirem), o corpo completo em `body` e a mensagem no formato `HubSpot respondeu <status> em <caminho>: <message do corpo>` (ou `HTTP <status>` quando o corpo não traz `message`), com o token mascarado.
10. **HSC-10:** WHEN ocorre erro de rede ou a requisição passa de 30 s THEN o cliente SHALL lançar, sem repetir, um erro que identifica a causa (rede ou timeout) e o caminho chamado.
11. **HSC-11:** WHEN o cliente registra uma requisição THEN o log SHALL ter uma única linha no stderr com método, caminho (com a query string), status, duração em ms e número da tentativa. WHEN o status é 429 THEN a linha SHALL incluir também o valor bruto do `Retry-After` (ou `ausente`) e os headers `X-HubSpot-RateLimit-*` recebidos.
12. **HSC-12:** WHEN qualquer linha de log, mensagem de erro ou stack contém o valor do token THEN esse valor SHALL ser substituído por `***`.
13. **HSC-13:** WHEN `inspectToken()` é chamado THEN o cliente SHALL fazer `POST /oauth/v2/private-apps/get/access-token-info` com o corpo `{"tokenKey": <token>}`, registrar só a linha do HSC-11 (método, caminho, status, duração e tentativa), e nunca registrar o corpo.

**Teste independente:** testes unitários com `fetch`, `sleep` e relógio falsos cobrem cada critério sem rede.

---

### P1: Configuração e segredo ⭐ MVP

**História:** como desenvolvedor, quero configurar o token só pelo `.env`, para que ele nunca vá para o código nem para o git.

**Critérios de aceite:**

1. **CFG-01:** WHEN o `.env` existe na raiz com `HUBSPOT_TOKEN_SANDBOX` preenchido THEN a configuração SHALL carregar o token sem imprimi-lo.
2. **CFG-02:** WHEN o `.env` não existe, ou a variável está vazia ou ausente THEN qualquer comando `fase0:*` que chama a API SHALL sair com código 1 e a mensagem `HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.`, sem nenhuma chamada de rede.
3. **CFG-03:** O `.gitignore` SHALL conter `.env`, e o `.env.example` SHALL conter `HUBSPOT_TOKEN_SANDBOX=` sem valor.
4. **CFG-04:** O `package.json` SHALL ter `"type": "module"`, `engines.node >= 24` e nenhuma entrada em `dependencies` ou `devDependencies`.

**Teste independente:** rodar `npm run fase0:check-token` sem `.env` mostra a mensagem do CFG-02 e sai com código 1.

---

### P1: Tipos de conteúdo por adaptador ⭐ MVP

**História:** como equipe da Cortex, quero que cada tipo de conteúdo seja um adaptador registrado em `config/content-types.json`, para incluir o blog depois sem mudar o core.

**Critérios de aceite:**

1. **TIP-01:** O `config/content-types.json` SHALL registrar `site-page` e `landing-page`, cada um com `id`, `label`, `adapter` (nome do módulo), `enabled` e `basePath` (padrão: `/cms/pages/2026-09/site-pages` e `/cms/pages/2026-09/landing-pages`).
2. **TIP-02:** WHEN o registro é carregado THEN ele SHALL devolver, na ordem do arquivo, só os tipos com `enabled: true`, cada um com `id`, `label`, `listPath` (igual ao `basePath`) e `byIdPath(id)` (`<basePath>/<id>`).
3. **TIP-03:** WHEN a config aponta para um adaptador inexistente THEN o registro SHALL lançar um erro com o `id` do tipo e o nome do módulo ausente.
4. **TIP-04:** WHEN um comando recebe `--tipo` com valor não registrado ou desabilitado THEN ele SHALL sair com código 1 e listar os tipos válidos, sem chamar a API.
5. **TIP-05:** WHEN um terceiro tipo é adicionado só com um arquivo de adaptador novo e uma entrada na config THEN o registro SHALL carregá-lo sem nenhuma mudança em `src/core/` nem no registro.

**Teste independente:** um teste com uma config temporária e um adaptador falso de "blog" prova o TIP-05.

---

### P1: Checagem do token ⭐ MVP

**História:** como desenvolvedor, quero um comando que confirme se o token funciona e mostre os escopos ou o erro, para saber se a sandbox está pronta antes de extrair.

**Critérios de aceite:**

1. **TOK-01:** WHEN `npm run fase0:check-token` roda e `inspectToken` responde 2xx THEN o comando SHALL imprimir o ID do portal (hub), o ID do app (se vier) e a lista de escopos em ordem alfabética, sem o token.
2. **TOK-02:** WHEN o comando roda THEN ele SHALL também fazer um GET de sondagem para cada tipo habilitado (`listPath` com `limit=1`) e um para a Source Code API (metadados de `sourceCode.probePath`, padrão `@hubspot`, no ambiente padrão), imprimindo para cada um `OK (status)` ou `FALHOU (status): <message>`, mais os escopos exigidos quando o corpo do erro os informar. Na sondagem da Source Code API, 200 e 404 SHALL contar como OK, porque provam a autorização.
3. **TOK-03:** WHEN `inspectToken` falha THEN o comando SHALL imprimir o status e a mensagem do HubSpot e continuar com as sondagens do TOK-02.
4. **TOK-04:** WHEN qualquer chamada responde 401 THEN o comando SHALL imprimir `Token inválido ou expirado (401)` com a mensagem do HubSpot.
5. **TOK-05:** O comando SHALL sair com código 0 se todas as sondagens do TOK-02 derem OK, e com código 1 caso contrário. O resultado do `inspectToken` não altera o código de saída.

**Teste independente:** com o token real, o comando mostra os escopos e as sondagens dão OK. Com um token inválido, mostra a mensagem do TOK-04.

---

### P1: Amostras de site page e landing page ⭐ MVP

**História:** como desenvolvedor, quero salvar o JSON bruto de 1 página de cada tipo, para analisar os campos reais sem abrir o HubSpot.

**Critérios de aceite:**

1. **AMO-01:** WHEN `npm run fase0:amostras` roda THEN, para cada tipo habilitado, o comando SHALL chamar `listPath?limit=1`, salvar a resposta em `data/raw/amostras/<tipo>-lista.json` e, se houver um item, buscar esse item pelo ID e salvar em `data/raw/amostras/<tipo>-<id>.json`.
2. **AMO-02:** Os arquivos salvos SHALL conter o corpo da resposta parseado e reserializado com indentação de 2 espaços, sem nenhum campo removido, renomeado ou alterado.
3. **AMO-03:** WHEN um tipo não tem nenhuma página THEN o comando SHALL imprimir `<tipo>: nenhuma página encontrada` e seguir para o próximo tipo.
4. **AMO-04:** WHEN um tipo falha (erro do HubSpot ou de rede) THEN o comando SHALL imprimir o erro, seguir para os demais tipos, manter os arquivos já salvos e terminar com código 1.
5. **AMO-05:** O stdout SHALL ter, por arquivo salvo, só o tipo, o ID, o nome da página, o caminho do arquivo e o tamanho em bytes, nunca o conteúdo do JSON.

**Teste independente:** depois de rodar, existem `site-page-lista.json`, `site-page-<id>.json`, `landing-page-lista.json` e `landing-page-<id>.json` em `data/raw/amostras/`.

---

### P1: Busca de página por ID ⭐ MVP

**História:** como desenvolvedor, quero buscar páginas específicas pelo ID, para testar os casos drag and drop, estática, em branco e traduzida.

**Critérios de aceite:**

1. **PAG-01:** WHEN `npm run fase0:pagina -- <id> --tipo <tipo>` roda THEN o comando SHALL chamar `byIdPath(id)` desse tipo e salvar em `data/raw/paginas/<tipo>-<id>.json`, no formato do AMO-02.
2. **PAG-02:** WHEN não há `--tipo` THEN o comando SHALL tentar os tipos habilitados na ordem da config, salvar no primeiro que responder 200 e imprimir o tipo encontrado. Um 404 passa para o próximo tipo, e qualquer outro erro interrompe a busca daquele ID.
3. **PAG-03:** WHEN o ID não é encontrado em nenhum tipo THEN o comando SHALL imprimir `Página <id> não encontrada em: <tipos>`.
4. **PAG-04:** WHEN o ID não é formado só por dígitos THEN o comando SHALL rejeitá-lo sem chamar a API.
5. **PAG-05:** WHEN vários IDs são passados (`-- 111 222 333`) THEN o comando SHALL processá-los em sequência, continuar depois de uma falha e terminar com código 1 se algum ID falhar, ou 0 se todos forem salvos.
6. **PAG-06:** O stdout SHALL seguir o AMO-05.

**Teste independente:** com os 4 IDs do usuário, os 4 arquivos aparecem em `data/raw/paginas/`.

---

### P1: Existência de template e módulo na Source Code API ⭐ MVP

**História:** como desenvolvedor, quero checar se um caminho de template ou módulo existe, para confirmar que 404 identifica com segurança um asset excluído.

**Critérios de aceite:**

1. **SRC-01:** WHEN `npm run fase0:source-code -- <caminho>` roda THEN o comando SHALL chamar `GET` no template `sourceCode.metadataPath` de `config/hubspot.json` (padrão: `/cms/source-code/2026-09/{environment}/metadata/{path}`), com cada segmento do caminho codificado (`encodeURIComponent`), as barras preservadas e a barra inicial removida.
2. **SRC-02:** WHEN a resposta é 200 THEN o comando SHALL imprimir `EXISTE: <caminho>` e, quando vierem na resposta, o tipo (arquivo ou pasta) e a data de atualização.
3. **SRC-03:** WHEN a resposta é 404 THEN o comando SHALL imprimir `NÃO EXISTE (404): <caminho>`.
4. **SRC-04:** WHEN a resposta é qualquer outro erro THEN o comando SHALL imprimir `INDETERMINADO (<status>): <caminho> — <message>` e nunca tratar o caso como inexistente.
5. **SRC-05:** Cada checagem SHALL ser salva em `data/raw/source-code/<env>--<caminho-sanitizado>.json` com `caminho`, `environment`, `status`, `existe` (`true`, `false` ou `null` para indeterminado) e `resposta` (corpo bruto).
6. **SRC-06:** WHEN `--env` é passado com valor fora de `sourceCode.environments` (padrão: `published`, `draft`) THEN o comando SHALL sair com código 1 e listar os valores válidos, sem chamar a API. Sem `--env`, o ambiente SHALL ser o primeiro da lista.
7. **SRC-07:** WHEN o mesmo caminho e ambiente são checados duas vezes no mesmo processo THEN o módulo de checagem SHALL fazer só 1 chamada HTTP.
8. **SRC-08:** O comando SHALL aceitar vários caminhos e terminar com código 1 se algum resultado for INDETERMINADO, ou 0 caso contrário. Um 404 não é falha do comando.
9. **SRC-09:** WHEN o caminho tem um segmento `.` ou `..` THEN o módulo de checagem SHALL devolver INDETERMINADO (`status` e `existe` nulos) com uma mensagem `Caminho inválido`, sem chamar a API. Pontos dentro de um nome (`.config`, `home.html`) continuam válidos.

**Teste independente:** com os 2 caminhos do usuário, um resulta em EXISTE e o outro em NÃO EXISTE.

---

### P1: Relatório de campos ⭐ MVP

**História:** como desenvolvedor e como pessoa responsável da Cortex, quero um relatório gerado por script com os campos encontrados, para revisar as diretrizes, o schema e a planilha com base em dados reais.

**Critérios de aceite:**

1. **REL-01:** WHEN `npm run fase0:relatorio` roda THEN o comando SHALL ler os JSONs de `data/raw/amostras/` e `data/raw/paginas/` (nas listagens, cada item de `results` conta como uma página, e páginas com o mesmo tipo e ID entram uma vez só) e os de `data/raw/source-code/`, e SHALL gravar `data/raw/relatorio-campos.md`.
2. **REL-02:** O relatório SHALL ter, nesta ordem, as seções: **Fontes**, **Campos por tipo de página**, **Onde está o conteúdo**, **Idioma e tradução**, **Tema e template**, **Checagens de Source Code** e **Arquivos ignorados**.
3. **REL-03:** **Fontes** SHALL listar, por página, o arquivo, o tipo, o ID e o nome.
4. **REL-04:** **Campos por tipo de página** SHALL listar, para cada tipo, os campos de primeiro e segundo nível (exceto dentro de `layoutSections`, `widgets` e `widgetContainers`), com os tipos JS encontrados, a presença (`X/Y` páginas do tipo) e um exemplo truncado em 60 caracteres.
5. **REL-05:** **Onde está o conteúdo** SHALL mostrar, por página, se `layoutSections`, `widgets` e `widgetContainers` existem e não estão vazios, e quantos itens têm no primeiro nível. Para cada estrutura, SHALL mostrar os caminhos encontrados (índices colapsados em `[]`, profundidade até 8, no máximo 200 caminhos, com aviso quando houver corte) e quantas vezes cada um aparece.
6. **REL-06:** **Idioma e tradução** SHALL mostrar, por página, os valores de `language` e `translatedFromId`, as chaves de `translations` e qualquer outro campo cujo nome contenha `lang`, `locale` ou `transl` (sem diferenciar maiúsculas).
7. **REL-07:** **Tema e template** SHALL mostrar, por página, `templatePath`, o tema inferido (primeiro segmento de `templatePath`, com o rótulo "inferido") e qualquer outro campo cujo nome contenha `theme`, `template` ou `layout` (sem diferenciar maiúsculas), excluindo o conteúdo das três estruturas.
8. **REL-08:** **Checagens de Source Code** SHALL listar caminho, ambiente, status e existe.
9. **REL-09:** WHEN um arquivo não é JSON válido THEN ele SHALL entrar em **Arquivos ignorados** com o motivo, e o relatório SHALL ser gerado com os demais.
10. **REL-10:** WHEN não há nenhuma página nas pastas THEN o comando SHALL sair com código 1 e a mensagem `Nenhuma página em data/raw/. Rode fase0:amostras ou fase0:pagina antes.`
11. **REL-11:** WHEN o comando roda duas vezes sobre os mesmos arquivos THEN o relatório SHALL sair idêntico byte a byte (ordem estável e sem data de geração).
12. **REL-12:** O stdout SHALL ter só o caminho do relatório e as contagens (páginas, checagens e arquivos ignorados).
13. **REL-13:** WHEN o nome de um campo contém `password`, `token` ou `secret` (sem diferenciar maiúsculas) THEN o relatório SHALL mostrar só `*** (preenchido)` ou `(vazio)` no lugar do valor, em todas as seções.
14. **REL-14 (P2):** **Onde está o conteúdo** SHALL ter uma subseção **Módulos referenciados**, com os valores distintos (strings ou números; o `module_id` costuma vir numérico) das chaves `path`, `module_id` e `type` encontradas dentro das três estruturas, cada um com o número de ocorrências. A tabela SHALL agrupar por chave, nessa ordem, e dentro de cada chave ordenar por ocorrências decrescentes e, no empate, alfabeticamente.

**Teste independente:** com fixtures sintéticas (uma página drag and drop, uma estática, uma traduzida e um arquivo inválido), o relatório tem as 7 seções com os valores esperados.

---

## Casos de borda

- WHEN um comando é interrompido no meio de uma gravação THEN nenhum arquivo SHALL ficar pela metade, por causa da escrita atômica (temporário + rename).
- WHEN o caminho de Source Code tem espaços ou acentos (por exemplo, `Cortex Intelligence/templates/home.html`) THEN a URL SHALL ser codificada segmento a segmento (SRC-01).
- WHEN uma página tem as três estruturas de conteúdo ausentes THEN o relatório SHALL mostrar "nenhuma estrutura de conteúdo" para ela, em vez de falhar.
- WHEN a pasta `data/raw/<subpasta>` não existe THEN os comandos que gravam SHALL criá-la.

## Varredura de dimensões implícitas

| Dimensão | Cobertura |
| --- | --- |
| Validação de entrada | PAG-04, SRC-06, SRC-09, TIP-04, CFG-02 |
| Falha e falha parcial | HSC-09, HSC-10, AMO-04, PAG-05, SRC-04, SRC-08, REL-09, escrita atômica |
| Idempotência, retry e duplicidade | HSC-04 a HSC-08, sobrescrita atômica, deduplicação de páginas no REL-01, REL-11 |
| Autenticação e limite de taxa | HSC-01, HSC-02, HSC-03, HSC-13, TOK-01 a TOK-05 |
| Concorrência e ordem | HSC-03 (uma requisição por vez), PAG-05 (sequencial) |
| Ciclo de vida dos dados | `data/` versionado e sobrescrito. A exclusão é decisão futura do usuário. Sem TTL: N/A, porque os dados são de análise pontual |
| Observabilidade | HSC-11, HSC-12, AMO-05, REL-12, REL-13 |
| Falha de dependência externa | HSC-07 a HSC-10, TOK-03 |
| Integridade de transições de estado | N/A, porque a Fase 0 não tem estado persistente (o SQLite fica para a fase seguinte) |

---

## Rastreabilidade dos requisitos

| ID | História | Tarefas | Status |
| --- | --- | --- | --- |
| HSC-01 a HSC-13 | Cliente HubSpot somente leitura | T5 | In Tasks |
| CFG-01 a CFG-04 | Configuração e segredo | T1 (CFG-03/04), T3, T7 (CFG-02) | In Tasks |
| TIP-01 a TIP-05 | Tipos de conteúdo por adaptador | T1 (TIP-01), T6, T12 (TIP-04) | In Tasks |
| TOK-01 a TOK-05 | Checagem do token | T11 | In Tasks |
| AMO-01 a AMO-05 | Amostras | T8, T12 (AMO-04) | In Tasks |
| PAG-01 a PAG-06 | Busca por ID | T8, T12 (PAG-04/05) | In Tasks |
| SRC-01 a SRC-09 | Source Code API | T9 (SRC-09 na correção do S7), T13 (SRC-06/08) | In Tasks |
| REL-01 a REL-14 | Relatório de campos | T10, T13 (REL-10/12) | In Tasks |

**Cobertura:** 61 requisitos no total, 61 mapeados para tarefas, 0 sem mapeamento.

## Critérios de sucesso

- [ ] `fase0:check-token` sai com código 0 na sandbox e mostra os escopos, ou o motivo de não mostrá-los.
- [ ] Os JSONs de 1 site page, 1 landing page e das 4 páginas do usuário estão em `data/raw/`, sem alteração.
- [ ] Um caminho dá EXISTE e o outro dá NÃO EXISTE na Source Code API.
- [ ] `data/raw/relatorio-campos.md` tem as 7 seções preenchidas a partir dos dados reais.
- [ ] Nenhuma ocorrência do token no repositório nem nas saídas dos comandos.
- [ ] Nenhuma chamada de escrita ao HubSpot além do `inspectToken`.

---

## Histórico de emendas

Emendas aprovadas na Parada 2 (2026-11-27), a partir da pesquisa do [design](design.md):

| # | Requisitos | Mudança |
| --- | --- | --- |
| E1 | TIP-01, TIP-02, SRC-01 | Caminhos de API vêm da config, com a versão 2026-09 como padrão (ADR-007) |
| E2 | SRC-06 | Ambientes da Source Code API vêm da config |
| E3 | SRC-05 | O nome do arquivo inclui o ambiente |
| E4 | HSC-08, HSC-11 | Limite diário falha na hora. `Retry-After` acima de 60 s é ignorado. O log do 429 traz o valor bruto e os headers de limite |
| E5 | TOK-02, TOK-05 | A sondagem da Source Code API usa `@hubspot`, e 200 ou 404 contam como OK |
| E6 | REL-13 (novo) | Campos sensíveis mascarados no relatório |
| E7 | REL-14 (novo, P2) | Subseção de módulos referenciados |

Emenda aprovada pelo usuário durante o Execute (2026-11-27), a partir da revisão de segurança:

| # | Requisitos | Mudança |
| --- | --- | --- |
| E8 | SRC-09 (novo) | Caminho de Source Code com segmento `.` ou `..` é recusado sem chamada, como INDETERMINADO ([S7](../../../docs/seguranca/2026-11-27-revisao-core.md)) |
