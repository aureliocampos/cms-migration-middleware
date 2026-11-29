# ADR-012: Mapas de migração propostos por script e aprovados por pessoa em CSV, com descarte só por aprovação explícita

- **Data:** 2026-11-29
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** processo, transformação, dados

## Contexto e problema

Para recriar as páginas no tema `cortex`, cada módulo legado precisa de um destino, e cada campo dele também. O mesmo vale para os templates. O inventário mostra:
- 203 módulos legados em uso nas páginas não arquivadas, sendo que os 50 mais usados cobrem 95% dos usos;
- uns 834 campos com texto;
- uns 11.500 valores de configuração (cores e valores como `center`), que não são conteúdo legível.

A regra do projeto é nunca perder conteúdo. Ao mesmo tempo, parte dos campos antigos (configuração de cor, cabeçalho do template antigo) não tem lugar no tema novo.

## Fatores de decisão

- Ninguém deve montar o mapa do zero
- A decisão de destino, e principalmente a de descartar, precisa ser humana e rastreável
- A revisão precisa caber numa ferramenta comum (Excel ou Google Sheets)
- Rodar a proposta de novo não pode apagar a revisão

## Opções consideradas

- O script propõe e uma pessoa aprova em CSV
- O script propõe e a pessoa edita o JSON direto
- A proposta aparece no painel HTML, só para leitura, e a aprovação é no JSON
- O descarte vem de uma lista configurável de chaves, ou de uma classificação automática pelo valor

## Resultado

Escolhida: **o script propõe e uma pessoa aprova em CSV, com o `descartar` como um destino que só vale com aprovação**.

- O `mapear` escreve três CSVs: módulos, campos e templates.
  - A coluna `destino` traz a proposta, que a pessoa pode trocar.
  - A coluna `aprovado` vem vazia.
  - Rodar de novo mantém o `destino` e o `aprovado` que a pessoa editou.
- O `aprovar-mapas` converte só as linhas com `aprovado = sim` em `config/module-map.json` e `config/template-map.json`. É tudo ou nada: uma linha com erro impede a escrita.
- O `descartar` pode ser proposto pelo script (por exemplo, para um campo só de cor), mas só vale se uma pessoa aprovar. Nem o agente nem o mapa automático descartam nada.
- O inventário mostra quantas strings cada página perdeu por descarte aprovado.

### Consequências positivas

- Toda perda de conteúdo é uma decisão humana registrada no repositório (ADR-005)
- A revisão acontece numa planilha comum
- A mesma proposta pode ser refinada em várias rodadas

### Consequências negativas

- São umas 834 linhas de campos para revisar, mas a ordem por uso concentra o trabalho no topo
- Um CSV editado à mão pode ter erros de digitação. A validação no `aprovar-mapas` pega isso, mas exige uma nova rodada

## Prós e contras das opções

### CSV com aprovação ✅ Escolhida

- ✅ Ferramenta comum, revisão linha a linha, rastreável no git
- ❌ É preciso cuidar do separador e da codificação do Excel (resolvido na leitura)

### Editar o JSON

- ✅ Sem conversão
- ❌ Difícil revisar centenas de linhas, e é fácil errar a sintaxe

### Painel HTML

- ✅ Visual
- ❌ A aprovação continua no JSON

### Lista de descarte ou classificação automática

- ✅ Menos linhas para revisar
- ❌ Descarta conteúdo sem decisão humana, contra o princípio do projeto

## Links

- [Spec da Fase 2](../../.specs/features/fase-2-transformacao-layout/spec.md), MAP-01 a MAP-09 e a emenda E1 do design
- [Design da Fase 2](../../.specs/features/fase-2-transformacao-layout/design.md), componentes `maps/*`
