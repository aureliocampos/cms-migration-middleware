import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, ConfigError } from '../../src/core/config.js';

const MENSAGEM_CFG02 = 'HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.';
const TOKEN = 'pat-na1-token-de-teste-0001';
let dir;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cfg-'));
  mkdirSync(join(dir, 'config'));
  writeFileSync(join(dir, 'config', 'hubspot.json'), JSON.stringify({ baseUrl: 'https://api.hubapi.com' }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const carregar = () => loadConfig({ envPath: join(dir, '.env'), configDir: join(dir, 'config') });

test('CFG-01: carrega o token do .env e a config do HubSpot', () => {
  writeFileSync(join(dir, '.env'), `# comentário\nHUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  const config = carregar();
  assert.equal(config.token, TOKEN);
  assert.equal(config.hubspot.baseUrl, 'https://api.hubapi.com');
});

test('CFG-01: não escreve nada no stdout nem no stderr ao carregar', (t) => {
  writeFileSync(join(dir, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  const out = t.mock.method(process.stdout, 'write');
  const err = t.mock.method(process.stderr, 'write');
  carregar();
  assert.equal(out.mock.callCount(), 0);
  assert.equal(err.mock.callCount(), 0);
});

test('CFG-02: sem .env lança ConfigError com a mensagem exata', () => {
  assert.throws(carregar, (e) => e instanceof ConfigError && e.message === MENSAGEM_CFG02);
});

test('CFG-02: variável vazia lança ConfigError com a mensagem exata', () => {
  writeFileSync(join(dir, '.env'), 'HUBSPOT_TOKEN_SANDBOX=\n');
  assert.throws(carregar, (e) => e instanceof ConfigError && e.message === MENSAGEM_CFG02);
});

test('CFG-02: variável ausente lança ConfigError com a mensagem exata', () => {
  writeFileSync(join(dir, '.env'), 'OUTRA_VARIAVEL=x\n');
  assert.throws(carregar, (e) => e instanceof ConfigError && e.message === MENSAGEM_CFG02);
});
