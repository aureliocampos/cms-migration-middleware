# ADR-008: Usar o `node:sqlite` embutido como inventário e controle de estado

- **Data:** 2026-11-28
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** dados, dependências

## Contexto e problema

As diretrizes pedem SQLite como inventário e como controle do estado de cada página, para que os comandos possam ser retomados. O ADR-001 pede zero dependências externas. O Node 24 traz o módulo `node:sqlite` (`DatabaseSync`), mas ele ainda é marcado como experimental e emite um `ExperimentalWarning` toda vez que é carregado. No Node v24.11.1 instalado, o módulo funciona com o SQLite 3.50.4.

## Fatores de decisão

- Manter o ADR-001 (sem `npm install`, superfície mínima)
- Transações, para a regra de "o arquivo é gravado antes do estado" (EST-03)
- Uma saída limpa nos comandos e nos testes
- O risco de a API mudar em versões futuras do Node

## Opções consideradas

- `node:sqlite`, com o aviso desligado nos scripts
- `better-sqlite3` (dependência nativa)
- Estado em arquivos JSON, sem SQLite

## Resultado

Escolhida: **"`node:sqlite`, com o aviso desligado nos scripts"**.
- Os scripts do `package.json`, inclusive o `test`, rodam `node --disable-warning=ExperimentalWarning`. A flag desliga só esse tipo de aviso.
- Todo o uso do módulo fica em `src/store/`.
- A versão do schema fica em `PRAGMA user_version`, e as migrações rodam ao abrir o banco.

### Consequências positivas

- Zero dependências, sem compilação nativa
- Transações e consultas SQL para o relatório
- O banco `data/migracao.db` pode ser aberto por qualquer cliente SQLite

### Consequências negativas

- A API do módulo pode mudar numa versão futura do Node, e por isso fica isolada em `src/store/`
- Quem rodar `node cli.js` direto, sem o `npm run`, vai ver o aviso

## Prós e contras das opções

### `node:sqlite` ✅ Escolhida

- ✅ Embutido no Node e compatível com o ADR-001
- ❌ Experimental

### `better-sqlite3`

- ✅ Estável e muito usado
- ❌ Dependência nativa, que contraria o ADR-001 e exige compilação

### Estado em JSON

- ✅ Nada novo
- ❌ Sem transações nem consultas, e contraria as diretrizes

## Links

- [Documentação do `node:sqlite`](https://nodejs.org/api/sqlite.html)
- [Design da Fase 1](../../.specs/features/fase-1-inventario-extracao/design.md), achado P7
