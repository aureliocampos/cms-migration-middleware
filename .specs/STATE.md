# STATE

## Decisions

As decisões de nível de projeto estão detalhadas nos ADRs em [docs/adr/](../docs/adr/). Cada entrada abaixo é um resumo e aponta para o ADR correspondente, que é a fonte oficial.

### AD-001
- **Decision**: Node.js 24 em ESM, sem dependências externas. Ver [ADR-001](../docs/adr/001-node-24-esm-sem-dependencias.md)
- **Reason**: os recursos nativos cobrem a necessidade, com superfície mínima
- **Trade-off**: sem tipagem estática, e utilitários escritos à mão
- **Scope**: projeto inteiro
- **Date**: 2026-11-27
- **Status**: active

### AD-002
- **Decision**: cliente HubSpot somente leitura, com `POST` permitido só em `inspectToken`. Ver [ADR-002](../docs/adr/002-cliente-hubspot-somente-leitura.md)
- **Reason**: evitar escrita acidental que apague conteúdo órfão
- **Trade-off**: uma exceção a manter, e as fases de carga vão precisar de outra política
- **Scope**: `src/core/hubspot-client.js` e todo código que chama o HubSpot
- **Date**: 2026-11-27
- **Status**: active

### AD-003
- **Decision**: tipos de conteúdo como adaptadores registrados em `config/content-types.json`. Ver [ADR-003](../docs/adr/003-adaptador-por-tipo-de-conteudo.md)
- **Reason**: incluir o blog sem mudar o core
- **Trade-off**: uma camada de indireção, e a config precisa ser validada
- **Scope**: `src/extract/` e as fases seguintes
- **Date**: 2026-11-27
- **Status**: active

### AD-004
- **Decision**: segredos só em `.env` na raiz, mascarados em log e erros. Ver [ADR-004](../docs/adr/004-segredos-em-env-mascarados-nos-logs.md)
- **Reason**: o repositório é compartilhado com a Cortex
- **Trade-off**: diverge das diretrizes (`config/.env`)
- **Scope**: projeto inteiro
- **Date**: 2026-11-27
- **Status**: active

### AD-005
- **Decision**: `data/` versionado no repositório privado, de forma temporária. Ver [ADR-005](../docs/adr/005-versionar-data-no-repositorio-privado.md)
- **Reason**: a Cortex precisa acessar os dados
- **Trade-off**: dados da cliente, incluindo `password` de páginas, ficam no histórico do git
- **Scope**: `data/`
- **Date**: 2026-11-27
- **Status**: active

### AD-006
- **Decision**: inventário e relatórios gerados por script determinístico. O assistente não lê o `.env` nem os JSONs brutos. Ver [ADR-006](../docs/adr/006-inventario-e-relatorios-deterministicos.md)
- **Reason**: poupar tokens do Claude e ter resultados repetíveis
- **Trade-off**: menos flexibilidade para análise exploratória
- **Scope**: `src/report/` e todos os comandos que leem dados
- **Date**: 2026-11-27
- **Status**: active

### AD-007
- **Decision**: API do HubSpot na versão datada 2026-09, com os caminhos na config. Ver [ADR-007](../docs/adr/007-api-hubspot-versao-2026-09.md)
- **Reason**: a `v3` perde suporte em set/2027, e o HubSpot recomenda a versão datada
- **Trade-off**: menos exemplos, e detalhes da Source Code API ainda não confirmados
- **Scope**: `config/`, `src/extract/` e o schema das fases seguintes
- **Date**: 2026-11-27
- **Status**: active

## Handoff

- **Feature**: `.specs/features/fase-0-validacao-api`
- **Phase / Task**: Execute concluído — T1 a T14, Verifier PASS na iteração 2 ([validation.md](features/fase-0-validacao-api/validation.md))
- **Completed**: T1 a T14; segurança S1 a S7 corrigidos ou aplicados; correções do Verifier em `5b76053`, `a789661` e `224f989`
- **In-progress** (file:line): nenhum
- **Next step**: decisões do usuário sobre F5 (HSC-08, `Date.parse` aceita `-1`/`1.5` em `src/core/hubspot-client.js:81-82`) e F6 (texto da spec em HSC-09, HSC-13 e REL-14). Depois, Etapa 5: o usuário cola o token no `.env`, roda `check-token` e `amostras`, informa 4 IDs e 2 caminhos; gerar o relatório e ler só `data/raw/relatorio-campos.md`
- **Blockers**: token da sandbox e IDs/caminhos reais (usuário)
- **Uncommitted files**: nenhum
- **Branch**: fase-0/validacao-api (push até `e30b8f8` feito pelo usuário; correções do Verifier e este registro ainda locais)
