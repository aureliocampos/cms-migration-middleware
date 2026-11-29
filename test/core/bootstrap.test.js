import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCommand } from '../../src/core/bootstrap.js';

const MENSAGEM_CFG02 = 'HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.';
const TOKEN = 'pat-na1-token-de-teste-0002';
const CONFIG_REAL = fileURLToPath(new URL('../../config/', import.meta.url));
let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'boot-'));
  mkdirSync(join(root, 'config'));
  for (const arquivo of ['hubspot.json', 'content-types.json']) {
    copyFileSync(join(CONFIG_REAL, arquivo), join(root, 'config', arquivo));
  }
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  process.exitCode = undefined;
});

for (const [caso, env] of [['sem .env', null], ['com a variável vazia', 'HUBSPOT_TOKEN_SANDBOX=\n']]) {
  test(`CFG-02: ${caso}, imprime a mensagem, sai com 1 e não chama a rede nem o comando`, async (t) => {
    if (env !== null) writeFileSync(join(root, '.env'), env);
    const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('rede não deveria ser chamada'); });
    const stderr = t.mock.method(process.stderr, 'write', () => true);
    const run = t.mock.fn(async () => 0);

    const codigo = await runCommand(run, { argv: [], root });

    assert.equal(codigo, 1);
    assert.equal(process.exitCode, 1);
    assert.deepEqual(stderr.mock.calls.map((c) => c.arguments[0]), [`${MENSAGEM_CFG02}\n`]);
    assert.equal(run.mock.callCount(), 0);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('com token, o run recebe argv e um ctx completo, e o código devolvido vira o código de saída', async (t) => {
  writeFileSync(join(root, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{}', {
    status: 200, headers: { 'content-type': 'application/json' },
  }));
  t.mock.method(process.stderr, 'write', () => true);
  let recebido;
  const run = async (argv, ctx) => {
    recebido = { argv, ctx };
    await ctx.client.get('/cms/pages/2026-09/site-pages');
    return 3;
  };

  const codigo = await runCommand(run, { argv: ['123', '--tipo', 'site-page'], root });

  assert.equal(codigo, 3);
  assert.equal(process.exitCode, 3);
  const { argv, ctx } = recebido;
  assert.deepEqual(argv, ['123', '--tipo', 'site-page']);
  assert.equal(ctx.config.token, TOKEN);
  assert.equal(ctx.dataDir, join(root, 'data'));
  assert.deepEqual(ctx.contentTypes.map((tipo) => tipo.id), ['site-page', 'landing-page']);
  assert.equal(ctx.logger.mask(`token ${TOKEN}`), 'token ***');
  const stdout = t.mock.method(process.stdout, 'write', () => true);
  ctx.out('resultado');
  stdout.mock.restore();
  assert.deepEqual(stdout.mock.calls.map((c) => c.arguments[0]), ['resultado\n']);
  // O cliente usa a baseUrl da config e o token do .env.
  const [url, opcoes] = fetch.mock.calls[0].arguments;
  assert.equal(String(url), 'https://api.hubapi.com/cms/pages/2026-09/site-pages');
  assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`);
});

// Fase 1 (CLI-02): transform e report usam requireToken false e não cobram o token.
test('CLI-02: com requireToken false e sem .env, o run roda, o ctx traz a migracao e não tem cliente', async (t) => {
  copyFileSync(join(CONFIG_REAL, 'migracao.json'), join(root, 'config', 'migracao.json'));
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('rede não deveria ser chamada'); });
  const stderr = t.mock.method(process.stderr, 'write', () => true);
  let recebido;
  const run = async (_argv, ctx) => { recebido = ctx; return 0; };

  const codigo = await runCommand(run, { argv: [], root, requireToken: false });

  assert.equal(codigo, 0);
  assert.equal(recebido.config.token, undefined);
  assert.equal(recebido.client, null);
  assert.equal(recebido.migracao.temaNovo, 'cortex');
  assert.deepEqual(recebido.migracao.temasNativos, ['@hubspot', '@marketplace']);
  assert.equal(stderr.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test('A1: migracao.json inválido vira mensagem de ConfigError e código 1 quando o comando lê a migracao', async (t) => {
  writeFileSync(join(root, 'config', 'migracao.json'), JSON.stringify({ temasNativos: ['@hubspot'] }));
  const stderr = t.mock.method(process.stderr, 'write', () => true);
  const run = t.mock.fn(async (_argv, ctx) => ctx.migracao.temaNovo.length);

  const codigo = await runCommand(run, { argv: [], root, requireToken: false });

  assert.equal(codigo, 1);
  assert.equal(run.mock.callCount(), 1);
  assert.deepEqual(stderr.mock.calls.map((c) => c.arguments[0]), ['config/migracao.json: "temaNovo" deve ser um texto não vazio.\n']);
});

// Fase 2 (SEG-02, AGT-06): a chave da Claude API só é exigida com requireAnthropicKey, e o logger a mascara.
const CHAVE = 'sk-ant-chave-sintetica-de-teste-0003';

test('AGT-06: sem requireAnthropicKey e sem a chave no .env, o comando roda', async (t) => {
  writeFileSync(join(root, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  t.mock.method(process.stderr, 'write', () => true);
  const run = t.mock.fn(async (_argv, ctx) => (ctx.config.anthropicKey === undefined ? 0 : 9));

  assert.equal(await runCommand(run, { argv: [], root }), 0);
  assert.equal(run.mock.callCount(), 1);
});

test('SEG-02: com requireAnthropicKey e sem a chave, imprime a mensagem, sai com 1 e não roda o comando', async (t) => {
  writeFileSync(join(root, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  const stderr = t.mock.method(process.stderr, 'write', () => true);
  const run = t.mock.fn(async () => 0);

  const codigo = await runCommand(run, { argv: [], root, requireToken: false, requireAnthropicKey: true });

  assert.equal(codigo, 1);
  assert.equal(run.mock.callCount(), 0);
  assert.deepEqual(stderr.mock.calls.map((c) => c.arguments[0]),
    ['ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.\n']);
});

test('SEG-02: com requireAnthropicKey, o ctx traz a chave e o logger mascara a chave e o token', async (t) => {
  writeFileSync(join(root, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\nANTHROPIC_API_KEY=${CHAVE}\n`);
  t.mock.method(process.stderr, 'write', () => true);
  let recebido;
  const run = async (_argv, ctx) => { recebido = ctx; return 0; };

  assert.equal(await runCommand(run, { argv: [], root, requireAnthropicKey: true }), 0);
  assert.equal(recebido.config.anthropicKey, CHAVE);
  assert.equal(recebido.logger.mask(`chave ${CHAVE} token ${TOKEN}`), 'chave *** token ***');
});

test('MAP-07: sem token, o ctx traz o configDir da raiz, onde o aprovar-mapas grava os mapas', async (t) => {
  t.mock.method(process.stderr, 'write', () => true);
  let recebido;
  await runCommand(async (_argv, ctx) => { recebido = ctx; return 0; }, { argv: [], root, requireToken: false });
  assert.equal(recebido.configDir, join(root, 'config'));
  assert.equal(recebido.dataDir, join(root, 'data'));
});
