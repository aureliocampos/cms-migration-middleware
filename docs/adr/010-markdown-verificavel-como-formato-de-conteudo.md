# ADR-010: Markdown verificável como formato do conteúdo das páginas

- **Data:** 2026-11-28
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** conteúdo, formato, transformação

## Contexto e problema

O MD de cada página vai servir de fonte para recriar as páginas no tema novo, e o conteúdo não passa por revisão humana. Ele precisa ser legível e, ao mesmo tempo, completo o bastante para uma máquina reconstruir cada módulo sem perder nada. Escrever um parser de YAML sem dependências (ADR-001) só para verificar o arquivo seria caro e arriscado.

## Fatores de decisão

- Nunca perder conteúdo, com uma verificação automática no lugar da revisão humana
- Determinismo (ADR-006)
- Zero dependências
- Ser útil para a transformação e para o agente de IA das fases seguintes

## Opções consideradas

- Front matter com valores em JSON e um bloco JSON por módulo
- Markdown "puro" (só texto legível)
- JSON por página, sem Markdown

## Resultado

Escolhida: **"Front matter com valores em JSON e um bloco JSON por módulo"**.
- **Front matter:** uma linha por chave, `chave: <JSON>`. O YAML 1.2 aceita JSON, então qualquer leitor YAML entende, e a verificação lê com `JSON.parse`.
- **Corpo:** para cada módulo, na ordem da página, um título, uma parte legível e um bloco cercado ` ```json bloco ` com os parâmetros originais.
- **Verificação:** o arquivo gerado é lido de volta e comparado em profundidade com o que saiu do parser. A página só avança de estado se tudo bater.

### Consequências positivas

- A verificação é exata e determinística
- As fases seguintes leem os blocos sem heurística
- O texto legível ajuda pessoas e o agente a entender a página

### Consequências negativas

- O MD fica maior que um Markdown só de texto
- A parte legível é derivada e não é verificada. A fonte é sempre o bloco JSON

## Prós e contras das opções

### Front matter JSON + blocos JSON ✅ Escolhida

- ✅ Legível e verificável
- ❌ Arquivo maior

### Markdown puro

- ✅ Mais limpo para ler
- ❌ Perde a estrutura dos módulos e não dá para verificar que nada se perdeu

### JSON por página

- ✅ Fácil de verificar
- ❌ Ruim de ler e contraria as diretrizes (um MD por página)

## Links

- [Spec da Fase 1](../../.specs/features/fase-1-inventario-extracao/spec.md), MD-01 a VER-03
- [Design da Fase 1](../../.specs/features/fase-1-inventario-extracao/design.md)
