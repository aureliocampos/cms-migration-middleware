import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, loadMigracao, loadAgente, ConfigError } from '../../src/core/config.js';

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

// Fase 1 (CLI-02): transform e report rodam sem token.
const carregarSemToken = () => loadConfig({ envPath: join(dir, '.env'), configDir: join(dir, 'config'), requireToken: false });

test('CLI-02: sem .env, requireToken false devolve a config do HubSpot sem o token', () => {
  const config = carregarSemToken();
  assert.equal(config.token, undefined);
  assert.equal(config.hubspot.baseUrl, 'https://api.hubapi.com');
});

test('CLI-02: com requireToken false e token no .env, o token continua sendo lido', () => {
  writeFileSync(join(dir, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  assert.equal(carregarSemToken().token, TOKEN);
});

// A1 e E2: config/migracao.json.
const escreverMigracao = (conteudo) => writeFileSync(join(dir, 'config', 'migracao.json'), JSON.stringify(conteudo));
const MIGRACAO_VALIDA = { temaNovo: 'cortex', temasNativos: ['@hubspot', '@marketplace'], ambienteSourceCode: 'published' };

test('A1: loadMigracao devolve temaNovo, temasNativos e ambienteSourceCode', () => {
  escreverMigracao(MIGRACAO_VALIDA);
  assert.deepEqual(loadMigracao({ configDir: join(dir, 'config') }), MIGRACAO_VALIDA);
});

test('A1: migracao.json sem temaNovo lança ConfigError com a mensagem clara', () => {
  escreverMigracao({ temasNativos: ['@hubspot'], ambienteSourceCode: 'published' });
  assert.throws(
    () => loadMigracao({ configDir: join(dir, 'config') }),
    (e) => e instanceof ConfigError && e.message === 'config/migracao.json: "temaNovo" deve ser um texto não vazio.',
  );
});

test('E2: migracao.json com temasNativos que não é lista de textos lança ConfigError', () => {
  escreverMigracao({ ...MIGRACAO_VALIDA, temasNativos: '@hubspot' });
  assert.throws(
    () => loadMigracao({ configDir: join(dir, 'config') }),
    (e) => e instanceof ConfigError && e.message === 'config/migracao.json: "temasNativos" deve ser uma lista de textos.',
  );
});

test('A1: o config/migracao.json do repositório tem temaNovo cortex e temasNativos @hubspot e @marketplace', () => {
  const real = loadMigracao({ configDir: join(import.meta.dirname, '..', '..', 'config') });
  assert.deepEqual(real, MIGRACAO_VALIDA);
});

// Fase 2 (SEG-02, AGT-06): a chave da Claude API só é exigida quando pedida (layout --agente).
const MENSAGEM_CHAVE = 'ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.';
const CHAVE = 'sk-ant-chave-sintetica-de-teste-0001';
const carregarComChave = () => loadConfig({ envPath: join(dir, '.env'), configDir: join(dir, 'config'), requireAnthropicKey: true });

test('AGT-06: sem ANTHROPIC_API_KEY, loadConfig() funciona e não traz a chave', () => {
  writeFileSync(join(dir, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`);
  const config = carregar();
  assert.equal(config.token, TOKEN);
  assert.ok(!Object.hasOwn(config, 'anthropicKey'));
});

test('AGT-06: com a chave no .env mas sem o pedido, loadConfig() não lê a chave', () => {
  writeFileSync(join(dir, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\nANTHROPIC_API_KEY=${CHAVE}\n`);
  assert.ok(!Object.hasOwn(carregar(), 'anthropicKey'));
});

for (const [caso, env] of [['ausente', `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\n`], ['vazia', `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\nANTHROPIC_API_KEY=\n`]]) {
  test(`SEG-02: com requireAnthropicKey e a chave ${caso}, lança ConfigError com a mensagem clara`, () => {
    writeFileSync(join(dir, '.env'), env);
    assert.throws(carregarComChave, (e) => e instanceof ConfigError && e.message === MENSAGEM_CHAVE);
  });
}

test('SEG-02: com requireAnthropicKey e a chave no .env, devolve a chave junto do token', () => {
  writeFileSync(join(dir, '.env'), `HUBSPOT_TOKEN_SANDBOX=${TOKEN}\nANTHROPIC_API_KEY=${CHAVE}\n`);
  const config = carregarComChave();
  assert.equal(config.anthropicKey, CHAVE);
  assert.equal(config.token, TOKEN);
});

// ADR-011: config/agente.json.
const escreverAgente = (conteudo) => writeFileSync(join(dir, 'config', 'agente.json'), JSON.stringify(conteudo));
const AGENTE_VALIDO = { modelo: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: 'default' };
const carregarAgente = () => loadAgente({ configDir: join(dir, 'config') });

test('ADR-011: loadAgente devolve modelo, effort, maxTokens e fallbacks', () => {
  escreverAgente(AGENTE_VALIDO);
  assert.deepEqual(carregarAgente(), AGENTE_VALIDO);
});

test('ADR-011: loadAgente aceita fallbacks null e cada effort permitido', () => {
  for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) {
    escreverAgente({ ...AGENTE_VALIDO, effort, fallbacks: null });
    assert.deepEqual(carregarAgente(), { ...AGENTE_VALIDO, effort, fallbacks: null });
  }
});

const AGENTE_INVALIDO = [
  ['modelo ausente', { modelo: undefined }, '"modelo" deve ser um texto não vazio.'],
  ['modelo vazio', { modelo: '  ' }, '"modelo" deve ser um texto não vazio.'],
  ['effort fora da lista', { effort: 'medio' }, '"effort" deve ser um destes: low, medium, high, xhigh, max.'],
  ['maxTokens não inteiro', { maxTokens: 1.5 }, '"maxTokens" deve ser um inteiro positivo.'],
  ['maxTokens zero', { maxTokens: 0 }, '"maxTokens" deve ser um inteiro positivo.'],
  ['maxTokens texto', { maxTokens: '16000' }, '"maxTokens" deve ser um inteiro positivo.'],
  ['fallbacks outro texto', { fallbacks: 'nenhum' }, '"fallbacks" deve ser "default" ou null.'],
  ['fallbacks ausente', { fallbacks: undefined }, '"fallbacks" deve ser "default" ou null.'],
];

for (const [caso, mudanca, mensagem] of AGENTE_INVALIDO) {
  test(`ADR-011: agente.json com ${caso} lança ConfigError com a mensagem clara`, () => {
    escreverAgente({ ...AGENTE_VALIDO, ...mudanca });
    assert.throws(carregarAgente, (e) => e instanceof ConfigError && e.message === `config/agente.json: ${mensagem}`);
  });
}

test('ADR-011: o config/agente.json do repositório tem o padrão do design', () => {
  const real = loadAgente({ configDir: join(import.meta.dirname, '..', '..', 'config') });
  assert.deepEqual(real, AGENTE_VALIDO);
});
