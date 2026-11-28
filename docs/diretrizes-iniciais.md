# Diretrizes iniciais — Migração e limpeza de temas HubSpot (Cortex)

Revisado em 2026-11-28 com os achados da Fase 0 ([relatório de campos](../data/raw/relatorio-campos.md), [proposta de revisão](../.specs/features/fase-1-inventario-extracao/revisao-diretrizes.md)). As decisões técnicas estão nos [ADRs](adr/README.md).

## Objetivo

Inventariar todas as páginas do HubSpot CMS da Cortex (site pages e landing pages; o blog fica fora do escopo agora, mas a arquitetura deve permitir que a equipe da Cortex o inclua depois), identificar temas, templates e módulos usados ou órfãos, extrair o conteúdo sem perdas e migrar tudo para um único tema novo. Nunca perder conteúdo. Nunca atualizar página sem backup.

A dor principal: saber quais páginas usam temas, templates e módulos descontinuados, para migrá-las ao tema novo e então excluir e limpar o Design Manager sem prejudicar nenhuma página. Conteúdo e uso de temas vêm antes de qualquer outro detalhe.

## Contexto

- Há 572 módulos no Design Manager da sandbox, nas pastas `cortex-intelligence` (167), `theme-cortex-intelligence` (152), `cortex` (136), `@marketplace` (86), `Academy-copy` (17), `custom` (6) e `cortex-theme` (6). Os templates usam também `hs-cortex-theme` e `atlas-theme copy`. A lista completa de temas sai do inventário. Alguns temas, templates e módulos foram excluídos.
- Páginas com template excluído aparecem em branco no editor, mas o conteúdo continua acessível via API. Não selecionar novo template pelo editor: isso apaga o conteúdo.
- A sandbox de desenvolvedor foi clonada de produção e contém todas as páginas. O projeto inteiro (extração, transformação, carga e publicação) roda primeiro na sandbox. Só depois de tudo validado e aprovado na sandbox a mesma lógica é aplicada em produção.
- IDs podem diferir entre sandbox e produção. O casamento entre ambientes é feito por URL e slug.
- A separação de marca por oferta e cor não é mais relevante: a marca agora é unificada.
- Há páginas em vários idiomas. Separar por idioma e manter o vínculo entre traduções: campos `language`, `translatedFromId` (ID da página original) e o mapa `translations`, por idioma. Quando `language` não vem, a página vai para `markdown/sem-idioma/` e o idioma não é presumido.
- As páginas apontam para módulos de três formas: caminho absoluto (`/cortex/modules/...`), caminho relativo ao template (`../modules/...`) ou só `module_id` numérico. O `module_id` corresponde ao `moduleId` da API legada de módulos (`GET /content/api/v4/custom_widgets`), e não ao `id` da sandbox. Módulo que não aparece nessa listagem é sinalizado como "não encontrado" (excluído ou nativo do HubSpot), sem investigar a causa por enquanto.

## Princípios

- Extração é 100% leitura. O escopo `content` do token também permite escrita, então quem garante a leitura é o cliente HubSpot: só GET, com uma única exceção, o POST que inspeciona o token ([ADR-002](adr/002-cliente-hubspot-somente-leitura.md)).
- Inventário e extração são determinísticos: script, sem LLM.
- Agente de IA só na transformação de páginas bagunçadas. O agente decide o layout e devolve JSON; o script valida e executa. O agente nunca chama a API do HubSpot diretamente.
- Toda carga (na sandbox e, depois, em produção): backup do JSON atual, atualização apenas do rascunho, revisão humana e só então publicação.
- Modo de simulação obrigatório na carga.
- Pausa de cerca de 300 ms entre chamadas e retry com backoff ao receber 429. Cache de checagem de templates e módulos.

## Stack

- Node.js, monólito modular.
- SQLite como inventário e controle de estado. JSONs brutos, MDs e backups ficam em arquivos.

## Estrutura

- `src/core/`: cliente HubSpot (auth, pausa, retry 429), conexão SQLite, logger.
- `src/extract/pages.js`: lista site pages e landing pages com paginação, usando um adaptador por tipo de conteúdo registrado em config/content-types.json. Incluir o blog depois deve exigir só um novo adaptador e uma entrada nessa config, sem mudar o core nem as demais etapas.
- `src/extract/assets-check.js`: verifica se template e módulos existem, com cache. Templates e módulos referenciados por caminho usam a Source Code API (404 = excluído); caminhos relativos são resolvidos a partir da pasta do `templatePath`. Módulos referenciados só por `module_id` usam o mapa `moduleId → path` montado com a listagem da API legada de módulos.
- `src/extract/content-parser.js`: lê as três estruturas (seções drag and drop, widgets de páginas estáticas e widget containers) e normaliza num formato único, marcando o tipo de origem. Uma página pode ter mais de uma estrutura ao mesmo tempo, e o aninhamento não tem limite de profundidade.
- `src/transform/to-markdown.js`: gera um MD por página, separado por pasta de idioma.
- `src/transform/mapper.js`: mapeamento fixo de módulo antigo para módulo novo, a partir de `config/module-map.json`.
- `src/transform/agent.js`: para páginas sem mapeamento direto, gera JSON de layout com os módulos do tema novo.
- `src/transform/validator.js`: valida o JSON de layout contra o tema novo (módulos existem, campos batem).
- `src/backup/snapshot.js` e `src/backup/rollback.js`: salvam e restauram o JSON atual do ambiente alvo (sandbox primeiro, produção depois).
- `src/load/match.js`: casa sandbox e produção por URL ou slug (só na etapa de produção).
- `src/load/update-draft.js`: atualiza apenas o rascunho, com modo de simulação.
- `src/load/publish.js`: publica após revisão.
- `src/report/export-csv.js` e `src/report/dashboard-html.js`: planilha e painel a partir do SQLite.
- `data/`: `migracao.db`, `raw/`, `markdown/<idioma>/`, `layouts/`, `backups/<ambiente>/`. É versionado no repositório privado durante a migração ([ADR-005](adr/005-versionar-data-no-repositorio-privado.md)).
- `.env` na raiz, fora do git, com `HUBSPOT_TOKEN_SANDBOX` (e o token de produção só na etapa de produção) ([ADR-004](adr/004-segredos-em-env-mascarados-nos-logs.md)).
- `config/`: `content-types.json`, `hubspot.json` (caminhos da API na versão 2026-09, [ADR-007](adr/007-api-hubspot-versao-2026-09.md)) e `module-map.json`.
- `cli.js`: comandos `extract`, `transform`, `backup`, `load` e `report`.

## Formato do Markdown por página

O MD é a fonte para recriar as páginas no tema novo e o conteúdo não passa por revisão humana. Por isso ele precisa ser completo e legível por máquina.

Cabeçalho de metadados (front matter YAML): ID, nome, URL, slug, domínio, idioma, ID da página original, tipo de conteúdo (site ou landing; blog no futuro), tema, template, se o template existe, se o tema é legado, módulos usados (com `module_id`, caminho e se existe), módulos ausentes, datas de criação, atualização e publicação, estado.

Corpo: um bloco por módulo, na ordem da página, com a estrutura de origem e o módulo de origem. Títulos como H1 e H2, textos, imagens com URL completa do File Manager e alt text, links e CTAs em Markdown legível. Campos que não são texto (CTAs, formulários, configurações de imagem) vão num bloco estruturado no mesmo MD, para não se perderem.

Verificação automática no lugar da revisão humana: todo valor de texto, URL de imagem, alt text e link do JSON bruto precisa aparecer no MD. A página que falhar não avança de estado.

## Estado por página (SQLite)

extraída, MD gerado, transformada, validada, backup feito, carregada, publicada, revertida. As transições só andam em ordem. Scripts devem ser retomáveis a partir do estado.

## Primeiro passo

**Fase 0 — Validação da API na sandbox (concluída em 2026-11-28, [relatório](../data/raw/relatorio-campos.md))**

1. Criar o app ou service key na sandbox, só com escopos de leitura do CMS (páginas e source code).
2. Implementar a autenticação no `core` e testar uma chamada simples, confirmando que o token funciona.
3. Listar site pages e landing pages com `limit=1` e salvar o JSON bruto completo em `data/raw/`.
4. Buscar o JSON de páginas específicas: uma drag and drop, uma estática, uma em branco (template excluído) e uma traduzida.
5. Testar a checagem de existência de template e módulo pela Source Code API, com um caminho que existe e outro excluído.
6. Confirmar que a sandbox preserva o conteúdo órfão como em produção. *Não se aplica nesta etapa: o projeto roda primeiro só na sandbox (decisão de 2026-11-28).*
7. Documentar os campos encontrados e só então revisar estas diretrizes, o schema do SQLite e as colunas da planilha.
