import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESTADOS, assertTransicao, TransicaoInvalidaError } from '../../src/store/estados.js';

test('EST-01: os estados da Fase 1 são extraida e md_gerado', () => {
  assert.deepEqual(Object.values(ESTADOS).sort(), ['extraida', 'md_gerado']);
});

// "nova" é a página sem linha no banco: de = null.
const VALIDAS = [[null, 'extraida'], ['extraida', 'md_gerado'], ['md_gerado', 'extraida']];

for (const [de, para] of VALIDAS) {
  test(`EST-01: ${de ?? 'nova'} → ${para} é permitida`, () => {
    assert.doesNotThrow(() => assertTransicao(de, para));
  });
}

const ORIGENS = [null, 'extraida', 'md_gerado', 'desconhecido'];
const DESTINOS = [null, 'extraida', 'md_gerado', 'desconhecido'];
const ehValida = (de, para) => VALIDAS.some(([d, p]) => d === de && p === para);

for (const de of ORIGENS) {
  for (const para of DESTINOS.filter((p) => !ehValida(de, p))) {
    test(`EST-01: ${de ?? 'nova'} → ${para ?? 'nova'} lança TransicaoInvalidaError`, () => {
      assert.throws(
        () => assertTransicao(de, para),
        (e) => e instanceof TransicaoInvalidaError && e.de === de && e.para === para
          && e.message === `Transição de estado inválida: ${de ?? 'nova'} → ${para ?? 'nova'}`,
      );
    });
  }
}
