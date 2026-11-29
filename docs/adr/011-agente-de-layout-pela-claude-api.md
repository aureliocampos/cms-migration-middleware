# ADR-011: Agente de layout pela Claude API, chamado com `fetch` e devolvendo um plano por referência

- **Data:** 2026-11-29
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** integração, IA, transformação

## Contexto e problema

Na Fase 2, cada página precisa de um layout no tema `cortex`. O mapa aprovado por pessoas resolve a maior parte, mas não todas as páginas. As diretrizes preveem um agente de IA para as que sobram. Ele devolve JSON, o script valida e executa, e o agente nunca chama a HubSpot.

Três pontos precisavam de decisão:
- como chamar o modelo, já que o projeto não tem dependências (ADR-001);
- o que o agente devolve, dado que a regra é nunca perder conteúdo;
- qual modelo usar.

Restrições da API (referência da Claude API, 2026-11):
- a saída estruturada (`output_config.format`) exige um JSON Schema sem recursão e com `additionalProperties: false` em todo objeto;
- os campos de cada módulo variam, então o layout completo não cabe num esquema fixo.

## Fatores de decisão

- Nunca perder nem inventar conteúdo
- Zero dependências (ADR-001)
- A resposta precisa ser JSON válido e verificável
- Repetível fora do Claude Code, e com custo controlado

## Opções consideradas

**O que o agente devolve:**
- um plano por referência (módulo de destino e, para cada campo, o caminho do campo de origem);
- o layout completo, com os valores;
- JSON livre, sem esquema.

**Como chamar:**
- `fetch` nativo;
- o SDK oficial `@anthropic-ai/sdk`.

## Resultado

Escolhidas: **plano por referência** e **`fetch` nativo**, com o modelo `claude-opus-5-5` como padrão configurável.

- O agente recebe:
  - no prefixo de sistema, em cache, as instruções fixas e o catálogo do tema novo;
  - na mensagem do usuário, o MD da página, o template escolhido e as linhas aprovadas dos mapas, como dica.
- Ele devolve só o plano, num esquema fixo:
  - os módulos vêm como `enum` dos caminhos do catálogo;
  - as origens vêm como `enum` dos blocos da página.

  Um valor literal só é aceito em campos de configuração (`choice`, `boolean`, `number`, cor, alinhamento e outros).
- O script monta o layout com o mesmo montador do mapa. O resultado passa pelo mesmo validador, mais uma checagem de URL e HTML ativo novos.
- A chamada é um `POST https://api.anthropic.com/v1/messages`, com os headers `x-api-key`, `anthropic-version: 2026-10-21` e `anthropic-beta: server-side-fallback-2026-07-01`. Usa `fallbacks: "default"` e repete em 429, 500 e 529 respeitando o `retry-after`. A chave só fica no `.env` (ADR-004).
- As respostas ficam em cache por hash da requisição, e o agente só roda com `--agente` e `--limite`.

### Consequências positivas

- O agente não consegue inventar texto nem URL: o conteúdo sempre vem do bloco de origem
- Um montador e um validador servem os dois caminhos (mapa e agente)
- Sem dependência nova
- O custo é controlado por página, e uma reexecução não paga de novo

### Consequências negativas

- O agente não reescreve texto. Juntar um título com um parágrafo num único rich text, por exemplo, não é possível, e a página fica pendente para decisão humana
- O cliente HTTP, o retry e a leitura da resposta são código próprio, sem os tipos e o retry do SDK
- O conteúdo das páginas enviadas ao agente sai para a Anthropic (suposição A9 da Fase 2)

## Prós e contras das opções

### Plano por referência ✅ Escolhida

- ✅ Cumpre "nunca perder nem inventar conteúdo" por construção
- ✅ O esquema é fixo e simples
- ❌ Menos flexível para reorganizar o texto

### Layout completo

- ✅ Pode reorganizar o texto
- ❌ Os valores entram como strings de JSON dentro do esquema, e o texto inventado só é pego em parte

### JSON livre

- ✅ Flexível
- ❌ Mais respostas inválidas e mais tentativas pagas

### `fetch` nativo ✅ Escolhida

- ✅ Mantém o ADR-001, e a superfície usada é uma só rota
- ❌ O retry e o tratamento de erros são código próprio

### SDK oficial

- ✅ Erros tipados, retry pronto e o padrão recomendado pela Anthropic para JS
- ❌ Primeira dependência do projeto, o que exigiria substituir o ADR-001

## Links

- [Design da Fase 2](../../.specs/features/fase-2-transformacao-layout/design.md), achado P7 e componentes `claude-client` e `layout-agent`
- [Saída estruturada (Claude API)](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- [Cache de prompt (Claude API)](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
