# Diretrizes iniciais — Migração e limpeza de temas HubSpot (Cortex)

Documento provisório: tudo aqui é hipótese até ser validado contra a API da sandbox. Decisões podem mudar após a Fase 0.

## Objetivo

Inventariar todas as páginas do HubSpot CMS da Cortex (site pages e landing pages; o blog fica fora do escopo agora, mas a arquitetura deve permitir que a equipe da Cortex o inclua depois), identificar temas, templates e módulos usados ou órfãos, extrair o conteúdo sem perdas e migrar tudo para um único tema novo. Nunca perder conteúdo. Nunca atualizar página sem backup.

## Contexto

- Existem cerca de seis temas na conta (Academy, Cortex Intelligence e variações). Alguns temas, templates e módulos foram excluídos.
- Páginas com template excluído aparecem em branco no editor, mas o conteúdo continua acessível via API. Não selecionar novo template pelo editor: isso apaga o conteúdo.
- A sandbox de desenvolvedor foi clonada de produção e contém todas as páginas. Extração e testes acontecem na sandbox. Produção só recebe a carga final.
- IDs podem diferir entre sandbox e produção. O casamento entre ambientes é feito por URL e slug.
- A separação de marca por oferta e cor não é mais relevante: a marca agora é unificada.
- Há páginas em vários idiomas. Separar por idioma e manter o vínculo entre traduções (campo de idioma e ID da página original).

## Princípios

- Extração é 100% leitura. A chave da etapa de extração tem apenas escopo de leitura do CMS.
- Inventário e extração são determinísticos: script, sem LLM.
- Agente de IA só na transformação de páginas bagunçadas. O agente decide o layout e devolve JSON; o script valida e executa. O agente nunca chama a API do HubSpot diretamente.
- Toda carga em produção: backup do JSON atual, atualização apenas do rascunho, revisão humana e só então publicação.
- Modo de simulação obrigatório na carga.
- Pausa de cerca de 300 ms entre chamadas e retry com backoff ao receber 429. Cache de checagem de templates e módulos.

## Stack

- Node.js, monólito modular.
- SQLite como inventário e controle de estado. JSONs brutos, MDs e backups ficam em arquivos.

## Estrutura

- `src/core/`: cliente HubSpot (auth, pausa, retry 429), conexão SQLite, logger.
- `src/extract/pages.js`: lista site pages e landing pages com paginação, usando um adaptador por tipo de conteúdo registrado em config/content-types.json. Incluir o blog depois deve exigir só um novo adaptador e uma entrada nessa config, sem mudar o core nem as demais etapas.
- `src/extract/assets-check.js`: verifica via Source Code API se template e módulos existem (404 = excluído), com cache.
- `src/extract/content-parser.js`: lê as três estruturas (seções drag and drop, widgets de páginas estáticas e widget containers) e normaliza num formato único, marcando o tipo de origem.
- `src/transform/to-markdown.js`: gera um MD por página, separado por pasta de idioma.
- `src/transform/mapper.js`: mapeamento fixo de módulo antigo para módulo novo, a partir de `config/module-map.json`.
- `src/transform/agent.js`: para páginas sem mapeamento direto, gera JSON de layout com os módulos do tema novo.
- `src/transform/validator.js`: valida o JSON de layout contra o tema novo (módulos existem, campos batem).
- `src/backup/snapshot.js` e `src/backup/rollback.js`: salvam e restauram o JSON atual de produção.
- `src/load/match.js`: casa sandbox e produção por URL ou slug.
- `src/load/update-draft.js`: atualiza apenas o rascunho, com modo de simulação.
- `src/load/publish.js`: publica após revisão.
- `src/report/export-csv.js` e `src/report/dashboard-html.js`: planilha e painel a partir do SQLite.
- `data/`: `migracao.db`, `raw/`, `markdown/<idioma>/`, `layouts/`, `backups/producao/`.
- `config/`: `.env` com tokens de sandbox e produção, e `module-map.json`.
- `cli.js`: comandos `extract`, `transform`, `backup`, `load` e `report`.

## Formato do Markdown por página

Cabeçalho de metadados: ID, nome, URL, slug, domínio, idioma, ID da página original, tipo de conteúdo (site ou landing; blog no futuro), tema, template, se o template existe, se o tema é legado, módulos usados, módulos ausentes, datas de criação, atualização e publicação, estado.

Corpo: conteúdo módulo a módulo, na ordem da página. Títulos como H1 e H2, textos, imagens com URL completa do File Manager e alt text, links e CTAs.

## Estado por página (SQLite)

extraída, transformada, validada, backup feito, carregada, publicada, revertida. Scripts devem ser retomáveis a partir do estado.

## Primeiro passo

**Fase 0 — Validação da API na sandbox (antes de qualquer outra coisa)**

1. Criar o app ou service key na sandbox, só com escopos de leitura do CMS (páginas e source code).
2. Implementar a autenticação no `core` e testar uma chamada simples, confirmando que o token funciona.
3. Listar site pages e landing pages com `limit=1` e salvar o JSON bruto completo em `data/raw/`.
4. Buscar o JSON de páginas específicas: uma drag and drop, uma estática, uma em branco (template excluído) e uma traduzida.
5. Testar a checagem de existência de template e módulo pela Source Code API, com um caminho que existe e outro excluído.
6. Confirmar que a sandbox preserva o conteúdo órfão como em produção.
7. Documentar os campos encontrados e só então revisar estas diretrizes, o schema do SQLite e as colunas da planilha.
