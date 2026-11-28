# ADR-003: Adaptador por tipo de conteúdo registrado em `config/content-types.json`

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** arquitetura, extensibilidade

## Contexto e problema

O escopo atual é site pages e landing pages, mas a equipe da Cortex quer incluir o blog depois, sem depender de quem escreveu a ferramenta e sem mexer no core nem nas outras etapas. Os três tipos têm endpoints diferentes, mas a forma de listar e buscar por ID é parecida.

## Fatores de decisão

- Incluir o blog com um arquivo novo e uma entrada de config
- Nenhuma mudança em `src/core/` para um tipo novo
- Trocar a versão da API (caminhos) sem mudar código

## Opções consideradas

- Registro em JSON (`config/content-types.json`) que aponta para módulos de adaptador em `src/extract/adapters/`
- Tipos fixos no código (`if tipo === 'site-page'`)
- Um módulo por tipo, sem registro, importado diretamente pelos comandos

## Resultado

Escolhida: **"Registro em JSON + adaptadores"**. Cada entrada tem `id`, `label`, `adapter`, `enabled` e `basePath`. O registro carrega só os tipos habilitados, na ordem do arquivo, e valida o nome do adaptador. Site pages e landing pages compartilham o adaptador genérico `cms-page` e só diferem no `basePath`.

### Consequências positivas

- O blog entra com uma linha na config, mais um adaptador próprio se o formato for diferente
- A versão da API é trocada editando o `basePath`
- Os comandos iteram sobre os tipos habilitados sem conhecer nenhum deles

### Consequências negativas

- Mais uma camada de indireção (config → adaptador)
- Um erro na config só aparece em tempo de execução. O registro valida e falha com mensagem clara

## Prós e contras das opções

### Registro em JSON + adaptadores ✅ Escolhida

- ✅ Extensível sem mexer no core
- ✅ Testável com uma config temporária
- ❌ A config precisa ser validada

### Tipos fixos no código

- ✅ Simples
- ❌ Incluir o blog exige mudar várias etapas

### Módulo por tipo, sem registro

- ✅ Sem config
- ❌ Os comandos precisam conhecer cada tipo

## Links

- [docs/diretrizes-iniciais.md](../diretrizes-iniciais.md) (`src/extract/pages.js`)
- Spec: TIP-01 a TIP-05
