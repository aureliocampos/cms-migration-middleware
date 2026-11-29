// Consultas só de leitura da Fase 2 para os mapas (A3, MAP-02, MAP-05): a referência resolvida de cada bloco
// e o existe do template.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../../src/store/inventory-store.js';

const META = { name: 'P', templatePath: 'antigo/templates/home.html', tema: 'antigo', temaLegado: true };
const ref = (ordem, caminhoNoJson, extra) => ({
  ordem, estrutura: 'widgets', caminhoNoJson, tipoReferencia: 'absoluto', referencia: 'x', moduleId: null,
  caminhoResolvido: null, existe: 'sim', motivo: null, ...extra,
});

test('A3: modulosDaPagina devolve as referências na ordem, com o tema e o existe da tabela modulos quando houver', () => {
  const store = openStore(':memory:');
  const exec = store.iniciarExecucao('extract');
  store.registrarPagina({ tipo: 'site-page', id: '1', hash: 'h', meta: META, arquivoRaw: 'x.json', execucaoId: exec });
  store.upsertModulo({ moduleId: '9', idSandbox: null, caminho: 'antigo/modules/hero', tema: 'antigo' });
  store.gravarChecagem('modulo', 'antigo/modules/hero', { existe: 'nao', tema: 'antigo' });
  store.substituirDependencias('site-page', '1', [
    ref(2, 'widgets.b', { tipoReferencia: 'module_id', referencia: '77', moduleId: '77', existe: 'indeterminado' }),
    ref(1, 'widgets.a', { referencia: '/antigo/modules/hero', caminhoResolvido: 'antigo/modules/hero' }),
  ]);

  assert.deepEqual(store.modulosDaPagina('site-page', '1'), [
    { ordem: 1, caminho_no_json: 'widgets.a', module_id: null, modulo_caminho: 'antigo/modules/hero', referencia: '/antigo/modules/hero',
      existe: 'sim', tema: 'antigo', existe_modulo: 'nao' },
    { ordem: 2, caminho_no_json: 'widgets.b', module_id: '77', modulo_caminho: null, referencia: '77',
      existe: 'indeterminado', tema: null, existe_modulo: null },
  ]);
  assert.deepEqual(store.modulosDaPagina('site-page', '2'), []);
});

test('MAP-05: existeDoTemplate devolve o existe gravado, ou null para um template fora da tabela', () => {
  const store = openStore(':memory:');
  store.gravarChecagem('template', 'antigo/templates/home.html', { existe: 'nao', tema: 'antigo' });
  assert.equal(store.existeDoTemplate('antigo/templates/home.html'), 'nao');
  assert.equal(store.existeDoTemplate('antigo/templates/outro.html'), null);
});
