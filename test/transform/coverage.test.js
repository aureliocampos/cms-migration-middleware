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
