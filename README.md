# cms-migration-middleware

Ferramenta de linha de comando para inventariar, extrair e migrar as páginas do HubSpot CMS da Cortex para um único tema novo, sem perder conteúdo.

A conta tem cerca de seis temas (Academy, Cortex Intelligence e variações). Parte dos temas, templates e módulos já foi excluída, e as páginas que dependiam deles aparecem em branco no editor, embora o conteúdo continue acessível pela API. Esta ferramenta lê esse conteúdo direto da API, normaliza, reorganiza no tema novo e carrega de volta com backup e revisão humana.

> **Status: Fase 0 (validação da API na sandbox).** O código da Fase 0 está pronto: cinco comandos que confirmam o token, salvam o JSON bruto de páginas, checam templates e módulos na Source Code API e geram um relatório dos campos encontrados (veja [Uso](#uso)). O pipeline de migração (`extract`, `transform`, `load` e os demais) ainda é plano e pode mudar depois que a Fase 0 confirmar os campos reais da API. O plano completo está em [docs/diretrizes-iniciais.md](docs/diretrizes-iniciais.md), e a especificação da Fase 0, em [.specs/features/fase-0-validacao-api/spec.md](.specs/features/fase-0-validacao-api/spec.md).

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

O cliente HubSpot faz uma requisição por vez e espera pelo menos 300 ms entre o fim de uma resposta e a próxima chamada. Ao receber 429, repete respeitando o `Retry-After` (ou com backoff exponencial, quando o header falta ou pede mais de 60 s), até 5 tentativas no total. O limite diário falha na hora. Erros 5xx, de rede e timeout (30 s) não são repetidos. A checagem de templates e módulos fica em cache na memória durante cada comando. O cache persistente vem com o SQLite, na fase de extract.

## Stack

- Node.js 24 em ESM, sem dependências externas ([ADR-001](docs/adr/001-node-24-esm-sem-dependencias.md)), organizado como monólito modular
- Testes com `node --test`
- SQLite para inventário e controle de estado
- Arquivos em disco para JSONs brutos, Markdown e backups

## Estrutura

Os itens marcados com *(planejado)* ainda não existem.

```text
.env                      token da sandbox (não versionado, veja Configuração)
cli.js                    (planejado) comandos extract, transform, backup, load e report
config/
  hubspot.json            URL base, caminhos da API 2026-09, ambientes da Source Code API e limites do cliente
  content-types.json      tipos de conteúdo e seus adaptadores
  module-map.json         (planejado) módulo antigo → módulo do tema novo
scripts/fase0/            comandos da Fase 0 (npm run fase0:*)
src/
  core/                   configuração, logger com mascaramento, cliente HubSpot (auth, pausa, retry 429), escrita atômica
                          (planejado: SQLite)
  extract/                registro de tipos de conteúdo, amostras e busca por ID, checagem na Source Code API
                          (planejado: listagem paginada, parser de conteúdo)
  report/                 relatório de campos da Fase 0 (planejado: exportação CSV e painel HTML)
  transform/              (planejado) Markdown, mapper, agente de IA, validador
  backup/                 (planejado) snapshot e rollback de produção
  load/                   (planejado) casamento sandbox ↔ produção, atualização do rascunho, publicação
test/                     testes unitários, sem rede, com fixtures sintéticas
data/                     versionado no repositório privado (ADR-005)
  raw/                    JSON bruto da API e relatorio-campos.md
  migracao.db             (planejado) inventário e estado
  markdown/<idioma>/      (planejado) um .md por página
  layouts/                (planejado) JSON de layout no tema novo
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

O token fica só no `.env`, que o `.gitignore` exclui junto com qualquer variante (`.env.local`, `.env.production`). Os comandos nunca imprimem o token, e qualquer ocorrência dele nos logs e nas mensagens de erro vira `***` ([ADR-004](docs/adr/004-segredos-em-env-mascarados-nos-logs.md)).

| Ambiente | Variável | Uso | Escopos |
| --- | --- | --- | --- |
| Sandbox | `HUBSPOT_TOKEN_SANDBOX` | Fase 0, extração e testes | `cms.pages.site_pages.read`, `cms.pages.landing_pages.read` e `cms.source_code.read` (ou o escopo amplo `content`) |
| Produção | A definir | Backup, carga do rascunho e publicação | A definir. Leitura e escrita de páginas |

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

### Pipeline de migração

Os comandos abaixo são o plano para o `cli.js` e ainda não existem.

```bash
node cli.js extract     # inventário e extração da sandbox
node cli.js transform   # Markdown e layouts no tema novo
node cli.js backup      # snapshot das páginas de produção
node cli.js load        # atualização do rascunho em produção, com simulação
node cli.js report      # planilha CSV e painel HTML
```

## Formato do Markdown por página

Cada arquivo começa com um cabeçalho de metadados: ID, nome, URL, slug, domínio, idioma, ID da página original, tipo de conteúdo, tema, template, se o template existe, se o tema é legado, módulos usados e ausentes, datas de criação, atualização e publicação, e estado.

O corpo traz o conteúdo módulo a módulo, na ordem da página: títulos como H1 e H2, textos, imagens com a URL completa do File Manager e o alt text, links e CTAs.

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

## Próximo passo: Fase 0 na sandbox

O código da Fase 0 está pronto e coberto por testes. Falta rodá-lo na sandbox:

- [ ] Criar o app ou service key na sandbox, só com escopos de leitura do CMS (páginas e source code)
- [ ] Confirmar o token com `fase0:check-token`
- [ ] Salvar 1 site page e 1 landing page com `fase0:amostras`
- [ ] Buscar o JSON de quatro páginas com `fase0:pagina`: uma drag and drop, uma estática, uma em branco (template excluído) e uma traduzida
- [ ] Testar a Source Code API com `fase0:source-code`, usando um caminho que existe e outro excluído
- [ ] Gerar o relatório com `fase0:relatorio` e revisar as diretrizes, o schema do SQLite e as colunas da planilha

Confirmar que a sandbox preserva o conteúdo órfão como produção exige ler produção e ficou fora desta entrega.
