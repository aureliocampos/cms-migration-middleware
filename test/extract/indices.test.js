import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listModules } from '../../src/extract/modules-index.js';
import { listTemplates } from '../../src/extract/templates-index.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';

const MODULOS = '/content/api/v4/custom_widgets';
const TEMPLATES = '/content/api/v2/templates';

// respostas: uma por chamada, na ordem; um Error é lançado no lugar da resposta.
function clienteFalso(respostas) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path, query) => {
      chamadas.push({ path, query });
      const resposta = respostas[chamadas.length - 1];
      if (resposta instanceof Error) throw resposta;
      return { status: 200, headers: new Headers(), body: resposta };
    },
  };
}

// Os objetos da API trazem o código-fonte; ele nunca pode sair do índice.
const modulo = (n) => ({
  id: 9000 + n, moduleId: 500 + n, path: `/cortex/modules/m${n}.module`, deleted: false,
  source: '<div>SEGREDO-SOURCE</div>', css: '.x{}', js: 'alert(1)', body: 'SEGREDO-BODY', name: `m${n}`,
});
const template = (n) => ({
  id: 7000 + n, path: `antigo/templates/t${n}.html`, deleted: n === 2,
  source: 'SEGREDO-SOURCE', body: '{% module %}', css: '', js: '', global_block_references: ['x'],
});

test('DEP-04: listModules pagina por offset (0, 100, …) até ler o total e devolve moduleId, idSandbox, caminho e deleted', async () => {
  const lote1 = Array.from({ length: 100 }, (_, i) => modulo(i));
  const lote2 = Array.from({ length: 30 }, (_, i) => modulo(100 + i));
  const client = clienteFalso([{ objects: lote1, total: 130 }, { objects: lote2, total: 130 }]);
  const modulos = await listModules({ client, path: MODULOS, pageSize: 100 });

  assert.deepEqual(client.chamadas, [
    { path: MODULOS, query: { limit: 100, offset: 0 } },
    { path: MODULOS, query: { limit: 100, offset: 100 } },
  ]);
  assert.equal(modulos.length, 130);
  assert.deepEqual(modulos[0], { moduleId: '500', idSandbox: '9000', caminho: '/cortex/modules/m0.module', deleted: false });
  assert.deepEqual(modulos.at(-1), { moduleId: '629', idSandbox: '9129', caminho: '/cortex/modules/m129.module', deleted: false });
});

test('DEP-04: listModules para quando recebe objects vazio, mesmo sem total', async () => {
  const client = clienteFalso([{ objects: [modulo(1), modulo(2)] }, { objects: [] }, { objects: [modulo(3)] }]);
  const modulos = await listModules({ client, path: MODULOS, pageSize: 2 });
  assert.deepEqual(client.chamadas.map((c) => c.query.offset), [0, 2]);
  assert.deepEqual(modulos.map((m) => m.moduleId), ['501', '502']);
});

test('E3: listTemplates pagina por offset até objects vazio e devolve só caminho e deleted', async () => {
  const client = clienteFalso([{ objects: [template(1), template(2)], total: 5 }, { objects: [template(3)], total: 5 }, { objects: [], total: 5 }]);
  const templates = await listTemplates({ client, path: TEMPLATES, pageSize: 2 });

  assert.deepEqual(client.chamadas, [
    { path: TEMPLATES, query: { limit: 2, offset: 0 } },
    { path: TEMPLATES, query: { limit: 2, offset: 2 } },
    { path: TEMPLATES, query: { limit: 2, offset: 4 } },
  ]);
  assert.deepEqual(templates, [
    { caminho: 'antigo/templates/t1.html', deleted: false },
    { caminho: 'antigo/templates/t2.html', deleted: true },
    { caminho: 'antigo/templates/t3.html', deleted: false },
  ]);
});

test('Segurança: o retorno dos índices não tem source, css, body nem js', async () => {
  const modulos = await listModules({ client: clienteFalso([{ objects: [modulo(1)], total: 1 }]), path: MODULOS, pageSize: 100 });
  const templates = await listTemplates({ client: clienteFalso([{ objects: [template(1)], total: 1 }]), path: TEMPLATES, pageSize: 100 });
  for (const item of [...modulos, ...templates]) {
    for (const campo of ['source', 'css', 'body', 'js']) assert.equal(Object.hasOwn(item, campo), false, campo);
  }
  assert.doesNotMatch(JSON.stringify([modulos, templates]), /SEGREDO|alert|module %/);
});

test('O erro do cliente sobe sem ser engolido, nos dois índices', async () => {
  const erro = new HubSpotError('HubSpot respondeu 500 em /x', { status: 500, path: '/x' });
  await assert.rejects(listModules({ client: clienteFalso([{ objects: [modulo(1)], total: 3 }, erro]), path: MODULOS, pageSize: 1 }), (e) => e === erro);
  await assert.rejects(listTemplates({ client: clienteFalso([erro]), path: TEMPLATES, pageSize: 1 }), (e) => e === erro);
});
