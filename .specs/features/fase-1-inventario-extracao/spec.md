# Fase 1 — Inventário, extração e Markdown: especificação

**Tamanho:** Complex. Introduz SQLite e estado retomável, mais duas APIs: a listagem paginada e a API legada de módulos. Também gera o MD que substitui a revisão humana do conteúdo.
**Status:** Aprovada em 2026-11-28, com as emendas E1 a E3 do design aprovadas no mesmo dia, as emendas E4 a E6 da rodada 1 do Verifier aprovadas no mesmo dia a E7 da rodada 2, a E8 da execução real e a E9 da decisão do responsável depois dela (ver [Emendas da rodada 1 do Verifier](#emendas-da-rodada-1-do-verifier)) · **Contexto:** [context.md](context.md) · **Diretrizes:** [docs/diretrizes-iniciais.md](../../../docs/diretrizes-iniciais.md) (revisadas em 2026-11-28) · **Revisão:** [revisao-diretrizes.md](revisao-diretrizes.md)

## Problema

A Cortex quer migrar todas as páginas para um tema único (`cortex`) e depois excluir os temas, templates e módulos antigos do Design Manager, sem quebrar nenhuma página. Hoje ninguém sabe quais páginas dependem de quais temas, templates e módulos, nem quais desses ativos já não existem. Também não há uma cópia completa do conteúdo, em formato que permita recriar as páginas.

A Fase 0 confirmou como a API entrega essas informações. Falta percorrer todas as páginas, registrar as dependências e salvar o conteúdo num MD que possa ser usado sem revisão humana.

## Objetivos

- [ ] Inventariar 100% das site pages e landing pages da sandbox, inclusive as arquivadas no painel, com o JSON bruto salvo e o estado gravado no SQLite.
- [ ] Para cada página, registrar o tema, o template e cada módulo usado, se cada um existe, e se a página depende de um tema descontinuado (qualquer tema diferente de `cortex`).
- [ ] Gerar um MD por página, separado por idioma, completo e verificável por máquina. A página só avança para `md_gerado` se a verificação de conteúdo passar.
- [ ] Entregar o inventário em CSV e num painel HTML, com o uso por tema e a lista de templates e módulos que nenhuma página usa (candidatos à exclusão, com aviso).

## Fora do escopo

| Item | Motivo |
| --- | --- |
| Produção | O projeto roda primeiro só na sandbox (decisão de 2026-11-28). |
| Qualquer escrita no HubSpot, inclusive excluir ativos do Design Manager | A Fase 1 é 100% leitura (ADR-002). A exclusão é decisão do usuário, depois do relatório. |
| Mapeamento de módulo antigo para novo, agente de IA, validação de layout | Fase de transformação (`mapper.js`, `agent.js`, `validator.js`). |
| Backup, carga e publicação | Fases seguintes. |
| Blog, emails e partials globais | Blog fora do escopo atual. Esses usos não são verificados: o aviso nos órfãos deixa isso explícito. |
| Investigar a causa de módulo não encontrado (excluído ou nativo) | Decisão de 2026-11-28: só sinalizar. |
| Páginas excluídas (lixeira, `archived=true` na API) | Ver a suposição A2. |
| Converter rich text de HTML para Markdown | Ver a suposição A5. O HTML original é preservado. |

---

## Suposições e perguntas abertas

| # | Ponto | Padrão escolhido | Motivo | Confirmado? |
| --- | --- | --- | --- | --- |
| A1 | Tema novo | `cortex`. Fica em `config/migracao.json` (`temaNovo`), para poder mudar sem mexer no código | Resposta do usuário | sim |
| A2 | "Arquivadas" | Páginas com `archivedInDashboard: true`, que vêm na listagem normal. Páginas na lixeira ficam fora | Confirmada no Design (P3): a listagem normal traz as arquivadas, e `archived=true` não muda os totais | sim |
| A3 | Tema de um template ou módulo | O primeiro segmento do caminho, sem a `/` inicial. Ex.: `cortex-intelligence/templates/about.html` → `cortex-intelligence` | Mesma regra da Fase 0, que se mostrou consistente | sim |
| A4 | "Depende de tema descontinuado" | A página depende se o tema do template for diferente de `temaNovo`, **ou** se algum módulo resolvido estiver numa pasta raiz diferente de `temaNovo`. Módulo não encontrado também conta como dependência a resolver | A limpeza só é segura se nem o template nem os módulos apontarem para um tema antigo | não |
| A5 | Rich text | O HTML do rich text vai para o MD como está, sem conversão para Markdown. Markdown aceita HTML, e isso não perde nada | Conversão própria (sem dependências) arrisca perda, e o MD não passa por revisão humana | não |
| A6 | Pasta de idioma | `data/markdown/<language>/`, com `language` em minúsculas e caracteres fora de `[a-z0-9-]` trocados por `_`. Sem `language`: `data/markdown/sem-idioma/` | Diretrizes revisadas (D8) | sim |
| A7 | Nome do arquivo MD | `<tipo>-<id>.md`. O slug pode ser temporário ou vazio, e o ID é estável dentro da sandbox | Fase 0: slugs como `-temporary-slug-…` | sim |
| A8 | Lista de todos os templates (para os órfãos) | `GET /content/api/v2/templates` (Emenda E3, ADR-009) | Confirmada na sandbox: 693 templates | sim |
| A9 | `node:sqlite` | Módulo embutido, com `--disable-warning=ExperimentalWarning` (ADR-008) | Testado no Node v24.11.1 | sim |
| A10 | Painel HTML | Um arquivo estático e autocontido em `data/relatorios/painel.html`, sem scripts externos | Abre localmente e é versionado com `data/` | sim |

**Perguntas abertas:** nenhuma além das marcadas com "não" acima. Essas seguem com o padrão escolhido até você dizer o contrário.

---

## Histórias

### P1: Inventário completo das páginas ⭐ MVP

**História:** Como responsável pela migração, quero que todas as páginas da sandbox sejam listadas e gravadas, para saber exatamente o que precisa ser migrado.

**Critérios de aceite:**

1. **INV-01:** WHEN `extract` roda THEN o sistema SHALL listar todas as páginas de cada tipo habilitado em `config/content-types.json`, seguindo a paginação da API até o fim, e SHALL gravar uma linha por página no SQLite, com o estado `extraida`.
2. **INV-02:** WHEN uma página é listada THEN o sistema SHALL salvar o JSON completo dela em `data/raw/paginas/<tipo>-<id>.json`, com escrita atômica, e SHALL gravar o SHA-256 desse conteúdo na linha da página.
3. **INV-03:** WHEN a página tem `archivedInDashboard: true` THEN o sistema SHALL inventariá-la como as outras e SHALL gravar o campo `arquivada = 1`.
4. **INV-04:** WHEN `extract` roda de novo e o SHA-256 de uma página é igual ao gravado THEN o sistema SHALL manter o estado e os arquivos dela sem alteração.
5. **INV-05:** WHEN `extract` roda de novo e o SHA-256 mudou THEN o sistema SHALL sobrescrever o JSON, SHALL voltar o estado para `extraida` e SHALL registrar um evento `conteudo_alterado`.
6. **INV-06:** WHEN uma página gravada numa execução anterior não aparece na listagem completa atual THEN o sistema SHALL marcar `ausente_na_listagem = 1`, sem apagar a linha nem os arquivos.
7. **INV-07:** WHEN a listagem de um tipo falha no meio (erro HTTP, timeout ou rede, depois dos retries do cliente) THEN o sistema SHALL manter o que já foi gravado, SHALL **não** marcar nenhuma página como ausente nessa execução, SHALL imprimir o tipo, a página da paginação e o erro, e SHALL sair com código 1.
8. **INV-08:** WHEN a listagem termina THEN o sistema SHALL imprimir uma linha por tipo com o total listado, os novos, os alterados, os inalterados e os ausentes.

**Teste independente:** com um cliente falso de 3 páginas de listagem (250 páginas), `extract` grava 250 linhas, e uma segunda execução sem mudanças não altera nada.

---

### P1: Dependências de tema, template e módulos ⭐ MVP

**História:** Como responsável pela migração, quero saber, para cada página, de quais temas, templates e módulos ela depende e se eles ainda existem, para não excluir nada que quebre uma página.

**Critérios de aceite:**

1. **DEP-01:** WHEN uma página é extraída THEN o sistema SHALL gravar o `templatePath`, o tema (regra A3) e `tema_legado = 1` se o tema for diferente de `temaNovo`.
2. **DEP-02:** WHEN um `templatePath` ainda não foi checado nesta execução THEN o sistema SHALL consultar a Source Code API no ambiente `published` uma única vez e SHALL gravar na tabela `templates` o resultado `existe`: `sim` (200), `nao` (404) ou `indeterminado` (qualquer outro erro, com a mensagem). As demais páginas com o mesmo template SHALL usar esse resultado gravado.
3. **DEP-03:** WHEN a página não tem `templatePath` THEN o sistema SHALL gravar o tema como `ausente`, SHALL contar a página como dependente (regra A4) e SHALL seguir sem chamar a API.
4. **DEP-04:** WHEN `extract` começa THEN o sistema SHALL montar o mapa `moduleId → path` com a listagem paginada `GET /content/api/v4/custom_widgets` (o caminho fica em `config/hubspot.json`) e SHALL gravar cada módulo na tabela `modulos`, com `module_id`, `id_sandbox`, `caminho` e tema.
5. **DEP-05:** WHEN o parser encontra uma referência a módulo THEN o sistema SHALL gravar uma linha em `pagina_modulos`, com a página, a estrutura de origem, a ordem e a referência, e SHALL resolver a referência assim:
   - `path` absoluto: usar o caminho como está;
   - `path` relativo (começa com `./` ou `../`): resolver contra a pasta do `templatePath` e normalizar. Se o resultado sair da raiz, o caminho é inválido;
   - só `module_id`: procurar no mapa da DEP-04.
6. **DEP-06:** WHEN a referência tem `path` e `module_id` THEN o sistema SHALL usar o `path` para resolver e SHALL gravar também o `module_id`.
7. **DEP-07:** WHEN um caminho de módulo resolvido ainda não foi checado THEN o sistema SHALL consultar a Source Code API (`<caminho>.module`, ambiente `published`) uma única vez por execução e SHALL gravar o resultado `existe` com os mesmos valores da DEP-02.
8. **DEP-08:** WHEN um `module_id` não está no mapa, ou um caminho relativo é inválido THEN o sistema SHALL gravar a referência com `existe = nao_encontrado` e o motivo (`module_id fora da listagem` ou `caminho relativo inválido`), sem chamar a API.
9. **DEP-09:** WHEN a página tem template ou algum módulo com tema diferente de `temaNovo`, ou com `existe` diferente de `sim` THEN o sistema SHALL gravar `depende_de_legado = 1`, e SHALL gravar `0` só se o template e todos os módulos estiverem em `temaNovo` com `existe = sim`. *(Emenda E2)* Módulos cujo tema está em `temasNativos` (padrão `["@hubspot"]`, em `config/migracao.json`) SHALL não contar para essa regra, nem pelo tema nem pela existência. A existência deles continua sendo checada e gravada. *(Emenda E6)* As folhas de estilo da DEP-11 SHALL entrar na mesma regra: uma folha com tema diferente de `temaNovo` (fora de `temasNativos`) ou com `existe` diferente de `sim` SHALL dar `depende_de_legado = 1`.
10. **DEP-10:** WHEN uma referência a módulo não traz `path` nem `module_id` (ex.: `type: cell`) THEN o sistema SHALL ignorá-la como dependência, sem gravar linha em `pagina_modulos`.
11. **DEP-11** *(Emenda E6)***:** WHEN uma página tem itens em `attachedStylesheets` THEN o sistema SHALL gravar uma linha por item em `pagina_estilos`, na ordem do array, com a referência original e o resultado:
    - item string, ou objeto com um texto em `path`, `url` ou `href` (nessa ordem de preferência): esse texto é o caminho;
    - caminho do Design Manager (sem esquema): normalizar para a forma canônica (sem `/` inicial), gravar o tema (regra A3) e consultar a Source Code API (`published`) uma única vez por execução, com `existe` igual a `sim`, `nao` ou `indeterminado`, como na DEP-02. Um caminho com segmento `.` ou `..` SHALL dar `indeterminado`, com o motivo `caminho inválido`, sem chamar a API (E5);
    - caminho com `http://`, `https://` ou `//`: SHALL dar `indeterminado`, com o motivo `URL absoluta: origem não verificável`, sem chamar a API;
    - qualquer outro formato: SHALL dar `indeterminado`, com o motivo `folha de estilo sem caminho`.

**Teste independente:** com fixtures de páginas que usam um caminho absoluto, um relativo, um `module_id` presente no mapa e outro ausente, as tabelas `pagina_modulos` e `paginas` ficam com os valores de `existe` e `depende_de_legado` esperados.

---

### P1: Conteúdo normalizado e Markdown verificável ⭐ MVP

**História:** Como responsável pela migração, quero um MD por página com todo o conteúdo, na ordem da página, para recriar as páginas no tema novo sem revisão humana.

**Critérios de aceite:**

1. **PAR-01:** WHEN uma página é processada THEN o parser SHALL ler `layoutSections`, `widgets` e `widgetContainers`, todos os que existirem, e SHALL devolver uma lista única de blocos. Cada bloco tem `estrutura`, `ordem`, `caminho_no_json`, referência do módulo (`path`, `module_id`, `type`, `name`, quando existirem) e `campos`, que é o objeto de parâmetros original (`params` ou `body`), sem alteração. *(Emenda E8)* Em `layoutSections`, um nó com `params` SHALL virar bloco quando o `type` for diferente de `cell` **ou** quando os `params` trouxerem `path` ou `module_id` (é um módulo, mesmo com `type: cell`, como a DEP-10 já supõe). Em `widgets` e `widgetContainers`, `campos` SHALL ser o `body` ou, sem `body`, os `params`, e o `path` e o `module_id` da referência SHALL vir também dos `params`.
2. **PAR-02:** WHEN a estrutura é `layoutSections` THEN a ordem SHALL seguir a das seções, linhas e células do JSON (profundidade primeiro, na ordem dos arrays), sem limite de profundidade.
3. **PAR-03:** WHEN a estrutura é `widgets` ou `widgetContainers` THEN a ordem SHALL seguir o campo `order` quando ele existir e, sem ele, o nome da chave em ordem alfabética.
4. **PAR-04:** WHEN uma estrutura está ausente, é `null` ou está vazia THEN o parser SHALL seguir sem erro e sem blocos dessa estrutura.
5. **MD-01:** WHEN `transform` roda para uma página em `extraida` THEN o sistema SHALL gerar `data/markdown/<idioma>/<tipo>-<id>.md` (regras A6 e A7), com escrita atômica.
6. **MD-02:** O MD SHALL começar com front matter YAML com:
   - os metadados da página: `id`, `tipo`, `nome`, `url`, `slug`, `dominio`, `idioma`, `id_original` (`translatedFromId`) e `traducoes` (chaves de `translations`);
   - tema e template: `tema`, `tema_legado`, `template`, `template_existe`;
   - *(Emenda E6)* as folhas de estilo: `folhas_estilo`, uma lista com `referencia`, `caminho`, `tema`, `existe` e `motivo`, na ordem de `attachedStylesheets`;
   - os módulos: `modulos`, uma lista com `module_id`, `caminho` e `existe`, e `modulos_ausentes`;
   - as datas e o estado: `criada_em`, `atualizada_em`, `publicada_em`, `estado_hubspot`, `arquivada`;
   - os campos de página `htmlTitle`, `metaDescription`, `featuredImage` e `featuredImageAltText`, quando existirem.

   Os valores vêm escapados de forma que um leitor YAML devolva exatamente a string original.
7. **MD-03:** O corpo SHALL ter, para cada bloco e na ordem do parser, um título `## <ordem>. <name ou type do módulo>`, seguido de uma parte legível e de um bloco cercado ` ```json bloco ` com o objeto do bloco (PAR-01) em JSON formatado. Na parte legível:
   - campos de título (chaves com `title`, `titulo` ou `heading`) viram `###`;
   - textos simples viram parágrafos;
   - rich text vai como o HTML original (A5);
   - imagens viram `![alt](src)`;
   - links e CTAs viram `[texto](url)`.
8. **MD-04:** WHEN o mesmo JSON bruto é transformado duas vezes THEN o MD SHALL ser idêntico byte a byte (determinismo, ADR-006).
9. **VER-01:** WHEN o MD é gerado THEN o sistema SHALL lê-lo de volta e SHALL conferir duas coisas:
   - cada bloco ` ```json bloco `, interpretado, é igual em profundidade (deep-equal) ao bloco correspondente do parser;
   - o front matter interpretado contém os mesmos valores das fontes de cada campo da MD-02. *(Emenda E4)* O valor esperado SHALL ser montado por um caminho independente do que gera o MD:
     - os campos da página (`id`, `nome`, `url`, `slug`, `dominio`, `idioma`, `id_original`, `traducoes`, `template`, as datas, `estado_hubspot`, `arquivada` e os campos opcionais) vêm do JSON bruto lido do disco;
     - os campos derivados (`tipo`, `tema`, `tema_legado`, `template_existe`, `modulos`, `modulos_ausentes` e `folhas_estilo`) vêm do SQLite, lidos de `paginas`, `templates`, `pagina_modulos` e `pagina_estilos`.

     Um erro no mapeamento do gerador do MD SHALL reprovar a página na VER-01, e não só nos testes.
10. **VER-02:** WHEN a VER-01 passa THEN o estado da página SHALL ir para `md_gerado`, com o caminho do MD gravado. WHEN falha THEN o estado SHALL continuar `extraida`, o campo `erro` SHALL descrever o primeiro bloco ou campo divergente, e o MD gerado SHALL ser apagado ou não promovido.
11. **VER-03:** WHEN `transform` roda THEN o sistema SHALL processar só páginas em `extraida`. Páginas já em `md_gerado` com o mesmo SHA-256 SHALL ficar como estão.
12. **VER-04** *(Emenda E1)***:** WHEN `transform` gera um MD THEN o sistema SHALL conferir que toda string não vazia de `layoutSections`, `widgets` e `widgetContainers` está dentro do `campos` de algum bloco ou sob uma chave de layout permitida (`cssClass`, `cssId`, `cssStyle`, `styles`, `name`, `label`, `type`, `w`, `x`, `rowMetaData`, e *(Emenda E8)* `css_class`, `id`, `custom_widget_display_name`, `parent_template_path`, `type_name` e `field_types`). WHEN alguma string fica fora dos dois THEN a página SHALL ser reprovada como na VER-02, com o `erro` indicando o caminho no JSON da primeira string descoberta.

**Teste independente:** com fixtures das três estruturas (inclusive aninhamento com mais de 8 níveis), o MD gerado passa a VER-01. Um MD adulterado (um campo removido do bloco JSON) faz a VER-01 falhar, e o estado fica `extraida`.

---

### P2: Planilha e painel do inventário

**História:** Como responsável pela migração, quero uma planilha e um painel com o inventário, para decidir a ordem da migração e o que pode ser excluído do Design Manager.

**Critérios de aceite:**

1. **REP-01:** WHEN `report` roda THEN o sistema SHALL gerar `data/relatorios/inventario.csv` em UTF-8 com BOM, com uma linha por página e as colunas: ID, tipo, nome, URL, slug, idioma, ID da página original, tema, tema legado, template, template existe, depende de legado, quantidade de módulos, módulos não encontrados, estado HubSpot, arquivada, criada em, atualizada em, publicada em, estado da migração, caminho do MD, erro. *(Emenda E6)* Depois de "módulos não encontrados", SHALL entrar a coluna "folhas de estilo com problema": quantas folhas da página têm tema legado ou `existe` diferente de `sim`. O total passa a ser de 23 colunas. *(Emenda E7)* As folhas de `temasNativos` ficam fora dessa contagem, como na DEP-09.
2. **REP-02:** WHEN um valor de célula começa com `=`, `+`, `-`, `@`, tab ou CR THEN o CSV SHALL prefixá-lo com `'` (proteção contra injeção de fórmula). Todo valor SHALL ir entre aspas, com as aspas internas duplicadas.
3. **REP-03:** WHEN `report` roda THEN o sistema SHALL gerar `data/relatorios/painel.html`, autocontido (CSS e JS inline, sem recursos externos), com:
   - **totais:** páginas, páginas que dependem de legado, templates inexistentes e módulos não encontrados;
   - **uso por tema:** para cada tema, quantas páginas usam o template, quantas usam algum módulo dele e *(Emenda E6)* quantas usam alguma folha de estilo dele;
   - **páginas:** uma tabela filtrável por tema, legado e estado;
   - **candidatos à exclusão:** a seção da REP-04.
4. **REP-04:** A seção **Candidatos à exclusão** SHALL listar os módulos da tabela `modulos` que nenhuma página referencia e, *(Emenda E3)* os templates da listagem `GET /content/api/v2/templates` com `deleted=false` que nenhuma página usa, agrupados por tema. Módulos de `temasNativos` ficam fora da lista. *(Emenda E9)* Templates e módulos do `temaNovo` ou de `temasNativos` SHALL ficar fora da lista: só é candidato o que não é do tema novo nem nativo. Ela SHALL abrir com o aviso fixo: "Nenhuma página usa estes itens, mas blog, emails, partials globais e outros templates não foram verificados. Confira antes de excluir."
5. **REP-05:** Todo texto vindo do HubSpot SHALL ser escapado para HTML (`&`, `<`, `>`, `"`, `'`) antes de entrar no painel.
6. **REP-06:** WHEN não há nenhuma página no SQLite THEN `report` SHALL imprimir "Nenhuma página no inventário. Rode extract antes." e sair com código 1, sem gerar arquivos.

**Teste independente:** com um SQLite de fixture, o CSV tem as colunas e o escape esperados, e o painel não contém nenhuma tag vinda dos dados (ex.: um nome `<script>` aparece escapado).

---

### P1: Comandos, estado e retomada ⭐ MVP

**História:** Como operador, quero comandos que eu possa interromper e rodar de novo sem perder nem duplicar nada.

**Critérios de aceite:**

1. **CLI-01:** O projeto SHALL expor `npm run extract`, `npm run transform` e `npm run report`, todos chamando `node cli.js <comando>`. Comando desconhecido ou argumento inválido SHALL mostrar o uso e sair com 1, sem chamar a API.
2. **CLI-02:** WHEN `.env` ou `HUBSPOT_TOKEN_SANDBOX` falta THEN `extract` SHALL sair com a mensagem da Fase 0 (CFG-02). `transform` e `report` SHALL funcionar sem token, porque só leem arquivos locais e o SQLite.
3. **EST-01:** Os estados da Fase 1 SHALL ser `extraida` e `md_gerado`. As únicas transições permitidas SHALL ser:
   - nova → `extraida`;
   - `extraida` → `md_gerado`;
   - `md_gerado` → `extraida` (quando o conteúdo mudou, INV-05).

   Qualquer outra transição SHALL lançar erro, sem gravar nada.
4. **EST-02:** WHEN há mudança de estado THEN o sistema SHALL gravar um evento em `eventos` (página, de, para, quando, detalhe) na mesma transação da mudança.
5. **EST-03:** WHEN um comando é interrompido (Ctrl+C ou erro) no meio THEN a próxima execução SHALL continuar a partir dos estados gravados. Nenhuma página SHALL ficar com o estado de um passo cujo arquivo não foi escrito: o arquivo é escrito antes e o estado é gravado depois, em transação.
6. **EST-04:** O banco SHALL ficar em `data/migracao.db`, e o schema SHALL ser criado ou migrado automaticamente na primeira execução, com a versão gravada no próprio banco.
7. **OBS-01:** Cada comando SHALL imprimir um resumo final (contagens por resultado) e SHALL manter o log por requisição da Fase 0 (HSC-11), com o token mascarado.

---

## Emendas da rodada 1 do Verifier

Aprovadas em 2026-11-28, a partir do [validation.md](validation.md) (rodada 1).

- **E4 (VER-01, SPG-2):** o front matter esperado é montado por um caminho independente do gerador do MD, com cada campo vindo da sua fonte (JSON bruto ou SQLite). O texto está na VER-01.
- **E5 (SPG-1, SPG-3, SPG-4 e SPG-5):** fixa o que a implementação já fazia:
  - **caminho inválido** *(texto corrigido pela E7)*: um caminho com segmento `.` ou `..` depois de resolvido SHALL ser rejeitado sem chamar a API:
    - `templatePath` e folha de estilo: `existe = indeterminado`, com a mensagem começando por `Caminho inválido` (template) ou com o motivo `caminho inválido` (folha);
    - módulo: `existe = nao_encontrado`, com o motivo `caminho inválido` para o caminho absoluto, que se soma aos dois motivos da DEP-08;
  - **`modulos_ausentes` (MD-02):** os módulos da página com `existe` igual a `nao` ou `nao_encontrado`. O `indeterminado` não entra;
  - **totais do painel (REP-03):** "templates inexistentes" conta os caminhos distintos usados por páginas com `existe = nao`. "Módulos não encontrados" conta as referências distintas, pelo caminho ou, sem ele, pela referência, com `existe` igual a `nao` ou `nao_encontrado`. No CSV, a contagem é por página;
  - **parte legível (MD-03):** ficam fora dela as chaves técnicas `css`, `css_class`, `schema_version`, `path`, `module_id`, `id`, `type`, `styles`, `child_css`, `order` e `id_secao`. Elas continuam no bloco JSON;
  - **resumos (OBS-01):**
    - `extract` imprime, por tipo, as páginas listadas, novas, alteradas, inalteradas e ausentes, e as ignoradas quando houver alguma (E7). Depois imprime as checagens de templates, de módulos e (E6) de folhas de estilo, cada uma com quantas existem, quantas não existem e quantas ficaram indeterminadas, e por fim as páginas que dependem de legado;
    - `transform` imprime quantas estavam em `extraida`, quantas foram para `md_gerado` e quantas tiveram erro, e lista as 10 primeiras falhas;
    - `report` imprime os totais da REP-03.
- **E8 (execução real na sandbox, 2026-11-28):** o primeiro `transform` real reprovou 1.803 de 1.841 páginas na VER-04. O agregado de todas as strings não cobertas mostrou três casos:
  - **técnico:** `css_class` nos `params` de células (`"dnd-column"`, 18.211 strings) e o `id` dos widgets (`module_…`, 4.669 strings). Entram na lista de chaves permitidas, junto com `custom_widget_display_name`, `parent_template_path` e `type_name`, que são metadados dos widgets globais, e `field_types`, o esquema de tipos dos campos (`"text"`, `"richtext"`), que reprovava as 3 últimas páginas;
  - **conteúdo perdido pelo parser:** 3 páginas com um módulo no nível da seção (`type: cell` com `params.path`, logo com `src` e `alt`). O parser passa a tratá-lo como bloco, e a dependência dele entra no inventário;
  - **widgets com `params` no lugar de `body`:** 3 páginas (footer global). O `campos` e a referência passam a vir dos `params`. Quando o widget tem `body` **e** `params`, os `params` espelham o `body`: uma string dos `params` SHALL contar como coberta na VER-04 se o `body` (o `campos` do bloco) tem o mesmo valor no mesmo caminho relativo. Uma string que só existe nos `params` continua reprovando a página.

  Decidida pelo orquestrador com a autorização do responsável para seguir sem parar: os dois últimos casos só aumentam o que é capturado, e o primeiro só libera chaves técnicas.
- **E9 (REP-04, decisão do responsável em 2026-11-28, depois da execução real):** só vão para a exclusão os arquivos que não são do tema novo. Por isso, os candidatos à exclusão SHALL deixar de fora os templates e os módulos do `temaNovo` e de `temasNativos`, que agora são `@hubspot` e `@marketplace` (AD-011). Antes, só os módulos nativos ficavam fora, e os templates sem uso do `cortex` e do `@marketplace` apareciam na lista.
- **E7 (rodada 2 do Verifier, SPG-6, SPG-7 e O1):** decidida pelo orquestrador com a autorização do responsável para seguir sem parar, sempre pelo comportamento conservador que o código já tinha: as folhas nativas ficam fora da coluna da REP-01; o texto do caminho inválido da E5 deixa de se contradizer; e as ignoradas do resumo só aparecem quando existem. A mesma rodada corrigiu a DEP-11 para itens com outro esquema (`ftp:`, `data:` etc.), que agora caem em "qualquer outro formato".
- **E6 (`attachedStylesheets`):** as folhas de estilo anexadas à página passam a ser uma dependência, com a DEP-11 nova e acréscimos na DEP-09, na MD-02, na REP-01 e na REP-03. Uma folha num tema legado quebraria a página quando a pasta fosse apagada do Design Manager. Ela não aparecia nas 7 amostras da Fase 0, então o formato dos itens não é conhecido. Por isso, qualquer item que não dá para interpretar fica `indeterminado` e conta como legado, que é o lado seguro.

---

## Casos de borda

- WHEN a listagem traz a mesma página duas vezes (paginação instável) THEN o sistema SHALL gravá-la uma vez só (chave: tipo + id).
- WHEN `templatePath` ou o caminho de um módulo contém `.` ou `..` depois de resolvido THEN o sistema SHALL tratá-lo como inválido (regra S7 da Fase 0), sem chamar a API.
- WHEN um campo de texto contém `---`, crases ou caracteres de controle THEN o MD SHALL continuar válido: o front matter fica escapado, e o bloco JSON usa uma cerca com mais crases que qualquer sequência do conteúdo.
- WHEN o nome da página contém `<script>` ou `=cmd` THEN o painel e o CSV SHALL mostrá-lo escapado (REP-02, REP-05).
- WHEN `language` contém `/` ou `..` THEN a pasta SHALL ser sanitizada (A6) e nunca sair de `data/markdown/`.
- WHEN a API de módulos falha THEN `extract` SHALL seguir com o inventário de páginas e templates, SHALL gravar as referências só por `module_id` como `existe = indeterminado` (motivo: listagem de módulos indisponível) e SHALL sair com código 1 no final.
- WHEN uma página não tem nenhum bloco THEN o MD SHALL ter só o front matter e a linha "Nenhum bloco de conteúdo.", e a VER-01 SHALL passar.

---

## Varredura de requisitos implícitos

| Dimensão | Como está coberta |
| --- | --- |
| Validação de entrada e limites | CLI-01, A6, A7, caminhos inválidos (DEP-05, DEP-08, casos de borda) |
| Falha e falha parcial | INV-07, DEP-02 (`indeterminado`), falha da API de módulos, VER-02 |
| Idempotência, retry e duplicidade | INV-04, INV-05, VER-03, MD-04, deduplicação na listagem, retry 429 do cliente da Fase 0 |
| Autenticação e limite de taxa | CLI-02, cliente da Fase 0 (pausa de 300 ms, 429, mascaramento) |
| Concorrência e ordem | N/A para execuções paralelas: há um operador, rodando um comando por vez. O SQLite bloqueia escritas concorrentes. A ordem dos blocos está em PAR-02 e PAR-03 |
| Ciclo de vida dos dados | INV-06 (ausente sem apagar). Nada é apagado na Fase 1 |
| Observabilidade | OBS-01, INV-08, tabela `eventos` |
| Falha de dependência externa | INV-07 e a falha da API de módulos. A Source Code API cai em `indeterminado` |
| Integridade das transições de estado | EST-01 a EST-03 |
| Segurança | Somente leitura (ADR-002), token mascarado, escape no HTML, YAML e CSV, sanitização de caminhos |

---

## Rastreabilidade

| IDs | História | Fase | Status |
| --- | --- | --- | --- |
| INV-01 a INV-08 | Inventário completo | Design | Pending |
| DEP-01 a DEP-11 (DEP-11 da E6) | Dependências | Design | Pending |
| PAR-01 a PAR-04, MD-01 a MD-04, VER-01 a VER-04 | Conteúdo e Markdown | Design | Pending |
| REP-01 a REP-06 | Planilha e painel | Design | Pending |
| CLI-01, CLI-02, EST-01 a EST-04, OBS-01 | Comandos e estado | Design | Pending |

**Cobertura:** 44 critérios (42 + VER-04 da E1 + DEP-11 da E6), todos mapeados para tarefas em [tasks.md](tasks.md).

---

## Critérios de sucesso

- [ ] `extract`, `transform` e `report` rodam de ponta a ponta na sandbox, e uma segunda execução seguida não altera nenhum arquivo nem estado.
- [ ] O total de páginas no inventário bate com o `total` informado pela API em cada tipo.
- [ ] 100% das páginas chegam a `md_gerado`, ou têm o motivo da falha registrado em `erro`.
- [ ] O painel mostra, para cada tema descontinuado, quantas páginas ainda dependem dele.
