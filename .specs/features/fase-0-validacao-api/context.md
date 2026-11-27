# Fase 0 — Validação da API: contexto

**Coletado em:** 2026-11-27
**Spec:** `.specs/features/fase-0-validacao-api/spec.md`
**Status:** Aprovado em 2026-11-27

---

## Limite da feature

Provar, só com leitura e contra a sandbox, como a API do HubSpot entrega site pages e landing pages, e se a Source Code API indica a existência de templates e módulos. Entrega comandos de linha (`npm run fase0:*`), um cliente HubSpot reutilizável nas fases seguintes e o relatório `data/raw/relatorio-campos.md`. Não grava nada no HubSpot (com a exceção descrita abaixo) e não inicia o pipeline de migração.

---

## Decisões de implementação

### Segurança e acesso

- Todas as chamadas são GET. A única exceção é `POST /oauth/v2/private-apps/get/access-token-info`, usada só no comando de checagem do token, num caminho fixo.
- O token fica em `.env` na raiz, na variável `HUBSPOT_TOKEN_SANDBOX`. O `.env` fica no `.gitignore`, e o `.env.example` é versionado com a variável vazia.
- O token nunca aparece no código, no log, em mensagens de erro nem nos arquivos de `data/`.

### Quem executa e quanto o Claude lê

- O usuário cola o token no `.env`. O Claude roda os comandos, mas não lê o `.env` nem os JSONs brutos.
- Os comandos imprimem só resumos. O relatório de campos é gerado 100% por script, de forma determinística, e é o único artefato da execução que o Claude lê.

### Dados

- `data/` é versionado, porque o repositório é privado e a pessoa responsável da Cortex precisa acessar os JSONs. Os arquivos podem ser apagados depois.

### Stack

- Node.js 24 (v24.11.1), ESM, sem dependências: `fetch` nativo, `process.loadEnvFile` e `node:test`.

### Processo

- Branch `fase-0/validacao-api`, com um commit atômico por tarefa. O merge fica com o usuário.
- Três paradas de revisão: spec, design com ADRs e tarefas.
- As decisões arquiteturais são registradas como ADRs em `docs/adr/` (skill `create-adr`).
- As diretrizes (`docs/diretrizes-iniciais.md`) não são editadas sem perguntar. As divergências ficam registradas na spec.

### A critério do agente

- Formato exato das mensagens no terminal e do log, desde que fique em uma linha por chamada e sem o token.
- Organização interna dos módulos, desde que siga a estrutura das diretrizes (`src/core`, `src/extract`, `src/report`).

### Áreas cinzentas não discutidas → premissas

Estão registradas na seção "Premissas e perguntas abertas" da spec, com o valor padrão e a justificativa: política de retry, ambiente padrão da Source Code API, busca por ID sem tipo, sobrescrita de arquivos, limites do relatório e timeout.

---

## Referências específicas

- Páginas que o usuário vai informar para teste: uma drag and drop, uma estática, uma em branco (template excluído) e uma traduzida.
- Dois caminhos de Source Code informados pelo usuário: um que existe e outro excluído.

---

## Ideias adiadas

- Inclusão do blog: um adaptador novo e uma entrada em `config/content-types.json`, numa fase futura.
- Confirmação de que a sandbox preserva o conteúdo órfão como produção (passo 6 da Fase 0 nas diretrizes): exige ler produção, o que está fora desta entrega. Fora do escopo por decisão do usuário (P1 da spec).
- Revisão das diretrizes, do schema do SQLite e das colunas da planilha (passo 7 da Fase 0 nas diretrizes): depois do relatório, com o usuário.
