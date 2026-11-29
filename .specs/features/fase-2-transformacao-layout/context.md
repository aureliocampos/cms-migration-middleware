# Fase 2 — Contexto

**Reunido em:** 2026-11-29
**Spec:** [spec.md](spec.md)
**Status:** pronto para o Design, depois da aprovação da spec

---

## Limite da fase

Para cada página não arquivada que depende de legado, a fase entrega um layout no tema `cortex`, gerado e validado por máquina e salvo em arquivo. Ela também entrega os mapas (módulo, campo e template) revisados por pessoas. Nada é escrito no HubSpot.

---

## Decisões do usuário (2026-11-29)

### Limite

- **Só transformar.** Backup, rascunho e publicação ficam para a fase seguinte.

### Páginas

- **Só as não arquivadas que dependem de legado:** 1.381 páginas.
- Ficam fora as arquivadas e as 63 que já estão só no `cortex`.

### Mapa de módulos e de templates

- O script propõe e uma pessoa revisa. A proposta é por nome e semelhança dos campos, sem IA.
- O template também é proposto por script (legado → `cortex`), no mesmo fluxo dos módulos.
- **A revisão é por CSV**, com a coluna `aprovado`. Um comando converte só as linhas aprovadas em `config/module-map.json` e `config/template-map.json`.

### Agente de IA

- **Roda pela Claude API, chamada por script**, com a chave no `.env`. É repetível fora do Claude Code.
- Ele entra só nas páginas que o mapa não resolve. O script valida o que ele devolve, e ele nunca chama a HubSpot (diretrizes).

### Conteúdo

- **Regra estrita:** todo texto, imagem (URL e alt) e link do MD precisa estar no layout. Se faltar algo, a página é reprovada, com o caminho do que faltou.
- Não há lista de descarte configurável.

### Nativos

- Os módulos `@hubspot`, `@marketplace` e os referenciados só por `module_id` ficam como estão no layout.

---

## Decisões a meu critério (propostas na spec, aguardando o seu OK)

Estão na tabela de suposições da spec com "Confirmado? não":

| Suposição | O que propus |
| --- | --- |
| A4 | O que conta como conteúdo, separando a configuração de imagem e link do texto |
| A5 | Um CSV de campos, além do de módulos |
| A6 | A grade original é mantida, e os widgets viram linhas de coluna única |
| A7 | O agente só roda com `--agente` e `--limite` |
| A8 | O agente tem 2 tentativas por página |
| A9 | Os rascunhos também vão para a Anthropic |
| A10 | As URLs de imagens e arquivos não mudam |
| A11 | O validador barra URL e HTML ativo novos, mas não barra texto novo |
| A13 | Rodar `mapear` de novo não apaga a revisão feita no CSV |

A escolha do modelo, o prompt, o custo estimado e a pontuação da proposta ficam para o Design.

---

## Números do inventário que embasaram as decisões

São das páginas não arquivadas, no banco da Fase 1:

| | |
| --- | --- |
| Módulos legados diferentes em uso | 203. Os 10 mais usados cobrem 61,7% dos usos, os 50 mais usados 94,8% e os 100 mais usados 98,9% |
| Módulos do `cortex` na listagem v4 | 136 |
| Templates do `cortex` | 123 |
| Páginas com template que não existe mais | 52 |
| Usos de módulos `@hubspot` | 3.737 |
| Usos de módulos só por `module_id` | 3.806 |

---

## Ideias adiadas

- Carga no rascunho da sandbox, com backup e modo de simulação: fase seguinte.
- Criar no `cortex` os módulos que não têm equivalente: trabalho da equipe da Cortex no tema. O painel mostra quais bloqueiam mais páginas.
- Conferir a página renderizada: na revisão do rascunho, na carga.
