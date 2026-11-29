# Fase 1 — Contexto

**Reunido em:** 2026-11-28
**Spec:** [spec.md](spec.md)
**Status:** pronto para o Design, depois da aprovação da spec

---

## Limite da fase

O inventário completo das site pages e landing pages da sandbox, incluindo as arquivadas, com:
- as dependências de tema, template e módulos;
- a checagem de existência de cada um;
- um MD por página, completo e verificável, separado por idioma;
- a entrega em CSV e num painel HTML.

A fase é 100% leitura no HubSpot.

---

## Decisões do usuário

### Escopo e ambiente

- A Fase 1 cobre inventário, extração e Markdown, as três juntas.
- O projeto inteiro roda primeiro na sandbox. Depois de validado e aprovado, a mesma lógica é aplicada em produção.
- Não é preciso comparar sandbox e produção agora.

### O papel do Markdown

- O MD será reutilizado para recriar as páginas com o tema novo e os módulos novos.
- O conteúdo **não** passa por revisão humana. Por isso, o MD precisa ser completo e verificável por máquina (VER-01).

### Prioridade

- O principal é o conteúdo e saber quais páginas usam temas descontinuados.
- O objetivo do middleware é migrar as páginas para um tema único e depois excluir e limpar o Design Manager sem prejudicar nenhuma página.

### Tema novo

- O tema novo é `cortex`. Todos os outros contam como descontinuados.

### Páginas incluídas

- Todas as páginas, incluindo as arquivadas: entram no inventário e geram MD.

### Módulos

- Para achar o módulo pelo `module_id`, o sistema usa o mapa `moduleId → path` da API legada (pesquisa de 2026-11-28).
- Se o módulo não for encontrado, ele só fica sinalizado. A causa fica para depois.

### Órfãos

- Templates e módulos que nenhuma página usa aparecem como **candidatos** à exclusão, com aviso de que blog, emails, partials e outros templates não foram verificados.

### Entrega

- A entrega é um CSV com uma linha por página, mais o painel HTML.

### Diretrizes

- Eu proponho as mudanças e você aprova antes de eu editar.
- A revisão foi aprovada e aplicada em 2026-11-28, no commit `1708470`.

---

## Decisões a meu critério

- **Formato do corpo do MD:** parte legível, seguida de um bloco ` ```json bloco ` por módulo.
- **Nomes e caminhos:** os nomes dos comandos (`extract`, `transform`, `report`), o nome do arquivo MD e o caminho do painel.
- **Ordem dos blocos:** a regra para `widgets` sem `order`.

## Áreas não discutidas → suposições

Estes pontos estão registrados na spec com o padrão escolhido:
- A2: arquivada no painel × excluída;
- A4: regra de "depende de legado";
- A5: rich text mantido em HTML;
- A8: fonte da lista de templates;
- A9: aviso do `node:sqlite`.

---

## Referências

- O relatório de campos da Fase 0, [data/raw/relatorio-campos.md](../../../data/raw/relatorio-campos.md), mostra as três formas de apontar para um módulo, os temas e os campos de idioma.
- Página traduzida usada de exemplo: `228742035729` (`en`, traduzida de `228743872612`).
- Template excluído usado de exemplo: `/cortex-intelligence/templates/levantada-de-mao.html`, que responde 404.

## Ideias adiadas

- Investigar se um módulo não encontrado foi excluído ou é nativo do HubSpot.
- Verificar o uso de módulos e templates em blog, emails e partials globais, antes de qualquer exclusão.
- Converter rich text de HTML para Markdown.
- Comparar sandbox e produção, e o casamento por URL/slug, na etapa de produção.
