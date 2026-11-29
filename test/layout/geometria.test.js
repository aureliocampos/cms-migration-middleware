// Geometria da grade original (A6 com a E3): do JSON bruto sai só a forma de layoutSections e o w e o x
// numéricos de cada nó. Nenhuma string do bruto passa (A1 com a E3, ADR-006).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geometriaDaPagina } from '../../src/layout/geometria.js';

test('E3: a geometria guarda só as seções, rows, cells, as colunas e o w e o x numéricos, sem nenhuma string do bruto', () => {
  const bruto = {
    id: '1', name: 'Nome da página', widgets: { topo: { body: { texto: 'Só no widget' } } },
    layoutSections: { dnd_area: {
      name: 'dnd_area', label: 'Rótulo da seção', type: 'cell', w: 12, x: 0, cssClass: 'classe', rowMetaData: [{ cssClass: 'linha' }],
      rows: [{
        0: { type: 'custom_widget', name: 'widget_1', w: 8, x: 0, params: { path: '/antigo/modules/hero', titulo: 'Olá' }, styles: { cor: '#fff' } },
        1: { type: 'cell', w: '4', x: 8, cells: [{ w: 2, x: 0, name: 'celula' }], rows: [{ 0: { w: 4, x: 0, params: { texto: 'Dentro' } } }] },
      }],
    } },
  };
  const geometria = geometriaDaPagina(bruto);
  assert.deepEqual(geometria, { layoutSections: { dnd_area: { w: 12, x: 0, rows: [{
    0: { w: 8, x: 0 },
    // w = '4' (texto) não é número e fica de fora.
    1: { x: 8, cells: [{ w: 2, x: 0 }], rows: [{ 0: { w: 4, x: 0 } }] },
  }] } } });
});

test('E3: sem layoutSections (ausente, null ou lista), a geometria é vazia', () => {
  for (const bruto of [{}, { layoutSections: null }, { layoutSections: [] }, null]) {
    assert.deepEqual(geometriaDaPagina(bruto), { layoutSections: {} });
  }
});
