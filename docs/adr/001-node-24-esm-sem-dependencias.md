# ADR-001: Node.js 24 em ESM, sem dependências externas

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** stack, segurança, manutenção

## Contexto e problema

A ferramenta de migração vai ler e, nas fases finais, gravar páginas do HubSpot da Cortex, e a equipe da Cortex vai mantê-la depois (por exemplo, para incluir o blog). As diretrizes pedem Node.js num monólito modular. Cada dependência externa aumenta a superfície de ataque de uma ferramenta que lida com tokens de produção, e também exige atualização contínua.

## Fatores de decisão

- Pouca superfície de ataque numa ferramenta que manipula tokens
- Facilidade de manutenção pela equipe da Cortex
- O Node 24 (v24.11.1, instalado) já traz `fetch`, `process.loadEnvFile`, `node:util.parseArgs` e `node:test`

## Opções consideradas

- Node.js 24, ESM, sem dependências
- Node.js com bibliotecas comuns (`axios`, `dotenv`, `commander`, `jest`)
- TypeScript com etapa de build

## Resultado

Escolhida: **"Node.js 24, ESM, sem dependências"**, porque os recursos nativos cobrem tudo o que a Fase 0 precisa (HTTP, `.env`, argumentos e testes) sem nenhum pacote de terceiros.

### Consequências positivas

- Nada para auditar no `npm audit` e nenhum risco de cadeia de suprimentos
- `git clone` e `npm test` funcionam sem `npm install`
- Testes com `node --test`, sem configuração

### Consequências negativas

- Sem tipagem estática. Os contratos ficam documentados no design e cobertos por testes
- Exige Node 24 ou mais novo (`engines.node >= 24`)
- Para o SQLite das próximas fases, será preciso decidir entre `node:sqlite` (nativo, ainda instável) e uma dependência, em outro ADR

## Prós e contras das opções

### Node.js 24, ESM, sem dependências ✅ Escolhida

- ✅ Superfície mínima e zero manutenção de pacotes
- ✅ Usa APIs padrão da web (`fetch`)
- ❌ Utilitários pequenos são escritos à mão (escrita atômica, parser de argumentos simples)

### Node.js com bibliotecas comuns

- ✅ APIs familiares
- ❌ Mais dependências sem ganho real para esta escala

### TypeScript com build

- ✅ Tipagem
- ❌ Etapa de build e dependências de desenvolvimento, desproporcionais para scripts de migração

## Links

- [docs/diretrizes-iniciais.md](../diretrizes-iniciais.md) (seção Stack)
- [Design da Fase 0](../../.specs/features/fase-0-validacao-api/design.md)
