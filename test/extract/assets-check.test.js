import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssetsChecker, encodeSourcePath, saveCheck } from '../../src/extract/assets-check.js';
import { HubSpotError, NetworkError } from '../../src/core/hubspot-client.js';

const METADATA = '/cms/source-code/2026-09/{environment}/metadata/{path}';
const CAMINHO = 'Cortex Intelligence/templates/home.html';
const URL_ESPERADA = '/cms/source-code/2026-09/published/metadata/Cortex%20Intelligence/templates/home.html';

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'src-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Cada chamada consome a próxima resposta: um corpo (200) ou um Error lançado.
function clienteFalso(...respostas) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path) => {
      chamadas.push(path);
      const resposta = respostas[Math.min(chamadas.length - 1, respostas.length - 1)];
      if (resposta instanceof Error) throw resposta;
      return { status: 200, headers: new Headers(), body: resposta };
    },
  };
}

const erro = (status, body) => new HubSpotError(`HubSpot respondeu ${status}: ${body?.message}`, { status, body, path: URL_ESPERADA });

test('SRC-01: codifica cada segmento, preserva as barras e remove a barra inicial', () => {
  assert.equal(encodeSourcePath(CAMINHO), 'Cortex%20Intelligence/templates/home.html');
  assert.equal(encodeSourcePath('/Cortex/módulos/olá mundo.module'), 'Cortex/m%C3%B3dulos/ol%C3%A1%20mundo.module');
  assert.equal(encodeSourcePath('a?b/c#d'), 'a%3Fb/c%23d');
});

test('SRC-01: chama GET no template metadataPath com o ambiente e o caminho codificado', async () => {
  const client = clienteFalso({ name: 'home.html' });
  await createAssetsChecker({ client, metadataPath: METADATA }).check(`/${CAMINHO}`, 'published');
  assert.deepEqual(client.chamadas, [URL_ESPERADA]);
});

test('SRC-02: 200 devolve existe true, com status e corpo bruto', async () => {
  const corpo = { name: 'home.html', folder: false, updatedAt: 1700000000000 };
  const resultado = await createAssetsChecker({ client: clienteFalso(corpo), metadataPath: METADATA }).check(CAMINHO, 'published');
  assert.deepEqual(
    { caminho: resultado.caminho, environment: resultado.environment, status: resultado.status, existe: resultado.existe, resposta: resultado.resposta },
    { caminho: CAMINHO, environment: 'published', status: 200, existe: true, resposta: corpo },
  );
});

test('SRC-03: 404 devolve existe false, com o corpo do erro', async () => {
  const corpo = { status: 'error', message: 'not found', category: 'OBJECT_NOT_FOUND' };
  const resultado = await createAssetsChecker({ client: clienteFalso(erro(404, corpo)), metadataPath: METADATA }).check(CAMINHO, 'draft');
  assert.equal(resultado.status, 404);
  assert.equal(resultado.existe, false);
  assert.deepEqual(resultado.resposta, corpo);
});

test('SRC-04: 401, 403 e 5xx devolvem existe null (indeterminado), nunca false', async () => {
  for (const status of [401, 403, 500, 503]) {
    const falha = erro(status, { message: `falha ${status}` });
    const resultado = await createAssetsChecker({ client: clienteFalso(falha), metadataPath: METADATA }).check(CAMINHO, 'published');
    assert.equal(resultado.status, status);
    assert.equal(resultado.existe, null);
    assert.equal(resultado.mensagem, falha.message);
  }
});

test('SRC-04: erro de rede ou timeout devolve existe null e status null', async () => {
  const falha = new NetworkError('GET x falhou (timeout de 30000 ms)', { kind: 'timeout', path: URL_ESPERADA });
  const resultado = await createAssetsChecker({ client: clienteFalso(falha), metadataPath: METADATA }).check(CAMINHO, 'published');
  assert.equal(resultado.status, null);
  assert.equal(resultado.existe, null);
  assert.equal(resultado.mensagem, falha.message);
});

test('SRC-09 (S7): segmento . ou .. vira INDETERMINADO sem chamar a API', async () => {
  for (const caminho of ['../../oauth/v1/x', 'Cortex/./templates/home.html', 'Cortex/templates/..', '/..']) {
    const client = clienteFalso({ name: 'nao-deveria-chegar' });
    const resultado = await createAssetsChecker({ client, metadataPath: METADATA }).check(caminho, 'published');
    assert.deepEqual(client.chamadas, [], caminho);
    assert.equal(resultado.caminho, caminho);
    assert.equal(resultado.status, null);
    assert.equal(resultado.existe, null);
    assert.equal(resultado.resposta, null);
    assert.match(resultado.mensagem, /^Caminho inválido/);
  }
});

test('SRC-09 (S7): pontos dentro do nome continuam válidos', async () => {
  const client = clienteFalso({ name: 'x' });
  await createAssetsChecker({ client, metadataPath: METADATA }).check('Cortex/.config/..parcial.html', 'published');
  assert.deepEqual(client.chamadas, ['/cms/source-code/2026-09/published/metadata/Cortex/.config/..parcial.html']);
});

test('SRC-07: o mesmo ambiente e caminho geram 1 chamada só, inclusive em chamadas simultâneas', async () => {
  const client = clienteFalso({ name: 'home.html' });
  const checker = createAssetsChecker({ client, metadataPath: METADATA });
  const [a, b] = await Promise.all([checker.check(CAMINHO, 'published'), checker.check(CAMINHO, 'published')]);
  const c = await checker.check(CAMINHO, 'published');
  assert.equal(client.chamadas.length, 1);
  assert.equal(a, b);
  assert.equal(a, c);
  await checker.check(CAMINHO, 'draft');
  assert.deepEqual(client.chamadas, [URL_ESPERADA, URL_ESPERADA.replace('/published/', '/draft/')]);
});

test('SRC-05: grava <env>--<caminho-sanitizado>.json só com caminho, environment, status, existe e resposta', async () => {
  const corpo = { message: 'not found' };
  const checker = createAssetsChecker({ client: clienteFalso(erro(404, corpo), { name: 'home.html' }), metadataPath: METADATA });
  const salvoPublished = await saveCheck(await checker.check(CAMINHO, 'published'), dir);
  await saveCheck(await checker.check(CAMINHO, 'draft'), dir);

  assert.equal(salvoPublished.file, join(dir, 'published--Cortex_Intelligence__templates__home.html.json'));
  assert.deepEqual(readdirSync(dir).sort(), [
    'draft--Cortex_Intelligence__templates__home.html.json',
    'published--Cortex_Intelligence__templates__home.html.json',
  ]);
  assert.deepEqual(JSON.parse(readFileSync(salvoPublished.file, 'utf8')), {
    caminho: CAMINHO, environment: 'published', status: 404, existe: false, resposta: corpo,
  });
});
