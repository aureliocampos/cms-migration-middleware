import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESTADOS, assertTransicao, TransicaoInvalidaError } from '../../src/store/estados.js';

// Fase 2 (EST-01): layout_validado entra na lista.
test('EST-01: os estados são extraida, md_gerado e layout_validado', () => {
  assert.deepEqual(Object.values(ESTADOS).sort(), ['extraida', 'layout_validado', 'md_gerado']);
  assert.equal(ESTADOS.LAYOUT_VALIDADO, 'layout_validado');
});

// "nova" é a página sem linha no banco: de = null. As 3 primeiras são da Fase 1, e as 3 últimas, da Fase 2.
const VALIDAS = [
  [null, 'extraida'], ['extraida', 'md_gerado'], ['md_gerado', 'extraida'],
  ['md_gerado', 'layout_validado'], ['layout_validado', 'md_gerado'], ['layout_validado', 'extraida'],
];

for (const [de, para] of VALIDAS) {
  test(`EST-01: ${de ?? 'nova'} → ${para} é permitida`, () => {
    assert.doesNotThrow(() => assertTransicao(de, para));
  });
}

const ORIGENS = [null, 'extraida', 'md_gerado', 'layout_validado', 'desconhecido'];
const DESTINOS = [null, 'extraida', 'md_gerado', 'layout_validado', 'desconhecido'];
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
