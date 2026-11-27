import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run as amostras } from '../../scripts/fase0/amostras.js';
import { run as pagina } from '../../scripts/fase0/pagina.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';
import { createAdapter } from '../../src/extract/adapters/cms-page.js';

const SITE = '/cms/pages/2026-09/site-pages';
const LANDING = '/cms/pages/2026-09/landing-pages';
const TIPOS = [
  createAdapter({ id: 'site-page', label: 'Site page', basePath: SITE }),
  createAdapter({ id: 'landing-page', label: 'Landing page', basePath: LANDING }),
];

let dataDir;
beforeEach(() => { dataDir = mkdtempSync(join(tmpdir(), 'cmd-')); });
afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

const erroHubSpot = (status, path, body) => new HubSpotError(`HubSpot respondeu ${status} em ${path}: ${body?.message}`, { status, body, path });

// rotas: caminho → corpo (200) ou Error lançado. Caminho sem rota responde 404, como a API.
function clienteFalso(rotas = {}) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path) => {
      chamadas.push(path);
      const resposta = rotas[path] ?? erroHubSpot(404, path, { message: 'not found' });
      if (resposta instanceof Error) throw resposta;
      return { status: 200, headers: new Headers(), body: resposta };
    },
  };
}

async function executar(run, client, argv = []) {
  const saida = [];
  const erros = [];
  const codigo = await run(argv, {
    client, contentTypes: TIPOS, dataDir, out: (linha) => saida.push(linha), err: (linha) => erros.push(linha),
  });
  return { codigo, saida, erros };
}

const arquivos = (sub) => (existsSync(join(dataDir, 'raw', sub)) ? readdirSync(join(dataDir, 'raw', sub)).sort() : []);

const ROTAS_AMOSTRAS = {
  [SITE]: { results: [{ id: '101', name: 'Home' }] },
  [`${SITE}/101`]: { id: '101', name: 'Home' },
  [LANDING]: { results: [{ id: '201', name: 'Oferta' }] },
  [`${LANDING}/201`]: { id: '201', name: 'Oferta' },
};

test('AMO-01: sem falhas, salva a listagem e a página de cada tipo e sai com 0', async () => {
  const { codigo, saida } = await executar(amostras, clienteFalso(ROTAS_AMOSTRAS));
  assert.equal(codigo, 0);
  assert.deepEqual(arquivos('amostras'), ['landing-page-201.json', 'landing-page-lista.json', 'site-page-101.json', 'site-page-lista.json']);
  assert.equal(saida.length, 4);
  assert.ok(saida.every((linha) => linha.startsWith('salvo: ')));
});

test('AMO-04: um tipo com erro imprime o erro sem o corpo, mantém os demais arquivos e sai com 1', async () => {
  const falha = erroHubSpot(500, LANDING, { message: 'internal error', detalhe: 'corpo-que-nao-pode-vazar' });
  const { codigo, saida } = await executar(amostras, clienteFalso({ ...ROTAS_AMOSTRAS, [LANDING]: falha }));
  assert.equal(codigo, 1);
  assert.deepEqual(arquivos('amostras'), ['site-page-101.json', 'site-page-lista.json']);
  assert.equal(saida.at(-1), `landing-page: FALHOU (500): ${falha.message}`);
  assert.ok(!saida.join('\n').includes('corpo-que-nao-pode-vazar'));
});

test('amostras: argumento inesperado mostra o uso e sai com 1, sem chamar a API', async () => {
  const client = clienteFalso(ROTAS_AMOSTRAS);
  const { codigo, erros } = await executar(amostras, client, ['101']);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.match(erros.join('\n'), /Uso: npm run fase0:amostras/);
});

test('PAG-01: com --tipo, busca só nesse tipo e salva em paginas/<tipo>-<id>.json', async () => {
  const client = clienteFalso({ [`${LANDING}/201`]: { id: '201', name: 'Oferta' } });
  const { codigo, saida } = await executar(pagina, client, ['201', '--tipo', 'landing-page']);
  assert.equal(codigo, 0);
  assert.deepEqual(client.chamadas, [`${LANDING}/201`]);
  assert.deepEqual(arquivos('paginas'), ['landing-page-201.json']);
  assert.match(saida[0], /^salvo: landing-page 201 "Oferta" → /);
});

test('PAG-04: ID que não é só dígitos é rejeitado sem chamar a API', async () => {
  const client = clienteFalso();
  const { codigo, saida } = await executar(pagina, client, ['abc', '12/../3']);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.deepEqual(saida, ['ID de página inválido: "abc" (use só dígitos)', 'ID de página inválido: "12/../3" (use só dígitos)']);
});

test('TIP-04: --tipo não registrado sai com 1 e lista os tipos válidos, sem chamar a API', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(pagina, client, ['111', '--tipo', 'blog-post']);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.match(erros.join('\n'), /blog-post.*Tipos válidos: site-page, landing-page/);
});

test('PAG-05 e PAG-03: com vários IDs, segue depois de uma falha, imprime o não encontrado e sai com 1', async () => {
  const client = clienteFalso({
    [`${SITE}/111`]: { id: '111', name: 'A' },
    [`${LANDING}/222`]: { id: '222', name: 'B' },
  });
  const { codigo, saida } = await executar(pagina, client, ['111', '999', '222']);
  assert.equal(codigo, 1);
  assert.deepEqual(arquivos('paginas'), ['landing-page-222.json', 'site-page-111.json']);
  assert.equal(saida[1], 'Página 999 não encontrada em: site-page, landing-page');
  assert.match(saida[2], /^salvo: landing-page 222 "B" → /);
});

test('PAG-05: todos os IDs salvos sai com 0', async () => {
  const client = clienteFalso({ [`${SITE}/111`]: { id: '111' }, [`${SITE}/333`]: { id: '333' } });
  const { codigo, saida } = await executar(pagina, client, ['111', '333']);
  assert.equal(codigo, 0);
  assert.equal(saida.length, 2);
});

test('PAG-02: um erro diferente de 404 interrompe a busca daquele ID e aparece sem o corpo', async () => {
  const falha = erroHubSpot(403, `${SITE}/111`, { message: 'proibido', detalhe: 'corpo-que-nao-pode-vazar' });
  const client = clienteFalso({ [`${SITE}/111`]: falha, [`${LANDING}/111`]: { id: '111' } });
  const { codigo, saida } = await executar(pagina, client, ['111']);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, [`${SITE}/111`]);
  assert.deepEqual(saida, [`111: FALHOU (403): ${falha.message}`]);
});

test('pagina: sem nenhum ID mostra o uso e sai com 1', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(pagina, client, []);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.match(erros.join('\n'), /Uso: npm run fase0:pagina -- <id>/);
});
