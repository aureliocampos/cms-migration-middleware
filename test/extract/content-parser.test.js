import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContent } from '../../src/extract/content-parser.js';

const celula = (params, extra = {}) => ({ type: 'custom_widget', name: extra.name ?? 'widget', params, w: 12, x: 0, cssClass: '', ...extra });
const contêiner = (filhos) => ({ type: 'cell', params: {}, cssClass: 'linha', rows: filhos });

// Aninhamento de 10 níveis de linhas: rows[0].0 → rows[0].0 → … → cells[0] com o módulo.
function profundo(niveis, folha) {
  let no = { type: 'cell', params: {}, cells: [folha] };
  for (let i = 0; i < niveis; i++) no = contêiner([{ 0: no }]);
  return no;
}

const caminhos = (blocos) => blocos.map((b) => b.caminho_no_json);

test('PAR-02: layoutSections em profundidade, com mais de 8 níveis, e as chaves numéricas ordenadas como número', () => {
  const folhaFunda = celula({ texto: 'fundo', path: '/cortex/modules/a' }, { name: 'fundo' });
  const pagina = {
    layoutSections: {
      dnd_area: {
        type: 'cell', name: 'dnd_area', params: {}, label: 'Main section',
        rows: [
          { 10: celula({ texto: 'dez' }, { name: 'dez' }), 2: celula({ texto: 'dois' }, { name: 'dois' }), 1: celula({ texto: 'um' }, { name: 'um' }) },
          { 0: profundo(10, folhaFunda) },
          { 0: celula({ texto: 'depois' }, { name: 'depois' }) },
        ],
      },
      rodape: { type: 'cell', params: {}, rows: [{ 0: celula({ texto: 'rodapé' }, { name: 'rodape' }) }] },
    },
  };
  const blocos = parseContent(pagina);

  assert.deepEqual(blocos.map((b) => b.modulo.name), ['um', 'dois', 'dez', 'fundo', 'depois', 'rodape']);
  assert.deepEqual(blocos.map((b) => b.ordem), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(blocos.map((b) => b.estrutura), Array(6).fill('layoutSections'));
  assert.equal(blocos[0].caminho_no_json, 'layoutSections.dnd_area.rows[0].1');
  assert.equal(blocos[2].caminho_no_json, 'layoutSections.dnd_area.rows[0].10');
  assert.equal(blocos[3].caminho_no_json, `layoutSections.dnd_area.rows[1].0${'.rows[0].0'.repeat(10)}.cells[0]`);
  assert.equal(blocos[5].caminho_no_json, 'layoutSections.rodape.rows[0].0');
  assert.deepEqual(blocos[3].modulo, { path: '/cortex/modules/a', type: 'custom_widget', name: 'fundo' });
  assert.deepEqual(blocos[3].campos, { texto: 'fundo', path: '/cortex/modules/a' });
});

test('PAR-01: nós cell são só contêineres; um nó com params e type diferente de cell vira bloco com a referência', () => {
  const pagina = {
    layoutSections: {
      s: {
        type: 'cell', params: { ignorado: true }, rows: [{
          0: { type: 'cell', params: {}, cells: [{ type: 'module', name: 'm', label: 'Rótulo', params: { module_id: 41756615692, path: '../modules/X', titulo: 'T' } }] },
          1: { type: 'cell', params: {}, rows: [] },
        }],
      },
    },
  };
  assert.deepEqual(parseContent(pagina), [{
    estrutura: 'layoutSections', ordem: 1, caminho_no_json: 'layoutSections.s.rows[0].0.cells[0]',
    modulo: { path: '../modules/X', module_id: 41756615692, type: 'module', name: 'm', label: 'Rótulo' },
    campos: { module_id: 41756615692, path: '../modules/X', titulo: 'T' },
  }]);
});

test('PAR-03: widgets com order vêm na ordem dele, e os sem order vêm depois, em ordem alfabética da chave', () => {
  const pagina = {
    widgets: {
      zeta: { type: 'module', name: 'zeta', body: { t: 'z' } },
      rodape: { type: 'custom_widget', order: 3, name: 'rodape', module_id: 63321694364, body: { t: 'r' } },
      alfa: { type: 'module', name: 'alfa', body: { t: 'a', module_id: 55258324833, path: '/cortex/modules/a' } },
      header: { type: 'custom_widget', order: 1, name: 'header', label: 'Topo', body: { t: 'h' } },
      Beta: { type: 'module', name: 'Beta', body: { t: 'b' } },
    },
  };
  const blocos = parseContent(pagina);
  assert.deepEqual(blocos.map((b) => b.caminho_no_json), ['widgets.header', 'widgets.rodape', 'widgets.Beta', 'widgets.alfa', 'widgets.zeta']);
  assert.deepEqual(blocos.map((b) => b.ordem), [1, 2, 3, 4, 5]);
  assert.deepEqual(blocos[0], {
    estrutura: 'widgets', ordem: 1, caminho_no_json: 'widgets.header',
    modulo: { type: 'custom_widget', name: 'header', label: 'Topo' }, campos: { t: 'h' },
  });
  assert.deepEqual(blocos[1].modulo, { module_id: 63321694364, type: 'custom_widget', name: 'rodape' });
  assert.deepEqual(blocos[3].modulo, { path: '/cortex/modules/a', module_id: 55258324833, type: 'module', name: 'alfa' });
});

test('PAR-01 e PAR-03: as três estruturas viram uma lista única, na ordem layoutSections, widgets, widgetContainers', () => {
  const pagina = {
    widgetContainers: {
      b_container: { widgets: [{ type: 'module', order: 2, body: { t: 'c2' } }, { type: 'module', order: 1, body: { t: 'c1' } }] },
      a_container: { widgets: { item: { type: 'module', body: { t: 'a' } } } },
    },
    widgets: { w: { type: 'module', body: { t: 'w' } } },
    layoutSections: { s: { type: 'cell', params: {}, rows: [{ 0: celula({ t: 'l' }) }] } },
  };
  const blocos = parseContent(pagina);
  assert.deepEqual(blocos.map((b) => [b.ordem, b.estrutura, b.caminho_no_json, b.campos.t]), [
    [1, 'layoutSections', 'layoutSections.s.rows[0].0', 'l'],
    [2, 'widgets', 'widgets.w', 'w'],
    [3, 'widgetContainers', 'widgetContainers.a_container.widgets.item', 'a'],
    [4, 'widgetContainers', 'widgetContainers.b_container.widgets[1]', 'c1'],
    [5, 'widgetContainers', 'widgetContainers.b_container.widgets[0]', 'c2'],
  ]);
});

test('PAR-04: estruturas ausentes, null ou vazias não geram erro nem blocos', () => {
  assert.deepEqual(parseContent({}), []);
  assert.deepEqual(parseContent({ layoutSections: null, widgets: null, widgetContainers: null }), []);
  assert.deepEqual(parseContent({ layoutSections: {}, widgets: {}, widgetContainers: {} }), []);
  assert.deepEqual(parseContent({ layoutSections: { s: { type: 'cell', params: {}, rows: [] } }, widgetContainers: [] }), []);
});

test('R3: um widgetContainers com formato inesperado vira um bloco com o objeto original inteiro', () => {
  const estranho = { html: '<p>conteúdo solto</p>', itens: [1, 2] };
  const lista = [{ x: 'y' }];
  const blocos = parseContent({ widgetContainers: { estranho } });
  assert.deepEqual(blocos, [{
    estrutura: 'widgetContainers', ordem: 1, caminho_no_json: 'widgetContainers.estranho', modulo: {}, campos: estranho,
  }]);
  assert.deepEqual(parseContent({ widgetContainers: lista }), [{
    estrutura: 'widgetContainers', ordem: 1, caminho_no_json: 'widgetContainers', modulo: {}, campos: lista,
  }]);
});

test('PAR-01: campos é deep-equal ao params ou body original, e a entrada não é alterada', () => {
  const params = { titulo: 'Olá', itens: [{ texto: 'a', imagem: { src: 'x.png', alt: 'X' } }], vazio: null };
  const body = { html: '<b>rico</b>', lista: [1, [2, { tres: 3 }]] };
  const pagina = {
    layoutSections: { s: { type: 'cell', params: {}, rows: [{ 0: celula(params) }] } },
    widgets: { w: { type: 'module', body } },
  };
  const original = structuredClone(pagina);
  const blocos = parseContent(pagina);

  assert.deepEqual(blocos[0].campos, params);
  assert.deepEqual(blocos[1].campos, body);
  blocos[0].campos.titulo = 'mudado';
  blocos[1].campos.lista[1][1].tres = 0;
  assert.deepEqual(pagina, original);
});

test('PAR-01: caminho_no_json usa colchetes com aspas para chaves que não são identificadores simples', () => {
  const blocos = parseContent({ widgets: { 'meu widget.x': { type: 'module', body: {} } } });
  assert.deepEqual(caminhos(blocos), ['widgets["meu widget.x"]']);
});

// E8: na execução real, 3 páginas têm um módulo no nível da seção (type: cell com params.path e um logo).
const LOGO = { src: 'https://exemplo.test/logo.png', alt: 'Cortex', loading: 'lazy', size_type: 'auto' };
const secaoComModulo = () => ({
  type: 'cell', name: 'topo', label: 'Topo',
  params: { path: '/cortex-intelligence/modules/landing-page-logo', css_class: 'dnd-section', logo_cortex: LOGO },
  rows: [{ 0: celula({ texto: 'abaixo da seção' }, { name: 'abaixo' }) }],
});

test('PAR-01 (E8): uma seção type cell com params.path vira bloco, com modulo.path e campos deep-equal aos params', () => {
  const pagina = { layoutSections: { topo: secaoComModulo() } };
  const blocos = parseContent(pagina);
  assert.deepEqual(blocos[0], {
    estrutura: 'layoutSections', ordem: 1, caminho_no_json: 'layoutSections.topo',
    modulo: { path: '/cortex-intelligence/modules/landing-page-logo', type: 'cell', name: 'topo', label: 'Topo' },
    campos: { path: '/cortex-intelligence/modules/landing-page-logo', css_class: 'dnd-section', logo_cortex: LOGO },
  });
});

test('PAR-01 (E8): um nó type cell só com params.module_id também vira bloco, com modulo.module_id', () => {
  const pagina = { layoutSections: { s: { type: 'cell', params: { module_id: 123, titulo: 'T' } } } };
  assert.deepEqual(parseContent(pagina), [{
    estrutura: 'layoutSections', ordem: 1, caminho_no_json: 'layoutSections.s',
    modulo: { module_id: 123, type: 'cell' }, campos: { module_id: 123, titulo: 'T' },
  }]);
});

test('PAR-02 (E8): a descida continua para as linhas da seção que virou bloco', () => {
  const blocos = parseContent({ layoutSections: { topo: secaoComModulo() } });
  assert.deepEqual(blocos.map((b) => [b.ordem, b.caminho_no_json, b.modulo.name]), [
    [1, 'layoutSections.topo', 'topo'],
    [2, 'layoutSections.topo.rows[0].0', 'abaixo'],
  ]);
  assert.deepEqual(blocos[1].campos, { texto: 'abaixo da seção' });
});

test('PAR-01 e DEP-10 (E8): uma célula type cell só com params.css_class continua sendo contêiner, sem bloco', () => {
  const pagina = { layoutSections: { s: { type: 'cell', params: {}, rows: [{ 0: { type: 'cell', params: { css_class: 'dnd-column' }, rows: [] } }] } } };
  assert.deepEqual(parseContent(pagina), []);
});

// E8: na execução real, 3 páginas têm o footer global como widget com params no lugar de body.
const PARAMS_FOOTER = {
  path: '/cortex/modules/flex-footer-global', tag: 'module', smart_type: 'NOT_SMART', wrap_field_tag: 'div',
  field_types: { texto: 'text', logo: 'image' }, texto: '© Cortex',
};
const footerGlobal = () => ({
  type: 'custom_widget', name: 'footer', id: 'module_16349201482366', params: PARAMS_FOOTER,
  custom_widget_display_name: 'Flex Footer Global', parent_template_path: 'cortex/templates/base.html', type_name: 'Flex Footer Global',
});

test('PAR-01 (E8): um widget sem body usa os params como campos, e o path vem dos params', () => {
  const blocos = parseContent({ widgets: { footer: footerGlobal() } });
  assert.deepEqual(blocos, [{
    estrutura: 'widgets', ordem: 1, caminho_no_json: 'widgets.footer',
    modulo: { path: '/cortex/modules/flex-footer-global', type: 'custom_widget', name: 'footer' }, campos: PARAMS_FOOTER,
  }]);
});

test('PAR-01 (E8): em widgetContainers, um item sem body usa os params, com o module_id dos params', () => {
  const blocos = parseContent({ widgetContainers: { c: { widgets: [{ type: 'module', params: { module_id: 987, texto: 'p' } }] } } });
  assert.deepEqual(blocos, [{
    estrutura: 'widgetContainers', ordem: 1, caminho_no_json: 'widgetContainers.c.widgets[0]',
    modulo: { module_id: 987, type: 'module' }, campos: { module_id: 987, texto: 'p' },
  }]);
});

test('PAR-01 (E8): um widget com body continua usando o body como campos e como fonte do path', () => {
  const body = { path: '/cortex/modules/do-body', module_id: 1, texto: 'b' };
  const blocos = parseContent({ widgets: { w: { type: 'module', body, params: { path: '/cortex/modules/dos-params', module_id: 2, texto: 'p' } } } });
  assert.deepEqual(blocos[0].campos, body);
  assert.deepEqual(blocos[0].modulo, { path: '/cortex/modules/do-body', module_id: 1, type: 'module' });
});
