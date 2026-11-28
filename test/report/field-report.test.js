import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { collectSources, buildFieldReport } from '../../src/report/field-report.js';

const RAW = fileURLToPath(new URL('../fixtures/raw/', import.meta.url));
const relatorio = () => buildFieldReport(collectSources(RAW));

// Texto de uma seção: do título até o próximo título de mesmo nível ou superior.
function secao(md, titulo) {
  const inicio = md.indexOf(`\n${titulo}\n`);
  assert.notEqual(inicio, -1, `seção ausente: ${titulo}`);
  const resto = md.slice(inicio + titulo.length + 2);
  const fim = resto.search(titulo.startsWith('### ') ? /\n##+ / : /\n## /);
  return fim === -1 ? resto : resto.slice(0, fim);
}
// Linhas do corpo das tabelas (sem cabeçalho e sem separador).
function linhasTabela(texto) {
  const linhas = texto.split('\n');
  return linhas.filter((l, i) => l.startsWith('| ') && !l.startsWith('| ---') && !linhas[i + 1]?.startsWith('| ---'));
}

const fonteMemoria = (page, extra = {}) => ({ file: 'mem/t-1.json', type: 't', id: '1', name: 'x', page, ...extra });
const soPaginas = (pages) => ({ pages, checks: [], ignored: [] });

test('REL-01: lê amostras e paginas, conta cada item das listagens e deduplica por tipo e ID (o arquivo por ID prevalece)', () => {
  const { pages } = collectSources(RAW);
  assert.deepEqual(pages.map((p) => [p.file, p.type, p.id, p.name]), [
    ['amostras/landing-page-201.json', 'landing-page', '201', 'Oferta Estática'],
    ['amostras/site-page-101.json', 'site-page', '101', 'Home DnD'],
    ['paginas/site-page-102.json', 'site-page', '102', 'Home EN'],
    ['paginas/site-page-103.json', 'site-page', '103', 'Página com flex column'],
    ['amostras/site-page-lista.json', 'site-page', '104', 'Só na lista'],
  ]);
  assert.equal(pages[1].page.state, 'PUBLISHED');
});

test('REL-01: lê as checagens de source-code', () => {
  assert.deepEqual(collectSources(RAW).checks, [
    { file: 'source-code/published--Cortex__modules__velho.module.json', caminho: 'Cortex/modules/velho.module', environment: 'published', status: 404, existe: false },
    { file: 'source-code/published--Cortex__templates__home.html.json', caminho: 'Cortex/templates/home.html', environment: 'published', status: 200, existe: true },
  ]);
});

test('REL-09: JSON inválido entra em Arquivos ignorados com o motivo, e o relatório sai com os demais', () => {
  assert.deepEqual(collectSources(RAW).ignored, [
    { file: 'paginas/landing-page-999.json', motivo: 'JSON inválido' },
    { file: 'paginas/leia-me.json', motivo: 'nome fora do padrão tipo-id.json ou tipo-lista.json' },
  ]);
  const md = relatorio();
  assert.deepEqual(linhasTabela(secao(md, '## Arquivos ignorados')), [
    '| paginas/landing-page-999.json | JSON inválido |',
    '| paginas/leia-me.json | nome fora do padrão tipo-id.json ou tipo-lista.json |',
  ]);
  assert.ok(md.includes('Páginas: 5 · Checagens de Source Code: 2 · Arquivos ignorados: 2'));
});

test('REL-02: as sete seções aparecem na ordem definida', () => {
  const md = relatorio();
  const titulos = ['Fontes', 'Campos por tipo de página', 'Onde está o conteúdo', 'Idioma e tradução',
    'Tema e template', 'Checagens de Source Code', 'Arquivos ignorados'];
  const posicoes = titulos.map((t) => md.indexOf(`\n## ${t}\n`));
  assert.ok(posicoes.every((p) => p !== -1), `seções: ${posicoes}`);
  assert.deepEqual([...posicoes].sort((a, b) => a - b), posicoes);
});

test('REL-03: Fontes lista arquivo, tipo, ID e nome de cada página', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '## Fontes')), [
    '| amostras/landing-page-201.json | landing-page | 201 | Oferta Estática |',
    '| amostras/site-page-101.json | site-page | 101 | Home DnD |',
    '| paginas/site-page-102.json | site-page | 102 | Home EN |',
    '| paginas/site-page-103.json | site-page | 103 | Página com flex column |',
    '| amostras/site-page-lista.json | site-page | 104 | Só na lista |',
  ]);
});

test('REL-04: campos de 1º e 2º nível por tipo, com tipos JS, presença X/Y e exemplo, sem descer nas estruturas', () => {
  const md = relatorio();
  const site = linhasTabela(secao(md, '### site-page (4 páginas)'));
  for (const linha of [
    '| `language` | string | 4/4 | pt-br |',
    '| `translatedFromId` | null, string | 2/4 | 101 |',
    '| `translations` | object | 2/4 | {1 chave} |',
    '| `translations.en` | object | 1/4 | {2 chaves} |',
    '| `themeSettingsValues.cor_primaria` | string | 1/4 | #0055ff |',
    '| `layoutSections` | object | 4/4 | {1 chave} |',
    '| `widgets` | object | 3/4 | {0 chaves} |',
  ]) assert.ok(site.includes(linha), `faltou: ${linha}`);
  assert.ok(!site.some((l) => /`(layoutSections|widgets|widgetContainers)[.[]/.test(l)));
  assert.ok(linhasTabela(secao(md, '### landing-page (1 página)')).includes('| `widgets` | object | 1/1 | {1 chave} |'));
});

test('REL-04: o exemplo é truncado em 60 caracteres', () => {
  const site = linhasTabela(secao(relatorio(), '### site-page (4 páginas)'));
  assert.ok(site.includes('| `htmlTitle` | string | 1/4 | Título muito longo da página inicial da Cortex para testar o… |'));
});

test('REL-03/REL-04: | e quebras de linha nos valores não quebram as tabelas', () => {
  const md = buildFieldReport(soPaginas([fonteMemoria({ titulo: 'A | B\nC' }, { name: 'X | Y\nZ' })]));
  assert.deepEqual(linhasTabela(secao(md, '## Fontes')), ['| mem/t-1.json | t | 1 | X \\| Y Z |']);
  assert.ok(linhasTabela(secao(md, '### t (1 página)')).includes('| `titulo` | string | 1/1 | A \\| B C |'));
});

test('REL-05: por página, mostra se cada estrutura existe, está vazia ou quantos itens tem no 1º nível', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '### Por página')), [
    '| landing-page | 201 | vazio | sim (1) | ausente |',
    '| site-page | 101 | sim (1) | vazio | vazio |',
    '| site-page | 102 | sim (1) | vazio | vazio |',
    '| site-page | 103 | vazio | vazio | sim (1) |',
    '| site-page | 104 | vazio | ausente | ausente |',
  ]);
});

test('REL-05: caminhos por estrutura com [] para índices, {nome} no 1º nível, {n} para chaves numéricas e contagem', () => {
  const md = relatorio();
  assert.deepEqual(linhasTabela(secao(md, '### layoutSections')), [
    '| `layoutSections.{nome}.name` | 2 |',
    '| `layoutSections.{nome}.rows[].{n}.params.html` | 1 |',
    '| `layoutSections.{nome}.rows[].{n}.params.module_id` | 3 |',
    '| `layoutSections.{nome}.rows[].{n}.params.path` | 3 |',
    '| `layoutSections.{nome}.rows[].{n}.params.titulo` | 1 |',
    '| `layoutSections.{nome}.rows[].{n}.type` | 3 |',
    '| `layoutSections.{nome}.type` | 2 |',
  ]);
  assert.deepEqual(linhasTabela(secao(md, '### widgets')), [
    '| `widgets.{nome}.body.titulo` | 1 |',
    '| `widgets.{nome}.module_id` | 1 |',
    '| `widgets.{nome}.path` | 1 |',
    '| `widgets.{nome}.type` | 1 |',
  ]);
  assert.deepEqual(linhasTabela(secao(md, '### widgetContainers')), [
    '| `widgetContainers.{nome}.widgets[].body.html` | 1 |',
    '| `widgetContainers.{nome}.widgets[].path` | 1 |',
    '| `widgetContainers.{nome}.widgets[].type` | 1 |',
  ]);
});

test('REL-05: no máximo 200 caminhos por estrutura, com aviso de corte', () => {
  const itens = Array.from({ length: 250 }, (_, i) => ({ [`campo_${String(i).padStart(3, '0')}`]: i }));
  const md = buildFieldReport(soPaginas([fonteMemoria({ layoutSections: { area: { itens } } })]));
  const texto = secao(md, '### layoutSections');
  assert.ok(texto.includes('> Aviso: 250 caminhos distintos; mostrando os primeiros 200 em ordem alfabética.'));
  const linhas = linhasTabela(texto);
  assert.equal(linhas.length, 200);
  assert.equal(linhas[0], '| `layoutSections.{nome}.itens[].campo_000` | 1 |');
  assert.equal(linhas[199], '| `layoutSections.{nome}.itens[].campo_199` | 1 |');
});

test('REL-05: profundidade máxima 8, com aviso só quando há corte', () => {
  const md = buildFieldReport(soPaginas([fonteMemoria({
    widgets: { w: { a: { b: { c: { d: { e: { f: { g: { h: { i: 'fundo' } } } } } } } } } },
    layoutSections: { s: { a: { b: { c: { d: { e: { f: { g: 'folha no nível 8' } } } } } } } },
  })]));
  const widgets = secao(md, '### widgets');
  assert.ok(widgets.includes('> Aviso: corte na profundidade 8 em 1 trecho.'));
  assert.deepEqual(linhasTabela(widgets), ['| `widgets.{nome}.a.b.c.d.e.f.g` | 1 |']);
  const layout = secao(md, '### layoutSections');
  assert.ok(!layout.includes('> Aviso'));
  assert.deepEqual(linhasTabela(layout), ['| `layoutSections.{nome}.a.b.c.d.e.f.g` | 1 |']);
});

test('REL-14: Módulos referenciados conta path, module_id e type, por ocorrências decrescentes e, no empate, alfabética', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '### Módulos referenciados')), [
    '| path | `@hubspot/rich_text` | 3 |',
    '| path | `/Cortex/modules/hero.module` | 2 |',
    '| module_id | `1155639` | 2 |',
    '| module_id | `900001` | 2 |',
    '| type | `custom_widget` | 3 |',
    '| type | `cell` | 2 |',
    '| type | `module` | 2 |',
  ]);
});

test('REL-06: idioma e tradução por página, com outros campos lang/locale/transl', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '## Idioma e tradução')), [
    '| landing-page | 201 | pt-br | ausente | ausente | — |',
    '| site-page | 101 | pt-br | null | en | — |',
    '| site-page | 102 | en | 101 | (nenhuma) | `localeFallback`: pt-br |',
    '| site-page | 103 | pt-br | ausente | ausente | — |',
    '| site-page | 104 | pt-br | ausente | ausente | — |',
  ]);
});

test('REL-07: tema e template por página, com o tema inferido e outros campos theme/template/layout fora das estruturas', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '## Tema e template')), [
    '| landing-page | 201 | Cortex/templates/landing.html | Cortex (inferido) | — |',
    '| site-page | 101 | Cortex/templates/home.html | Cortex (inferido) | `themeSettingsValues`: {1 chave} |',
    '| site-page | 102 | /Cortex/templates/home.html | Cortex (inferido) | — |',
    '| site-page | 103 | Cortex/templates/legado.html | Cortex (inferido) | `pageTemplateLayout`: duas-colunas |',
    '| site-page | 104 | Cortex/templates/blank.html | Cortex (inferido) | — |',
  ]);
});

test('REL-08: checagens de Source Code com caminho, ambiente, status e existe', () => {
  assert.deepEqual(linhasTabela(secao(relatorio(), '## Checagens de Source Code')), [
    '| `Cortex/modules/velho.module` | published | 404 | não |',
    '| `Cortex/templates/home.html` | published | 200 | sim |',
  ]);
});

test('REL-13: password aparece só como *** (preenchido) ou (vazio), e o valor nunca entra no relatório', () => {
  const md = relatorio();
  assert.ok(linhasTabela(secao(md, '### landing-page (1 página)')).includes('| `password` | string | 1/1 | *** (preenchido) |'));
  assert.ok(linhasTabela(secao(md, '### site-page (4 páginas)')).includes('| `password` | null, string | 2/4 | (vazio) |'));
  assert.ok(!md.includes('senha-sintetica-de-teste'));
});

test('REL-13: campos sensíveis também são mascarados em Idioma e Tema', () => {
  const md = buildFieldReport(soPaginas([fonteMemoria({
    language: 'pt', langToken: 'valor-idioma-sigiloso', templatePath: 'T/x.html', templateSecretKey: 'valor-tema-sigiloso',
  })]));
  assert.ok(secao(md, '## Idioma e tradução').includes('`langToken`: *** (preenchido)'));
  assert.ok(secao(md, '## Tema e template').includes('`templateSecretKey`: *** (preenchido)'));
  assert.ok(!md.includes('sigiloso'));
});

test('REL-11: duas execuções sobre os mesmos arquivos geram saída idêntica, independente da ordem de entrada', () => {
  const primeira = relatorio();
  assert.equal(relatorio(), primeira);
  const fontes = collectSources(RAW);
  const invertido = buildFieldReport({
    pages: [...fontes.pages].reverse(), checks: [...fontes.checks].reverse(), ignored: [...fontes.ignored].reverse(),
  });
  assert.equal(invertido, primeira);
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(primeira));
});

test('borda: página sem as três estruturas aparece como "nenhuma estrutura de conteúdo"', () => {
  const nulas = { layoutSections: null, widgets: null, widgetContainers: null };
  const md = buildFieldReport(soPaginas([
    fonteMemoria({ id: '1', name: 'x' }),
    fonteMemoria({ widgets: {} }, { id: '2' }),
    fonteMemoria(nulas, { id: '3' }),
  ]));
  const porPagina = secao(md, '### Por página');
  assert.match(porPagina, /Nenhuma estrutura de conteúdo em: `t 1`\.\n/);
  // REL-05: null é "vazio", não ausente, então a página 3 fica fora da nota.
  assert.ok(linhasTabela(porPagina).includes('| t | 3 | vazio | vazio | vazio |'));
});

test('borda: arquivo de página cujo JSON não é um objeto vai para Arquivos ignorados, sem derrubar o relatório', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const raw = mkdtempSync(join(tmpdir(), 'rel-null-'));
  try {
    mkdirSync(join(raw, 'paginas'));
    writeFileSync(join(raw, 'paginas', 'site-page-1.json'), 'null\n');
    writeFileSync(join(raw, 'paginas', 'site-page-2.json'), '{"id":"2","name":"ok"}\n');
    writeFileSync(join(raw, 'paginas', 'site-page-4.json'), '[{"id":"4"}]\n');
    writeFileSync(join(raw, 'paginas', 'site-page-lista.json'), '{"results":[null,{"id":"3"}]}\n');
    const fontes = collectSources(raw);
    assert.deepEqual(fontes.pages.map((p) => p.id), ['2', '3']);
    assert.deepEqual(fontes.ignored, [
      { file: 'paginas/site-page-1.json', motivo: 'conteúdo não é um objeto JSON' },
      { file: 'paginas/site-page-4.json', motivo: 'conteúdo não é um objeto JSON' },
    ]);
    assert.doesNotThrow(() => buildFieldReport(fontes));
  } finally {
    rmSync(raw, { recursive: true, force: true });
  }
});
