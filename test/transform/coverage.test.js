import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContent } from '../../src/extract/content-parser.js';
import { verificarCobertura } from '../../src/transform/coverage.js';

const LAYOUT = { cssClass: 'dnd-row', cssId: 'id-x', cssStyle: 'color: red', styles: { breakpointStyles: { mobile: { padding: '10px' } } } };

// As três estruturas, com aninhamento de mais de 8 níveis, chaves de layout em todos os níveis,
// um widgetContainers no formato esperado e outro inesperado, e um widget que não é objeto.
function paginaCompleta() {
  let no = { type: 'cell', name: 'cel', label: 'Célula', params: {}, w: 12, x: 0, ...LAYOUT,
    cells: [{ type: 'custom_widget', name: 'fundo', label: 'Fundo', params: { texto: 'no fundo', path: '/cortex/modules/a' }, w: 6, x: 0 }] };
  for (let i = 0; i < 10; i++) no = { type: 'cell', params: {}, ...LAYOUT, rowMetaData: [{ cssClass: 'linha', styles: { x: 'y' } }], rows: [{ 0: no }] };
  return {
    id: '1', name: 'Fora das estruturas não importa', password: 'x',
    layoutSections: {
      dnd_area: {
        type: 'cell', name: 'dnd_area', label: 'Main section', params: {}, ...LAYOUT,
        rowMetaData: [{ cssClass: 'dnd-section', styles: { backgroundColor: '#fff' } }],
        rows: [{ 0: { type: 'custom_widget', name: 'topo', params: { titulo: 'Olá', html: '<p>rico</p>', lista: ['a', 'b'] }, w: 12, x: 0 } }, { 0: no }],
      },
    },
    widgets: {
      header: { type: 'module', name: 'header', label: 'Cabeçalho', order: 1, body: { title: 'Título', module_id: 5 } },
      solto: 'valor fora do formato',
    },
    widgetContainers: {
      lateral: { widgets: [{ type: 'module', name: 'w1', body: { texto: 'lateral' } }] },
      estranho: { conteudo: 'formato desconhecido', outro: { texto: 'aninhado' } },
    },
  };
}

test('VER-04: uma fixture completa das três estruturas passa', () => {
  const pagina = paginaCompleta();
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), { ok: true });
});

test('VER-04: strings sob cssClass, styles e rowMetaData (e as outras chaves permitidas) não reprovam', () => {
  const pagina = { layoutSections: { s: { type: 'cell', name: 'n', label: 'l', w: '12', x: '0', params: {}, ...LAYOUT, rowMetaData: [{ cssClass: 'a', styles: { b: 'c' } }] } } };
  assert.deepEqual(parseContent(pagina), []);
  assert.deepEqual(verificarCobertura(pagina, []), { ok: true });
});

test('VER-04: uma string direta sob rowMetaData, sem outra chave permitida no caminho, não reprova', () => {
  const pagina = { layoutSections: { s: { type: 'cell', params: {}, rowMetaData: [{ foo: 'x' }] } } };
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), { ok: true });
});

test('VER-04: uma string fora de qualquer bloco e das chaves permitidas reprova, com o caminho no JSON da primeira', () => {
  const pagina = paginaCompleta();
  pagina.layoutSections.dnd_area.rows[0][0].texto_perdido = 'fora do params';
  pagina.layoutSections.dnd_area.params = { titulo_secao: 'também fora' };
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), {
    ok: false, caminho: 'layoutSections.dnd_area.params.titulo_secao',
    motivo: 'conteúdo fora dos blocos em layoutSections.dnd_area.params.titulo_secao',
  });
  delete pagina.layoutSections.dnd_area.params.titulo_secao;
  assert.equal(verificarCobertura(pagina, parseContent(pagina)).caminho, 'layoutSections.dnd_area.rows[0].0.texto_perdido');
});

test('VER-04: uma string num widget fora do body (widgets.x.css) reprova, porque css não é chave permitida', () => {
  const pagina = { widgets: { x: { type: 'module', name: 'x', body: { texto: 'ok' }, css: { cor: 'red' } } } };
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), {
    ok: false, caminho: 'widgets.x.css.cor', motivo: 'conteúdo fora dos blocos em widgets.x.css.cor',
  });
  const direto = { widgets: { x: { type: 'module', body: { texto: 'ok' }, css: 'color: red' } } };
  assert.equal(verificarCobertura(direto, parseContent(direto)).caminho, 'widgets.x.css');
});

test('VER-04: o nome de um widget não é chave de layout (um widget chamado "type" não fica liberado)', () => {
  const pagina = { widgets: { type: { body: { texto: 'ok' }, perdido: 'fora' } } };
  assert.equal(verificarCobertura(pagina, parseContent(pagina)).caminho, 'widgets.type.perdido');
});

test('VER-04: blocos cujo campos não bate com a página não cobrem o conteúdo dela', () => {
  const pagina = paginaCompleta();
  const blocos = parseContent(pagina);
  blocos[0].campos = { ...blocos[0].campos, titulo: 'outro' };
  assert.equal(verificarCobertura(pagina, blocos).caminho, 'layoutSections.dnd_area.rows[0].0.params.titulo');
});

test('VER-04 (E8): uma string direta sob cada chave técnica nova não reprova', () => {
  for (const chave of ['css_class', 'id', 'custom_widget_display_name', 'parent_template_path', 'type_name']) {
    const pagina = { widgets: { w: { type: 'module', body: { texto: 'ok' }, [chave]: 'valor técnico' } } };
    assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), { ok: true }, chave);
  }
});

test('VER-04 (E8): params.field_types (esquema de tipos dos campos) de um widget com body e params não reprova', () => {
  const pagina = { widgets: { footer: {
    type: 'module', body: { title_form: 'Fale conosco', field_types: { title_form: 'text' } },
    params: { title_form: 'Fale conosco', field_types: { title_form: 'text', contact: 'richtext' } },
  } } };
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), { ok: true });
  pagina.widgets.footer.params.contact = 'texto que não está no body';
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)).caminho, 'widgets.footer.params.contact');
});

// Os 4 padrões da execução real (E8): célula com params.css_class, widget com id, seção type cell com
// params.path e um logo, e o footer global com params no lugar de body.
function paginaE8() {
  return {
    layoutSections: {
      topo: {
        type: 'cell', name: 'topo', params: {
          path: '/cortex-intelligence/modules/landing-page-logo',
          logo_cortex: { src: 'https://exemplo.test/logo.png', alt: 'Cortex', loading: 'lazy', size_type: 'auto' },
        },
        rows: [{ 0: { type: 'cell', params: { css_class: 'dnd-column' }, rows: [{ 0: { type: 'cell', params: { css_class: 'dnd-column' },
          cells: [{ type: 'custom_widget', name: 'm', params: { texto: 'conteúdo' } }] } }] } }],
      },
    },
    widgets: {
      cabecalho: { type: 'module', name: 'cabecalho', id: 'module_16349201482366', body: { titulo: 'Olá' } },
      footer: {
        type: 'custom_widget', name: 'footer',
        params: { path: '/cortex/modules/flex-footer-global', tag: 'module', smart_type: 'NOT_SMART', wrap_field_tag: 'div', field_types: { texto: 'text' } },
        custom_widget_display_name: 'Flex Footer Global', parent_template_path: 'cortex/templates/base.html', type_name: 'Flex Footer Global',
      },
    },
  };
}

test('VER-04 (E8): uma página com os 4 padrões da execução real passa', () => {
  const pagina = paginaE8();
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), { ok: true });
});

test('VER-04 (E8): a mesma página com uma string de conteúdo fora de qualquer bloco continua reprovada', () => {
  const pagina = paginaE8();
  pagina.layoutSections.topo.rows[0][0].texto_perdido = 'fora dos blocos';
  assert.deepEqual(verificarCobertura(pagina, parseContent(pagina)), {
    ok: false, caminho: 'layoutSections.topo.rows[0].0.texto_perdido',
    motivo: 'conteúdo fora dos blocos em layoutSections.topo.rows[0].0.texto_perdido',
  });
});
