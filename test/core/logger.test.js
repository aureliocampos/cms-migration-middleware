import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, maskSecrets } from '../../src/core/logger.js';

const SEGREDO = 'pat-na1-1234567890abcdef';

function fakeStream() {
  const writes = [];
  return { writes, write: (chunk) => { writes.push(chunk); return true; } };
}

test('HSC-12: maskSecrets substitui todas as ocorrências do segredo por ***', () => {
  const texto = `Bearer ${SEGREDO} falhou; token=${SEGREDO}`;
  assert.equal(maskSecrets(texto, [SEGREDO]), 'Bearer *** falhou; token=***');
});

test('HSC-12: maskSecrets ignora segredos vazios ou com menos de 8 caracteres', () => {
  assert.equal(maskSecrets('abc def 1234567', ['', 'abc', '1234567']), 'abc def 1234567');
});

test('HSC-12/HSC-11: cada chamada grava exatamente uma linha mascarada no stream', () => {
  const stream = fakeStream();
  const logger = createLogger({ secrets: [SEGREDO], stream });
  logger.info(`GET /x falhou com ${SEGREDO}\n    at stack`);
  assert.deepEqual(stream.writes, ['[info] GET /x falhou com ***     at stack\n']);
});

test('logger: warn e error usam o próprio nível como prefixo', () => {
  const stream = fakeStream();
  const logger = createLogger({ secrets: [SEGREDO], stream });
  logger.warn('atenção');
  logger.error(`erro ${SEGREDO}`);
  assert.deepEqual(stream.writes, ['[warn] atenção\n', '[error] erro ***\n']);
});

test('HSC-12: logger.mask aplica os segredos configurados', () => {
  const logger = createLogger({ secrets: [SEGREDO], stream: fakeStream() });
  assert.equal(logger.mask(`x ${SEGREDO} y`), 'x *** y');
});

// Fase 2 (SEG-02): o token da HubSpot e a chave da Claude API são mascarados na mesma linha.
test('SEG-02: com o token e a chave da Claude API, as duas saem como ***', () => {
  const chave = 'sk-ant-chave-sintetica-de-teste-0002';
  const stream = fakeStream();
  const logger = createLogger({ secrets: [SEGREDO, chave], stream });
  logger.error(`x-api-key: ${chave}; Authorization: Bearer ${SEGREDO}`);
  assert.deepEqual(stream.writes, ['[error] x-api-key: ***; Authorization: Bearer ***\n']);
});
