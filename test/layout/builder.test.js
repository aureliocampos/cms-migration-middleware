// Montador do layout (LAY-05, LAY-06, A6): a grade das layoutSections sob a área do destino, os widgets como
// linhas de w = 12 no fim, na ordem do MD, e o JSON canônico (os mesmos bytes para a mesma entrada).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarLayout, serializarLayout } from '../../src/layout/builder.js';

const TEMPLATE = { caminho: 'cortex/templates/home.html', area: 'main' };
const PAGINA = { tipo: 'site-page', id: '7' };
// Só o bloco importa para o montador; a identidade já virou o plano.
const bloco = (ordem, caminho, modulo, campos) => ({
  bloco: { estrutura: caminho.split(/[.[]/)[0], ordem, caminho_no_json: caminho, modulo, campos },
});

const BLOCOS = [
  bloco(1, 'layoutSections.dnd_area.rows[0].0', { path: '/antigo/modules/hero', type: 'custom_widget', name: 'widget_1' },
    { path: '/antigo/modules/hero', titulo: 'Olá', itens: [{ titulo: 'Um' }, { titulo: 'Dois' }] }),
  bloco(2, 'layoutSections.dnd_area.rows[0].1', { path: '@hubspot/rich_text', type: 'module', name: 'widget_2' },
    { path: '@hubspot/rich_text', html: '<p>Oi</p>' }),
  bloco(3, 'layoutSections.dnd_area.rows[1].0', { path: '/antigo/modules/cores', type: 'custom_widget', name: 'widget_3' },
    { path: '/antigo/modules/cores', primaria: '#DESCARTADA' }),
  bloco(4, 'widgets.header', { path: 'antigo/modules/header', type: 'module', name: 'header' },
    { path: 'antigo/modules/header', logo: { src: 'https://cdn/logo.png', alt: 'Logo' }, link: { url: { href: 'https://site/contato' } } }),
  bloco(5, 'widgets.rodape', { module_id: 123, type: 'custom_widget', name: 'rodape' }, { module_id: 123, texto: 'Rodapé' }),
];
const PLANO = { blocos: [
  { origem: 'layoutSections.dnd_area.rows[0].0', modulos: [{ modulo: 'cortex/modules/hero', valores: [], campos: [
    { destino: 'titulo', origem: 'titulo' }, { destino: 'cards[].titulo', origem: 'itens[].titulo' },
  ] }] },
  { origem: 'layoutSections.dnd_area.rows[0].1', modulos: 'copiar' },
  { origem: 'layoutSections.dnd_area.rows[1].0', modulos: 'descartar' },
  { origem: 'widgets.header', modulos: [
    { modulo: 'cortex/modules/menu', campos: [{ destino: 'logo', origem: 'logo' }], valores: [] },
    { modulo: 'cortex/modules/cta', campos: [{ destino: 'botao', origem: 'link' }], valores: [] },
  ] },
  { origem: 'widgets.rodape', modulos: 'copiar' },
] };

// Referência escrita à mão a partir da A6, do design (builder.js) e do formato de nó decidido pelo orquestrador:
// a seção de 2 colunas (w 6 + 6) com o módulo trocado e o nativo copiado; a linha 1 só tinha o descartado e
// sai; o header virou 2 módulos (célula com linhas internas); o rodapé copiado vira linha de w 12.
const REFERENCIA = `{
  "layoutSections": {
    "main": {
      "name": "main",
      "params": {},
      "rows": [
        {
          "0": {
            "name": "modulo-1-1",
            "params": {
              "cards": [
                {
                  "titulo": "Um"
                },
                {
                  "titulo": "Dois"
                }
              ],
              "path": "/cortex/modules/hero",
              "titulo": "Olá"
            },
            "type": "custom_widget",
            "w": 6,
            "x": 0
          },
          "1": {
            "name": "widget_2",
            "params": {
              "html": "<p>Oi</p>",
              "path": "@hubspot/rich_text"
            },
            "type": "module",
            "w": 6,
            "x": 6
          }
        },
        {
          "0": {
            "params": {},
            "rows": [
              {
                "0": {
                  "name": "modulo-4-1",
                  "params": {
                    "logo": {
                      "alt": "Logo",
                      "src": "https://cdn/logo.png"
                    },
                    "path": "/cortex/modules/menu"
                  },
                  "type": "custom_widget",
                  "w": 12,
                  "x": 0
                }
              },
              {
                "0": {
                  "name": "modulo-4-2",
                  "params": {
                    "botao": {
                      "url": {
                        "href": "https://site/contato"
                      }
                    },
                    "path": "/cortex/modules/cta"
                  },
                  "type": "custom_widget",
                  "w": 12,
                  "x": 0
                }
              }
            ],
            "type": "cell",
            "w": 12,
            "x": 0
          }
        },
        {
          "0": {
            "name": "rodape",
            "params": {
              "module_id": 123,
              "texto": "Rodapé"
            },
            "type": "custom_widget",
            "w": 12,
            "x": 0
          }
        }
      ],
      "type": "cell",
      "w": 12,
      "x": 0
    }
  },
  "origens": {
    "layoutSections.dnd_area.rows[0].0": [
      "layoutSections.main.rows[0].0"
    ],
    "layoutSections.dnd_area.rows[0].1": [
      "layoutSections.main.rows[0].1"
    ],
    "widgets.header": [
      "layoutSections.main.rows[1].0.rows[0].0",
      "layoutSections.main.rows[1].0.rows[1].0"
    ],
    "widgets.rodape": [
      "layoutSections.main.rows[2].0"
    ]
  },
  "pagina": {
    "id": "7",
    "tipo": "site-page"
  },
  "templatePath": "cortex/templates/home.html"
}
`;

test('LAY-05 e A6: seção de 2 colunas e 2 widgets dão o layout de referência, byte a byte', () => {
  const texto = serializarLayout(montarLayout({ pagina: PAGINA, blocos: BLOCOS, plano: PLANO, template: TEMPLATE }));
  assert.equal(texto, REFERENCIA);
});

test('LAY-06: a mesma entrada dá os mesmos bytes duas vezes, sem alterar os blocos de entrada', () => {
  const entrada = structuredClone(BLOCOS);
  const primeira = serializarLayout(montarLayout({ pagina: PAGINA, blocos: entrada, plano: PLANO, template: TEMPLATE }));
  const segunda = serializarLayout(montarLayout({ pagina: PAGINA, blocos: entrada, plano: PLANO, template: TEMPLATE }));
  assert.equal(primeira, segunda);
  assert.deepEqual(entrada, BLOCOS);
});

test('E1: um bloco descartar não aparece no layout', () => {
  const texto = serializarLayout(montarLayout({ pagina: PAGINA, blocos: BLOCOS, plano: PLANO, template: TEMPLATE }));
  assert.equal(texto.includes('#DESCARTADA'), false);
  assert.equal(texto.includes('antigo/modules/cores'), false);
  assert.equal(texto.includes('layoutSections.dnd_area.rows[1].0'), false);
});

test('Caso de borda: uma página em branco dá um layout só com o template e a área vazia', () => {
  assert.deepEqual(montarLayout({ pagina: PAGINA, blocos: [], plano: { blocos: [] }, template: TEMPLATE }), {
    pagina: { tipo: 'site-page', id: '7' },
    templatePath: 'cortex/templates/home.html',
    layoutSections: { main: { type: 'cell', name: 'main', params: {}, rows: [], w: 12, x: 0 } },
    origens: {},
  });
});

test('A6: as seções antigas vão para a área do destino na ordem do MD, com as células aninhadas mantidas', () => {
  const blocos = [
    bloco(1, 'layoutSections.dnd_area.rows[0].0.rows[0].0', { type: 'module', name: 'a' }, { t: 'A' }),
    bloco(2, 'layoutSections.dnd_area.rows[0].0.rows[0].1', { type: 'module', name: 'b' }, { t: 'B' }),
    bloco(3, 'layoutSections.dnd_area.rows[0].0.rows[0].2', { type: 'module', name: 'c' }, { t: 'C' }),
    bloco(4, 'layoutSections["outra seção"].rows[0].0', { type: 'module', name: 'd' }, { t: 'D' }),
  ];
  const plano = { blocos: blocos.map(({ bloco: { caminho_no_json: origem } }) => ({ origem, modulos: 'copiar' })) };
  const { layoutSections, origens } = montarLayout({ pagina: PAGINA, blocos, plano, template: { caminho: 'cortex/templates/lp.html', area: 'cx_lp' } });
  const modulo = (name, t, w, x) => ({ type: 'module', name, params: { t }, w, x });
  assert.deepEqual(layoutSections, { cx_lp: { type: 'cell', name: 'cx_lp', params: {}, w: 12, x: 0, rows: [
    { 0: { type: 'cell', params: {}, w: 12, x: 0, rows: [{ 0: modulo('a', 'A', 4, 0), 1: modulo('b', 'B', 4, 4), 2: modulo('c', 'C', 4, 8) }] } },
    { 0: modulo('d', 'D', 12, 0) },
  ] } });
  assert.deepEqual(origens, {
    'layoutSections.dnd_area.rows[0].0.rows[0].0': ['layoutSections.cx_lp.rows[0].0.rows[0].0'],
    'layoutSections.dnd_area.rows[0].0.rows[0].1': ['layoutSections.cx_lp.rows[0].0.rows[0].1'],
    'layoutSections.dnd_area.rows[0].0.rows[0].2': ['layoutSections.cx_lp.rows[0].0.rows[0].2'],
    'layoutSections["outra seção"].rows[0].0': ['layoutSections.cx_lp.rows[1].0'],
  });
});
