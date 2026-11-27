# ADR-006: Inventário e relatórios determinísticos, sem LLM lendo JSON bruto

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** arquitetura, IA, custo

## Contexto e problema

As diretrizes dizem que inventário e extração são determinísticos, sem LLM, e que o agente de IA só atua na transformação de páginas bagunçadas. O projeto é desenvolvido com o Claude Code, e os JSONs de página do HubSpot são grandes, com mais de 50 campos e HTML embutido. Pedir ao assistente para ler esses arquivos e resumi-los gasta tokens, dá resultados diferentes a cada vez e não pode ser repetido pela Cortex.

## Fatores de decisão

- Gastar os tokens do Claude só no desenvolvimento
- Gerar os mesmos resultados a partir dos mesmos dados
- A Cortex tem que conseguir rodar os relatórios sem o assistente

## Opções consideradas

- Scripts determinísticos geram os relatórios, e o assistente lê só o resultado
- O assistente lê os JSONs e escreve o relatório
- Um misto: o script extrai, e o assistente interpreta os brutos quando necessário

## Resultado

Escolhida: **"Scripts determinísticos"**. Os comandos imprimem só resumos (tipo, ID, nome, arquivo, tamanho). Os relatórios, como `data/raw/relatorio-campos.md`, são gerados por funções puras, com ordenação estável e sem data de geração, então saem iguais byte a byte a partir dos mesmos dados. O assistente não lê o `.env` nem os JSONs brutos.

### Consequências positivas

- O relatório pode ser auditado e repetido pela Cortex
- Custo de tokens previsível, já que só o relatório final é lido
- Coerente com a regra das diretrizes para a etapa de inventário

### Consequências negativas

- O relatório só mostra o que o script foi programado para mostrar. Um padrão inesperado exige ajustar o script, em vez de pedir uma interpretação livre
- Os limites de tamanho (profundidade 8, 200 caminhos por estrutura) podem esconder detalhes, que aparecem sinalizados no relatório

## Prós e contras das opções

### Scripts determinísticos ✅ Escolhida

- ✅ Repetível, barato e auditável
- ❌ Menos flexível para análise exploratória

### Assistente lê os JSONs

- ✅ Flexível
- ❌ Caro, não repetível, e expõe os dados da cliente ao contexto do modelo

### Misto

- ✅ Equilíbrio
- ❌ Sem fronteira clara, o custo volta a crescer

## Links

- [docs/diretrizes-iniciais.md](../diretrizes-iniciais.md) (seção Princípios)
- Spec: AMO-05, REL-01 a REL-12
