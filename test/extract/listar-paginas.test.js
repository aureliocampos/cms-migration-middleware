import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listAllPages, ListagemError } from '../../src/extract/pages.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';
import { createAdapter } from '../../src/extract/adapters/cms-page.js';

const SITE = '/cms/pages/2026-09/site-pages';
const TIPO = createAdapter({ id: 'site-page', label: 'Site page', basePath: SITE });

const paginas = (inicio, n) => Array.from({ length: n }, (_, i) => ({ id: String(inicio + i), name: `P${inicio + i}` }));

// respostas: uma por chamada, na ordem; um Error é lançado no lugar da resposta.
function clienteFalso(respostas) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path, query) => {
      chamadas.push({ path, query });
      const resposta = respostas[chamadas.length - 1];
      if (resposta instanceof Error) throw resposta;
      return { status: 200, headers: new Headers(), body: resposta };
    },
  };
}

const TRES_PAGINAS = [
  { total: 250, results: paginas(1, 100), paging: { next: { after: '100' } } },
  { total: 250, results: paginas(101, 100), paging: { next: { after: '200' } } },
  { total: 250, results: paginas(201, 50) },
];

async function coletar(iterador) {
  const itens = [];
  for await (const item of iterador) itens.push(item);
  return itens;
}

test('INV-01: com 3 páginas da paginação (100, 100 e 50), devolve as 250 páginas na ordem, com limit=100 e o after correto', async () => {
  const client = clienteFalso(TRES_PAGINAS);
  const itens = await coletar(listAllPages({ client, type: TIPO, pageSize: 100 }));

  assert.deepEqual(itens.map((item) => item.pagina.id), paginas(1, 250).map((p) => p.id));
  assert.deepEqual(itens.map((item) => item.pagina), [...TRES_PAGINAS[0].results, ...TRES_PAGINAS[1].results, ...TRES_PAGINAS[2].results]);
  assert.deepEqual(client.chamadas, [
    { path: SITE, query: { limit: 100 } },
    { path: SITE, query: { limit: 100, after: '100' } },
    { path: SITE, query: { limit: 100, after: '200' } },
  ]);
  assert.deepEqual([itens[0].numeroPagina, itens[100].numeroPagina, itens[249].numeroPagina], [1, 2, 3]);
  assert.ok(itens.every((item) => item.total === 250));
});

test('INV-01: uma resposta sem paging.next termina a listagem', async () => {
  const client = clienteFalso([{ total: 2, results: paginas(1, 2) }, { total: 99, results: paginas(3, 1) }]);
  const itens = await coletar(listAllPages({ client, type: TIPO, pageSize: 100 }));
  assert.deepEqual(itens.map((item) => item.pagina.id), ['1', '2']);
  assert.equal(client.chamadas.length, 1);
});

test('INV-07: um erro na página 2 sobe com numeroPagina = 2, depois de entregar as 100 primeiras', async () => {
  const causa = new HubSpotError('HubSpot respondeu 503 em /x', { status: 503, path: '/x' });
  const client = clienteFalso([TRES_PAGINAS[0], causa]);
  const entregues = [];
  await assert.rejects(async () => {
    for await (const item of listAllPages({ client, type: TIPO, pageSize: 100 })) entregues.push(item.pagina.id);
  }, (erro) => {
    assert.ok(erro instanceof ListagemError);
    assert.equal(erro.numeroPagina, 2);
    assert.equal(erro.tipo, 'site-page');
    assert.equal(erro.cause, causa);
    assert.match(erro.message, /site-page.*página 2.*503/);
    return true;
  });
  assert.deepEqual(entregues, paginas(1, 100).map((p) => p.id));
});
