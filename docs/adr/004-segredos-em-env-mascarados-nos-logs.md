# ADR-004: Segredos só em `.env` e mascarados nos logs

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** segurança

## Contexto e problema

A ferramenta usa um token da sandbox agora e, nas fases finais, um token de produção da Cortex. O repositório é versionado e compartilhado com a pessoa responsável da Cortex. Um token num arquivo versionado, num log ou numa mensagem de erro dá acesso à conta. As diretrizes previam o `.env` em `config/`, e o usuário decidiu deixá-lo na raiz.

## Fatores de decisão

- O token nunca no código, no git, no log nem em `data/`
- A configuração tem que ser simples para quem vai rodar a ferramenta
- O Node 24 lê `.env` nativamente

## Opções consideradas

- `.env` na raiz, fora do git, com `.env.example` versionado e mascaramento no logger
- `config/.env`, como nas diretrizes
- Variáveis de ambiente do shell, sem arquivo

## Resultado

Escolhida: **"`.env` na raiz, com mascaramento"**. O token fica em `HUBSPOT_TOKEN_SANDBOX` (e futuramente numa variável de produção), lido com `process.loadEnvFile`. O `.env` está no `.gitignore`. O logger e as classes de erro substituem qualquer ocorrência do token por `***`, e o corpo do `inspectToken` nunca é registrado.

### Consequências positivas

- Segue a convenção do Node, sem precisar de um caminho customizado
- O `.env.example` mostra o que preencher, sem segredo
- Mesmo com um bug que inclua o token numa mensagem, o mascaramento protege a saída

### Consequências negativas

- Diverge das diretrizes (`config/.env`). É preciso atualizar o texto delas quando o usuário autorizar
- O mascaramento só cobre segredos conhecidos pelo processo, não dados sensíveis vindos da API (veja o ADR-005)

## Prós e contras das opções

### `.env` na raiz ✅ Escolhida

- ✅ Convenção conhecida
- ✅ `process.loadEnvFile()` sem argumento
- ❌ Diverge das diretrizes

### `config/.env`

- ✅ Segue as diretrizes
- ❌ Caminho incomum, fácil de esquecer no `.gitignore`

### Só variáveis do shell

- ✅ Nenhum arquivo
- ❌ Atrito para quem não é desenvolvedor, e fácil de vazar pelo histórico do shell

## Links

- Spec: CFG-01 a CFG-04, HSC-12, HSC-13
- [ADR-002](002-cliente-hubspot-somente-leitura.md)
