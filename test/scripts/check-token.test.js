import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../scripts/fase0/check-token.js';
import { HubSpotError, NetworkError } from '../../src/core/hubspot-client.js';
import { createAdapter } from '../../src/extract/adapters/cms-page.js';

const SCRIPT = fileURLToPath(new URL('../../scripts/fase0/check-token.js', import.meta.url));
const TOKEN = 'pat-na1-token-de-teste-0011';
const LISTA_SITE = '/cms/pages/2026-09/site-pages';
const LISTA_LANDING = '/cms/pages/2026-09/landing-pages';
const SONDA_SOURCE = '/cms/source-code/2026-09/published/metadata/%40hubspot';
const TIPOS = [
  createAdapter({ id: 'site-page', label: 'Site page', basePath: LISTA_SITE }),
  createAdapter({ id: 'landing-page', label: 'Landing page', basePath: LISTA_LANDING }),
];
const CONFIG = {
  token: TOKEN,
  hubspot: {
    sourceCode: {
      metadataPath: '/cms/source-code/2026-09/{environment}/metadata/{path}',
      environments: ['published', 'draft'],
      probePath: '@hubspot',
    },
  },
};

const erroHubSpot = (status, body) => new HubSpotError(`HubSpot respondeu ${status} em /x: ${body?.message}`, { status, body, path: '/x' });

// rotas: caminho → corpo (200) ou Error lançado. Caminhos sem rota respondem 200.
function clienteFalso({ inspect = { hubId: 1, scopes: [] }, rotas = {} } = {}) {
  const chamadas = [];
  const responder = (resposta) => {
    if (resposta instanceof Error) throw resposta;
    return { status: 200, headers: new Headers(), body: resposta };
  };
  return {
    chamadas,
    inspectToken: async () => { chamadas.push('inspectToken'); return responder(inspect); },
    get: async (path, query) => {
      chamadas.push(query ? `${path}?${new URLSearchParams(query)}` : path);
      return responder(path in rotas ? rotas[path] : { results: [] });
    },
  };
}

async function executar(client, argv = []) {
  const saida = [];
  const erros = [];
  const codigo = await run(argv, {
    client, contentTypes: TIPOS, config: CONFIG, out: (linha) => saida.push(linha), err: (linha) => erros.push(linha),
  });
  return { codigo, saida, erros };
}

const linhaDe = (saida, inicio) => saida.find((linha) => linha.startsWith(inicio));

test('TOK-01: imprime o hub, o app e os escopos em ordem alfabética, sem o token', async () => {
  const inspect = {
    hubId: 123, appId: 456, userId: 7, tokenKey: TOKEN,
    scopes: ['content', 'cms.source_code.read', 'cms.pages.site_pages.read'],
  };
  const { saida } = await executar(clienteFalso({ inspect }));
  assert.deepEqual(saida.slice(0, 7), [
    'Token (access-token-info): OK',
    '  portal (hub): 123',
    '  app: 456',
    '  escopos (3):',
    '    - cms.pages.site_pages.read',
    '    - cms.source_code.read',
    '    - content',
  ]);
  assert.ok(!saida.join('\n').includes(TOKEN));
});

test('TOK-01: sem appId na resposta, não imprime a linha do app', async () => {
  const { saida } = await executar(clienteFalso({ inspect: { hubId: 123, scopes: ['content'] } }));
  assert.equal(linhaDe(saida, '  app:'), undefined);
  assert.equal(linhaDe(saida, '  portal (hub):'), '  portal (hub): 123');
});

test('TOK-02: sonda cada tipo com limit=1 e a Source Code API no ambiente padrão, e sai com 0 se tudo der OK', async () => {
  const client = clienteFalso();
  const { codigo, saida } = await executar(client);
  assert.deepEqual(client.chamadas, ['inspectToken', `${LISTA_SITE}?limit=1`, `${LISTA_LANDING}?limit=1`, SONDA_SOURCE]);
  assert.deepEqual(saida.slice(saida.indexOf('Sondagens:')), [
    'Sondagens:',
    '  site-page: OK (200)',
    '  landing-page: OK (200)',
    '  source-code (published, @hubspot): OK (200)',
  ]);
  assert.equal(codigo, 0);
});

test('TOK-02 (E5): um 404 na sondagem da Source Code API conta como OK', async () => {
  const { codigo, saida } = await executar(clienteFalso({ rotas: { [SONDA_SOURCE]: erroHubSpot(404, { message: 'not found' }) } }));
  assert.equal(linhaDe(saida, '  source-code'), '  source-code (published, @hubspot): OK (404)');
  assert.equal(codigo, 0);
});

test('TOK-02: um 404 na sondagem de um tipo de página é falha (só a Source Code aceita 404)', async () => {
  const falha = erroHubSpot(404, { message: 'not found' });
  const { codigo, saida } = await executar(clienteFalso({ rotas: { [LISTA_SITE]: falha } }));
  assert.equal(linhaDe(saida, '  site-page:'), `  site-page: FALHOU (404): ${falha.message}`);
  assert.equal(codigo, 1);
});

test('TOK-03 e TOK-05: se o inspectToken falha, imprime status e mensagem, segue com as sondagens e o código depende só delas', async () => {
  const falha = erroHubSpot(400, { message: 'token de outro tipo' });
  const client = clienteFalso({ inspect: falha });
  const { codigo, saida } = await executar(client);
  assert.equal(saida[0], `Token (access-token-info): FALHOU (400): ${falha.message}`);
  assert.equal(client.chamadas.length, 4);
  assert.equal(codigo, 0);
});

test('TOK-04: um 401 imprime "Token inválido ou expirado (401)" com a mensagem do HubSpot', async () => {
  const falha = erroHubSpot(401, { message: 'Authentication credentials not found' });
  const { codigo, saida } = await executar(clienteFalso({ inspect: falha, rotas: { [LISTA_SITE]: falha } }));
  const esperado = `FALHOU (401): Token inválido ou expirado (401) — ${falha.message}`;
  assert.equal(saida[0], `Token (access-token-info): ${esperado}`);
  assert.equal(linhaDe(saida, '  site-page:'), `  site-page: ${esperado}`);
  assert.equal(codigo, 1);
});

test('TOK-02: um 403 com escopos exigidos em errors[].context lista os escopos e sai com 1', async () => {
  const falha = erroHubSpot(403, {
    message: 'This app hasn\'t been granted all required scopes',
    category: 'MISSING_SCOPES',
    errors: [{ message: 'One or more of the following scopes are required.', context: { requiredGranularScopes: ['cms.pages.site_pages.read', 'cms.knowledge_base.articles.read'] } }],
  });
  const { codigo, saida } = await executar(clienteFalso({ rotas: { [LISTA_SITE]: falha } }));
  assert.equal(
    linhaDe(saida, '  site-page:'),
    `  site-page: FALHOU (403): ${falha.message} (escopos exigidos: cms.knowledge_base.articles.read, cms.pages.site_pages.read)`,
  );
  assert.equal(codigo, 1);
});

test('TOK-05: um 5xx na Source Code ou um timeout num tipo fazem o comando sair com 1', async () => {
  const timeout = new NetworkError(`GET ${LISTA_LANDING}?limit=1 falhou (timeout de 30000 ms)`, { kind: 'timeout', path: LISTA_LANDING });
  const falha500 = erroHubSpot(500, { message: 'internal error' });
  const { codigo, saida } = await executar(clienteFalso({ rotas: { [LISTA_LANDING]: timeout, [SONDA_SOURCE]: falha500 } }));
  assert.equal(linhaDe(saida, '  landing-page:'), `  landing-page: FALHOU (timeout): ${timeout.message}`);
  assert.equal(linhaDe(saida, '  source-code'), `  source-code (published, @hubspot): FALHOU (500): ${falha500.message}`);
  assert.equal(codigo, 1);
});

test('S5: o corpo do erro nunca é impresso, só status, mensagem e escopos', async () => {
  const falha = erroHubSpot(403, { message: 'proibido', correlationId: 'abc', detalhe: 'conteudo-da-pagina-que-nao-pode-vazar' });
  const { saida } = await executar(clienteFalso({ rotas: { [LISTA_SITE]: falha } }));
  assert.ok(!saida.join('\n').includes('conteudo-da-pagina-que-nao-pode-vazar'));
});

test('argumento inesperado mostra o uso e sai com 1, sem chamar a API', async () => {
  const client = clienteFalso();
  const { codigo, saida, erros } = await executar(client, ['--tipo', 'site-page']);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.deepEqual(saida, []);
  assert.match(erros.join('\n'), /Uso: npm run fase0:check-token/);
});

test('CFG-02: executado direto sem .env, imprime a mensagem e sai com 1', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'tok-'));
  try {
    const resultado = spawnSync(process.execPath, [SCRIPT], { cwd: pasta, encoding: 'utf8' });
    assert.equal(resultado.status, 1);
    assert.equal(resultado.stdout, '');
    assert.equal(resultado.stderr, 'HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.\n');
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
