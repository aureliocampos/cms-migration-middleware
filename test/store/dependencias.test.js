import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../../src/store/inventory-store.js';

const AGORA = '2026-11-28T12:00:00.000Z';
const TEMA_NOVO = 'cortex';
const NATIVOS = ['@hubspot'];
const TEMPLATE = 'cortex/templates/home.html';

function abrirComPagina({ tema = 'cortex', templatePath = TEMPLATE, id = '1' } = {}, store = openStore(':memory:', { agora: () => AGORA })) {
  const exec = store.iniciarExecucao('extract');
  store.registrarPagina({
    tipo: 'site-page', id, hash: 'h', arquivoRaw: `data/raw/paginas/site-page-${id}.json`, execucaoId: exec,
    meta: { name: 'P', templatePath, tema, temaLegado: tema !== TEMA_NOVO },
  });
  return store;
}

const checagem = (existe) => ({ existe, status: { sim: 200, nao: 404 }[existe] ?? null, mensagem: null });
const ref = (ordem, { caminho, existe = 'sim', tipoReferencia = 'absoluto', moduleId = null, motivo = null } = {}) => ({
  ordem, estrutura: 'widgets', caminhoNoJson: `widgets.m${ordem}`, tipoReferencia,
  referencia: caminho ?? String(moduleId), moduleId, caminhoResolvido: caminho ?? null, existe, motivo,
});
const legado = (store, id = '1') => store.db.prepare("SELECT depende_de_legado AS d FROM paginas WHERE tipo = 'site-page' AND id = ?").get(id).d;

// Cenário-base: template em cortex que existe e dois módulos em cortex que existem → 0.
function cenarioOk({ template = { tema: 'cortex', existe: 'sim' }, modulos = [] } = {}) {
  const caminhoTemplate = 'caminho' in template ? template.caminho : TEMPLATE;
  const store = abrirComPagina({ tema: template.tema, templatePath: caminhoTemplate });
  if (template.existe) store.gravarChecagem('template', caminhoTemplate, { ...checagem(template.existe), tema: template.tema });
  const todos = [
    { caminho: 'cortex/modules/a', tema: 'cortex', existe: 'sim' },
    { caminho: 'cortex/modules/b', tema: 'cortex', existe: 'sim' },
    ...modulos,
  ];
  for (const m of todos.filter((item) => item.caminho)) {
    store.gravarChecagem('modulo', m.caminho, { ...checagem(m.existe), tema: m.tema });
  }
  store.substituirDependencias('site-page', '1', todos.map((m, i) => ref(i + 1, m)));
  store.recalcularLegado(TEMA_NOVO, NATIVOS);
  return store;
}

test('DEP-04: upsertModulo grava module_id, id_sandbox, caminho e tema, e atualiza sem perder a checagem', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  store.upsertModulo({ moduleId: '555', idSandbox: '9001', caminho: 'cortex/modules/a', tema: 'cortex' });
  store.gravarChecagem('modulo', 'cortex/modules/a', { existe: 'sim', status: 200, mensagem: null, tema: 'cortex' });
  store.upsertModulo({ moduleId: '555', idSandbox: '9002', caminho: 'cortex/modules/a', tema: 'cortex' });
  assert.deepEqual({ ...store.db.prepare('SELECT * FROM modulos').get() }, {
    caminho: 'cortex/modules/a', tema: 'cortex', module_id: '555', id_sandbox: '9002', na_listagem: 1,
    existe: 'sim', status: 200, mensagem: null, checado_em: AGORA,
  });
});

test('E3: upsertTemplateListado grava o template como listado, com o deleted', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  store.upsertTemplateListado({ caminho: 'antigo/templates/x.html', tema: 'antigo', deleted: false });
  store.upsertTemplateListado({ caminho: 'antigo/templates/y.html', tema: 'antigo', deleted: true });
  assert.deepEqual(store.db.prepare('SELECT caminho, tema, na_listagem, deleted_na_listagem, existe FROM templates ORDER BY caminho').all().map((r) => ({ ...r })), [
    { caminho: 'antigo/templates/x.html', tema: 'antigo', na_listagem: 1, deleted_na_listagem: 0, existe: null },
    { caminho: 'antigo/templates/y.html', tema: 'antigo', na_listagem: 1, deleted_na_listagem: 1, existe: null },
  ]);
});

test('DEP-02 e DEP-07: gravarChecagem grava existe, status, mensagem e a data, criando ou atualizando a linha', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  store.upsertTemplateListado({ caminho: 'cortex/templates/a.html', tema: 'cortex', deleted: false });
  store.gravarChecagem('template', 'cortex/templates/a.html', { existe: 'sim', status: 200, mensagem: null, tema: 'cortex' });
  store.gravarChecagem('template', 'velho/templates/b.html', { existe: 'nao', status: 404, mensagem: 'Not found', tema: 'velho' });
  store.gravarChecagem('modulo', 'velho/modules/m', { existe: 'indeterminado', status: 503, mensagem: 'HTTP 503', tema: 'velho' });

  assert.deepEqual(store.db.prepare('SELECT caminho, tema, na_listagem, existe, status, mensagem, checado_em FROM templates ORDER BY caminho').all().map((r) => ({ ...r })), [
    { caminho: 'cortex/templates/a.html', tema: 'cortex', na_listagem: 1, existe: 'sim', status: 200, mensagem: null, checado_em: AGORA },
    { caminho: 'velho/templates/b.html', tema: 'velho', na_listagem: 0, existe: 'nao', status: 404, mensagem: 'Not found', checado_em: AGORA },
  ]);
  assert.deepEqual({ ...store.db.prepare('SELECT caminho, tema, na_listagem, existe, status, mensagem FROM modulos').get() },
    { caminho: 'velho/modules/m', tema: 'velho', na_listagem: 0, existe: 'indeterminado', status: 503, mensagem: 'HTTP 503' });
  assert.throws(() => store.gravarChecagem('tema', 'x', { existe: 'sim', tema: 'x' }), /Tipo de checagem desconhecido: tema/);
});

test('DEP-05: substituirDependencias troca todas as linhas da página de uma vez, sem sobras e sem tocar outra página', () => {
  const store = abrirComPagina();
  abrirComPagina({ id: '2' }, store);
  store.substituirDependencias('site-page', '1', [ref(1, { caminho: 'cortex/modules/a' }), ref(2, { caminho: 'cortex/modules/b' }), ref(3, { caminho: 'cortex/modules/c' })]);
  store.substituirDependencias('site-page', '2', [ref(1, { caminho: 'cortex/modules/z' })]);

  store.substituirDependencias('site-page', '1', [ref(1, { tipoReferencia: 'module_id', moduleId: '77', existe: 'nao_encontrado', motivo: 'module_id fora da listagem' })]);

  const linhas = store.db.prepare('SELECT * FROM pagina_modulos ORDER BY pagina_id, ordem').all().map((r) => ({ ...r }));
  assert.deepEqual(linhas, [
    { tipo: 'site-page', pagina_id: '1', ordem: 1, estrutura: 'widgets', caminho_no_json: 'widgets.m1', tipo_referencia: 'module_id',
      referencia: '77', module_id: '77', modulo_caminho: null, existe: 'nao_encontrado', motivo: 'module_id fora da listagem' },
    { tipo: 'site-page', pagina_id: '2', ordem: 1, estrutura: 'widgets', caminho_no_json: 'widgets.m1', tipo_referencia: 'absoluto',
      referencia: 'cortex/modules/z', module_id: null, modulo_caminho: 'cortex/modules/z', existe: 'sim', motivo: null },
  ]);
});

test('DEP-05 e EST-03: uma referência inválida no meio desfaz a troca inteira', () => {
  const store = abrirComPagina();
  store.substituirDependencias('site-page', '1', [ref(1, { caminho: 'cortex/modules/a' })]);
  assert.throws(() => store.substituirDependencias('site-page', '1', [ref(1, { caminho: 'cortex/modules/b' }), ref(2, { caminho: 'x', existe: 'talvez' })]), /CHECK constraint failed/);
  assert.deepEqual(store.db.prepare('SELECT modulo_caminho FROM pagina_modulos').all().map((r) => r.modulo_caminho), ['cortex/modules/a']);
});

test('DEP-09: depende_de_legado = 0 com template e todos os módulos não nativos em cortex e existe = sim', () => {
  assert.equal(legado(cenarioOk()), 0);
});

const CASOS_LEGADO = [
  ['template legado', { template: { tema: 'antigo', caminho: 'antigo/templates/home.html', existe: 'sim' } }],
  ['template inexistente', { template: { tema: 'cortex', existe: 'nao' } }],
  ['template indeterminado', { template: { tema: 'cortex', existe: 'indeterminado' } }],
  ['página sem templatePath (tema ausente, DEP-03)', { template: { tema: 'ausente', caminho: null, existe: null } }],
  ['módulo legado', { modulos: [{ caminho: 'antigo/modules/x', tema: 'antigo', existe: 'sim' }] }],
  ['módulo nao_encontrado', { modulos: [{ tipoReferencia: 'module_id', moduleId: '77', existe: 'nao_encontrado', motivo: 'module_id fora da listagem' }] }],
  ['módulo indeterminado na checagem', { modulos: [{ caminho: 'cortex/modules/c', tema: 'cortex', existe: 'indeterminado' }] }],
  ['módulo indeterminado por listagem de módulos indisponível', { modulos: [{ tipoReferencia: 'module_id', moduleId: '88', existe: 'indeterminado', motivo: 'listagem de módulos indisponível' }] }],
  ['módulo de @marketplace (não é nativo)', { modulos: [{ caminho: '@marketplace/vendor/m', tema: '@marketplace', existe: 'sim' }] }],
];

for (const [caso, cenario] of CASOS_LEGADO) {
  test(`DEP-09: ${caso} → depende_de_legado = 1`, () => {
    assert.equal(legado(cenarioOk(cenario)), 1);
  });
}

for (const existe of ['sim', 'nao', 'indeterminado']) {
  test(`E2: módulo @hubspot com existe = ${existe} não muda o resultado`, () => {
    const nativo = { caminho: '@hubspot/rich_text', tema: '@hubspot', existe };
    assert.equal(legado(cenarioOk({ modulos: [nativo] })), 0);
    assert.equal(legado(cenarioOk({ modulos: [nativo, { caminho: 'antigo/modules/x', tema: 'antigo', existe: 'sim' }] })), 1);
  });
}

test('DEP-09: recalcularLegado volta para 0 quando a dependência legada some, e devolve quantas páginas dependem', () => {
  const store = cenarioOk({ modulos: [{ caminho: 'antigo/modules/x', tema: 'antigo', existe: 'sim' }] });
  assert.equal(legado(store), 1);
  store.substituirDependencias('site-page', '1', [ref(1, { caminho: 'cortex/modules/a' })]);
  assert.equal(store.recalcularLegado(TEMA_NOVO, NATIVOS), 0);
  assert.equal(legado(store), 0);
});

// DEP-11 e DEP-09 (E6): folhas de estilo da página.
const estilo = (ordem, { caminho = null, tema = null, existe = 'sim', motivo = null, referencia = JSON.stringify(caminho ?? 'x') } = {}) => ({
  ordem, referencia, caminho, tema, existe, motivo,
});

test('DEP-11 (E6): substituirEstilos troca todas as folhas da página de uma vez, sem sobras e sem tocar outra página', () => {
  const store = abrirComPagina();
  abrirComPagina({ id: '2' }, store);
  store.substituirEstilos('site-page', '1', [
    estilo(1, { caminho: 'cortex/css/a.css', tema: 'cortex' }), estilo(2, { caminho: 'cortex/css/b.css', tema: 'cortex' }),
  ]);
  store.substituirEstilos('site-page', '2', [estilo(1, { caminho: 'cortex/css/z.css', tema: 'cortex' })]);

  store.substituirEstilos('site-page', '1', [estilo(1, {
    referencia: '{"url":"https://cdn.test/a.css"}', existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável',
  })]);

  assert.deepEqual(store.db.prepare('SELECT * FROM pagina_estilos ORDER BY pagina_id, ordem').all().map((r) => ({ ...r })), [
    { tipo: 'site-page', pagina_id: '1', ordem: 1, referencia: '{"url":"https://cdn.test/a.css"}', caminho: null, tema: null,
      existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' },
    { tipo: 'site-page', pagina_id: '2', ordem: 1, referencia: '"cortex/css/z.css"', caminho: 'cortex/css/z.css', tema: 'cortex',
      existe: 'sim', motivo: null },
  ]);
});

test('DEP-11 e EST-03 (E6): uma folha inválida no meio desfaz a troca inteira', () => {
  const store = abrirComPagina();
  store.substituirEstilos('site-page', '1', [estilo(1, { caminho: 'cortex/css/a.css', tema: 'cortex' })]);
  assert.throws(() => store.substituirEstilos('site-page', '1', [
    estilo(1, { caminho: 'cortex/css/b.css', tema: 'cortex' }), estilo(2, { existe: 'talvez' }),
  ]), /CHECK constraint failed/);
  assert.deepEqual(store.db.prepare('SELECT caminho FROM pagina_estilos').all().map((r) => r.caminho), ['cortex/css/a.css']);
});

// Cenário em ordem (template e módulos em cortex que existem) mais as folhas dadas.
function comEstilos(estilos) {
  const store = cenarioOk();
  store.substituirEstilos('site-page', '1', estilos);
  store.recalcularLegado(TEMA_NOVO, NATIVOS);
  return store;
}

const CASOS_ESTILO_LEGADO = [
  ['folha em tema legado', estilo(1, { caminho: 'antigo/css/a.css', tema: 'antigo', existe: 'sim' })],
  ['folha com existe = nao', estilo(1, { caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'nao' })],
  ['folha indeterminado', estilo(1, { existe: 'indeterminado', motivo: 'folha de estilo sem caminho' })],
];

for (const [caso, folha] of CASOS_ESTILO_LEGADO) {
  test(`DEP-09 (E6): ${caso} → depende_de_legado = 1`, () => {
    assert.equal(legado(comEstilos([folha])), 1);
  });
}

test('DEP-09 (E6): folha em cortex com existe = sim não muda o resultado', () => {
  assert.equal(legado(comEstilos([estilo(1, { caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim' })])), 0);
  const store = cenarioOk({ modulos: [{ caminho: 'antigo/modules/x', tema: 'antigo', existe: 'sim' }] });
  store.substituirEstilos('site-page', '1', [estilo(1, { caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim' })]);
  store.recalcularLegado(TEMA_NOVO, NATIVOS);
  assert.equal(legado(store), 1);
});

for (const existe of ['sim', 'nao', 'indeterminado']) {
  test(`DEP-09 (E6): folha de temasNativos com existe = ${existe} não conta`, () => {
    const nativa = estilo(1, { caminho: '@hubspot/css/base.css', tema: '@hubspot', existe });
    assert.equal(legado(comEstilos([nativa])), 0);
    assert.equal(legado(comEstilos([nativa, estilo(2, { caminho: 'antigo/css/a.css', tema: 'antigo' })])), 1);
  });
}
