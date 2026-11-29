// Consultas do relatório (REP-01, REP-03, REP-04 com a E3, R6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../../src/store/inventory-store.js';

const AGORA = '2026-11-28T12:00:00.000Z';
const NATIVOS = ['@hubspot'];
const TEMA_NOVO = 'cortex';
const novoStore = () => openStore(':memory:', { agora: () => AGORA });

function pagina(store, execucaoId, { id, tipo = 'site-page', templatePath = 'cortex/templates/home.html', tema, ...meta }) {
  const temaFinal = tema ?? (templatePath ? templatePath.split('/')[0] : 'ausente');
  store.registrarPagina({
    tipo, id, hash: `h${id}`, execucaoId, arquivoRaw: `data/raw/paginas/${tipo}-${id}.json`,
    meta: { name: `Página ${id}`, templatePath, tema: temaFinal, temaLegado: temaFinal !== 'cortex', ...meta },
  });
}

const ref = (ordem, { caminho = null, moduleId = null, existe = 'sim', tipoReferencia = caminho ? 'absoluto' : 'module_id', motivo = null }) => ({
  ordem, estrutura: 'widgets', caminhoNoJson: `widgets.m${ordem}`, tipoReferencia,
  referencia: caminho ?? String(moduleId), moduleId, caminhoResolvido: caminho, existe, motivo,
});

// Universo: listagens v4 (módulos) e v2 (templates), mais páginas que usam parte delas.
function cenario() {
  const store = novoStore();
  const exec = store.iniciarExecucao('extract');
  store.upsertTemplateListado({ caminho: 'cortex/templates/home.html', tema: 'cortex', deleted: false });
  store.upsertTemplateListado({ caminho: 'antigo/templates/usado.html', tema: 'antigo', deleted: false });
  store.upsertTemplateListado({ caminho: 'antigo/templates/orfao.html', tema: 'antigo', deleted: false });
  store.upsertTemplateListado({ caminho: 'antigo/templates/apagado.html', tema: 'antigo', deleted: true });
  store.upsertTemplateListado({ caminho: 'cortex/templates/sobra.html', tema: 'cortex', deleted: false });

  store.upsertModulo({ moduleId: '100', idSandbox: '9100', caminho: 'cortex/modules/por-caminho', tema: 'cortex' });
  store.upsertModulo({ moduleId: '200', idSandbox: '9200', caminho: 'antigo/modules/por-id', tema: 'antigo' });
  store.upsertModulo({ moduleId: '300', idSandbox: '9300', caminho: 'antigo/modules/orfao', tema: 'antigo' });
  store.upsertModulo({ moduleId: '400', idSandbox: '9400', caminho: '@hubspot/rich_text', tema: '@hubspot' });
  store.upsertModulo({ moduleId: null, idSandbox: '9500', caminho: 'cortex/modules/orfao-sem-id', tema: 'cortex' });

  pagina(store, exec, { id: '1', templatePath: 'cortex/templates/home.html' });
  pagina(store, exec, { id: '2', templatePath: 'antigo/templates/usado.html' });
  pagina(store, exec, { id: '3', templatePath: 'antigo/templates/usado.html', archivedInDashboard: true });
  pagina(store, exec, { id: '4', templatePath: null });

  store.gravarChecagem('template', 'cortex/templates/home.html', { existe: 'sim', status: 200, tema: 'cortex' });
  store.gravarChecagem('template', 'antigo/templates/usado.html', { existe: 'sim', status: 200, tema: 'antigo' });
  store.gravarChecagem('modulo', 'cortex/modules/por-caminho', { existe: 'sim', status: 200, tema: 'cortex' });

  // Página 1: um módulo por caminho e outro só por module_id (o 200, sem caminho resolvido).
  store.substituirDependencias('site-page', '1', [
    ref(1, { caminho: 'cortex/modules/por-caminho' }),
    ref(2, { moduleId: '200', existe: 'indeterminado', motivo: 'listagem de módulos indisponível' }),
  ]);
  // Página 2: um módulo cortex e um module_id fora da listagem.
  store.substituirDependencias('site-page', '2', [
    ref(1, { caminho: 'cortex/modules/por-caminho' }),
    ref(2, { moduleId: '999', existe: 'nao_encontrado', motivo: 'module_id fora da listagem' }),
  ]);
  return { store, exec };
}

test('REP-04, E3 e E9: candidatos excluem módulos usados por caminho ou por module_id, os nativos, o temaNovo e os templates deleted ou em uso', () => {
  const { store } = cenario();
  const { templates, modulos } = store.candidatosExclusao(TEMA_NOVO, NATIVOS);
  assert.deepEqual(templates, [{ caminho: 'antigo/templates/orfao.html', tema: 'antigo' }]);
  assert.deepEqual(modulos, [{ caminho: 'antigo/modules/orfao', tema: 'antigo', moduleId: '300' }]);
});

test('REP-04 (E9): templates e módulos sem uso do temaNovo ou de temasNativos não são candidatos; os de outro tema são', () => {
  const { store } = cenario();
  store.upsertTemplateListado({ caminho: '@marketplace/tema/templates/x.html', tema: '@marketplace', deleted: false });
  store.upsertModulo({ moduleId: '600', idSandbox: '9600', caminho: '@marketplace/tema/modules/y', tema: '@marketplace' });
  const caminhos = (temaNovo, nativos) => {
    const { templates, modulos } = store.candidatosExclusao(temaNovo, nativos);
    return [...templates, ...modulos].map((item) => item.caminho);
  };
  assert.deepEqual(caminhos(TEMA_NOVO, ['@hubspot', '@marketplace']), ['antigo/templates/orfao.html', 'antigo/modules/orfao']);
  assert.deepEqual(caminhos(TEMA_NOVO, ['@hubspot']), [
    '@marketplace/tema/templates/x.html', 'antigo/templates/orfao.html', '@marketplace/tema/modules/y', 'antigo/modules/orfao',
  ]);
  assert.deepEqual(caminhos('outro', ['@hubspot', '@marketplace']), [
    'antigo/templates/orfao.html', 'cortex/templates/sobra.html', 'antigo/modules/orfao', 'cortex/modules/orfao-sem-id',
  ]);
});

test('REP-04: um módulo nativo sem uso só fica fora por ser nativo', () => {
  const { store } = cenario();
  const caminhos = (nativos) => store.candidatosExclusao(TEMA_NOVO, nativos).modulos.map((m) => m.caminho);
  assert.ok(!caminhos(NATIVOS).includes('@hubspot/rich_text'));
  assert.ok(caminhos([]).includes('@hubspot/rich_text'));
});

test('REP-04: um template ou módulo fora da listagem (só checado) não é candidato', () => {
  const store = novoStore();
  store.gravarChecagem('template', 'velho/templates/so-checado.html', { existe: 'nao', status: 404, tema: 'velho' });
  store.gravarChecagem('modulo', 'velho/modules/so-checado', { existe: 'nao', status: 404, tema: 'velho' });
  assert.deepEqual(store.candidatosExclusao(TEMA_NOVO, NATIVOS), {
    templates: [], modulos: [], templatesDisponivel: true, modulosDisponivel: true,
  });
});

test('REP-04 e design (erros): a falha da listagem na última extração marca a lista como indisponível', () => {
  const { store, exec } = cenario();
  assert.equal(store.candidatosExclusao(TEMA_NOVO, NATIVOS).templatesDisponivel, true);
  store.finalizarExecucao(exec, JSON.stringify({ codigo: 1, listagemModulos: false, listagemTemplates: false }));
  const resultado = store.candidatosExclusao(TEMA_NOVO, NATIVOS);
  assert.equal(resultado.templatesDisponivel, false);
  assert.equal(resultado.modulosDisponivel, false);
  const nova = store.iniciarExecucao('extract');
  store.finalizarExecucao(nova, JSON.stringify({ codigo: 0, listagemModulos: true, listagemTemplates: true }));
  assert.equal(store.candidatosExclusao(TEMA_NOVO, NATIVOS).templatesDisponivel, true);
  assert.equal(store.candidatosExclusao(TEMA_NOVO, NATIVOS).modulosDisponivel, true);
});

test('REP-03: o uso por tema conta as páginas por template e por módulo, em separado', () => {
  const { store } = cenario();
  assert.deepEqual(store.usoPorTema(), [
    { tema: '@hubspot', paginasTemplate: 0, paginasModulo: 0, paginasEstilo: 0 },
    { tema: 'antigo', paginasTemplate: 2, paginasModulo: 1, paginasEstilo: 0 },
    { tema: 'ausente', paginasTemplate: 1, paginasModulo: 0, paginasEstilo: 0 },
    { tema: 'cortex', paginasTemplate: 1, paginasModulo: 2, paginasEstilo: 0 },
  ]);
});

test('REP-03: os totais trazem páginas, dependentes de legado, templates inexistentes e módulos não encontrados', () => {
  const { store } = cenario();
  const exec = store.iniciarExecucao('extract');
  pagina(store, exec, { id: '5', templatePath: 'velho/templates/x.html' });
  pagina(store, exec, { id: '6', templatePath: 'velho/templates/x.html' });
  pagina(store, exec, { id: '7', templatePath: 'cortex/templates/home.html' });
  store.gravarChecagem('template', 'velho/templates/x.html', { existe: 'nao', status: 404, tema: 'velho' });
  store.gravarChecagem('modulo', 'velho/modules/sumiu', { existe: 'nao', status: 404, tema: 'velho' });
  store.substituirDependencias('site-page', '5', [ref(1, { caminho: 'velho/modules/sumiu', existe: 'nao' })]);
  store.substituirDependencias('site-page', '6', [ref(1, { caminho: 'velho/modules/sumiu', existe: 'nao' })]);
  store.recalcularLegado('cortex', NATIVOS);

  // Só a 7 (template cortex que existe, sem módulos) não depende de legado. A 1 tem um módulo indeterminado.
  // Templates inexistentes contam caminhos distintos; módulos não encontrados, referências distintas (nao ou nao_encontrado).
  assert.deepEqual(store.totais(), {
    paginas: 7, dependemDeLegado: 6, templatesInexistentes: 1, modulosNaoEncontrados: 2,
  });
});

test('REP-03: totais de um banco vazio são zero', () => {
  assert.deepEqual(novoStore().totais(), { paginas: 0, dependemDeLegado: 0, templatesInexistentes: 0, modulosNaoEncontrados: 0 });
});

test('REP-01: listarPaginas traz uma linha por página com os dados das colunas do CSV, na ordem de tipo e id numérico', () => {
  const { store } = cenario();
  const exec = store.iniciarExecucao('extract');
  pagina(store, exec, { id: '10', tipo: 'landing-page', templatePath: 'cortex/templates/home.html' });
  pagina(store, exec, { id: '11', templatePath: 'cortex/templates/home.html' });
  store.recalcularLegado('cortex', NATIVOS);
  store.mudarEstado('site-page', '1', 'md_gerado', 'teste', { arquivo_md: 'data/markdown/pt-br/site-page-1.md', erro: null });
  store.registrarErro('site-page', '2', 'bloco 1: campo x diferente');

  const linhas = store.listarPaginas();
  assert.deepEqual(linhas.map((l) => `${l.tipo} ${l.id}`), [
    'landing-page 10', 'site-page 1', 'site-page 2', 'site-page 3', 'site-page 4', 'site-page 11',
  ]);
  const [, um, dois, tres, quatro] = linhas;
  assert.deepEqual(um, {
    tipo: 'site-page', id: '1', nome: 'Página 1', url: null, slug: null, idioma: null, id_original: null,
    tema: 'cortex', tema_legado: 0, template_path: 'cortex/templates/home.html', template_existe: 'sim',
    depende_de_legado: 1, quantidade_modulos: 2, modulos_nao_encontrados: 0, folhas_estilo_com_problema: 0,
    estado_hubspot: null, arquivada: 0, criada_em: null, atualizada_em: null, publicada_em: null,
    estado_migracao: 'md_gerado', arquivo_md: 'data/markdown/pt-br/site-page-1.md',
    origem_layout: null, arquivo_layout: null, strings_descartadas: null, erro: null,
  });
  assert.equal(dois.modulos_nao_encontrados, 1);
  assert.equal(dois.erro, 'bloco 1: campo x diferente');
  assert.equal(dois.tema_legado, 1);
  assert.equal(tres.arquivada, 1);
  assert.equal(quatro.template_path, null);
  assert.equal(quatro.template_existe, null);
  assert.equal(quatro.tema, 'ausente');
  assert.equal(quatro.quantidade_modulos, 0);
});

test('REP-01: listarPaginas traz os metadados do HubSpot gravados na página', () => {
  const store = novoStore();
  const exec = store.iniciarExecucao('extract');
  pagina(store, exec, {
    id: '7', url: 'https://x.com/a', slug: 'a', language: 'en', translatedFromId: '6', state: 'PUBLISHED',
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z', publishDate: '2026-03-01T00:00:00Z',
  });
  const [linha] = store.listarPaginas();
  assert.deepEqual(
    [linha.url, linha.slug, linha.idioma, linha.id_original, linha.estado_hubspot, linha.criada_em, linha.atualizada_em, linha.publicada_em],
    ['https://x.com/a', 'a', 'en', '6', 'PUBLISHED', '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z'],
  );
});

test('R6: um template inexistente x.html aparece ligado a x__excluido.html, se esse estiver na listagem', () => {
  const store = novoStore();
  const exec = store.iniciarExecucao('extract');
  store.upsertTemplateListado({ caminho: 'tema/templates/x__excluido.html', tema: 'tema', deleted: false });
  store.upsertTemplateListado({ caminho: 'tema/templates/outro.html', tema: 'tema', deleted: false });
  pagina(store, exec, { id: '1', templatePath: 'tema/templates/x.html' });
  pagina(store, exec, { id: '2', templatePath: 'tema/templates/x.html' });
  pagina(store, exec, { id: '3', templatePath: 'tema/templates/y.html' });
  pagina(store, exec, { id: '4', templatePath: 'tema/templates/outro.html' });
  store.gravarChecagem('template', 'tema/templates/x.html', { existe: 'nao', status: 404, tema: 'tema' });
  store.gravarChecagem('template', 'tema/templates/y.html', { existe: 'nao', status: 404, tema: 'tema' });
  store.gravarChecagem('template', 'tema/templates/outro.html', { existe: 'sim', status: 200, tema: 'tema' });

  assert.deepEqual(store.templatesComMesmoNomeBase(), [
    { caminho: 'tema/templates/x.html', tema: 'tema', paginas: 2, semelhantes: ['tema/templates/x__excluido.html'] },
    { caminho: 'tema/templates/y.html', tema: 'tema', paginas: 1, semelhantes: [] },
  ]);
});

// E6: folhas de estilo no cenário: a página 1 usa uma folha de cortex e duas de um tema só de folhas;
// a 2 usa a mesma de cortex duas vezes, uma nativa e uma URL absoluta (sem tema).
const folha = (ordem, { caminho = null, tema = null, existe = 'sim', motivo = null }) => ({
  ordem, referencia: JSON.stringify(caminho ?? 'https://cdn.test/a.css'), caminho, tema, existe, motivo,
});
function cenarioComEstilos() {
  const { store } = cenario();
  store.substituirEstilos('site-page', '1', [
    folha(1, { caminho: 'cortex/css/main.css', tema: 'cortex' }),
    folha(2, { caminho: 'so-estilo/css/a.css', tema: 'so-estilo' }),
    folha(3, { caminho: 'so-estilo/css/b.css', tema: 'so-estilo', existe: 'nao' }),
  ]);
  store.substituirEstilos('site-page', '2', [
    folha(1, { caminho: 'cortex/css/main.css', tema: 'cortex' }),
    folha(2, { caminho: 'cortex/css/main.css', tema: 'cortex' }),
    folha(3, { caminho: '@hubspot/css/base.css', tema: '@hubspot', existe: 'nao' }),
    folha(4, { existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' }),
  ]);
  store.substituirEstilos('site-page', '3', [folha(1, { caminho: 'cortex/css/sumiu.css', tema: 'cortex', existe: 'nao' })]);
  return store;
}

test('REP-03 (E6): o uso por tema conta as páginas por folha de estilo, separado de template e de módulo', () => {
  assert.deepEqual(cenarioComEstilos().usoPorTema(), [
    { tema: '@hubspot', paginasTemplate: 0, paginasModulo: 0, paginasEstilo: 1 },
    { tema: 'antigo', paginasTemplate: 2, paginasModulo: 1, paginasEstilo: 0 },
    { tema: 'ausente', paginasTemplate: 1, paginasModulo: 0, paginasEstilo: 0 },
    { tema: 'cortex', paginasTemplate: 1, paginasModulo: 2, paginasEstilo: 3 },
    { tema: 'so-estilo', paginasTemplate: 0, paginasModulo: 0, paginasEstilo: 1 },
  ]);
});

test('REP-01 (E6): folhas_estilo_com_problema conta as folhas com tema legado ou existe diferente de sim, sem as nativas', () => {
  const linhas = cenarioComEstilos().listarPaginas('cortex', NATIVOS);
  assert.deepEqual(linhas.map((l) => [l.id, l.folhas_estilo_com_problema]), [['1', 2], ['2', 1], ['3', 1], ['4', 0]]);
});
