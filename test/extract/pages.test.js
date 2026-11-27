import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  fetchSamples, fetchPageById, formatSavedLine, PageNotFoundError, InvalidPageIdError,
} from '../../src/extract/pages.js';
import { UnknownContentTypeError } from '../../src/extract/content-types.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';
import { createAdapter } from '../../src/extract/adapters/cms-page.js';

const SITE = '/cms/pages/2026-09/site-pages';
const LANDING = '/cms/pages/2026-09/landing-pages';
const TIPOS = [
  createAdapter({ id: 'site-page', label: 'Site page', basePath: SITE }),
  createAdapter({ id: 'landing-page', label: 'Landing page', basePath: LANDING }),
];
// Corpo com acentos, null, aninhamento e um marcador que nunca pode ir para o stdout.
const PAGINA_SITE = {
  id: '101', name: 'Início', language: 'pt-br', translatedFromId: null,
  layoutSections: { dnd_area: { rows: [{ 0: { params: { html: '<p>CONTEUDO-SECRETO</p>' } } }] } },
};
const PAGINA_LANDING = { id: '201', name: 'Oferta', widgets: { hero: { body: { titulo: 'Olá' } } } };

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pages-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const erroHubSpot = (status, path) => new HubSpotError(`HubSpot respondeu ${status} em ${path}`, { status, path });

// Rotas: corpo devolvido com 200, ou um Error lançado. Rota ausente = 404.
function clienteFalso(rotas) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path, query) => {
      chamadas.push({ path, query });
      const rota = rotas[path];
      if (rota instanceof Error) throw rota;
      if (rota === undefined) throw erroHubSpot(404, path);
      return { status: 200, headers: new Headers(), body: rota };
    },
  };
}

const lerTexto = (arquivo) => readFileSync(arquivo, 'utf8');
const formatoAmo02 = (corpo) => JSON.stringify(corpo, null, 2) + '\n';

test('AMO-01: para cada tipo, lista com limit=1, busca o primeiro item pelo ID, na ordem dos tipos', async () => {
  const client = clienteFalso({
    [SITE]: { total: 1, results: [PAGINA_SITE] }, [`${SITE}/101`]: PAGINA_SITE,
    [LANDING]: { total: 1, results: [PAGINA_LANDING] }, [`${LANDING}/201`]: PAGINA_LANDING,
  });
  await fetchSamples({ client, types: TIPOS, outDir: dir, out: () => {} });
  assert.deepEqual(client.chamadas, [
    { path: SITE, query: { limit: 1 } }, { path: `${SITE}/101`, query: undefined },
    { path: LANDING, query: { limit: 1 } }, { path: `${LANDING}/201`, query: undefined },
  ]);
});

test('AMO-01/AMO-02: grava <tipo>-lista.json e <tipo>-<id>.json com o corpo exato, indentado com 2 espaços', async () => {
  const lista = { total: 1, results: [PAGINA_SITE], paging: { next: { after: '1' } } };
  const client = clienteFalso({ [SITE]: lista, [`${SITE}/101`]: PAGINA_SITE });
  const { saved, failures } = await fetchSamples({ client, types: [TIPOS[0]], outDir: dir, out: () => {} });

  assert.equal(lerTexto(join(dir, 'site-page-lista.json')), formatoAmo02(lista));
  assert.equal(lerTexto(join(dir, 'site-page-101.json')), formatoAmo02(PAGINA_SITE));
  assert.deepEqual(JSON.parse(lerTexto(join(dir, 'site-page-101.json'))), PAGINA_SITE);
  assert.deepEqual(saved.map((s) => [s.type, s.id, s.name, s.file, s.bytes]), [
    ['site-page', 'lista', undefined, join(dir, 'site-page-lista.json'), Buffer.byteLength(formatoAmo02(lista))],
    ['site-page', '101', 'Início', join(dir, 'site-page-101.json'), Buffer.byteLength(formatoAmo02(PAGINA_SITE))],
  ]);
  assert.deepEqual(failures, []);
});

test('AMO-03: tipo sem páginas imprime "<tipo>: nenhuma página encontrada" e segue para o próximo', async () => {
  const client = clienteFalso({
    [SITE]: { total: 0, results: [] },
    [LANDING]: { total: 1, results: [PAGINA_LANDING] }, [`${LANDING}/201`]: PAGINA_LANDING,
  });
  const linhas = [];
  const { saved } = await fetchSamples({ client, types: TIPOS, outDir: dir, out: (l) => linhas.push(l) });

  assert.ok(linhas.includes('site-page: nenhuma página encontrada'));
  assert.deepEqual(readdirSync(dir).sort(), ['landing-page-201.json', 'landing-page-lista.json', 'site-page-lista.json']);
  assert.deepEqual(saved.map((s) => `${s.type}-${s.id}`), ['site-page-lista', 'landing-page-lista', 'landing-page-201']);
});

test('AMO-04: a falha de um tipo entra em failures, não impede os outros e mantém os arquivos salvos', async () => {
  const falha = erroHubSpot(403, SITE);
  const client = clienteFalso({
    [SITE]: falha,
    [LANDING]: { total: 1, results: [PAGINA_LANDING] }, [`${LANDING}/201`]: PAGINA_LANDING,
  });
  const { saved, failures } = await fetchSamples({ client, types: TIPOS, outDir: dir, out: () => {} });

  assert.equal(failures.length, 1);
  assert.equal(failures[0].type, 'site-page');
  assert.equal(failures[0].error, falha);
  assert.deepEqual(saved.map((s) => `${s.type}-${s.id}`), ['landing-page-lista', 'landing-page-201']);
  assert.equal(lerTexto(join(dir, 'landing-page-201.json')), formatoAmo02(PAGINA_LANDING));
});

test('S3: ID inválido vindo da listagem entra em failures, sem chamar a API nem gravar fora da pasta', async () => {
  const client = clienteFalso({ [SITE]: { total: 1, results: [{ id: '../../oauth/v1/x', name: 'x' }] } });
  const { saved, failures } = await fetchSamples({ client, types: [TIPOS[0]], outDir: dir, out: () => {} });

  assert.deepEqual(client.chamadas, [{ path: SITE, query: { limit: 1 } }]);
  assert.equal(failures.length, 1);
  assert.ok(failures[0].error instanceof InvalidPageIdError);
  assert.deepEqual(saved.map((s) => s.id), ['lista']);
  assert.deepEqual(readdirSync(dir), ['site-page-lista.json']);
});

test('AMO-05: formatSavedLine traz só tipo, ID, nome, arquivo e bytes', () => {
  assert.equal(
    formatSavedLine({ type: 'site-page', id: '101', name: 'Início', file: 'data/raw/amostras/site-page-101.json', bytes: 2048 }),
    'salvo: site-page 101 "Início" → data/raw/amostras/site-page-101.json (2048 bytes)',
  );
  assert.equal(
    formatSavedLine({ type: 'site-page', id: 'lista', file: 'data/raw/amostras/site-page-lista.json', bytes: 512 }),
    'salvo: site-page lista → data/raw/amostras/site-page-lista.json (512 bytes)',
  );
});

test('AMO-05: o stdout das amostras tem uma linha por arquivo salvo e nenhum conteúdo do JSON', async () => {
  const client = clienteFalso({ [SITE]: { total: 1, results: [PAGINA_SITE] }, [`${SITE}/101`]: PAGINA_SITE });
  const linhas = [];
  const { saved } = await fetchSamples({ client, types: [TIPOS[0]], outDir: dir, out: (l) => linhas.push(l) });

  assert.deepEqual(linhas, saved.map(formatSavedLine));
  assert.ok(!linhas.join('\n').includes('CONTEUDO-SECRETO'));
  assert.ok(!linhas.join('\n').includes('pt-br'));
});

test('PAG-01: com tipo, chama só o byIdPath desse tipo e grava <tipo>-<id>.json no formato do AMO-02', async () => {
  const client = clienteFalso({ [`${LANDING}/201`]: PAGINA_LANDING });
  const resultado = await fetchPageById({ client, types: TIPOS, id: '201', typeId: 'landing-page', outDir: dir });

  assert.deepEqual(client.chamadas, [{ path: `${LANDING}/201`, query: undefined }]);
  const arquivo = join(dir, 'landing-page-201.json');
  assert.equal(lerTexto(arquivo), formatoAmo02(PAGINA_LANDING));
  assert.deepEqual(resultado, {
    type: 'landing-page', id: '201', name: 'Oferta', file: arquivo, bytes: Buffer.byteLength(formatoAmo02(PAGINA_LANDING)),
  });
});

test('PAG-02: sem tipo, um 404 passa para o próximo tipo, e grava no primeiro que responder 200', async () => {
  const client = clienteFalso({ [`${LANDING}/201`]: PAGINA_LANDING });
  const resultado = await fetchPageById({ client, types: TIPOS, id: '201', outDir: dir });

  assert.deepEqual(client.chamadas.map((c) => c.path), [`${SITE}/201`, `${LANDING}/201`]);
  assert.equal(resultado.type, 'landing-page');
  assert.deepEqual(readdirSync(dir), ['landing-page-201.json']);
});

test('PAG-02: sem tipo, um erro diferente de 404 interrompe a busca e é repassado', async () => {
  const falha = erroHubSpot(500, `${SITE}/201`);
  const client = clienteFalso({ [`${SITE}/201`]: falha, [`${LANDING}/201`]: PAGINA_LANDING });

  await assert.rejects(fetchPageById({ client, types: TIPOS, id: '201', outDir: dir }), (e) => e === falha);
  assert.deepEqual(client.chamadas.map((c) => c.path), [`${SITE}/201`]);
  assert.deepEqual(readdirSync(dir), []);
});

test('PAG-03: ID não encontrado em nenhum tipo lança PageNotFoundError com a lista de tipos', async () => {
  const client = clienteFalso({});
  await assert.rejects(fetchPageById({ client, types: TIPOS, id: '999', outDir: dir }), (e) =>
    e instanceof PageNotFoundError && e.message === 'Página 999 não encontrada em: site-page, landing-page');
  await assert.rejects(fetchPageById({ client, types: TIPOS, id: '999', typeId: 'site-page', outDir: dir }), (e) =>
    e instanceof PageNotFoundError && e.message === 'Página 999 não encontrada em: site-page');
});

test('PAG-04/S3: ID que não é só dígitos é rejeitado sem chamar a API', async () => {
  const client = clienteFalso({});
  for (const id of ['abc', '12a', '1/../2', '', ' 12']) {
    await assert.rejects(fetchPageById({ client, types: TIPOS, id, outDir: dir }), InvalidPageIdError);
  }
  assert.deepEqual(client.chamadas, []);
});

test('TIP-04: tipo desconhecido em fetchPageById lança UnknownContentTypeError sem chamar a API', async () => {
  const client = clienteFalso({});
  await assert.rejects(fetchPageById({ client, types: TIPOS, id: '1', typeId: 'blog-post', outDir: dir }), UnknownContentTypeError);
  assert.deepEqual(client.chamadas, []);
});
