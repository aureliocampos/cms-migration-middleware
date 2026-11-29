// Repositório da Fase 2: escopo (A2, LAY-01), catálogo (MAP-01, EST-02), layout (VAL-06, EST-03) e agente (OBS-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { motivoDaPendencia, openStore } from '../../src/store/inventory-store.js';
import { TransicaoInvalidaError } from '../../src/store/estados.js';

const AGORA = '2026-11-29T12:00:00.000Z';
const META = { name: 'Página', templatePath: 'antigo/templates/home.html', tema: 'antigo', temaLegado: true, archivedInDashboard: false };

// Página sintética já em md_gerado (o estado de entrada do layout).
function paginaMd(store, exec, tipo, id, meta = META) {
  store.registrarPagina({ tipo, id, hash: `h${id}`, meta, arquivoRaw: `data/raw/paginas/${tipo}-${id}.json`, execucaoId: exec });
  store.mudarEstado(tipo, id, 'md_gerado', 'md verificado', { arquivo_md: `data/markdown/pt-br/${tipo}-${id}.md` });
}

function abrirComPagina() {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  paginaMd(store, exec, 'site-page', '101');
  return { store, exec };
}

const linha = (store, tipo = 'site-page', id = '101') => ({
  ...store.db.prepare('SELECT * FROM paginas WHERE tipo = ? AND id = ?').get(tipo, id),
});
const eventos = (store) => store.db.prepare('SELECT tipo, pagina_id, de, para, quando, detalhe FROM eventos ORDER BY id')
  .all().map((e) => ({ ...e }));
const LAYOUT = { origem: 'mapa', arquivo: 'data/layouts/pt-br/site-page-101.json', hash: 'hash-entrada-1', stringsDescartadas: 3 };

test('A2 e LAY-01: o escopo exclui a arquivada, a ausente, a sem legado e a fora de md_gerado e layout_validado', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  paginaMd(store, exec, 'site-page', '10');
  paginaMd(store, exec, 'site-page', '2');
  paginaMd(store, exec, 'site-page', '1');
  paginaMd(store, exec, 'landing-page', '7');
  store.registrarLayout('site-page', '2', { ...LAYOUT, arquivo: 'data/layouts/pt-br/site-page-2.json' });
  paginaMd(store, exec, 'site-page', '3', { ...META, archivedInDashboard: true });
  paginaMd(store, exec, 'site-page', '4');
  store.db.prepare("UPDATE paginas SET ausente_na_listagem = 1 WHERE id = '4'").run();
  paginaMd(store, exec, 'site-page', '5');
  store.db.prepare("UPDATE paginas SET depende_de_legado = 0 WHERE id = '5'").run();
  store.registrarPagina({ tipo: 'site-page', id: '6', hash: 'h6', meta: META, arquivoRaw: 'x.json', execucaoId: exec });

  const escopo = store.paginasDoEscopo();

  // Ordem por tipo e por id numérico (2 antes de 10).
  assert.deepEqual(escopo.map(({ tipo, id, estado_migracao: estado }) => [tipo, id, estado]), [
    ['landing-page', '7', 'md_gerado'], ['site-page', '1', 'md_gerado'], ['site-page', '2', 'layout_validado'],
    ['site-page', '10', 'md_gerado'],
  ]);
  assert.deepEqual(escopo[2], linha(store, 'site-page', '2'));
});

test('MAP-01 e EST-02: substituirCatalogo grava módulos e templates, e lerCatalogo os devolve ordenados, com hash estável', () => {
  const store = openStore(':memory:');
  const camposA = [{ nome: 'titulo', tipo: 'text', obrigatorio: true, filhos: [] }];
  store.substituirCatalogo({
    modulos: [
      { caminho: 'cortex/modules/b', moduleId: 202, campos: [] },
      { caminho: 'cortex/modules/a', moduleId: '201', campos: camposA },
    ],
    templates: [{ caminho: 'cortex/templates/lp.html', areas: ['cx_lp'] }],
  });

  const catalogo = store.lerCatalogo();
  const sha = (texto) => createHash('sha256').update(texto).digest('hex');
  assert.deepEqual(catalogo, {
    modulos: [
      { caminho: 'cortex/modules/a', moduleId: '201', campos: camposA,
        hash: sha('[{"filhos":[],"nome":"titulo","obrigatorio":true,"tipo":"text"}]') },
      { caminho: 'cortex/modules/b', moduleId: '202', campos: [], hash: sha('[]') },
    ],
    templates: [{ caminho: 'cortex/templates/lp.html', areas: ['cx_lp'], hash: sha('["cx_lp"]') }],
  });

  // As mesmas entradas com as chaves em outra ordem dão o mesmo hash.
  store.substituirCatalogo({
    modulos: [{ caminho: 'cortex/modules/a', moduleId: '201', campos: [{ tipo: 'text', filhos: [], obrigatorio: true, nome: 'titulo' }] }],
    templates: [],
  });
  const depois = store.lerCatalogo();
  assert.equal(depois.modulos[0].hash, catalogo.modulos[0].hash);
  // Substituir troca o catálogo inteiro: o módulo b e o template saíram.
  assert.deepEqual(depois.modulos.map((m) => m.caminho), ['cortex/modules/a']);
  assert.deepEqual(depois.templates, []);
});

test('EST-03: uma falha no meio de substituirCatalogo mantém o catálogo anterior inteiro', () => {
  const store = openStore(':memory:');
  store.substituirCatalogo({ modulos: [{ caminho: 'cortex/modules/a', moduleId: '1', campos: [] }], templates: [] });
  const antes = store.lerCatalogo();
  assert.throws(() => store.substituirCatalogo({
    modulos: [{ caminho: 'cortex/modules/x', moduleId: '1', campos: [] }, { caminho: 'cortex/modules/x', moduleId: '2', campos: [] }],
    templates: [],
  }), /UNIQUE constraint failed/);
  assert.deepEqual(store.lerCatalogo(), antes);
});

test('VAL-06: registrarLayout leva a página para layout_validado, grava os dados do layout, limpa o erro e grava o evento', () => {
  const { store } = abrirComPagina();
  store.registrarErro('site-page', '101', 'layout: requer agente: antigo/modules/a titulo');

  store.registrarLayout('site-page', '101', LAYOUT);

  const atual = linha(store);
  assert.equal(atual.estado_migracao, 'layout_validado');
  assert.equal(atual.origem_layout, 'mapa');
  assert.equal(atual.arquivo_layout, 'data/layouts/pt-br/site-page-101.json');
  assert.equal(atual.hash_entrada_layout, 'hash-entrada-1');
  assert.equal(atual.strings_descartadas, 3);
  assert.equal(atual.erro, null);
  assert.equal(atual.arquivo_md, 'data/markdown/pt-br/site-page-101.md');
  assert.deepEqual(eventos(store).at(-1),
    { tipo: 'site-page', pagina_id: '101', de: 'md_gerado', para: 'layout_validado', quando: AGORA, detalhe: 'layout: mapa' });
});

test('VAL-06: reprovarLayout numa página em layout_validado a leva de volta para md_gerado, com o erro e o evento', () => {
  const { store } = abrirComPagina();
  store.registrarLayout('site-page', '101', { ...LAYOUT, origem: 'agente' });

  store.reprovarLayout('site-page', '101', 'conteúdo perdido: layoutSections.a.alt');

  const atual = linha(store);
  assert.equal(atual.estado_migracao, 'md_gerado');
  assert.equal(atual.erro, 'layout: conteúdo perdido: layoutSections.a.alt');
  assert.deepEqual([atual.origem_layout, atual.arquivo_layout, atual.hash_entrada_layout, atual.strings_descartadas],
    [null, null, null, null]);
  assert.deepEqual(eventos(store).at(-1),
    { tipo: 'site-page', pagina_id: '101', de: 'layout_validado', para: 'md_gerado', quando: AGORA, detalhe: 'layout reprovado' });
});

test('VAL-06: reprovarLayout numa página em md_gerado a deixa em md_gerado com o erro, sem evento novo', () => {
  const { store } = abrirComPagina();
  const eventosAntes = eventos(store);

  store.reprovarLayout('site-page', '101', 'template sem mapa: antigo/templates/home.html');

  const atual = linha(store);
  assert.equal(atual.estado_migracao, 'md_gerado');
  assert.equal(atual.erro, 'layout: template sem mapa: antigo/templates/home.html');
  assert.deepEqual(eventos(store), eventosAntes);
});

test('EST-01: registrarLayout numa página em extraida lança TransicaoInvalidaError sem gravar nada', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  store.registrarPagina({ tipo: 'site-page', id: '101', hash: 'h', meta: META, arquivoRaw: 'x.json', execucaoId: exec });
  const antes = linha(store);
  const eventosAntes = eventos(store);

  assert.throws(() => store.registrarLayout('site-page', '101', LAYOUT), TransicaoInvalidaError);
  assert.throws(() => store.reprovarLayout('site-page', '101', 'x'), /fora da etapa de layout/);

  assert.deepEqual(linha(store), antes);
  assert.deepEqual(eventos(store), eventosAntes);
});

test('EST-03: uma exceção dentro da transação de uma página não altera nem ela nem as outras', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  paginaMd(store, exec, 'site-page', '101');
  paginaMd(store, exec, 'site-page', '102');
  store.registrarLayout('site-page', '102', { ...LAYOUT, arquivo: 'data/layouts/pt-br/site-page-102.json' });
  const antes = [linha(store, 'site-page', '101'), linha(store, 'site-page', '102')];
  const eventosAntes = eventos(store);

  // Uma origem fora do CHECK falha dentro da própria escrita da página.
  assert.throws(() => store.registrarLayout('site-page', '101', { ...LAYOUT, origem: 'manual' }), /CHECK constraint failed/);
  // Uma falha depois da escrita, na mesma transação da página, desfaz a escrita.
  assert.throws(() => store.transacao(() => {
    store.registrarLayout('site-page', '101', LAYOUT);
    throw new Error('falha ao gravar o arquivo do layout');
  }), /falha ao gravar/);

  assert.deepEqual([linha(store, 'site-page', '101'), linha(store, 'site-page', '102')], antes);
  assert.deepEqual(eventos(store), eventosAntes);
});

test('OBS-01: totaisAgente soma as chamadas, as reaproveitadas e os tokens só da execução pedida', () => {
  const store = openStore(':memory:');
  const exec = store.iniciarExecucao('layout');
  const outra = store.iniciarExecucao('layout');
  const chamada = { execucaoId: exec, tipo: 'site-page', paginaId: '101', tentativa: 1, hashRequisicao: 'r1', resultado: 'ok' };
  store.registrarChamadaAgente({ ...chamada, reaproveitada: false, inputTokens: 1000, outputTokens: 200, cacheReadTokens: 30000 });
  store.registrarChamadaAgente({ ...chamada, tentativa: 2, hashRequisicao: 'r2', reaproveitada: false,
    inputTokens: 1500, outputTokens: 300, cacheReadTokens: 30000, resultado: 'reprovado' });
  store.registrarChamadaAgente({ ...chamada, paginaId: '102', hashRequisicao: 'r3', reaproveitada: true,
    inputTokens: 900, outputTokens: 100, cacheReadTokens: 0 });
  store.registrarChamadaAgente({ ...chamada, execucaoId: outra, reaproveitada: false, inputTokens: 7, outputTokens: 7, cacheReadTokens: 7 });

  assert.deepEqual(store.totaisAgente(exec),
    { chamadas: 2, reaproveitadas: 1, inputTokens: 2500, outputTokens: 500, cacheReadTokens: 60000 });
  assert.deepEqual(store.totaisAgente(999),
    { chamadas: 0, reaproveitadas: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 });
  assert.deepEqual({ ...store.db.prepare("SELECT * FROM agente_chamadas WHERE hash_requisicao = 'r3'").get() }, {
    execucao_id: exec, tipo: 'site-page', pagina_id: '102', tentativa: 1, hash_requisicao: 'r3', reaproveitada: 1,
    input_tokens: 900, output_tokens: 100, cache_read_tokens: 0, resultado: 'ok',
  });
});

// --- T21: consultas da REP-02 ---------------------------------------------------------------------------------
test('REP-02: o motivo da pendência é o texto do erro até o primeiro ":" depois de "layout: "', () => {
  assert.deepEqual([
    'layout: requer agente: antigo/modules/x titulo', 'layout: agente: conteúdo perdido: widgets.a.b',
    'layout: MD inválido: bloco 1: JSON inválido', 'layout: JSON bruto inválido: arquivo não encontrado', 'layout: sem dois pontos',
  ].map(motivoDaPendencia), ['requer agente', 'agente', 'MD inválido', 'JSON bruto inválido', 'sem dois pontos']);
});

test('REP-02: resumoLayout conta as validadas do escopo por origem e as pendentes do escopo por motivo, da mais frequente', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  for (const id of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
    paginaMd(store, exec, 'site-page', id, ['8', '9'].includes(id) ? { ...META, archivedInDashboard: true } : META);
  }
  const layout = (id, origem) => store.registrarLayout('site-page', id, { ...LAYOUT, origem, arquivo: `data/layouts/pt-br/site-page-${id}.json` });
  layout('1', 'mapa');
  layout('2', 'mapa');
  layout('3', 'agente');
  store.reprovarLayout('site-page', '4', 'template sem mapa: antigo/templates/a.html');
  store.reprovarLayout('site-page', '5', 'requer agente: antigo/modules/b titulo');
  store.reprovarLayout('site-page', '6', 'requer agente: antigo/modules/c texto');
  // Um erro que não é do layout (Fase 1) não conta como pendência do layout.
  store.registrarErro('site-page', '7', 'bloco 1: campo x diferente');
  // Fora do escopo (arquivadas): não contam.
  layout('8', 'mapa');
  store.reprovarLayout('site-page', '9', 'requer agente: antigo/modules/d texto');

  assert.deepEqual(store.resumoLayout(), {
    validadas: { mapa: 2, agente: 1 },
    pendentes: [{ motivo: 'requer agente', paginas: 2 }, { motivo: 'template sem mapa', paginas: 1 }],
  });
});

test('REP-02: modulosSemMapa lista os módulos legados sem linha aprovada, pelas páginas do escopo que eles bloqueiam', () => {
  const store = openStore(':memory:', { agora: () => AGORA });
  const exec = store.iniciarExecucao('extract');
  for (const [caminho, tema] of [['antigo/modules/a', 'antigo'], ['antigo/modules/aprovado', 'antigo'], ['antigo/modules/e', 'antigo'],
    ['antigo/modules/z', 'antigo'], ['antigo/modules/c', 'antigo'], ['antigo/modules/d', 'antigo'], ['@hubspot/rich_text', '@hubspot'],
    ['cortex/modules/novo', 'cortex']]) {
    store.upsertModulo({ moduleId: null, idSandbox: null, caminho, tema });
    store.gravarChecagem('modulo', caminho, { existe: 'sim', tema });
  }
  const ref = (ordem, caminho, moduleId = null) => ({
    ordem, estrutura: 'widgets', caminhoNoJson: `widgets.m${ordem}`, tipoReferencia: caminho ? 'absoluto' : 'module_id',
    referencia: caminho ?? String(moduleId), moduleId, caminhoResolvido: caminho, existe: 'sim', motivo: null,
  });
  const usa = (id, caminhos, meta = META) => {
    paginaMd(store, exec, 'site-page', id, meta);
    store.substituirDependencias('site-page', id, caminhos.map((caminho, i) => (typeof caminho === 'number' ? ref(i + 1, null, caminho) : ref(i + 1, caminho))));
  };
  // Nativo, temaNovo existente e referência só por module_id (A3) não são legados; o aprovado tem mapa.
  usa('1', ['antigo/modules/a', 'antigo/modules/aprovado', '@hubspot/rich_text', 'cortex/modules/novo', 777, 'antigo/modules/z']);
  usa('2', ['antigo/modules/a', 'antigo/modules/e', 'antigo/modules/a']);
  // Já validada: não está bloqueada. Arquivada: fora do escopo.
  usa('3', ['antigo/modules/c']);
  store.registrarLayout('site-page', '3', LAYOUT);
  usa('4', ['antigo/modules/d'], { ...META, archivedInDashboard: true });

  assert.deepEqual(store.modulosSemMapa({ aprovados: ['antigo/modules/aprovado'], temaNovo: 'cortex', temasNativos: ['@hubspot'] }), [
    { modulo: 'antigo/modules/a', paginas: 2 }, { modulo: 'antigo/modules/e', paginas: 1 }, { modulo: 'antigo/modules/z', paginas: 1 },
  ]);
});
