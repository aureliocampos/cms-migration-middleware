# cms-migration-middleware

Ferramenta de linha de comando para inventariar, extrair e migrar as páginas do HubSpot CMS da Cortex para um único tema novo, sem perder conteúdo.

A conta tem cerca de seis temas (Academy, Cortex Intelligence e variações). Parte dos temas, templates e módulos já foi excluída, e as páginas que dependiam deles aparecem em branco no editor, embora o conteúdo continue acessível pela API. Esta ferramenta lê esse conteúdo direto da API, normaliza, reorganiza no tema novo e carrega de volta com backup e revisão humana.

> **Status: Fase 2 (transformação para o tema `cortex`), com o código pronto e coberto por testes.** Os comandos `mapear`, `aprovar-mapas` e `layout` propõem os mapas de módulo, campo e template, recebem a aprovação humana por CSV e geram um layout validado no tema novo para cada página (veja [Fase 2](#fase-2-transformação-para-o-tema-cortex)). A Fase 1 (`extract`, `transform` e `report`) inventaria as site pages e landing pages no SQLite, gera um Markdown verificável por página e entrega o inventário em CSV e num painel HTML (veja [Fase 1](#fase-1-inventário-extração-e-markdown)). Falta a execução real das duas fases na sandbox. As etapas de backup, carga e publicação ainda são plano. A Fase 0 (validação da API) terminou, e os comandos dela continuam disponíveis. O plano completo está em [docs/diretrizes-iniciais.md](docs/diretrizes-iniciais.md). As especificações estão em [.specs/features/fase-0-validacao-api/spec.md](.specs/features/fase-0-validacao-api/spec.md), [.specs/features/fase-1-inventario-extracao/spec.md](.specs/features/fase-1-inventario-extracao/spec.md) e [.specs/features/fase-2-transformacao-layout/spec.md](.specs/features/fase-2-transformacao-layout/spec.md).

## Regras de segurança

Leia antes de rodar qualquer coisa contra a conta da Cortex.

- **Não selecione um novo template pelo editor do HubSpot** em páginas que aparecem em branco. Isso apaga o conteúdo órfão.
- **A extração só lê.** O token usado em `extract` tem apenas escopos de leitura do CMS. O cliente HubSpot recusa qualquer método diferente de GET, com uma única exceção: o POST que lê as informações do próprio token em `fase0:check-token` ([ADR-002](docs/adr/002-cliente-hubspot-somente-leitura.md)).
- **Sandbox primeiro.** Extração e testes rodam na sandbox de desenvolvedor, que é um clone de produção. Produção só recebe a carga final.
- **Nenhuma página é alterada sem backup.** Antes de cada carga, o JSON atual da página em produção é salvo em `data/backups/producao/`.
- **A carga altera só o rascunho.** A publicação é um passo separado, feito depois da revisão humana.
- **Simule antes de carregar.** O modo de simulação é obrigatório no comando `load`.

## Escopo

| Incluído | Fora do escopo por enquanto |
| --- | --- |
| Site pages | Blog (a arquitetura permite incluir depois, veja [Incluir o blog](#incluir-o-blog)) |
| Landing pages | |
| Páginas em todos os idiomas, com o vínculo entre traduções | |

## Como funciona

```text
            SANDBOX (só leitura)                          PRODUÇÃO
 ┌─────────┐   ┌───────────┐   ┌──────────────┐   ┌────────┐   ┌──────────┐   ┌─────────┐
 │ extract │──▶│ transform │──▶│ validação    │──▶│ backup │──▶│   load   │──▶│ publish │
 └─────────┘   └───────────┘   └──────────────┘   └────────┘   │(rascunho)│   │(após    │
      │              │                                          └──────────┘   │revisão) │
      ▼              ▼                                                         └─────────┘
  data/raw/    data/markdown/<idioma>/
               data/layouts/
                        estado de cada página em data/migracao.db (SQLite)
```

1. **extract**: lista site pages e landing pages com paginação, salva o JSON bruto e verifica pela Source Code API se o template e os módulos de cada página ainda existem (404 significa excluído). Lê as três estruturas de conteúdo do HubSpot (seções drag and drop, widgets de páginas estáticas e widget containers) e normaliza num formato único.
2. **transform**: gera um Markdown por página, organizado por idioma, e monta o layout no tema novo. Módulos com equivalente direto seguem o mapeamento fixo de `config/module-map.json`. Páginas sem mapeamento direto passam por um agente de IA, que propõe o layout em JSON.
3. **validação**: confere o JSON de layout contra o tema novo (os módulos existem e os campos batem). O que não passa não segue para a carga.
4. **backup**: salva o JSON atual de cada página de produção antes de qualquer alteração. O rollback restaura a partir desse arquivo.
5. **load**: casa cada página da sandbox com a de produção por URL ou slug (os IDs podem diferir entre os ambientes) e atualiza apenas o rascunho.
6. **publish**: publica as páginas que passaram pela revisão humana.
7. **report**: gera uma planilha CSV e um painel HTML a partir do SQLite.

### Onde a IA entra e onde não entra

Inventário e extração são scripts determinísticos, sem LLM. O agente de IA atua só na transformação de páginas que não têm mapeamento direto: ele decide o layout e devolve JSON. Quem valida e executa é o script. O agente nunca chama a API do HubSpot.

### Estado de cada página

O SQLite guarda em que etapa cada página está. Os comandos retomam a partir desse estado, então uma execução interrompida continua de onde parou.

```text
extraída → transformada → validada → backup feito → carregada → publicada
                                                         └──────────────→ revertida
```

### Limites da API

O cliente HubSpot faz uma requisição por vez e espera pelo menos 300 ms entre o fim de uma resposta e a próxima chamada. Ao receber 429, repete respeitando o `Retry-After` (ou com backoff exponencial, quando o header falta ou pede mais de 60 s), até 5 tentativas no total. O limite diário falha na hora. Erros 5xx, de rede e timeout (30 s) não são repetidos. Cada `extract` consulta a Source Code API uma única vez por template ou módulo e grava o resultado no SQLite.

## Stack

- Node.js 24 em ESM, sem dependências externas ([ADR-001](docs/adr/001-node-24-esm-sem-dependencias.md)), organizado como monólito modular
- Testes com `node --test`
- SQLite embutido do Node (`node:sqlite`) para inventário e controle de estado ([ADR-008](docs/adr/008-sqlite-embutido-node.md))
- Arquivos em disco para JSONs brutos, Markdown e backups

## Estrutura

Os itens marcados com *(planejado)* ainda não existem.

```text
.env                      token da sandbox (não versionado, veja Configuração)
cli.js                    comandos extract, transform, report, mapear, aprovar-mapas e layout (planejado: backup e load)
config/
  hubspot.json            URL base, caminhos da API 2026-09 e das APIs legadas, tamanho de página, ambientes da Source Code API e limites do cliente
  content-types.json      tipos de conteúdo e seus adaptadores
  migracao.json           tema novo, temas nativos do HubSpot e ambiente da Source Code API
  agente.json             modelo, esforço, limite de tokens e fallbacks do agente de layout
  module-map.json         módulo e campos antigos → módulo e campos do tema novo, gerado pelo aprovar-mapas
  template-map.json       template antigo → template e área do tema novo, gerado pelo aprovar-mapas
scripts/fase0/            comandos da Fase 0 (npm run fase0:*)
src/
  commands/               comandos extract, transform, report, mapear, aprovar-mapas e layout, chamados pelo cli.js
  core/                   configuração, logger com mascaramento, cliente HubSpot (auth, pausa, retry 429), escrita atômica
  store/                  SQLite: schema versionado, máquina de estados e consultas do inventário
  extract/                tipos de conteúdo, listagem paginada, índices de módulos e templates, parser de conteúdo,
                          resolução de dependências e checagem na Source Code API
  transform/              Markdown por página, verificação do MD e da cobertura do conteúdo
  catalog/                catálogo dos módulos e templates do tema novo
  maps/                   campos observados, proposta, leitura e escrita dos CSVs e aprovação dos mapas
  layout/                 plano pelo mapa, geometria da grade original, montador e validador do layout
  agent/                  cliente da Claude API (fetch, retry e cache) e agente de layout
  report/                 relatório de campos da Fase 0, exportação CSV e painel HTML
  backup/                 (planejado) snapshot e rollback de produção
  load/                   (planejado) casamento sandbox ↔ produção, atualização do rascunho, publicação
test/                     testes unitários, sem rede, com fixtures sintéticas
data/                     versionado no repositório privado (ADR-005)
  raw/                    JSON bruto da API (paginas/<tipo>-<id>.json) e relatorio-campos.md
  migracao.db             inventário e estado de cada página
  markdown/<idioma>/      um .md por página
  relatorios/             inventario.csv e painel.html
  catalogo/               modulos.json e templates.json do tema novo
  mapas/                  mapa-modulos.csv, mapa-campos.csv e mapa-templates.csv, revisados por pessoa
  layouts/<idioma>/       um JSON de layout validado por página (e _reprovados/, as respostas reprovadas do agente)
  agente/respostas/       cache das respostas do agente
  backups/producao/       (planejado) JSON de produção antes de cada carga
```

A responsabilidade de cada arquivo está em [docs/diretrizes-iniciais.md](docs/diretrizes-iniciais.md#estrutura).

## Configuração

Você precisa do Node.js 24 ou mais recente. O projeto não tem dependências, então não há `npm install`.

1. Crie o `.env` na raiz do projeto a partir do exemplo e restrinja a leitura ao seu usuário:

   ```bash
   cp .env.example .env
   chmod 600 .env
   ```

2. Preencha `HUBSPOT_TOKEN_SANDBOX` com o token da sandbox.
3. Confirme o token com `npm run fase0:check-token`.
4. Opcional: preencha `ANTHROPIC_API_KEY` com a chave da Claude API. Só o `npm run layout -- --agente` lê essa chave, e os outros comandos rodam sem ela.

O token e a chave ficam só no `.env`, que o `.gitignore` exclui junto com qualquer variante (`.env.local`, `.env.production`). Os comandos nunca imprimem o token nem a chave, e qualquer ocorrência deles nos logs e nas mensagens de erro vira `***` ([ADR-004](docs/adr/004-segredos-em-env-mascarados-nos-logs.md)).

| Ambiente | Variável | Uso | Escopos |
| --- | --- | --- | --- |
| Sandbox | `HUBSPOT_TOKEN_SANDBOX` | Fase 0, extração e testes | `cms.pages.site_pages.read`, `cms.pages.landing_pages.read` e `cms.source_code.read` (ou o escopo amplo `content`) |
| Produção | A definir | Backup, carga do rascunho e publicação | A definir. Leitura e escrita de páginas |
| Claude API | `ANTHROPIC_API_KEY` | Só o `layout --agente` (Fase 2) | — |

Os caminhos da API (versão 2026-09, [ADR-007](docs/adr/007-api-hubspot-versao-2026-09.md)), os ambientes aceitos pela Source Code API e os limites do cliente ficam em `config/hubspot.json`. Os tipos de conteúdo ficam em `config/content-types.json`.

## Uso

### Fase 0

Os comandos gravam em `data/raw/` e imprimem no stdout só resumos (por exemplo, o tipo, o ID, o nome, o arquivo e o tamanho de cada página salva), nunca o conteúdo do JSON. Nos erros, mostram só o status, a mensagem do HubSpot e os escopos exigidos. O log de cada chamada à API vai para o stderr, uma linha por chamada.

```bash
npm run fase0:check-token                                # token, escopos e acesso a cada API
npm run fase0:amostras                                   # 1 site page e 1 landing page
npm run fase0:pagina -- 111 222 --tipo site-page         # páginas pelo ID (--tipo é opcional)
npm run fase0:source-code -- "Cortex/templates/home.html" --env draft   # (--env é opcional)
npm run fase0:relatorio                                  # relatório de campos, sem token
npm test                                                 # testes unitários, sem rede
```

| Comando | Grava em | Sai com código 1 quando |
| --- | --- | --- |
| `fase0:check-token` | — | Alguma sondagem falha. Ele mostra o portal, o app e os escopos do token, e sonda cada tipo de página e a Source Code API (200 ou 404 contam como OK). Se a leitura das informações do token falhar, as sondagens rodam do mesmo jeito, e essa falha não muda o código de saída |
| `fase0:amostras` | `data/raw/amostras/` | Algum tipo falha. Os arquivos dos outros tipos ficam salvos |
| `fase0:pagina -- <id>...` | `data/raw/paginas/` | Algum ID é inválido (só dígitos são aceitos), não é encontrado ou dá erro. Sem `--tipo`, tenta os tipos na ordem de `config/content-types.json` |
| `fase0:source-code -- <caminho>...` | `data/raw/source-code/` | Algum resultado é INDETERMINADO (um erro diferente de 404, ou um caminho com `.` ou `..`). `EXISTE` e `NÃO EXISTE (404)` são resultados válidos. Sem `--env`, usa o primeiro ambiente de `config/hubspot.json` |
| `fase0:relatorio` | `data/raw/relatorio-campos.md` | Não há nenhuma página em `data/raw/`. Ele não precisa do `.env`, e o mesmo conjunto de arquivos gera sempre o mesmo relatório ([ADR-006](docs/adr/006-inventario-e-relatorios-deterministicos.md)) |

Um `--tipo` ou `--env` fora da config, ou um argumento desconhecido, encerra o comando com código 1 antes de qualquer chamada à API.

### Fase 1: inventário, extração e Markdown

Rode os três comandos nesta ordem. Cada um retoma a partir dos estados gravados em `data/migracao.db`, então você pode interrompê-lo e rodá-lo de novo sem perder nem duplicar nada.

```bash
npm run extract     # inventário da sandbox: só GET, exige o token
npm run transform   # um Markdown verificado por página, sem token e sem rede
npm run report      # inventario.csv e painel.html, sem token e sem rede
```

Os scripts chamam `node --disable-warning=ExperimentalWarning cli.js <comando>`. A flag desliga de propósito só o aviso de módulo experimental que o `node:sqlite` emite ao carregar ([ADR-008](docs/adr/008-sqlite-embutido-node.md)). Se você rodar `node cli.js <comando>` direto, sem a flag, o aviso aparece no stderr, e o comando funciona do mesmo jeito.

| Comando | Grava em | Sai com código 1 quando |
| --- | --- | --- |
| `extract` | `data/raw/paginas/<tipo>-<id>.json` e `data/migracao.db` | Falta o `.env` ou o `HUBSPOT_TOKEN_SANDBOX`; a listagem de algum tipo falha no meio (o que já foi gravado fica, e nenhuma página desse tipo é marcada como ausente); a listagem de módulos falha; ou alguma checagem na Source Code API fica indeterminada |
| `transform` | `data/markdown/<idioma>/<tipo>-<id>.md` (ou `sem-idioma/`) e o estado em `data/migracao.db` | Alguma página em `extraida` não chega a `md_gerado`. O motivo fica na coluna `erro` e aparece no resumo |
| `report` | `data/relatorios/inventario.csv` e `data/relatorios/painel.html` | Não existe `data/migracao.db` ou o inventário não tem nenhuma página. Ele imprime "Nenhuma página no inventário. Rode extract antes." e não cria nenhum arquivo |

Um comando desconhecido ou um argumento inválido mostra o uso e sai com código 1, sem chamar a API.

- **`extract`** lista todas as páginas de cada tipo de `config/content-types.json`, inclusive as arquivadas no painel. Ele salva o JSON bruto com o SHA-256 e resolve os módulos de cada página, inclusive os referenciados só por `module_id`, pela API legada de módulos ([ADR-009](docs/adr/009-apis-legadas-para-modulos-e-templates.md)). Também checa a existência de cada template e de cada módulo uma única vez e marca as páginas que dependem de um tema diferente do `temaNovo` de `config/migracao.json`. Uma página com o mesmo hash fica como está. Uma página que sumiu da listagem é marcada como ausente, sem ser apagada. O resumo traz, por tipo, os totais de páginas listadas, novas, alteradas, inalteradas e ausentes.
- **`transform`** processa só as páginas em `extraida`. Ele lê o MD gerado de volta e o compara com o conteúdo original ([ADR-010](docs/adr/010-markdown-verificavel-como-formato-de-conteudo.md)). Também confere que nenhum texto das estruturas de conteúdo ficou de fora. A página só vai para `md_gerado` se as duas verificações passarem.
- **`report`** gera a planilha, com uma linha por página e proteção contra injeção de fórmula, e o painel. O painel é um arquivo HTML autocontido, sem recursos externos, com:
  - os totais;
  - o uso por tema;
  - a tabela de páginas, filtrável por tema, legado e estado;
  - os candidatos à exclusão, que são os templates e módulos que nenhuma página usa;
  - os templates inexistentes ao lado dos templates de mesmo nome-base.

  Antes de excluir qualquer candidato, confira os usos em blog, emails, partials globais e outros templates. Esses usos não são verificados.

### Fase 2: transformação para o tema `cortex`

A Fase 2 gera, para cada página no escopo, um layout no tema novo, com todo o conteúdo antigo dentro. O escopo são as páginas não arquivadas, vistas na última listagem e que dependem de algum tema legado. A fase só lê da HubSpot o catálogo do tema novo e não escreve nada lá. A carga fica para a fase seguinte.

O conteúdo vem só do Markdown verificado da Fase 1. Do JSON bruto da página, o `layout` lê apenas a geometria da grade (linhas, colunas e as larguras `w` e as posições `x`). Por isso, rode a Fase 1 antes e confirme que as páginas estão em `md_gerado`.

Siga estes passos, nesta ordem:

1. Gere a proposta dos mapas:

   ```bash
   npm run mapear
   ```

   O comando monta o catálogo do tema novo (só GET, exige o token), levanta os campos que cada módulo legado usa nas páginas e propõe um destino para cada módulo, campo e template. Ele escreve os três CSVs em `data/mapas/` e o catálogo em `data/catalogo/`.
2. Revise os três CSVs numa planilha. Em cada linha, confira ou preencha o `destino` e marque `aprovado` com `sim` ou `nao`. Pode salvar no Excel, com `;` ou `,`, com ou sem BOM. Se você rodar o `mapear` de novo, as colunas que você edita ficam como estão, e as linhas novas vão para o fim.
3. Gere os mapas aprovados:

   ```bash
   npm run aprovar-mapas
   ```

   O comando lê os CSVs e escreve `config/module-map.json` e `config/template-map.json` só com as linhas de `aprovado = sim`. Um campo aprovado só entra se a linha do módulo dele também estiver aprovada. Se alguma linha tiver erro (um destino fora do catálogo, um tipo de campo incompatível ou um `aprovado` diferente de `sim`, `nao` ou vazio), o comando lista o arquivo, a linha e o motivo e não escreve nenhum dos dois JSONs.
4. Gere e valide os layouts:

   ```bash
   npm run layout
   ```

   O comando monta o layout de cada página pelo mapa aprovado e o valida: o template e os módulos existem no tema novo, os campos batem com o `fields.json` e todo texto, imagem e link da página antiga está no layout. O layout aprovado vai para `data/layouts/<idioma>/<tipo>-<id>.json`, e a página passa para `layout_validado`. A página que não passa fica em `md_gerado`, com o motivo na coluna `erro` (por exemplo, `layout: requer agente: <módulo> <campo>`), e nada é gravado para ela. Uma segunda execução sem mudança nos mapas, no MD, no JSON bruto ou no catálogo não refaz nada.
5. Gere o relatório:

   ```bash
   npm run report
   ```

   O CSV de inventário ganha as colunas "origem do layout" (`mapa` ou `agente`), "caminho do layout" e "strings descartadas", logo depois de "caminho do MD". O painel ganha a seção do layout, com as páginas validadas por origem, as pendentes por motivo e os módulos legados sem mapa aprovado, do que bloqueia mais páginas para o que bloqueia menos.

| Comando | Grava em | Sai com código 1 quando |
| --- | --- | --- |
| `mapear` | `data/mapas/*.csv`, `data/catalogo/*.json` e o catálogo em `data/migracao.db` | Falta o `.env` ou o `HUBSPOT_TOKEN_SANDBOX`, a listagem do catálogo falha ou um CSV que já existe não pode ser lido. Nesses casos, nenhum CSV é escrito |
| `aprovar-mapas` | `config/module-map.json` e `config/template-map.json` | Falta algum CSV ou o catálogo, ou alguma linha tem erro. Nenhum JSON é escrito |
| `layout` | `data/layouts/<idioma>/<tipo>-<id>.json` e o estado em `data/migracao.db` | Falta `config/module-map.json` ou `config/template-map.json` (rode o `aprovar-mapas`), o argumento é inválido ou a Claude API recusa a chave |

#### Colunas dos CSVs de mapa

Você edita só as colunas `destino` e `aprovado` (e a `area`, no CSV de templates). As outras são informativas e são atualizadas a cada `mapear`.

| Arquivo | Colunas |
| --- | --- |
| `mapa-modulos.csv` | `modulo_legado`, `tema`, `usos`, `paginas`, `destino`, `pontuacao`, `motivo` e `aprovado`. Uma linha por módulo legado, do mais usado para o menos usado |
| `mapa-campos.csv` | `modulo_legado`, `campo_legado`, `tipo_legado`, `blocos`, `exemplo`, `destino`, `tipo_destino`, `motivo` e `aprovado`. Uma linha por campo observado. O `exemplo` traz os 60 primeiros caracteres de um valor real |
| `mapa-templates.csv` | `template_legado`, `tema`, `existe`, `paginas`, `tipo_pagina`, `destino`, `area`, `motivo` e `aprovado`. Uma linha por template usado, inclusive os que não existem mais. Sem `area`, vale a primeira área drag and drop do destino |

O `destino` aceita o valor `descartar` no CSV de módulos e no de campos. Com `aprovado = sim`, as strings daquele módulo ou campo saem do layout e da conferência de conteúdo. Use para o que é só configuração do tema antigo, como cores e cabeçalhos que o template novo já tem. Só uma linha aprovada por você descarta algo: nem a proposta nem o agente descartam nada sozinhos. A coluna "strings descartadas" do inventário mostra quantas strings cada página perdeu por descarte aprovado, para a revisão na carga.

#### Agente de IA: `--agente --limite <n>`

As páginas que o mapa não resolve ficam pendentes com `requer agente`. Para elas, você pode usar o agente de layout, que roda na Claude API ([ADR-011](docs/adr/011-agente-de-layout-pela-claude-api.md)):

```bash
npm run layout -- --agente --limite 5
```

- **Custo:** a Claude API é paga por token. A estimativa do design fica entre US$ 0,09 e US$ 0,23 por página e por tentativa, com até 2 tentativas por página, mas o número real só aparece no piloto. Por isso, o `--limite` é obrigatório com `--agente`, e nenhuma execução passa de `<n>` páginas no agente.
- **Piloto:** comece com `--limite 5`. No fim, o comando imprime as chamadas feitas, as respostas reaproveitadas e os tokens de entrada e de saída. Confira esses números antes de um lote maior.
- **O que vai para a Anthropic:** o Markdown inteiro de cada página enviada ao agente, inclusive o conteúdo dos rascunhos não publicados, mais o catálogo do tema novo, o template escolhido e as linhas aprovadas dos mapas. Nenhum token, chave ou outro segredo vai junto, e o agente não acessa a HubSpot nem a rede.
- **Chave:** a `ANTHROPIC_API_KEY` fica no `.env` (veja [Configuração](#configuração)). Sem `--agente`, ela não é lida, e nenhuma chamada à Claude API acontece.

O agente não escreve conteúdo. Ele devolve um plano que diz de qual campo da página antiga vem cada valor, e o script monta e valida o layout como faz com o mapa. Uma resposta reprovada ganha uma segunda tentativa, com os motivos da primeira. Se a segunda também falhar, a página fica pendente, e as respostas vão para `data/layouts/_reprovados/`. Uma resposta já recebida fica em cache em `data/agente/respostas/`, e a mesma entrada não é paga de novo. O modelo e o esforço ficam em `config/agente.json`.

`--limite` sem `--agente`, `--agente` sem `--limite` e um `--limite` que não é um inteiro positivo mostram o uso e saem com código 1.

A decisão de revisar os mapas em CSV, com descarte só por aprovação explícita, está no [ADR-012](docs/adr/012-mapas-revisados-por-pessoa-em-csv.md).

### Próximas etapas

Os comandos abaixo são o plano para o `cli.js` e ainda não existem.

```bash
node cli.js backup      # snapshot das páginas de produção
node cli.js load        # atualização do rascunho em produção, com simulação
```

## Formato do Markdown por página

O formato está no [ADR-010](docs/adr/010-markdown-verificavel-como-formato-de-conteudo.md). Cada arquivo começa com um front matter, com uma linha `chave: <valor em JSON>` por campo. Os campos são:

- os metadados da página: ID, tipo, nome, URL, slug, domínio, idioma, ID da página original e traduções;
- o tema, se ele é legado, o template e se o template existe;
- os módulos usados e os ausentes;
- as datas de criação, atualização e publicação, o estado no HubSpot e se a página está arquivada;
- o título HTML, a meta description e a imagem destacada, quando existirem.

O corpo traz o conteúdo módulo a módulo, na ordem da página. Para cada módulo, há um título e uma parte legível, com títulos, textos, o rich text em HTML, imagens e links. Depois vem um bloco ` ```json bloco ` com os parâmetros originais do módulo, que é o que a verificação compara. Uma página sem módulos sai com a linha "Nenhum bloco de conteúdo.". Nem o MD nem o painel incluem a senha nem as regras de acesso das páginas protegidas.

## Incluir o blog

A extração usa um adaptador por tipo de conteúdo, registrado em `config/content-types.json` ([ADR-003](docs/adr/003-adaptador-por-tipo-de-conteudo.md)). Site pages e landing pages compartilham o adaptador genérico `src/extract/adapters/cms-page.js` e só mudam o `basePath`. Para incluir o blog, adicione a entrada correspondente nessa config, apontando para `cms-page` ou para um adaptador novo em `src/extract/adapters/`. O core e as demais etapas não precisam mudar.

## Decisões de arquitetura

As decisões ficam registradas como ADRs em [docs/adr/](docs/adr/README.md):

- [ADR-001: Node.js 24 em ESM, sem dependências externas](docs/adr/001-node-24-esm-sem-dependencias.md)
- [ADR-002: Cliente HubSpot somente leitura, com exceção única para inspecionar o token](docs/adr/002-cliente-hubspot-somente-leitura.md)
- [ADR-003: Adaptador por tipo de conteúdo registrado em `config/content-types.json`](docs/adr/003-adaptador-por-tipo-de-conteudo.md)
- [ADR-004: Segredos só em `.env` e mascarados nos logs](docs/adr/004-segredos-em-env-mascarados-nos-logs.md)
- [ADR-005: Versionar `data/` no repositório privado durante a migração](docs/adr/005-versionar-data-no-repositorio-privado.md)
- [ADR-006: Inventário e relatórios determinísticos, sem LLM lendo JSON bruto](docs/adr/006-inventario-e-relatorios-deterministicos.md)
- [ADR-007: Usar a versão datada 2026-09 da API do HubSpot](docs/adr/007-api-hubspot-versao-2026-09.md)
- [ADR-008: Usar o `node:sqlite` embutido como inventário e controle de estado](docs/adr/008-sqlite-embutido-node.md)
- [ADR-009: Usar as APIs legadas de módulos (v4) e templates (v2) só para leitura do inventário](docs/adr/009-apis-legadas-para-modulos-e-templates.md)
- [ADR-010: Markdown verificável como formato do conteúdo das páginas](docs/adr/010-markdown-verificavel-como-formato-de-conteudo.md)
- [ADR-011: Agente de layout pela Claude API, chamado com `fetch` e devolvendo um plano por referência](docs/adr/011-agente-de-layout-pela-claude-api.md)
- [ADR-012: Mapas de migração propostos por script e aprovados por pessoa em CSV, com descarte só por aprovação explícita](docs/adr/012-mapas-revisados-por-pessoa-em-csv.md)

## Próximo passo: Fase 1 na sandbox

A Fase 0 já rodou na sandbox, e os achados dela entraram nas diretrizes e na especificação da Fase 1. O código da Fase 1 está pronto e coberto por testes. Falta rodá-lo na sandbox:

- [ ] Rodar `npm run extract` e conferir, no resumo, se o total de cada tipo bate com o da API
- [ ] Rodar `npm run transform` e conferir se todas as páginas chegaram a `md_gerado` ou têm o motivo da falha registrado
- [ ] Rodar `npm run report` e revisar os totais, o uso por tema e os candidatos à exclusão no painel
- [ ] Rodar os três comandos de novo e confirmar que nenhum JSON bruto, MD, relatório nem estado de página mudou
