import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from '../../src/core/logger.js';
import {
  createHubSpotClient, TOKEN_INFO_PATH,
  MethodNotAllowedError, OriginNotAllowedError, HubSpotError, RateLimitError, NetworkError,
} from '../../src/core/hubspot-client.js';
import { createFakeClock, createFakeFetch, fakeResponse, fakeStream } from '../helpers/fake-fetch.js';

const TOKEN = 'pat-na1-token-secreto-0001';
const ok = (body = { ok: true }, headers) => () => fakeResponse(200, body, headers);
const r429 = (headers = {}, body = { status: 'error', message: 'limite' }) => () => fakeResponse(429, body, headers);

function montar(handlers, opcoes = {}) {
  const clock = createFakeClock();
  const { fetch, calls } = createFakeFetch(handlers);
  const stream = fakeStream();
  const logger = createLogger({ secrets: [TOKEN], stream });
  const client = createHubSpotClient({
    token: TOKEN, logger, fetch, sleep: clock.sleep, now: clock.now, random: () => 0, ...opcoes,
  });
  return { client, calls, clock, stream };
}

// HSC-01
test('HSC-01: POST fora do caminho do token info é recusado sem chamar o fetch', async () => {
  const { client, calls } = montar([ok()]);
  await assert.rejects(client.request('POST', '/cms/pages/2026-09/site-pages', { body: {} }), MethodNotAllowedError);
  assert.equal(calls.length, 0);
});

test('HSC-01: PUT, PATCH e DELETE são recusados sem chamar o fetch, em qualquer caminho', async () => {
  const { client, calls } = montar([ok()]);
  for (const metodo of ['PUT', 'PATCH', 'DELETE', 'patch']) {
    await assert.rejects(client.request(metodo, TOKEN_INFO_PATH), MethodNotAllowedError);
    await assert.rejects(client.request(metodo, '/cms/pages/2026-09/site-pages/1'), MethodNotAllowedError);
  }
  assert.equal(calls.length, 0);
});

// Revisão de segurança S1 (docs/seguranca/2026-11-27-revisao-core.md)
test('S1: path absoluto, com // ou \\ inicial, ou sem / inicial é recusado sem chamar o fetch', async () => {
  const { client, calls } = montar([ok()]);
  for (const path of ['https://evil.example/x', '//evil.example/x', '/\\evil.example/x', 'cms/pages']) {
    await assert.rejects(client.get(path), (e) => e instanceof OriginNotAllowedError && e.message.includes('api.hubapi.com'),
      `deveria recusar ${path}`);
  }
  assert.equal(calls.length, 0);
});

test('S2: o fetch é chamado com redirect "error", e um redirecionamento vira NetworkError', async () => {
  const { client, calls } = montar([(url, options) => {
    if (options.redirect === 'error') throw new TypeError('fetch failed: unexpected redirect');
    return fakeResponse(200, {});
  }]);
  await assert.rejects(client.get('/cms/x'), (e) => e instanceof NetworkError && e.kind === 'network');
  assert.equal(calls[0].options.redirect, 'error');
});

// HSC-02
test('HSC-02: GET envia Authorization Bearer, usa https://api.hubapi.com e monta a query', async () => {
  const { client, calls } = montar([ok({ results: [] })]);
  const resposta = await client.get('/cms/pages/2026-09/site-pages', { limit: 1 });
  assert.equal(calls[0].url, 'https://api.hubapi.com/cms/pages/2026-09/site-pages?limit=1');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(resposta.body, { results: [] });
  assert.equal(resposta.status, 200);
});

// HSC-03
test('HSC-03: a segunda requisição só sai 300 ms depois do fim da primeira resposta', async () => {
  const envios = [];
  const fins = [];
  const clock = createFakeClock();
  const handler = () => { envios.push(clock.now()); clock.advance(100); fins.push(clock.now()); return fakeResponse(200, {}); };
  const { fetch } = createFakeFetch([handler]);
  const client = createHubSpotClient({
    token: TOKEN, logger: createLogger({ stream: fakeStream() }), fetch, sleep: clock.sleep, now: clock.now,
  });
  await client.get('/a');
  await client.get('/b');
  assert.deepEqual(clock.sleeps, [300]);
  assert.equal(envios[1] - fins[0], 300);
});

test('HSC-03: chamadas simultâneas são serializadas (no máximo uma em andamento)', async () => {
  let ativas = 0;
  let maximo = 0;
  const handler = async () => {
    ativas++; maximo = Math.max(maximo, ativas);
    await new Promise((resolve) => setImmediate(resolve));
    ativas--;
    return fakeResponse(200, {});
  };
  const { client, calls } = montar([handler]);
  await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);
  assert.equal(calls.length, 3);
  assert.equal(maximo, 1);
});

// HSC-04 a HSC-08
test('HSC-04: 429 com Retry-After em segundos espera esse tempo e repete', async () => {
  const { client, calls, clock } = montar([r429({ 'retry-after': '2' }), ok({ id: '1' })]);
  const resposta = await client.get('/x');
  assert.deepEqual(clock.sleeps, [2000]);
  assert.equal(calls.length, 2);
  assert.deepEqual(resposta.body, { id: '1' });
});

test('HSC-05: 429 com Retry-After em data HTTP espera até a data', async () => {
  const clock = createFakeClock();
  const data = new Date(clock.now() + 5000).toUTCString();
  const { fetch, calls } = createFakeFetch([r429({ 'retry-after': data }), ok()]);
  const client = createHubSpotClient({
    token: TOKEN, logger: createLogger({ stream: fakeStream() }), fetch, sleep: clock.sleep, now: clock.now,
  });
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [5000]);
  assert.equal(calls.length, 2);
});

test('HSC-05: Retry-After com data já passada espera 0 ms (e a pausa mínima continua valendo)', async () => {
  const clock = createFakeClock();
  const data = new Date(clock.now() - 10_000).toUTCString();
  const { fetch } = createFakeFetch([r429({ 'retry-after': data }), ok()]);
  const client = createHubSpotClient({
    token: TOKEN, logger: createLogger({ stream: fakeStream() }), fetch, sleep: clock.sleep, now: clock.now,
  });
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [0, 300]);
});

test('HSC-06: 429 sem Retry-After usa backoff 1000·2^(n−1) + jitter de até 250 ms', async () => {
  const { client, clock } = montar([r429(), r429(), r429(), ok()], { random: () => 0.5 });
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [1125, 2125, 4125]);
});

test('HSC-06: o backoff tem teto de 30000 ms', async () => {
  const handlers = [r429(), r429(), r429(), r429(), r429(), r429(), ok()];
  const { client, clock } = montar(handlers, { maxAttempts: 7 });
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [1000, 2000, 4000, 8000, 16000, 30000]);
});

test('HSC-07: depois da 5ª tentativa com 429 lança RateLimitError, sem 6ª chamada', async () => {
  const { client, calls } = montar([r429()]);
  await assert.rejects(client.get('/x'), (e) => e instanceof RateLimitError && e.status === 429 && e.attempts === 5);
  assert.equal(calls.length, 5);
});

test('HSC-08: 429 com policyName DAILY falha na hora, sem repetir', async () => {
  const { client, calls, clock } = montar([r429({}, { status: 'error', policyName: 'DAILY', message: 'daily' })]);
  await assert.rejects(client.get('/x'), (e) => e instanceof RateLimitError && e.policyName === 'DAILY' && e.attempts === 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(clock.sleeps, []);
});

test('HSC-08: Retry-After acima de 60 s é ignorado e o backoff é usado', async () => {
  const { client, clock } = montar([r429({ 'retry-after': '120' }), ok()]);
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [1000]);
});

test('HSC-08: Retry-After de exatamente 60 s ainda é respeitado', async () => {
  const { client, clock } = montar([r429({ 'retry-after': '60' }), ok()]);
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [60000]);
});

test('HSC-08: Retry-After que não pode ser interpretado é ignorado e o backoff é usado', async () => {
  const { client, clock } = montar([r429({ 'retry-after': 'logo' }), ok()]);
  await client.get('/x');
  assert.deepEqual(clock.sleeps, [1000]);
});

test('HSC-08: Retry-After que não é inteiro nem data HTTP (-1, 1.5) é ignorado e o backoff é usado', async () => {
  for (const valor of ['-1', '1.5']) {
    const { client, clock } = montar([r429({ 'retry-after': valor }), ok()]);
    await client.get('/x');
    assert.deepEqual(clock.sleeps, [1000], `Retry-After: ${valor}`);
  }
});

// HSC-09
test('HSC-09: status de erro (401, 403, 404, 500) lança HubSpotError com os campos do corpo, sem repetir', async () => {
  for (const status of [401, 403, 404, 500]) {
    const corpo = { status: 'error', message: `falha ${status}`, category: 'CAT', correlationId: 'abc-123', errors: [] };
    const { client, calls } = montar([() => fakeResponse(status, corpo)]);
    await assert.rejects(client.get('/cms/x'), (e) => e instanceof HubSpotError
      && e.status === status && e.category === 'CAT' && e.correlationId === 'abc-123'
      && e.path === '/cms/x' && e.message.includes(`falha ${status}`)
      && JSON.stringify(e.body) === JSON.stringify(corpo));
    assert.equal(calls.length, 1, `status ${status} não pode ser repetido`);
  }
});

test('HSC-09: corpo que não é JSON vira texto em body', async () => {
  const { client } = montar([() => fakeResponse(502, '<html>Bad Gateway</html>')]);
  await assert.rejects(client.get('/x'), (e) => e instanceof HubSpotError && e.status === 502 && e.body === '<html>Bad Gateway</html>');
});

// HSC-10
test('HSC-10: erro de rede lança NetworkError do tipo network, com o caminho, sem repetir', async () => {
  const { client, calls } = montar([() => { throw new TypeError('fetch failed'); }]);
  await assert.rejects(client.get('/cms/y'), (e) => e instanceof NetworkError && e.kind === 'network' && e.path === '/cms/y');
  assert.equal(calls.length, 1);
});

test('HSC-10: requisição que passa do timeout lança NetworkError do tipo timeout', async () => {
  const handler = (url, options) => new Promise((_, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason));
  });
  const { client, calls } = montar([handler], { timeoutMs: 20 });
  await assert.rejects(client.get('/lento'), (e) => e instanceof NetworkError && e.kind === 'timeout' && e.path === '/lento');
  assert.equal(calls.length, 1);
});

// HSC-11
test('HSC-11: cada requisição gera uma linha com método, caminho+query, status, duração e tentativa', async () => {
  const clock = createFakeClock();
  const { fetch } = createFakeFetch([() => { clock.advance(100); return fakeResponse(200, {}); }]);
  const stream = fakeStream();
  const client = createHubSpotClient({ token: TOKEN, logger: createLogger({ stream }), fetch, sleep: clock.sleep, now: clock.now });
  await client.get('/cms/pages/2026-09/site-pages', { limit: 1 });
  assert.deepEqual(stream.writes, ['[info] GET /cms/pages/2026-09/site-pages?limit=1 200 100ms tentativa 1\n']);
});

test('HSC-11: a linha do 429 traz o Retry-After bruto (ou ausente) e os headers X-HubSpot-RateLimit-*', async () => {
  const headers = { 'x-hubspot-ratelimit-max': '190', 'x-hubspot-ratelimit-remaining': '0', 'retry-after': '120' };
  const { client, stream } = montar([r429(headers), r429(), ok()]);
  await client.get('/x');
  const linhas429 = stream.writes.filter((l) => l.includes(' 429 '));
  assert.equal(linhas429[0], '[warn] GET /x 429 0ms tentativa 1 retry-after=120 x-hubspot-ratelimit-max=190 x-hubspot-ratelimit-remaining=0\n');
  assert.equal(linhas429[1], '[warn] GET /x 429 0ms tentativa 2 retry-after=ausente\n');
});

// HSC-12
test('HSC-12: o token nunca aparece no log nem na mensagem de erro', async () => {
  const corpo = { status: 'error', message: `token ${TOKEN} inválido` };
  const { client, stream } = montar([() => fakeResponse(401, corpo)]);
  await assert.rejects(client.get('/x'), (e) => e instanceof HubSpotError
    && !e.message.includes(TOKEN) && e.message.includes('***') && !String(e.stack).includes(TOKEN));
  assert.ok(stream.writes.length > 0);
  assert.ok(stream.writes.every((linha) => !linha.includes(TOKEN)));
});

test('HSC-12: o token é mascarado na mensagem do NetworkError', async () => {
  const { client } = montar([() => { throw new TypeError(`falhou com ${TOKEN}`); }]);
  await assert.rejects(client.get('/x'), (e) => e instanceof NetworkError && !e.message.includes(TOKEN) && e.message.includes('***'));
});

// HSC-13
test('HSC-13: inspectToken faz POST no caminho fixo com {tokenKey}, e o log não tem o corpo', async () => {
  const info = { userId: 1, hubId: 2, appId: 3, scopes: ['content'] };
  const { client, calls, stream } = montar([ok(info)]);
  const resposta = await client.inspectToken();
  assert.equal(calls[0].url, `https://api.hubapi.com${TOKEN_INFO_PATH}`);
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].options.body), { tokenKey: TOKEN });
  assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
  assert.deepEqual(resposta.body, info);
  assert.deepEqual(stream.writes, [`[info] POST ${TOKEN_INFO_PATH} 200 0ms tentativa 1\n`]);
});
