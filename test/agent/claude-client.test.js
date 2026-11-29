// Cliente da Claude API (AGT-05, SEG-02, SEG-03, ADR-011): fetch falso, relógio falso e chave sintética.
// Nenhuma chamada de rede de verdade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from '../../src/core/logger.js';
import { AutenticacaoClaudeError, ClaudeError, createClaudeClient } from '../../src/agent/claude-client.js';
import { createFakeClock, createFakeFetch, fakeResponse, fakeStream } from '../helpers/fake-fetch.js';

const CHAVE = 'sk-ant-teste-123';
const CONFIG = { modelo: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: 'default' };
const CORPO = {
  model: 'claude-opus-5-5', max_tokens: 16000,
  system: [{ type: 'text', text: 'instruções', cache_control: { type: 'ephemeral' } }],
  messages: [{ role: 'user', content: 'página' }],
  output_config: { effort: 'medium', format: { type: 'json_schema', schema: { type: 'object' } } },
  fallbacks: 'default',
};
const RESPOSTA = {
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"blocos":[]}' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 0 },
};
const ok = () => fakeResponse(200, RESPOSTA);
// O corpo de erro ecoa a chave, para provar que ela é mascarada mesmo quando a API a devolve.
const erro = (status, tipo, headers) => () => fakeResponse(status, { type: 'error', error: { type: tipo, message: `chave ${CHAVE}` } }, headers);

function montar(handlers, { config = CONFIG } = {}) {
  const clock = createFakeClock();
  const { fetch, calls } = createFakeFetch(handlers);
  const stream = fakeStream();
  const client = createClaudeClient({
    apiKey: CHAVE, config, fetch, sleep: clock.sleep, now: clock.now, random: () => 0,
    logger: createLogger({ stream }),
  });
  return { client, calls, clock, stream };
}

test('ADR-011: POST em https://api.anthropic.com/v1/messages com os headers e o corpo do design', async () => {
  const { client, calls } = montar([ok]);
  const { resposta, usage } = await client.criarMensagem(CORPO);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.redirect, 'error');
  assert.deepEqual(calls[0].options.headers, {
    'x-api-key': CHAVE,
    'anthropic-version': '2026-10-21',
    'content-type': 'application/json',
    'anthropic-beta': 'server-side-fallback-2026-07-01',
  });
  assert.deepEqual(JSON.parse(calls[0].options.body), CORPO);
  assert.deepEqual(resposta, RESPOSTA);
  assert.deepEqual(usage, RESPOSTA.usage);
});

test('ADR-011: sem fallbacks (null na config), o header do beta não vai', async () => {
  const { client, calls } = montar([ok], { config: { ...CONFIG, fallbacks: null } });
  await client.criarMensagem(CORPO);
  assert.equal(Object.hasOwn(calls[0].options.headers, 'anthropic-beta'), false);
});

test('AGT-05: 429 com retry-after em segundos espera o valor e repete', async () => {
  const { client, calls, clock } = montar([erro(429, 'rate_limit_error', { 'retry-after': '7' }), ok]);
  const { resposta } = await client.criarMensagem(CORPO);
  assert.deepEqual(resposta, RESPOSTA);
  assert.equal(calls.length, 2);
  assert.deepEqual(clock.sleeps, [7000]);
});

test('AGT-05: 429 com retry-after em data HTTP espera até a data', async () => {
  const clock = createFakeClock();
  const data = new Date(clock.now() + 12000).toUTCString();
  const { fetch, calls } = createFakeFetch([erro(429, 'rate_limit_error', { 'retry-after': data }), ok]);
  const client = createClaudeClient({ apiKey: CHAVE, config: CONFIG, fetch, sleep: clock.sleep, now: clock.now, random: () => 0 });
  await client.criarMensagem(CORPO);
  assert.equal(calls.length, 2);
  assert.deepEqual(clock.sleeps, [12000]);
});

test('AGT-05: 429 sem retry-after usa espera exponencial (1 s, 2 s, 4 s…), e o retry-after acima de 60 s fica em 60 s', async () => {
  const { client, clock } = montar([erro(429, 'rate_limit_error'), erro(429, 'rate_limit_error'), erro(529, 'overloaded_error'),
    erro(429, 'rate_limit_error', { 'retry-after': '600' }), ok]);
  await client.criarMensagem(CORPO);
  assert.deepEqual(clock.sleeps, [1000, 2000, 4000, 60000]);
});

test('AGT-05: 500 e 529 são repetidos', async () => {
  const { client, calls } = montar([erro(500, 'api_error'), erro(529, 'overloaded_error'), ok]);
  const { resposta } = await client.criarMensagem(CORPO);
  assert.deepEqual(resposta, RESPOSTA);
  assert.equal(calls.length, 3);
});

test('AGT-05: depois de 5 falhas, a 6ª não é tentada e o erro é ClaudeError "API indisponível (529)"', async () => {
  const { client, calls, clock } = montar([erro(529, 'overloaded_error')]);
  await assert.rejects(client.criarMensagem(CORPO), (e) => e instanceof ClaudeError && !(e instanceof AutenticacaoClaudeError)
    && e.message === 'API indisponível (529)' && e.status === 529 && e.tentativas === 5);
  assert.equal(calls.length, 5);
  assert.equal(clock.sleeps.length, 4);
});

test('AGT-05: 401 e 403 viram AutenticacaoClaudeError sem repetir, e a mensagem não traz a chave', async () => {
  for (const status of [401, 403]) {
    const { client, calls, stream } = montar([erro(status, status === 401 ? 'authentication_error' : 'permission_error')]);
    await assert.rejects(client.criarMensagem(CORPO), (e) => e instanceof AutenticacaoClaudeError && e.status === status
      && e.message.includes(String(status)) && !e.message.includes(CHAVE));
    assert.equal(calls.length, 1);
    assert.equal(stream.writes.join('').includes(CHAVE), false);
  }
});

test('AGT-05: 400 vira ClaudeError com o status e o tipo, sem repetir', async () => {
  const { client, calls } = montar([erro(400, 'invalid_request_error')]);
  await assert.rejects(client.criarMensagem(CORPO), (e) => e instanceof ClaudeError && !(e instanceof AutenticacaoClaudeError)
    && e.message === 'Claude API respondeu 400: invalid_request_error' && e.status === 400);
  assert.equal(calls.length, 1);
});

test('SEG-02: a chave não aparece em nenhuma mensagem de erro (rede, timeout, 4xx, 5xx) nem no log', async () => {
  const casos = [
    [() => { throw new TypeError(`fetch failed ${CHAVE}`); }],
    [() => { throw Object.assign(new Error(`abortado ${CHAVE}`), { name: 'TimeoutError' }); }],
    [erro(404, 'not_found_error')],
    [erro(413, 'request_too_large')],
    [erro(500, 'api_error')],
  ];
  for (const handlers of casos) {
    const { client, stream } = montar(handlers);
    await assert.rejects(client.criarMensagem(CORPO), (e) => e instanceof ClaudeError && !e.message.includes(CHAVE));
    assert.ok(stream.writes.length > 0);
    assert.equal(stream.writes.join('').includes(CHAVE), false);
  }
});

test('SEG-03: uma resposta 200 que não é JSON vira ClaudeError, sem ser executada', async () => {
  const { client } = montar([() => fakeResponse(200, 'não é json')]);
  await assert.rejects(client.criarMensagem(CORPO), (e) => e instanceof ClaudeError && e.message === 'resposta da Claude API não é JSON');
});
