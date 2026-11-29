// Strings de conteúdo cobradas pela VAL-04 (A4 com a E1): toda string não vazia dos campos dos blocos, menos
// as chaves técnicas da MD-03, as de configuração de imagem e link e o que tem descartar aprovado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stringsDeConteudo } from '../../src/layout/content-strings.js';

// Um bloco já identificado (identificarBlocos): o bloco do MD e a chave do módulo nos mapas.
const legado = (caminho, modulo, campos) => ({ bloco: { caminho_no_json: caminho, campos }, classe: 'legado', modulo });
const nativo = (caminho, campos) => ({ bloco: { caminho_no_json: caminho, campos }, classe: 'nativo', modulo: null });
const SEM_MAPA = { modulos: {} };
const caminhos = ({ strings }) => strings.map(({ caminho }) => caminho);

test('A4: src e alt de imagem e a URL de link entram; loading, width e open_in_new_tab não', () => {
  const blocos = [legado('widgets.hero', 'antigo/modules/hero', {
    imagem: { src: 'https://cdn/x.png', alt: 'Foto', loading: 'lazy', width: '600', height: '400', size_type: 'auto',
      max_width: '600', max_height: '400' },
    botao: { url: { href: 'https://site/a', type: 'EXTERNAL' }, open_in_new_tab: 'true', no_follow: 'false', rel: 'noopener', target: '_blank' },
    atalho: { href: 'https://site/b', target: '_self' },
  })];
  assert.deepEqual(stringsDeConteudo(blocos, SEM_MAPA), {
    strings: [
      { bloco: 'widgets.hero', campo: 'imagem.src', caminho: 'widgets.hero.imagem.src', valor: 'https://cdn/x.png' },
      { bloco: 'widgets.hero', campo: 'imagem.alt', caminho: 'widgets.hero.imagem.alt', valor: 'Foto' },
      { bloco: 'widgets.hero', campo: 'botao.url.href', caminho: 'widgets.hero.botao.url.href', valor: 'https://site/a' },
      { bloco: 'widgets.hero', campo: 'atalho.href', caminho: 'widgets.hero.atalho.href', valor: 'https://site/b' },
    ],
    descartadas: 0,
  });
});

test('A4: as chaves de configuração só saem dentro de imagem e link; fora delas, a string é conteúdo', () => {
  const blocos = [legado('widgets.w', 'antigo/modules/w', { width: 'largura total', target: 'público' })];
  assert.deepEqual(caminhos(stringsDeConteudo(blocos, SEM_MAPA)), ['widgets.w.width', 'widgets.w.target']);
});

test('A4: as chaves técnicas da MD-03 não entram, em qualquer nível, e as strings vazias também não', () => {
  const blocos = [nativo('layoutSections.dnd_area.rows[0].0', {
    path: '/@hubspot/rich_text', module_id: 1155639, css: 'x', css_class: 'y', schema_version: '2', id: 'abc', type: 'module',
    styles: 'z', child_css: 'w', order: '1', id_secao: 's',
    html: '<p>Oi</p>', vazio: '', espacos: '   ',
    grupo: { type: 'interno', id: 'g1', titulo: 'Dentro' },
  })];
  assert.deepEqual(caminhos(stringsDeConteudo(blocos, SEM_MAPA)), [
    'layoutSections.dnd_area.rows[0].0.html',
    'layoutSections.dnd_area.rows[0].0.grupo.titulo',
  ]);
});

test('A4: cada string vem com o caminho <caminho_no_json>.<campo>, com o índice dos itens de lista', () => {
  const blocos = [legado('widgets.lista', 'antigo/modules/lista', {
    itens: [{ titulo: 'Um', imagem: { src: 'https://cdn/1.png', alt: '' } }, { titulo: 'Dois' }],
  })];
  const { strings } = stringsDeConteudo(blocos, SEM_MAPA);
  assert.deepEqual(strings.map(({ campo, caminho, valor }) => [campo, caminho, valor]), [
    ['itens[0].titulo', 'widgets.lista.itens[0].titulo', 'Um'],
    ['itens[0].imagem.src', 'widgets.lista.itens[0].imagem.src', 'https://cdn/1.png'],
    ['itens[1].titulo', 'widgets.lista.itens[1].titulo', 'Dois'],
  ]);
});

test('E1: um campo e um módulo com descartar aprovado saem e entram na contagem', () => {
  const moduleMap = { modulos: {
    'antigo/modules/hero': { destino: 'cortex/modules/hero', campos: { titulo: 'titulo', modo: 'descartar', 'itens[].cor': 'descartar' } },
    'antigo/modules/cores': { destino: 'descartar', campos: {} },
  } };
  const blocos = [
    legado('widgets.hero', 'antigo/modules/hero', { titulo: 'Olá', modo: 'escuro', itens: [{ cor: '#fff', texto: 'A' }, { cor: '#000' }] }),
    legado('widgets.cores', 'antigo/modules/cores', { primaria: '#123', secundaria: '#456', grupo: { tom: 'claro' } }),
    // Um nativo não consulta o mapa, mesmo com uma chave igual.
    nativo('widgets.nativo', { modo: 'escuro' }),
  ];
  assert.deepEqual(stringsDeConteudo(blocos, moduleMap), {
    strings: [
      { bloco: 'widgets.hero', campo: 'titulo', caminho: 'widgets.hero.titulo', valor: 'Olá' },
      { bloco: 'widgets.hero', campo: 'itens[0].texto', caminho: 'widgets.hero.itens[0].texto', valor: 'A' },
      { bloco: 'widgets.nativo', campo: 'modo', caminho: 'widgets.nativo.modo', valor: 'escuro' },
    ],
    // modo (1) + itens[].cor (2) + o módulo cores inteiro (3).
    descartadas: 6,
  });
});
