# cms-migration-middleware

Ferramenta de linha de comando para inventariar, extrair e migrar as páginas do HubSpot CMS da Cortex para um único tema novo, sem perder conteúdo.

A conta tem cerca de seis temas (Academy, Cortex Intelligence e variações). Parte dos temas, templates e módulos já foi excluída, e as páginas que dependiam deles aparecem em branco no editor, embora o conteúdo continue acessível pela API. Esta ferramenta lê esse conteúdo direto da API, normaliza, reorganiza no tema novo e carrega de volta com backup e revisão humana.

> **Status: Fase 0 (validação da API na sandbox).** Ainda não há código. A arquitetura descrita aqui é o plano atual e pode mudar depois que a Fase 0 confirmar os campos reais da API. O plano completo está em [docs/diretrizes-iniciais.md](docs/diretrizes-iniciais.md).

## Regras de segurança

Leia antes de rodar qualquer coisa contra a conta da Cortex.

- **Não selecione um novo template pelo editor do HubSpot** em páginas que aparecem em branco. Isso apaga o conteúdo órfão.
- **A extração só lê.** O token usado em `extract` tem apenas escopos de leitura do CMS.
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

O cliente HubSpot espera cerca de 300 ms entre chamadas, repete com backoff ao receber 429 e mantém em cache a checagem de templates e módulos.

## Stack

- Node.js, organizado como monólito modular
- SQLite para inventário e controle de estado
- Arquivos em disco para JSONs brutos, Markdown e backups

## Estrutura planejada

```text
cli.js                    comandos extract, transform, backup, load e report
config/
  .env                    tokens da sandbox e de produção (não versionar)
  content-types.json      tipos de conteúdo e seus adaptadores
  module-map.json         módulo antigo → módulo do tema novo
src/
  core/                   cliente HubSpot (auth, pausa, retry 429), SQLite, logger
  extract/                listagem de páginas, checagem de assets, parser de conteúdo
  transform/              Markdown, mapper, agente de IA, validador
  backup/                 snapshot e rollback de produção
  load/                   casamento sandbox ↔ produção, atualização do rascunho, publicação
  report/                 exportação CSV e painel HTML
data/
  migracao.db             inventário e estado
  raw/                    JSON bruto da API
  markdown/<idioma>/      um .md por página
  layouts/                JSON de layout no tema novo
  backups/producao/       JSON de produção antes de cada carga
```

A responsabilidade de cada arquivo está em [docs/diretrizes-iniciais.md](docs/diretrizes-iniciais.md#estrutura).

## Configuração

Os tokens ficam em `config/.env`, um para cada ambiente. Os nomes das variáveis serão definidos na Fase 0.

| Ambiente | Uso | Escopos |
| --- | --- | --- |
| Sandbox | Extração e testes | Somente leitura do CMS (páginas e source code) |
| Produção | Backup, carga do rascunho e publicação | A definir. Leitura e escrita de páginas |

## Uso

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

A extração usa um adaptador por tipo de conteúdo, registrado em `config/content-types.json`. Para incluir o blog, crie um adaptador novo e adicione a entrada correspondente nessa config. O core e as demais etapas não precisam mudar.

## Próximo passo: Fase 0

Antes de escrever o pipeline, validar a API na sandbox:

- [ ] Criar o app ou service key na sandbox, só com escopos de leitura do CMS (páginas e source code)
- [ ] Implementar a autenticação no `core` e confirmar o token com uma chamada simples
- [ ] Listar site pages e landing pages com `limit=1` e salvar o JSON bruto em `data/raw/`
- [ ] Buscar o JSON de quatro páginas: uma drag and drop, uma estática, uma em branco (template excluído) e uma traduzida
- [ ] Testar a checagem de template e módulo pela Source Code API com um caminho que existe e outro excluído
- [ ] Confirmar que a sandbox preserva o conteúdo órfão como produção
- [ ] Documentar os campos encontrados e revisar as diretrizes, o schema do SQLite e as colunas da planilha
