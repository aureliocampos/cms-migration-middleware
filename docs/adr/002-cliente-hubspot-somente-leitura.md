# ADR-002: Cliente HubSpot somente leitura, com exceção única para inspecionar o token

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** segurança, integração

## Contexto e problema

Na conta da Cortex, páginas com template excluído aparecem em branco no editor, mas o conteúdo continua acessível pela API. Uma escrita acidental (por exemplo, um PATCH num rascunho) pode apagar esse conteúdo. As diretrizes dizem que a extração é 100% leitura. A Fase 0 também precisa mostrar os escopos do token, e o HubSpot só expõe isso para tokens de private app por um endpoint `POST` (`/oauth/v2/private-apps/get/access-token-info`).

## Fatores de decisão

- Nenhuma escrita acidental no HubSpot
- Mostrar os escopos do token, como o usuário pediu
- Um único ponto de controle, fácil de auditar

## Opções consideradas

- Política central no cliente: `GET` em qualquer caminho, `POST` só no caminho fixo do token info
- Só `GET`, inferindo os escopos pelos erros 403
- Confiar só no escopo de leitura do token, sem bloqueio no código

## Resultado

Escolhida: **"Política central no cliente"**. Toda requisição passa por `client.request()`, que lança `MethodNotAllowedError` antes de chamar o `fetch` para qualquer método diferente de `GET`. A exceção é um `POST` no caminho exato do token info, usado só por `inspectToken()`, cujo corpo (que contém o token) nunca vai para o log.

### Consequências positivas

- Duas camadas de proteção: o escopo de leitura do token e o bloqueio no código
- A auditoria é simples: um `grep` por métodos de escrita deve achar só `inspectToken`
- O comando de checagem mostra os escopos quando o endpoint aceitar o token

### Consequências negativas

- A regra "só leitura" passa a ter uma exceção, documentada aqui
- Desde 26/10/2026 não é possível criar novas private apps, e não há confirmação de que o endpoint aceite service keys. Nesse caso, a exceção não traz benefício, e o comando cai nas sondagens via `GET`
- As fases de carga (`update-draft`, `publish`) vão precisar de um cliente com outra política, a ser decidida em um ADR próprio

## Prós e contras das opções

### Política central no cliente ✅ Escolhida

- ✅ Bloqueio verificável por teste
- ✅ Mostra os escopos quando possível
- ❌ Uma exceção a manter

### Só GET

- ✅ Regra sem exceção
- ❌ Só mostra os escopos que faltam, não a lista completa

### Só o escopo do token

- ✅ Nenhum código extra
- ❌ Um token criado com escopo errado passaria sem aviso

## Links

- [Legacy private apps (HubSpot)](https://developers.hubspot.com/docs/apps/legacy-apps/private-apps/overview)
- Spec: HSC-01, HSC-13, TOK-01 a TOK-05
