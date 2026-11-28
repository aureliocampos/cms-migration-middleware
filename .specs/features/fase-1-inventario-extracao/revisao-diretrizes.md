# Proposta de revisão das diretrizes depois da Fase 0

**Status:** aprovada em 2026-11-28 e aplicada em [docs/diretrizes-iniciais.md](../../../docs/diretrizes-iniciais.md), com dois ajustes do usuário:
- **D1:** o projeto inteiro roda primeiro na sandbox. Depois de validado e aprovado, a mesma lógica vale para produção. O casamento por URL/slug e o token de produção ficam para essa etapa final.
- **D7:** módulo não encontrado é só sinalizado. A causa (excluído ou nativo) fica para depois.

Prioridade declarada: o conteúdo, e saber quais páginas usam temas descontinuados, para limpar o Design Manager sem prejudicar páginas.
**Data:** 2026-11-28
**Base:** [relatório de campos](../../../data/raw/relatorio-campos.md), [validação da Fase 0](../fase-0-validacao-api/validation.md), ADRs 001 a 007 e as sondas de módulos de 2026-11-28 (só GET).

O passo 7 da Fase 0 pede para revisar as diretrizes, o schema do SQLite e as colunas da planilha com base nos campos encontrados. Cada item abaixo mostra o texto atual, a mudança proposta e o motivo, com a evidência. Você pode aprovar, recusar ou ajustar cada item separadamente.

## 1. Achados que mudam as diretrizes

### D1. Ambiente: só sandbox

- **Hoje:** "Extração e testes acontecem na sandbox. Produção só recebe a carga final." Há ainda as seções de backup, casamento sandbox × produção (`match.js`) e token de produção.
- **Proposta:** "Todo o trabalho acontece na sandbox." Saem o casamento sandbox × produção e o token de produção. O backup e a reversão continuam, mas aplicados à sandbox.
- **Motivo:** você decidiu em 2026-11-28 que vamos atuar só na sandbox.
- **Dúvida:** essa decisão vale para o projeto inteiro, inclusive a carga, ou só para a Fase 1? Se a carga final ainda for em produção, mantenho o texto atual e só retiro o passo 6 da Fase 0.

### D2. Somente leitura garantido pelo cliente, não pela chave

- **Hoje:** "A chave da etapa de extração tem apenas escopo de leitura do CMS."
- **Proposta:** o token da sandbox tem os escopos `content`, `files.read` e `oauth`. O escopo `content` também permite escrita. Quem garante a leitura é o cliente HubSpot, que só aceita GET (ADR-002), com uma única exceção: o POST que inspeciona o token.
- **Motivo:** saída do `check-token` em 2026-11-28. O HubSpot não oferece escopo granular de leitura para páginas com esse token.

### D3. `.env` na raiz e arquivos de `config/`

- **Hoje:** "`config/`: `.env` com tokens de sandbox e produção, e `module-map.json`."
- **Proposta:** o `.env` fica na raiz, com `HUBSPOT_TOKEN_SANDBOX` (ADR-004). A pasta `config/` guarda `content-types.json`, `hubspot.json` (caminhos da API na versão 2026-09, conforme o ADR-007) e, mais tarde, `module-map.json`.

### D4. `data/` versionado

- **Proposta:** acrescentar que `data/` é versionado no repositório privado durante a migração (ADR-005). Só `.env` e `node_modules/` ficam fora do git.

### D5. Temas existentes

- **Hoje:** "Existem cerca de seis temas na conta (Academy, Cortex Intelligence e variações)."
- **Proposta:** listar as pastas que contêm módulos, com o número de módulos de cada uma:

  | Pasta | Módulos |
  | --- | --- |
  | `cortex-intelligence` | 167 |
  | `theme-cortex-intelligence` | 152 |
  | `cortex` | 136 |
  | `@marketplace` | 86 |
  | `Academy-copy` | 17 |
  | `custom` | 6 |
  | `cortex-theme` | 6 |

  Nos templates aparecem ainda `hs-cortex-theme` e `atlas-theme copy`. A lista completa de temas sai do inventário da Fase 1.
- **Motivo:** a listagem `GET /content/api/v4/custom_widgets` retornou 572 módulos, e o relatório mostra os `templatePath`.

### D6. Onde está o conteúdo

- **Hoje:** "lê as três estruturas (seções drag and drop, widgets de páginas estáticas e widget containers)".
- **Proposta:** manter as três estruturas, com três observações:
  - uma mesma página pode ter `layoutSections` e `widgets` ao mesmo tempo;
  - `widgetContainers` veio vazio nas 7 páginas da amostra;
  - o aninhamento de `layoutSections` passa de 8 níveis, então o parser precisa percorrer tudo, sem limite de profundidade.
- **Motivo:** seções "Por página" e "layoutSections" do relatório.

### D7. Como as páginas apontam para os módulos e como checar se existem

- **Hoje:** "`assets-check.js`: verifica via Source Code API se template e módulos existem (404 = excluído)".
- **Proposta:** a página aponta para um módulo de três formas, e cada uma tem um jeito de checar:

  | Referência na página | Exemplo | Como checar |
  | --- | --- | --- |
  | Caminho absoluto (`path`) | `/cortex/modules/cx-lp-produto-01-hero` | Source Code API, como hoje |
  | Caminho relativo (`path`) | `../modules/Custom Rich Text` | Resolver a partir da pasta do `templatePath` e então checar na Source Code API |
  | Só `module_id` numérico | `63321694364` | Procurar no mapa `moduleId → path`, montado com a listagem paginada `GET /content/api/v4/custom_widgets` (API legada v4, só leitura). Se não estiver no mapa, o módulo conta como "não encontrado" |

  Os templates continuam sendo checados pela Source Code API: a Fase 0 mostrou que um template excluído responde 404.
- **Motivo:** as sondas de 2026-11-28.
  - Cada módulo tem dois números: `id`, que é da sandbox (`2287…`), e `moduleId`, que vem da produção clonada. O `module_id` das páginas corresponde ao `moduleId`.
  - O `GET /content/api/v4/custom_widgets/{id}` só aceita o `id`. Com o `moduleId`, responde 404.
  - Dos 17 `module_id` do relatório, 14 aparecem no mapa e 3 não aparecem: `41756615692`, `41859806533` e `91126110569`.
  - Nenhum dos 572 módulos da listagem tem `deleted=true`. Isso sugere que a listagem não traz módulos excluídos.
- **Ponto não confirmado:** "não encontrado" pode significar módulo excluído ou módulo nativo do HubSpot (`@hubspot/...`), que a API legada não lista. O inventário marca esses casos como "não encontrado" sem afirmar a causa. A Fase 1 pode tentar separar os dois casos checando `@hubspot` na Source Code API.

### D8. Idioma e tradução

- **Hoje:** "Separar por idioma e manter o vínculo entre traduções (campo de idioma e ID da página original)."
- **Proposta:** manter e detalhar:
  - os campos são `language`, `translatedFromId` e o mapa `translations`, cuja chave é o idioma;
  - `language` não vem em 3 das 7 páginas. Essas páginas vão para a pasta `markdown/sem-idioma/`, e o inventário registra o idioma como `ausente`. O idioma não é presumido.
- **Motivo:** seção "Idioma e tradução" do relatório e a página `228742035729` (em `en`, traduzida da `228743872612`).

### D9. O Markdown é a fonte para recriar as páginas, sem revisão humana do conteúdo

- **Hoje:** "Formato do Markdown por página" define um cabeçalho de metadados e um corpo "módulo a módulo".
- **Proposta:** como o MD será usado para recriar as páginas no tema novo, sem revisão humana do conteúdo, ele precisa ser **completo e legível por máquina**:
  - **Cabeçalho:** front matter em YAML, com os campos atuais mais `moduleId`, caminho e estado de existência de cada módulo.
  - **Corpo:** um bloco por módulo, na ordem da página, com o tipo de origem (`layoutSections`, `widgets` ou `widgetContainers`) e o módulo de origem. O texto vai em Markdown legível. Os campos que não são texto (CTAs, formulários, configurações de imagem) vão num bloco estruturado dentro do mesmo MD, para não se perderem.
  - **Verificação automática que substitui a revisão humana:** todo valor de texto, URL de imagem, alt text e link do JSON bruto precisa aparecer no MD gerado. A página que falhar não avança de estado.
- **Motivo:** sua decisão de 2026-11-28. Sem revisão humana, a única garantia de "nunca perder conteúdo" é uma checagem automática entre o JSON e o MD.

### D10. Fase 0, passo 6

- **Proposta:** marcar o passo 6 (sandbox × produção) como "não se aplica: só sandbox (decisão de 2026-11-28)" e registrar a Fase 0 como concluída, com link para o relatório.

## 2. Schema do SQLite (rascunho para a spec da Fase 1)

Proposta: usar o `node:sqlite`, que já vem no Node 24, para manter zero dependências (ADR-001). Testei no Node v24.11.1 instalado: o módulo funciona (SQLite 3.50.4), mas emite `ExperimentalWarning`. O Design decide entre aceitar o aviso, ou silenciá-lo de forma explícita, e adicionar uma dependência, o que mudaria o ADR-001.

| Tabela | Uma linha por | Colunas principais |
| --- | --- | --- |
| `paginas` | página | `id`, `tipo`, `nome`, `slug`, `url`, `dominio`, `idioma`, `id_original`, `template_path`, `tema`, `estado_hubspot`, `publicada`, datas, `estado_migracao`, `arquivo_raw`, `arquivo_md`, `hash_raw`, `erro` |
| `templates` | `templatePath` | `caminho`, `tema`, `existe` (sim / não / indeterminado), `checado_em` |
| `modulos` | módulo encontrado | `module_id`, `id_sandbox`, `caminho`, `tema`, `existe` (sim / não encontrado / indeterminado), `origem_da_checagem` |
| `pagina_modulos` | uso de módulo em uma página | `pagina_id`, `ordem`, `estrutura`, `referencia` (caminho absoluto, relativo ou `module_id`), `modulo` |
| `traducoes` | vínculo entre páginas | `pagina_id`, `idioma`, `pagina_original_id` |
| `eventos` | mudança de estado | `pagina_id`, `de`, `para`, `quando`, `detalhe` |

**Estados por página.** A Fase 1 usa `extraida` e acrescenta `md_gerado` entre `extraida` e `transformada`. É a única mudança na lista de estados das diretrizes. As transições só podem andar em ordem. Rodar o script de novo retoma a partir do estado gravado.

## 3. Colunas da planilha (rascunho)

Uma linha por página, com estas colunas:
- ID, tipo, nome, URL, slug, idioma, ID da página original;
- tema, se o tema é legado, template, se o template existe;
- quantidade de módulos, módulos não encontrados;
- estado HubSpot, publicada, criada em, atualizada em, publicada em;
- estado da migração, caminho do MD, erro.

## 4. O que não muda

Princípios de determinismo e de IA só na transformação, pausa de 300 ms, retry no 429, cache de checagens, estrutura modular e blog fora do escopo, mas previsto.
