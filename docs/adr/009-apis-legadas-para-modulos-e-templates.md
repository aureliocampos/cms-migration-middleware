# ADR-009: Usar as APIs legadas de módulos (v4) e templates (v2) só para leitura do inventário

- **Data:** 2026-11-28
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** integração, inventário

## Contexto e problema

As páginas apontam para muitos módulos só pelo `module_id` numérico, sem caminho. A Source Code API só busca por caminho. A Fase 1 também precisa da lista de todos os templates, para apontar quais nenhuma página usa.

Na sandbox, em 2026-11-28:
- `GET /content/api/v4/custom_widgets` lista os 572 módulos, com `moduleId`. É esse número que as páginas usam como `module_id`, e ele é diferente do `id` da sandbox;
- `GET /content/api/v2/templates` lista os 693 templates, com o `path`.

Nenhuma API da versão 2026-09 (ADR-007) oferece essas informações.

## Fatores de decisão

- Resolver o `module_id` sem investigação manual
- Listar os candidatos à exclusão do Design Manager
- Continuar somente leitura (ADR-002)
- O risco de desativação das APIs legadas

## Opções consideradas

- Usar as APIs legadas, com os caminhos na config e uma queda controlada
- Não resolver o `module_id` e deixar esses módulos como "não verificáveis"
- Percorrer a árvore da Source Code API para listar os arquivos

## Resultado

Escolhida: **"APIs legadas, com os caminhos na config e uma queda controlada"**.
- O `extract` monta o mapa `moduleId → path` e a lista de templates no começo de cada execução.
- Se uma das APIs falhar, as referências por `module_id` ficam `indeterminado`, ou a lista de templates órfãos fica "indisponível". O inventário de páginas continua.
- Só GET.

### Consequências positivas

- 14 dos 17 `module_id` da amostra da Fase 0 foram resolvidos
- A lista de templates órfãos fica viável
- Só cerca de 13 chamadas por execução

### Consequências negativas

- Não há data de desativação documentada, e a ferramenta pode ter que mudar se o HubSpot desligar essas APIs
- A listagem não traz módulos excluídos, então "não encontrado" não diferencia "excluído" de "nativo"
- A resposta traz `source`, `css` e `body` completos. Esses campos são descartados na hora e nunca são guardados nem logados

## Prós e contras das opções

### APIs legadas ✅ Escolhida

- ✅ Fonte direta e confirmada na sandbox
- ❌ Legadas, sem garantia de prazo

### Não resolver

- ✅ Nada novo
- ❌ Muitas páginas ficariam com dependências desconhecidas, que é justamente o que impede a limpeza

### Árvore da Source Code API

- ✅ API atual
- ❌ Não traz o `moduleId`, então não resolve o problema principal, e exige uma chamada por pasta

## Links

- [Get module by ID (legado)](https://developers.hubspot.com/docs/api-reference/legacy/cms/legacy-modules/get-ModuleBy-id)
- [Design da Fase 1](../../.specs/features/fase-1-inventario-extracao/design.md), achados P4 e P5
