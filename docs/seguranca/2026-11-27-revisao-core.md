# Revisão de segurança: core da Fase 0

- **Data:** 2026-11-27
- **Escopo:** `src/core/hubspot-client.js`, `src/core/config.js`, `src/core/logger.js`, `src/core/files.js`, `.gitignore` e `.env.example`, no commit `106c853`
- **Stack:** Node.js 24, ESM, sem dependências. É uma CLI local, rodada por um operador de confiança.
- **Referência:** a skill `security-best-practices` não tem um guia para Node fora do Express. Foram usadas as regras aplicáveis do guia de Express (SSRF-001, ERROR-001 e FILES-001) e boas práticas gerais de Node.

## Resumo

Não há achado crítico. O token não vaza em log, mensagem de erro nem stack, porque o mascaramento é aplicado na construção dos erros e o corpo do `inspectToken` nunca é registrado. A política somente leitura está protegida em duas camadas: a verificação em tempo de execução e a auditoria estática nos testes.

O achado mais relevante (**S1**) é de defesa em profundidade. O cliente não fixa o host de destino, então um `path` absoluto enviaria o token para outro servidor. Os chamadores atuais não permitem isso, mas a correção é barata e protege as fases seguintes.

| ID | Severidade | Achado | Status |
| --- | --- | --- | --- |
| S1 | Média | O cliente aceita `path` absoluto e envia o token para outro host | Corrigido (`9373b7f`) |
| S2 | Baixa | O `fetch` segue redirecionamentos por padrão | Corrigido (`69086d8`) |
| S3 | Baixa | IDs vindos da API viram caminho de URL e nome de arquivo sem validação | Corrigido (`6ffc605`) |
| S7 | Informativo | Segmentos `.` e `..` no caminho da Source Code API mudam o endpoint consultado | Corrigido (`485989c`) |
| S4 | Baixa | O `.gitignore` não cobre variantes do `.env` (`.env.local`, `.env.production`) | Corrigido (`cd93756`) |
| S5 | Informativo | `HubSpotError.body` guarda o corpo bruto | Aplicado nos comandos (`d3054ce`, `3213e0f`, `b3b34c8`) |
| S6 | Informativo | Permissões do arquivo `.env` | Aplicado no README (`e30b8f8`) |

---

## Média

### S1: o cliente aceita `path` absoluto e envia o token para outro host

- **Local:** `src/core/hubspot-client.js:132` (`new URL(path, baseUrl)`), com o header `Authorization` montado na linha 104 e enviado pelo `fetch` na linha 109
- **Impacto:** se algum chamador passar um `path` absoluto (`https://outro.host/x`) ou que comece com `//`, o `new URL` troca o host, e o token vai para esse host no header `Authorization`.
- **Evidência:** `new URL('//evil.example/x', 'https://api.hubapi.com').href` devolve `https://evil.example/x`, conforme verificado no Node 24.
- **Exposição atual:** baixa. Os caminhos vêm da config, de IDs validados ou de segmentos codificados com `encodeURIComponent`. O risco cresce nas fases seguintes, quando URLs vindas do conteúdo das páginas podem ser manipuladas.
- **Correção proposta:** recusar `path` que não comece com `/` ou que comece com `//`. Depois de montar a URL, confirmar que `url.origin` é igual à origem do `baseUrl`, ou lançar erro antes do `fetch`. Incluir um teste com os dois casos.

## Baixa

### S2: o `fetch` segue redirecionamentos por padrão

- **Local:** `src/core/hubspot-client.js:109-114`
- **Risco:** a API do HubSpot não deveria redirecionar. Um redirecionamento inesperado levaria a requisição para outro destino. O padrão Fetch manda remover o `Authorization` em redirecionamento para outra origem, mas isso não foi verificado no Node 24, e o redirecionamento na mesma origem mantém o header.
- **Correção proposta:** usar `redirect: 'error'` no `fetch`. Um redirecionamento passa a falhar como `NetworkError` (tipo `network`), com mensagem clara.

### S3: IDs vindos da API viram caminho de URL e nome de arquivo sem validação

- **Local:** ainda não existe. Vai aparecer em `src/extract/pages.js` (T8), no `byIdPath(item.id)` e em `<tipo>-<id>.json`.
- **Risco:** o PAG-04 valida só os IDs digitados na CLI. O ID do primeiro item da listagem (AMO-01) vem da resposta da API. Um ID com `../` mudaria o endpoint (veja `new URL('/x/123/../../../oauth', base)`) e escaparia de `data/raw/` ao gravar o arquivo.
- **Correção proposta:** no T8, aplicar a mesma validação (`/^\d+$/`) aos IDs vindos da resposta, antes de montar o caminho e o nome do arquivo. Um ID inválido entra em `failures`, com mensagem clara.

### S4: o `.gitignore` não cobre variantes do `.env`

- **Local:** `.gitignore:2`
- **Risco:** um `.env.local` ou `.env.production` criado depois (por exemplo, com o token de produção) seria versionado e enviado para o repositório compartilhado com a Cortex.
- **Correção proposta:** trocar a regra por `.env*` com a exceção `!.env.example`.

## Informativo

### S5: `HubSpotError.body` guarda o corpo bruto

- **Local:** `src/core/hubspot-client.js:146`
- O HSC-09 exige o corpo completo no erro. Os comandos (T11 a T13) devem imprimir só `status`, `message` e os escopos exigidos, nunca o `body` inteiro, que pode conter dados das páginas.

### S6: permissões do arquivo `.env`

- Recomendar no README (T14) `chmod 600 .env`, para que outros usuários da máquina não leiam o token.

### S7: segmentos `.` e `..` no caminho da Source Code API

- **Local:** `src/extract/assets-check.js` (`encodeSourcePath`), achado durante o T9.
- O `encodeURIComponent` não codifica `.`, e o `new URL` resolve `..` como segmento de diretório. Um caminho como `../../oauth/v1/x` consultaria outro endpoint, e não o arquivo pedido.
- **Exposição:** baixa. O caminho é digitado pelo operador, o S1 mantém a chamada no `api.hubapi.com` e a política continua sendo só GET. O efeito prático é um resultado enganoso, não vazamento.
- **Correção (`485989c`):** caminhos com segmento `.` ou `..` são recusados sem chamada, com resultado INDETERMINADO. Aprovada pelo usuário e registrada na spec como SRC-09 (emenda E8).

---

## Verificado sem achado

- **Token em log e erros:** é mascarado na construção de todas as mensagens (linhas 119 e seguintes). O teste `HSC-12` cobre a mensagem, o stack e o log.
- **Token em URL ou query:** não ocorre. O token vai só no header e no corpo do `inspectToken`.
- **Política somente leitura:** a verificação em tempo de execução (linha 61, caminho exato) e a auditoria estática (`test/seguranca/sem-escrita.test.js`) estão ativas.
- **Timeout:** o `AbortSignal.timeout` também cobre a leitura do corpo.
- **Escrita de arquivos:** o `sanitizeFileName` remove separadores (`files.js:17`), e a escrita é atômica na mesma pasta.
- **Config:** o `.env` é lido com `parseEnv`, sem `eval` e sem expansão de variáveis.
