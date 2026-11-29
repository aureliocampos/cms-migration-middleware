// Plano pelo mapa (LAY-03, LAY-04, E1 e a emenda E2 do orquestrador): o que cada bloco vira, ou o primeiro
// motivo, na ordem do MD, para a página precisar do agente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identificarBlocos } from '../../src/maps/identidade.js';
import { planoParcial, planoPorMapa } from '../../src/layout/plan.js';

const OPCOES = { temaNovo: 'cortex', temasNativos: ['@hubspot', '@marketplace'] };

// bloco = [caminho_no_json, campos, dependência]; a dependência é a linha de pagina_modulos (ou null).
const dep = (caminho, { moduloCaminho = null, moduleId = null, tema = null, existe = 'sim' } = {}) => ({
  caminho_no_json: caminho, module_id: moduleId, modulo_caminho: moduloCaminho, referencia: moduloCaminho, existe, tema, existe_modulo: existe,
});
function identificar(itens) {
  const blocos = itens.map(([caminho, campos], i) => ({ estrutura: caminho.split(/[.[]/)[0], ordem: i + 1, caminho_no_json: caminho, modulo: {}, campos }));
  const dependencias = itens.filter(([, , d]) => d).map(([caminho, , d]) => ({ ...d, caminho_no_json: caminho }));
  return identificarBlocos(blocos, dependencias, OPCOES);
}

const MODULE_MAP = { modulos: {
  'antigo/modules/hero': { destino: 'cortex/modules/hero', campos: {
    titulo: 'titulo', imagem: 'imagem_fundo', 'itens[].titulo': 'cards[].titulo', modo: 'descartar', subtitulo: 'subtitulo',
  } },
  'antigo/modules/cores': { destino: 'descartar', campos: {} },
} };

test('LAY-03: um nativo, um de temaNovo e um só por module_id sem caminho viram copiar', () => {
  const blocos = identificar([
    ['widgets.nativo', { html: '<p>Oi</p>' }, dep('', { moduloCaminho: '@hubspot/rich_text', tema: '@hubspot' })],
    ['widgets.novo', { titulo: 'Já no cortex' }, dep('', { moduloCaminho: 'cortex/modules/hero', tema: 'cortex' })],
    ['widgets.porId', { texto: 'Só id' }, dep('', { moduleId: '63321694364' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap: MODULE_MAP }), { plano: { blocos: [
    { origem: 'widgets.nativo', modulos: 'copiar' },
    { origem: 'widgets.novo', modulos: 'copiar' },
    { origem: 'widgets.porId', modulos: 'copiar' },
  ] } });
});

test('LAY-04 e E1: o módulo mapeado leva cada campo ao destino aprovado, item a item, e o descartar aprovado vira descartar', () => {
  const blocos = identificar([
    ['layoutSections.dnd_area.rows[0].0', {
      path: '/antigo/modules/hero', titulo: 'Olá', imagem: { src: 'https://cdn/a.png', alt: 'A' }, modo: 'escuro',
      itens: [{ titulo: 'Um' }, { titulo: 'Dois' }],
    }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
    ['widgets.cores', { primaria: '#fff' }, dep('', { moduloCaminho: 'antigo/modules/cores', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap: MODULE_MAP }), { plano: { blocos: [
    { origem: 'layoutSections.dnd_area.rows[0].0', modulos: [{
      modulo: 'cortex/modules/hero',
      // subtitulo tem linha aprovada, mas não está no bloco: não entra.
      campos: [
        { destino: 'titulo', origem: 'titulo' },
        { destino: 'imagem_fundo', origem: 'imagem' },
        { destino: 'cards[].titulo', origem: 'itens[].titulo' },
      ],
      valores: [],
    }] },
    { origem: 'widgets.cores', modulos: 'descartar' },
  ] } });
});

test('LAY-04: um módulo sem mapa dá requer agente com o módulo e o primeiro campo com conteúdo', () => {
  const blocos = identificar([
    ['widgets.ok', { titulo: 'Olá' }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
    ['widgets.sem', { vazio: '', 'nome': 'Fulano', outro: 'x' }, dep('', { moduloCaminho: 'antigo/modules/sem-mapa', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap: MODULE_MAP }), { requerAgente: 'antigo/modules/sem-mapa nome' });
  // Sem nenhum campo com conteúdo, o módulo fora do mapa ainda não tem destino: o motivo traz só o módulo.
  const semConteudo = identificar([['widgets.sem', { vazio: '' }, dep('', { moduloCaminho: 'antigo/modules/sem-mapa', tema: 'antigo' })]]);
  assert.deepEqual(planoPorMapa({ blocos: semConteudo, moduleMap: MODULE_MAP }), { requerAgente: 'antigo/modules/sem-mapa' });
});

test('LAY-04: um campo com conteúdo sem destino aprovado dá requer agente com o módulo e o campo, o primeiro na ordem do MD', () => {
  const blocos = identificar([
    ['widgets.a', { titulo: 'Olá', itens: [{ titulo: 'Um', descricao: 'Sem mapa' }] }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
    ['widgets.b', { rodape: 'Também sem mapa' }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap: MODULE_MAP }), { requerAgente: 'antigo/modules/hero itens[].descricao' });
});

test('LAY-04: um campo vazio sem mapa não exige o agente', () => {
  const blocos = identificar([
    ['widgets.a', { titulo: 'Olá', rodape: '', extra: { texto: '  ' }, lista: [] }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap: MODULE_MAP }), { plano: { blocos: [
    { origem: 'widgets.a', modulos: [{ modulo: 'cortex/modules/hero', campos: [{ destino: 'titulo', origem: 'titulo' }], valores: [] }] },
  ] } });
});

test('E2: o bloco sem módulo com conteúdo exige o agente; sem conteúdo, fica fora do layout', () => {
  const comConteudo = identificar([
    ['widgets.vazio', { espaco: '' }, null],
    ['widgetContainers.solto', { html: '<p>Solto</p>' }, null],
  ]);
  assert.deepEqual(planoPorMapa({ blocos: comConteudo, moduleMap: MODULE_MAP }), {
    requerAgente: 'bloco sem módulo widgetContainers.solto',
  });
  const semConteudo = identificar([['widgets.vazio', { espaco: '' }, null]]);
  assert.deepEqual(planoPorMapa({ blocos: semConteudo, moduleMap: MODULE_MAP }), { plano: { blocos: [
    { origem: 'widgets.vazio', modulos: 'omitir' },
  ] } });
});

test('LAY-04: um [] desigual dos dois lados dá erro de plano', () => {
  const moduleMap = { modulos: { 'antigo/modules/lista': { destino: 'cortex/modules/cards', campos: { 'itens[].titulo': 'titulo' } } } };
  const blocos = identificar([
    ['widgets.lista', { itens: [{ titulo: 'Um' }] }, dep('', { moduloCaminho: 'antigo/modules/lista', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoPorMapa({ blocos, moduleMap }), {
    erro: 'plano inválido: antigo/modules/lista itens[].titulo → titulo (número de [] diferente)',
  });
});

test('Caso de borda: uma página sem blocos dá um plano vazio', () => {
  assert.deepEqual(planoPorMapa({ blocos: [], moduleMap: MODULE_MAP }), { plano: { blocos: [] } });
});

test('Fase D: o plano parcial guarda o plano do mapa e lista os blocos pendentes com os motivos, na ordem do MD', () => {
  const blocos = identificar([
    ['widgets.nativo', { html: '<p>Oi</p>' }, dep('', { moduloCaminho: '@hubspot/rich_text', tema: '@hubspot' })],
    ['widgets.semMapa', { nome: 'Fulano' }, dep('', { moduloCaminho: 'antigo/modules/sem-mapa', tema: 'antigo' })],
    ['widgets.hero', { titulo: 'Olá' }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
    ['widgets.cores', { primaria: '#fff' }, dep('', { moduloCaminho: 'antigo/modules/cores', tema: 'antigo' })],
    ['widgets.vazio', { espaco: '' }, null],
    ['widgetContainers.solto', { html: '<p>Solto</p>' }, null],
    ['widgets.campoSemMapa', { titulo: 'A', rodape: 'B' }, dep('', { moduloCaminho: 'antigo/modules/hero', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoParcial({ blocos, moduleMap: MODULE_MAP }), {
    plano: { blocos: [
      { origem: 'widgets.nativo', modulos: 'copiar' },
      { origem: 'widgets.hero', modulos: [{ modulo: 'cortex/modules/hero', campos: [{ destino: 'titulo', origem: 'titulo' }], valores: [] }] },
      { origem: 'widgets.cores', modulos: 'descartar' },
      { origem: 'widgets.vazio', modulos: 'omitir' },
    ] },
    pendentes: [
      { origem: 'widgets.semMapa', motivo: 'antigo/modules/sem-mapa nome' },
      { origem: 'widgetContainers.solto', motivo: 'bloco sem módulo widgetContainers.solto' },
      { origem: 'widgets.campoSemMapa', motivo: 'antigo/modules/hero rodape' },
    ],
  });
});

test('Fase D: o plano parcial devolve o erro de um [] desigual no mapa, que o agente não corrige', () => {
  const moduleMap = { modulos: { 'antigo/modules/lista': { destino: 'cortex/modules/cards', campos: { 'itens[].titulo': 'titulo' } } } };
  const blocos = identificar([
    ['widgets.semMapa', { nome: 'Fulano' }, dep('', { moduloCaminho: 'antigo/modules/sem-mapa', tema: 'antigo' })],
    ['widgets.lista', { itens: [{ titulo: 'Um' }] }, dep('', { moduloCaminho: 'antigo/modules/lista', tema: 'antigo' })],
  ]);
  assert.deepEqual(planoParcial({ blocos, moduleMap }), {
    erro: 'plano inválido: antigo/modules/lista itens[].titulo → titulo (número de [] diferente)',
  });
});
