# ADR-007: Usar a versão datada 2026-09 da API do HubSpot

- **Data:** 2026-11-27
- **Status:** Proposto
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** integração, manutenção

## Contexto e problema

Desde 30/03/2026, o HubSpot versiona as APIs por data (`2026-03`, `2026-09`), com 18 meses de suporte por versão. As rotas `v3` (`/cms/v3/pages/...`, `/cms/v3/source-code/...`) continuam funcionando, mas, pelo changelog do HubSpot, perdem suporte em setembro de 2027. A migração da Cortex, e a inclusão do blog depois dela, pode passar dessa data. Os nomes de campo mudam entre as versões (`createdAt` na `v3` e `created` na 2026-09), então a versão escolhida agora define o schema do SQLite e as colunas da planilha.

## Fatores de decisão

- Não ter que migrar a ferramenta de versão no meio do projeto
- Recomendação do HubSpot para integrações novas
- O schema e a planilha devem refletir os nomes de campo que serão usados até o fim

## Opções consideradas

- 2026-09, com os caminhos na config
- `v3` (legado), como nos exemplos mais comuns
- 2026-09 nas páginas e `v3` na Source Code API

## Resultado

Proposta: **"2026-09, com os caminhos na config"**. Os caminhos ficam em `config/content-types.json` (`basePath`) e `config/hubspot.json` (`sourceCode.metadataPath`). Assim, voltar para a `v3` ou subir para uma versão futura é uma mudança de config, sem mudar código.

### Consequências positivas

- Suporte garantido até cerca de março de 2028
- O schema das fases seguintes nasce com os nomes de campo atuais
- A versão é trocada em um lugar só

### Consequências negativas

- Menos exemplos públicos do que a `v3`
- Os valores aceitos para `environment` na Source Code 2026-09 não estão confirmados (a doc cita "staging/production", enquanto a `v3` usa `draft`/`published`). A Fase 0 vai testar isso, e se falhar, os valores ficam na config
- Cada nova versão semestral pode trazer mudanças incompatíveis, que vão exigir revisão a cada 18 meses

## Prós e contras das opções

### 2026-09 na config ✅ Proposta

- ✅ Suporte longo e recomendado
- ❌ Detalhes da Source Code API ainda não confirmados

### v3

- ✅ Mais exemplos e comportamento conhecido
- ❌ Perde suporte em set/2027, com nomes de campo diferentes

### Misto

- ✅ Usa a `v3` onde a 2026-09 é incerta
- ❌ Duas versões no mesmo projeto, com duas convenções

## Links

- [Developer platform and API versioning](https://developers.hubspot.com/docs/developer-tooling/platform/versioning)
- [Legacy API migration guide](https://developers.hubspot.com/docs/api-reference/legacy/migration-guide)
- [Design da Fase 0](../../.specs/features/fase-0-validacao-api/design.md), seção de achados da pesquisa
