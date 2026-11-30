# Fase 2 — Transformação para o tema `cortex`: especificação

**Tamanho:** Complex. A fase traz três peças novas: o mapa revisado por pessoas (CSV de ida e volta), uma API externa paga (o agente de IA na Claude API) e um validador que precisa garantir que nenhum conteúdo se perde.
**Status:** Aprovada em 2026-11-29, com as suposições A4 a A13 e as emendas E1 a E5 (ver [Emendas](#emendas)) · **Contexto:** [context.md](context.md) · **Diretrizes:** [docs/diretrizes-iniciais.md](../../../docs/diretrizes-iniciais.md) · **Fase anterior:** [Fase 1](../fase-1-inventario-extracao/spec.md)

## Problema

A Fase 1 mostrou que 1.381 das 1.442 páginas não arquivadas dependem de temas legados. Os temas, templates e módulos antigos só podem sair do Design Manager depois que essas páginas usarem apenas o tema `cortex`.

Para isso, cada página precisa de um layout novo: um template `cortex` e módulos `cortex`, com todo o conteúdo antigo dentro. O layout é gerado e validado por máquina, sem perder nenhum texto, imagem ou link. A carga no HubSpot fica para a fase seguinte.

## Objetivos

- [ ] Propor, a partir do inventário, um mapa de módulo legado → módulo `cortex` (com os campos) e de template legado → template `cortex`. A proposta vai para revisão humana por CSV, e só as linhas aprovadas são usadas.
- [ ] Gerar, para cada página no escopo, um layout no tema `cortex`, primeiro pelo mapa aprovado. O agente de IA entra só nas páginas que o mapa não resolve.
- [ ] Validar cada layout: o template e os módulos existem no `cortex`, os campos batem com o `fields.json` e todo conteúdo da página antiga está no layout. A página só avança se o layout passar.
- [ ] Mostrar no CSV e no painel o estado do layout de cada página e o que falta para as pendentes, com os módulos sem mapa ordenados pelo número de páginas que eles bloqueiam.

## Fora do escopo

| Item | Motivo |
| --- | --- |
| Backup, carga no rascunho e publicação | Decisão de 2026-11-29: a Fase 2 só transforma. A carga fica para a fase seguinte, com backup, modo de simulação e revisão humana. |
| Qualquer escrita no HubSpot | A fase continua só de leitura (ADR-002). Ela lê do HubSpot só o catálogo do tema novo. |
| Produção | O projeto roda primeiro só na sandbox. |
| Páginas arquivadas e as 63 que já estão só no `cortex` | Decisão de 2026-11-29. O escopo são as páginas não arquivadas que dependem de legado (suposição A2). |
| Criar módulos ou templates novos no tema `cortex` | Quando não há equivalente, a página fica pendente com o motivo. Criar o módulo é trabalho da equipe da Cortex no tema. |
| Trocar módulos nativos (`@hubspot`, `@marketplace` e os referenciados só por `module_id`) | Decisão de 2026-11-29: eles ficam como estão (suposição A3). |
| Copiar imagens e arquivos do File Manager | As URLs ficam como estão (suposição A10). |
| Conferir a página renderizada no navegador | A revisão visual acontece na carga, no rascunho, antes de publicar. |
| Blog, emails e partials globais | Fora do escopo do projeto agora. |
| Converter rich text de HTML para Markdown | Continua a suposição A5 da Fase 1: o HTML é preservado. |

---

## Suposições e perguntas abertas

| # | Ponto | Padrão escolhido | Motivo | Confirmado? |
| --- | --- | --- | --- | --- |
| A1 | Entrada da transformação | O bloco ` ```json bloco ` de cada MD da Fase 1 e os dados do SQLite. O JSON bruto não é relido | O MD foi verificado contra o bruto (VER-01 a VER-04) e é o formato combinado para recriar as páginas (ADR-010) | sim (decisão da Fase 1) |
| A2 | Páginas no escopo | `arquivada = 0`, `ausente_na_listagem = 0` e `depende_de_legado = 1`: são 1.381 hoje | Resposta do usuário | sim |
| A3 | Módulos nativos | Blocos de `temasNativos` (`@hubspot` e `@marketplace`), e os referenciados só por `module_id` sem caminho resolvido, vão para o layout com a mesma referência e os mesmos campos, sem validar os campos | Resposta do usuário. Funcionam em qualquer tema, e o `fields.json` deles não está acessível | sim |
| A4 | O que é "conteúdo" na VER de cobertura | Toda string não vazia nos campos dos blocos, menos as chaves técnicas da MD-03 (Fase 1) e as chaves de configuração dentro de imagens e links (`loading`, `size_type`, `width`, `height`, `max_width`, `max_height`, `open_in_new_tab`, `no_follow`, `rel`, `target`). O `src` e o `alt` das imagens e a URL dos links são conteúdo | O usuário escolheu a regra estrita ("todo texto, imagem com URL e alt, e link"). A lista separa a configuração do que a pessoa lê. Ela é a definição de conteúdo, não uma lista de descarte editável | sim (2026-11-29) |
| A5 | Mapa de campos | Um segundo CSV, com uma linha por campo de cada módulo legado, no mesmo fluxo de aprovação do mapa de módulos | Trocar o módulo sem dizer para qual campo vai cada valor não basta para gerar o layout sem IA | sim (2026-11-29) |
| A6 | Onde ficam os blocos no template novo | Os blocos de `layoutSections` mantêm a grade original (linhas, colunas, `w` e `x`), com os módulos trocados. Cada bloco de `widgets` e `widgetContainers` vira uma linha de coluna única na área drag and drop principal do template, na ordem do MD | Preserva o layout que já existe, sem decisão de design. O Design confirma o nome da área drag and drop dos templates `cortex` | sim (2026-11-29) |
| A7 | Quando o agente roda | Só com `--agente`, e no máximo `--limite <n>` páginas por execução. Sem a flag, as páginas que precisariam dele ficam pendentes com o motivo `requer agente` | É uma API paga. Nenhuma execução gasta sem pedir | sim (2026-11-29) |
| A8 | Tentativas do agente | Até 2 por página. Na segunda, o agente recebe os erros do validador da primeira | Corrige erros simples sem gastar indefinidamente | sim (2026-11-29) |
| A9 | Conteúdo enviado à Anthropic | O MD inteiro das páginas que vão para o agente, inclusive os rascunhos não publicados | Consequência da escolha da Claude API. Fica explícito para a Cortex | sim (2026-11-29) |
| A10 | Imagens e arquivos | As URLs do File Manager (`hubfs`, `hubspotusercontent`) entram no layout como estão | Copiar arquivos entre contas é trabalho da carga, se for preciso | sim (2026-11-29) |
| A11 | Texto inventado pelo agente | O validador barra URL e HTML ativo (`<script`, `<iframe`, `<style`, atributos `on…=`, `javascript:`) que não estavam na página. Um texto novo não é barrado, e a revisão humana na carga pega esse caso | Comparar texto reescrito com o original não tem regra exata sem falsos positivos | sim (2026-11-29) |
| A12 | Como a proposta é feita | Por script e sem IA, pelo nome do módulo e pela semelhança dos campos. A pontuação fica no Design | Resposta do usuário ("script propõe, você revisa") | sim |
| A13 | Rodar `mapear` de novo com o CSV já editado | As colunas que a pessoa edita (`destino` e `aprovado`) ficam como estão em toda linha que já existia. As informativas (usos, páginas, motivo e pontuação) são atualizadas, e as linhas novas vão para o fim | A revisão não pode ser perdida por uma nova execução | sim (2026-11-29) |

**Perguntas abertas:** nenhuma. As que surgiram estão resolvidas ou registradas acima. Todas foram confirmadas na aprovação de 2026-11-29.

---

## Histórias

### P1: Proposta e aprovação dos mapas ⭐ MVP

**História:** como responsável pela migração, quero receber uma proposta de mapa (módulo, campo e template) já ordenada pelo uso, para aprovar linha a linha numa planilha, sem montar o mapa do zero.

**Por que P1:** sem mapa aprovado, nenhuma página é transformada sem IA, e os 50 módulos mais usados cobrem 95% dos usos.

**Critérios de aceite:**

1. **MAP-01:** WHEN `mapear` roda THEN o sistema SHALL montar o catálogo do tema novo, só com GET na HubSpot:
   - para cada módulo de `temaNovo` com `existe = sim`, os campos do `fields.json` (nome, tipo, se é obrigatório, as opções de um `choice` e os filhos de grupos e repetidores);
   - para cada template de `temaNovo` com `existe = sim`, o tipo de página a que serve e as áreas drag and drop.

   O catálogo SHALL ser salvo em `data/catalogo/` e no SQLite. Um módulo cujo `fields.json` não existe ou não é um JSON válido SHALL ficar fora do catálogo, com aviso no resumo, e não pode ser destino.
2. **MAP-02:** WHEN `mapear` roda THEN o sistema SHALL levantar, a partir dos MDs das páginas no escopo, os campos observados de cada módulo legado: o caminho do campo (com `[]` para os itens de lista), o tipo inferido (texto, HTML, imagem, link, número, booleano, grupo ou lista) e em quantos blocos ele aparece. Os módulos legados excluídos (`existe = nao`) entram da mesma forma, porque os campos deles estão nas páginas.
3. **MAP-03:** WHEN `mapear` roda THEN o sistema SHALL escrever `data/mapas/mapa-modulos.csv`, com uma linha por módulo legado usado no escopo (pelo caminho, ou pelo `module_id` quando não há caminho e o módulo não é nativo). As colunas são: módulo legado, tema, usos, páginas, `destino` (o módulo `cortex` proposto, ou vazio), pontuação, motivo e `aprovado` (vazio). A ordem é por usos, do maior para o menor, e depois pelo módulo legado. Sem candidato, `destino` fica vazio e o motivo é `sem candidato`.
4. **MAP-04:** WHEN `mapear` roda THEN o sistema SHALL escrever `data/mapas/mapa-campos.csv`, com uma linha por campo observado (MAP-02) de cada módulo do MAP-03. As colunas são: módulo legado, campo legado, tipo legado, blocos, `destino` (o campo proposto no módulo de destino), tipo no destino, motivo e `aprovado`. Um campo sem correspondente compatível fica com `destino` vazio e o motivo `sem campo compatível`.
5. **MAP-05:** WHEN `mapear` roda THEN o sistema SHALL escrever `data/mapas/mapa-templates.csv`, com uma linha por `templatePath` usado no escopo, inclusive os que não existem mais. As colunas são: template legado, tema, existe, páginas, tipo de página, `destino`, motivo e `aprovado`. Um template de `temaNovo` com `existe = sim` SHALL vir com ele mesmo como `destino` e o motivo `já no tema novo`.
6. **MAP-06:** WHEN `mapear` roda e um CSV de mapa já existe THEN o sistema SHALL manter `destino` e `aprovado` como estão em toda linha cuja chave já existia (suposição A13), atualizar as colunas informativas, pôr as linhas novas no fim e manter as que saíram do escopo com `usos = 0`.
7. **MAP-07:** WHEN `aprovar-mapas` roda THEN o sistema SHALL ler os três CSVs e escrever `config/module-map.json` e `config/template-map.json` só com as linhas de `aprovado = sim` (sem diferenciar maiúsculas e ignorando espaços nas pontas). Um campo aprovado só entra se a linha do módulo dele estiver aprovada; caso contrário, ele é ignorado e listado como aviso.
8. **MAP-08:** WHEN alguma linha aprovada aponta para um destino fora do catálogo (módulo, campo ou template inexistente), tem um `aprovado` diferente de `sim`, `nao` ou vazio, ou traz um campo de destino de tipo incompatível THEN `aprovar-mapas` SHALL listar cada linha com erro (arquivo, linha e motivo), sair com 1 e não escrever nenhum dos dois JSONs.
9. **MAP-09:** WHEN um CSV é lido THEN o sistema SHALL aceitar UTF-8 com ou sem BOM, fim de linha CRLF ou LF, e `,` ou `;` como separador, detectado pela primeira linha (o Excel em pt-BR salva com `;`). Na escrita, SHALL usar o mesmo formato e a mesma proteção contra fórmula do CSV da Fase 1.

**Teste independente:** com um inventário de fixture, `mapear` gera os três CSVs na ordem esperada. Ao marcar `sim` em duas linhas, `aprovar-mapas` gera os JSONs só com elas. Uma linha com destino inventado faz o comando sair com 1, sem nenhum JSON escrito.

---

### P1: Layout pelo mapa aprovado ⭐ MVP

**História:** como responsável pela migração, quero que as páginas cobertas pelo mapa tenham o layout `cortex` gerado sem IA, para que a maior parte da migração seja repetível e não custe nada.

**Por que P1:** é o caminho principal. O agente é a exceção.

**Critérios de aceite:**

1. **LAY-01:** WHEN `layout` roda THEN o sistema SHALL processar as páginas do escopo (suposição A2) em `md_gerado`, e as em `layout_validado` cujas entradas mudaram (EST-02), em ordem de tipo e de `id`.
2. **LAY-02:** WHEN a página é processada THEN o template do layout SHALL ser o `destino` do `template-map.json` para o `templatePath` dela. WHEN o template não está no mapa THEN a página SHALL ficar pendente com o erro `template sem mapa: <templatePath>`, e o agente não é chamado para ela.
3. **LAY-03:** WHEN um bloco é de `temasNativos`, é referenciado só por `module_id` sem caminho, ou é de `temaNovo` com `existe = sim` THEN ele SHALL ir para o layout com a mesma referência e os mesmos campos (suposição A3).
4. **LAY-04:** WHEN um bloco é de módulo legado com linha aprovada no `module-map.json` THEN ele SHALL virar o módulo de destino, com cada valor levado para o campo de destino aprovado. WHEN o bloco tem algum campo com conteúdo (suposição A4) sem campo de destino aprovado, ou o módulo dele não está no mapa THEN a página SHALL ir para o agente (com `--agente`) ou ficar pendente com o erro `requer agente: <módulo> <campo>` do primeiro caso, na ordem do MD.
5. **LAY-05:** WHEN o layout é montado THEN a posição dos blocos SHALL seguir a suposição A6, e a ordem dos blocos SHALL ser a do MD.
6. **LAY-06:** WHEN o layout passa na validação (VAL) THEN o sistema SHALL gravar `data/layouts/<idioma>/<tipo>-<id>.json` (idioma como na MD-01 da Fase 1) de forma atômica, com o template, as estruturas de conteúdo no formato da API de páginas, a origem (`mapa` ou `agente`) e os hashes das entradas. A mesma entrada SHALL gerar os mesmos bytes. WHEN não passa THEN nada é gravado nessa pasta.

**Teste independente:** com fixtures de MD e mapas aprovados, uma página com só módulos mapeados vira `layout_validado` com o arquivo esperado byte a byte. Uma página com um campo sem mapa fica pendente com `requer agente`.

---

### P1: Validação do layout ⭐ MVP

**História:** como responsável pela migração, quero que nenhum layout avance se faltar conteúdo ou se ele usar algo que não existe no tema novo, porque o layout vai recriar a página.

**Por que P1:** é a garantia do princípio "nunca perder conteúdo", tanto para o mapa quanto para o agente.

**Critérios de aceite:**

1. **VAL-01:** WHEN um layout é validado THEN o template dele SHALL ser de `temaNovo` e estar no catálogo. Caso contrário, o motivo é `template fora do catálogo: <caminho>`.
2. **VAL-02:** WHEN um layout é validado THEN cada módulo SHALL estar no catálogo de `temaNovo` ou ser um bloco nativo copiado sem mudança (LAY-03). Caso contrário, o motivo é `módulo fora do catálogo: <referência>`.
3. **VAL-03:** WHEN um módulo do catálogo está no layout THEN:
   - cada chave dos campos SHALL existir no `fields.json` dele, com valor de tipo compatível (a tabela de tipos fica no Design);
   - todo campo obrigatório SHALL estar presente e não vazio;
   - um `choice` SHALL ter um dos valores permitidos.

   O motivo de falha traz o módulo e o caminho do campo.
4. **VAL-04:** WHEN um layout é validado THEN toda string de conteúdo (suposição A4) dos blocos do MD SHALL aparecer, sem mudança, como trecho de alguma string do layout. WHEN alguma não aparece THEN o layout SHALL ser reprovado com o motivo `conteúdo perdido: <caminho_no_json do bloco>.<campo>`, da primeira string não encontrada na ordem do MD.
5. **VAL-05:** WHEN um layout é validado THEN as estruturas dele SHALL seguir o formato da API de páginas (o Design fixa a forma de `layoutSections`, linhas, células, `w` e `x`), e a área drag and drop usada SHALL existir no template de destino.
6. **VAL-06:** WHEN o layout passa em VAL-01 a VAL-05 (e na VAL-07, quando veio do agente) THEN a página SHALL ir para `layout_validado`, com a origem e `erro` vazio. WHEN não passa THEN a página SHALL continuar em `md_gerado`, com `erro` = `layout: <motivo>`.

**Teste independente:** um layout de fixture sem um `alt` de imagem é reprovado com o caminho do `alt`. Um layout com um campo que não existe no `fields.json` é reprovado com o módulo e o campo. O layout correto passa.

---

### P2: Agente de IA para as páginas que o mapa não resolve

**História:** como responsável pela migração, quero que as páginas com módulos sem equivalente direto tenham um layout proposto pelo agente e validado pelo mesmo validador, para não montar essas páginas à mão.

**Por que P2:** o mapa cobre a maior parte dos usos. O agente fecha o resto, mas custa por chamada e depende de serviço externo.

**Critérios de aceite:**

1. **AGT-01:** WHEN `layout --agente` roda THEN as páginas que o mapa não resolveu (LAY-04) SHALL ir para o agente, no máximo `--limite <n>` por execução (suposição A7). O agente recebe o MD da página, o catálogo do tema novo, o template já escolhido (LAY-02) e as linhas aprovadas dos mapas, como dica. Ele devolve só o layout em JSON.
2. **AGT-02:** WHEN o agente responde THEN a resposta SHALL ser lida só como JSON. Uma resposta que não é JSON ou não tem a forma esperada conta como tentativa reprovada. O layout passa pelo mesmo validador (VAL-01 a VAL-05) e pela VAL-07.
3. **VAL-07:** WHEN o layout veio do agente THEN ele SHALL não ter URL (`src`, `href`, `url`) nem HTML ativo (`<script`, `<iframe`, `<style`, atributo `on…=`, `javascript:`) que não estavam no MD da página (suposição A11). O motivo é `conteúdo novo do agente: <caminho>`.
4. **AGT-03:** WHEN a tentativa é reprovada THEN o sistema SHALL tentar mais uma vez, com os motivos da reprovação na entrada (suposição A8). WHEN a segunda também falha THEN a página SHALL ficar pendente com `erro` = `layout: agente: <motivo da última>`, e as respostas SHALL ser salvas em `data/layouts/_reprovados/<tipo>-<id>.json`, para diagnóstico.
5. **AGT-04:** WHEN a entrada do agente (modelo, instruções, MD, catálogo e mapas) é igual à de uma chamada anterior THEN o sistema SHALL usar a resposta guardada, sem chamar a API.
6. **AGT-05:** WHEN a Claude API responde com 429, 529 ou 5xx THEN o sistema SHALL tentar de novo com espera crescente, até 5 vezes, respeitando o `retry-after`. WHEN responde 401 ou 403 THEN a execução SHALL parar com uma mensagem clara e sair com 1, sem marcar as páginas restantes. Qualquer outro erro deixa só aquela página pendente.
7. **AGT-06:** WHEN `layout` roda sem `--agente` THEN o sistema SHALL não chamar a Claude API nem exigir a chave dela.

**Teste independente:** com um cliente falso da Claude API, uma página que precisa do agente recebe na primeira tentativa um layout sem um `alt`. Na segunda, recebe o layout certo e passa. Uma segunda execução usa a resposta guardada e não chama o cliente.

---

### P2: Estado, retomada e relatório

**História:** como responsável pela migração, quero ver no CSV e no painel em que pé está cada página e o que bloqueia as pendentes, e quero poder rodar de novo sem refazer o que já passou.

**Critérios de aceite:**

1. **EST-01:** O SQLite SHALL ganhar o estado `layout_validado`, com as transições `md_gerado → layout_validado`, `layout_validado → md_gerado` (entrada mudou, EST-02) e `layout_validado → extraida` (conteúdo mudou na extração, como na Fase 1). Qualquer outra transição SHALL dar erro, como na Fase 1.
2. **EST-02:** WHEN `layout` roda de novo THEN uma página em `layout_validado` SHALL ser refeita só se mudou o hash do MD, das linhas dos mapas que ela usa ou das entradas do catálogo que ela usa. Sem mudança, nada é chamado nem regravado.
3. **EST-03:** WHEN uma página falha THEN as outras SHALL seguir. Cada página é gravada na sua própria transação, e uma execução interrompida pode ser retomada só rodando de novo.
4. **REP-01:** WHEN `report` roda THEN o CSV de inventário SHALL ganhar as colunas "origem do layout" (`mapa`, `agente` ou vazio) e "caminho do layout", depois de "caminho do MD". O "estado da migração" passa a mostrar `layout_validado`.
5. **REP-02:** WHEN `report` roda THEN o painel SHALL mostrar:
   - quantas páginas do escopo estão em `layout_validado`, por origem;
   - quantas estão pendentes, por motivo (o texto do `erro` até o primeiro `:` depois de `layout: `);
   - os módulos legados sem mapa aprovado, ordenados pelas páginas que eles bloqueiam.
6. **OBS-01:** WHEN `layout` termina THEN o sistema SHALL imprimir:
   - as páginas no escopo, as validadas pelo mapa, as validadas pelo agente e as pendentes;
   - os 10 motivos de pendência mais frequentes, com a contagem;
   - com `--agente`, as chamadas feitas, as respostas reaproveitadas e os tokens de entrada e de saída.

   `mapear` e `aprovar-mapas` SHALL imprimir as contagens de linhas propostas e aprovadas por CSV.

---

### P1: Segurança e CLI ⭐ MVP

1. **SEG-01:** WHEN qualquer comando da Fase 2 acessa a HubSpot THEN SHALL usar só GET (ADR-002). `layout` e `aprovar-mapas` SHALL não acessar a HubSpot.
2. **SEG-02:** A chave `ANTHROPIC_API_KEY` SHALL ficar só no `.env`, ser exigida só com `--agente` e ser mascarada em log, erro e arquivo, como o token da HubSpot (ADR-004).
3. **SEG-03:** O agente SHALL não ter ferramentas nem acesso à rede ou à HubSpot. A resposta dele SHALL ser tratada como dado não confiável: só JSON lido e validado, nunca executado.
4. **CLI-01:** A CLI SHALL ter os comandos `mapear`, `aprovar-mapas` e `layout [--agente] [--limite <n>]` (`npm run …`), além dos da Fase 1. Um argumento desconhecido, ou um `--limite` que não é um inteiro positivo, SHALL mostrar o uso e sair com 1. `--limite` sem `--agente` também SHALL mostrar o uso e sair com 1.
5. **CLI-02:** WHEN `layout` roda e `config/module-map.json` ou `config/template-map.json` não existe THEN o sistema SHALL dizer para rodar `aprovar-mapas` e sair com 1, sem processar nenhuma página.

---

## Casos de borda

- WHEN a página não tem nenhum bloco (página em branco) THEN o layout SHALL ter só o template mapeado e passar na VAL-04, porque não há conteúdo a cobrir.
- WHEN o template legado da página não existe mais (52 páginas hoje) THEN ela segue o mesmo fluxo, porque o `mapa-templates.csv` inclui os templates inexistentes (MAP-05).
- WHEN o módulo legado não existe mais no Design Manager (`existe = nao`) THEN ele é mapeado igual aos outros, pelos campos observados nas páginas (MAP-02).
- WHEN a mesma string de conteúdo aparece em dois blocos THEN cada ocorrência SHALL ser coberta por si. A VAL-04 confere por bloco e campo, não pelo valor solto.
- WHEN o MD de uma página não existe ou não passa mais na verificação de leitura da Fase 1 THEN a página SHALL ficar pendente com `layout: MD inválido: <motivo>`, sem gerar layout.
- WHEN o CSV foi aberto e salvo no Excel (separador `;`, BOM e CRLF) THEN `aprovar-mapas` SHALL ler igual (MAP-09).
- WHEN uma tradução e a página original estão no escopo THEN cada uma tem o seu layout, na pasta do seu idioma. O vínculo (`id_original`) continua no SQLite.
- ~~WHEN o agente devolve um layout com template diferente do escolhido na LAY-02~~ *(Emenda E5, P7)* Obsoleto depois da E1: o plano por referência não tem campo de template, então o agente não consegue trocá-lo.

---

## Varredura de requisitos implícitos

| Dimensão | Requisito ou N/A |
| --- | --- |
| Validação de entrada e limites | MAP-08, MAP-09, CLI-01, CLI-02. A resposta do agente é validada pela AGT-02 e pela VAL-07 |
| Falha e falha parcial | EST-03, AGT-03, AGT-05. O `aprovar-mapas` é tudo ou nada (MAP-08) |
| Idempotência e repetição | LAY-06 (mesmos bytes), EST-02, AGT-04 (cache), MAP-06 (não perde a revisão) |
| Autenticação e limites de taxa | SEG-01, SEG-02, AGT-05. A HubSpot segue a pausa e o retry da Fase 0 |
| Concorrência e ordem | As páginas são processadas uma por vez, em ordem fixa (LAY-01). Não há execução em paralelo |
| Ciclo de vida dos dados | O cache do agente e os `_reprovados` ficam em `data/`, versionados como o resto (ADR-005). Nada expira |
| Observabilidade | OBS-01, REP-02 |
| Falha de dependência externa | AGT-05. Sem `--agente`, a Claude API não é chamada (AGT-06). Se o catálogo falhar no `mapear`, o comando sai com 1 sem escrever CSV (o Design detalha) |
| Integridade das transições de estado | EST-01 |

---

## Rastreabilidade

| ID | História | Fase | Status |
| --- | --- | --- | --- |
| MAP-01 a MAP-09 | P1: Mapas | Design | Pendente |
| LAY-01 a LAY-06 | P1: Layout pelo mapa | Design | Pendente |
| VAL-01 a VAL-06 | P1: Validação | Design | Pendente |
| VAL-07, AGT-01 a AGT-06 | P2: Agente | Design | Pendente |
| EST-01 a EST-03, REP-01, REP-02, OBS-01 | P2: Estado e relatório | Design | Pendente |
| SEG-01 a SEG-03, CLI-01, CLI-02 | P1: Segurança e CLI | Design | Pendente |

**Cobertura:** 39 critérios, nenhum ligado a tarefa ainda.

---

## Critérios de sucesso

- [ ] Toda página do escopo termina em `layout_validado` ou com um `erro` que diz o motivo. Nenhuma fica sem estado.
- [ ] Nenhum layout validado perde conteúdo: a VAL-04 passa em 100% deles.
- [ ] Uma segunda execução sem mudança não chama a HubSpot nem a Claude API e não muda nenhum byte em `data/layouts/`.
- [ ] O `mapa-modulos.csv` lista todos os módulos legados usados no escopo (sem os nativos da suposição A3), do mais usado para o menos usado.

---

## Emendas

- **E1 (design, 2026-11-29, escolha do usuário na arquitetura):** detalhada no [design.md](design.md#emenda-e1-à-spec-aprovada-pelo-usuário-em-2026-11-29-na-escolha-de-arquitetura).
  - **`descartar` aprovado por pessoa:** altera A4, MAP-03, MAP-04, MAP-08 e VAL-04. No CSV de módulos e no de campos, `destino` aceita `descartar`. Com `aprovado = sim`, as strings daquele campo ou módulo saem da VAL-04 e do layout. Nem o mapa automático nem o agente descartam nada, e o CSV de inventário ganha a coluna "strings descartadas".
  - **Plano por referência:** altera AGT-01 e AGT-02. O agente devolve, para cada bloco, os módulos do catálogo e, para cada campo de destino, o caminho do campo de origem. Um literal só é aceito em campos de configuração. O script monta o layout com o mesmo montador do mapa, e a VAL-07 continua como defesa.
- **E2 (Execute, Fase C, 2026-11-29, decidida pelo orquestrador pelo lado conservador):** um bloco sem caminho e sem `module_id` (classe `sem_modulo`), que nem é nativo pela A3 nem tem mapa, segue esta regra. Com alguma string de conteúdo (A4), a página vai para o agente, com o motivo `requer agente: bloco sem módulo <caminho_no_json>`. Sem conteúdo, ele fica fora do layout, sem contar como descarte. Nada se perde, porque a VAL-04 continua cobrando o conteúdo.
- **E3 (Execute, Fase C, 2026-11-29, decisão do usuário):** altera A1 e A6. O MD da Fase 1 não guarda a geometria (`w`, `x`, linhas e colunas), então o script do `layout` lê do JSON bruto da página **só essa geometria**. O conteúdo continua vindo exclusivamente do MD verificado, e o assistente continua sem ler o JSON bruto (ADR-006). O hash de entrada (EST-02) inclui o `hash_raw`. Um JSON bruto ausente ou ilegível deixa a página pendente com `layout: JSON bruto inválido: <motivo>`.
- **E4 (Execute, Fase D, 2026-11-29):** altera CLI-01 e SEG-02, alinhando-os com o design. Com `--agente`, o `--limite` é obrigatório, e `layout --agente` sem `--limite` mostra o uso e sai com 1. Com `--agente`, o bootstrap recebe a chave da Claude API para o logger mascará-la desde o início.
- **E5 (rodada 1 do Verifier, 2026-11-30, decidida pelo orquestrador pelo lado conservador, a partir das lacunas de precisão P1 a P7 do [validation.md](validation.md)):**
  - **P1, MAP-01:** o catálogo guarda só os templates de página (`templateType: page`) com área drag and drop. O "tipo de página" é esse. Ele não distingue site page de landing page, porque os templates do `cortex` servem aos dois.
  - **P2, LAY-04:** um módulo legado sem mapa e sem nenhum campo com conteúdo dá `requer agente: <módulo>`. Com um campo com conteúdo sem destino, dá `requer agente: <módulo> <campo>`.
  - **P3, LAY-06:** o arquivo de layout traz `pagina`, `templatePath`, `layoutSections`, `origens`, `origem` e `hashes`. A chave `origens` liga cada bloco do MD aos nós que vieram dele, e a VAL-02 e a VAL-04 dependem dela.
  - **P4, E4 e CLI-01:** os argumentos são validados antes da chave da Claude API. Com `--agente` sem `--limite`, ou com `--limite` inválido, o comando mostra o uso e sai com 1, mesmo sem `.env`. A chave só é cobrada quando os argumentos estão corretos.
  - **P5, MAP-06:** a linha que saiu do escopo fica com a coluna de uso zerada: `usos` no CSV de módulos, `blocos` no de campos e `paginas` no de templates.
  - **P6, MAP-05:** as linhas do `mapa-templates.csv` vêm em ordem decrescente de `paginas` e, em empate, pelo template legado.
  - **P7:** o caso de borda "template trocado pelo agente" é obsoleto (ver Casos de borda).
  - **EST-01, EST-02 e REP-01 (defeito achado pelo Verifier):** quando a extração registra `conteudo_alterado` e a página volta para `extraida`, qualquer que fosse o estado anterior, a origem, o arquivo, o hash de entrada e as strings descartadas do layout, e também o `erro`, SHALL ser limpos, para o CSV não mostrar um layout nem um erro que já não valem.
