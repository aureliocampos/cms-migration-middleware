import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../../src/store/inventory-store.js';
import { TransicaoInvalidaError } from '../../src/store/estados.js';

const AGORA = '2026-11-28T12:00:00.000Z';
const abrir = () => openStore(':memory:', { agora: () => AGORA });

const PAGINA = {
  id: '101', name: 'Home', slug: 'home', url: 'https://exemplo.test/home', domain: 'exemplo.test',
  language: 'pt-br', translatedFromId: '100', templatePath: 'cortex/templates/home.html',
  state: 'PUBLISHED', published: true, archivedInDashboard: false,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z', publishDate: '2026-01-15T00:00:00Z',
};
const META = { ...PAGINA, tema: 'cortex', temaLegado: false };

function registrar(store, execucaoId, { tipo = 'site-page', id = '101', hash = 'h1', meta = META } = {}) {
  return store.registrarPagina({ tipo, id, hash, meta, arquivoRaw: `data/raw/paginas/${tipo}-${id}.json`, execucaoId });
}
const linha = (store, tipo = 'site-page', id = '101') => ({
  ...store.db.prepare('SELECT * FROM paginas WHERE tipo = ? AND id = ?').get(tipo, id),
});
const eventos = (store) => store.db.prepare('SELECT tipo, pagina_id, de, para, quando, detalhe FROM eventos ORDER BY id').all().map((e) => ({ ...e }));

test('execuções: iniciarExecucao grava o comando e o início, finalizarExecucao grava o fim e o resultado', () => {
  const store = abrir();
  const id = store.iniciarExecucao('extract');
  assert.deepEqual({ ...store.db.prepare('SELECT * FROM execucoes WHERE id = ?').get(id) },
    { id, comando: 'extract', inicio: AGORA, fim: null, resultado: null });
  store.finalizarExecucao(id, 'ok');
  assert.deepEqual({ ...store.db.prepare('SELECT fim, resultado FROM execucoes WHERE id = ?').get(id) }, { fim: AGORA, resultado: 'ok' });
});

test('INV-01 e EST-02: página nova vira linha extraida com os metadados e um evento nova → extraida', () => {
  const store = abrir();
  const exec = store.iniciarExecucao('extract');
  assert.equal(registrar(store, exec), 'nova');
  assert.deepEqual(linha(store), {
    tipo: 'site-page', id: '101', nome: 'Home', slug: 'home', url: 'https://exemplo.test/home', dominio: 'exemplo.test',
    idioma: 'pt-br', id_original: '100', template_path: 'cortex/templates/home.html', tema: 'cortex', tema_legado: 0,
    estado_hubspot: 'PUBLISHED', publicada: 1, arquivada: 0,
    criada_em: '2026-01-01T00:00:00Z', atualizada_em: '2026-02-01T00:00:00Z', publicada_em: '2026-01-15T00:00:00Z',
    estado_migracao: 'extraida', depende_de_legado: 1, hash_raw: 'h1', arquivo_raw: 'data/raw/paginas/site-page-101.json',
    arquivo_md: null, erro: null, vista_em_execucao: exec, ausente_na_listagem: 0,
    origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null,
  });
  assert.deepEqual(eventos(store), [{ tipo: 'site-page', pagina_id: '101', de: null, para: 'extraida', quando: AGORA, detalhe: 'nova' }]);
});

test('INV-03: arquivada vem de archivedInDashboard (true → 1, ausente → 0)', () => {
  const store = abrir();
  const exec = store.iniciarExecucao('extract');
  registrar(store, exec, { id: '1', meta: { ...META, archivedInDashboard: true } });
  const { archivedInDashboard: _ignorado, ...semCampo } = META;
  registrar(store, exec, { id: '2', meta: semCampo });
  assert.equal(linha(store, 'site-page', '1').arquivada, 1);
  assert.equal(linha(store, 'site-page', '2').arquivada, 0);
});

for (const estado of ['extraida', 'md_gerado']) {
  test(`INV-04: mesmo hash com a página em ${estado} → inalterada, sem mudar o estado e sem evento novo`, () => {
    const store = abrir();
    const exec1 = store.iniciarExecucao('extract');
    registrar(store, exec1);
    if (estado === 'md_gerado') store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'data/markdown/pt-br/site-page-101.md' });
    const antes = linha(store);
    const eventosAntes = eventos(store);
    const exec2 = store.iniciarExecucao('extract');

    assert.equal(registrar(store, exec2), 'inalterada');

    assert.deepEqual(linha(store), { ...antes, vista_em_execucao: exec2 });
    assert.deepEqual(eventos(store), eventosAntes);
  });
}

test('INV-05: hash diferente com a página em md_gerado → alterada, volta para extraida, com evento conteudo_alterado', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'data/markdown/pt-br/site-page-101.md' });
  const exec2 = store.iniciarExecucao('extract');

  assert.equal(registrar(store, exec2, { hash: 'h2', meta: { ...META, name: 'Home v2', archivedInDashboard: true } }), 'alterada');

  const atual = linha(store);
  assert.equal(atual.estado_migracao, 'extraida');
  assert.equal(atual.hash_raw, 'h2');
  assert.equal(atual.nome, 'Home v2');
  assert.equal(atual.arquivada, 1);
  assert.equal(atual.vista_em_execucao, exec2);
  assert.deepEqual(eventos(store).at(-1), { tipo: 'site-page', pagina_id: '101', de: 'md_gerado', para: 'extraida', quando: AGORA, detalhe: 'conteudo_alterado' });
});

test('INV-05: hash diferente com a página ainda em extraida → alterada, fica extraida, com evento conteudo_alterado', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  assert.equal(registrar(store, store.iniciarExecucao('extract'), { hash: 'h2' }), 'alterada');
  assert.equal(linha(store).estado_migracao, 'extraida');
  assert.equal(linha(store).hash_raw, 'h2');
  assert.deepEqual(eventos(store).map((e) => [e.de, e.para, e.detalhe]),
    [[null, 'extraida', 'nova'], ['extraida', 'extraida', 'conteudo_alterado']]);
});

test('EST-01 e EST-02: mudarEstado extraida → md_gerado grava o estado, os extras e o evento', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'data/markdown/pt-br/site-page-101.md', erro: null });
  const atual = linha(store);
  assert.equal(atual.estado_migracao, 'md_gerado');
  assert.equal(atual.arquivo_md, 'data/markdown/pt-br/site-page-101.md');
  assert.deepEqual(eventos(store).at(-1), { tipo: 'site-page', pagina_id: '101', de: 'extraida', para: 'md_gerado', quando: AGORA, detalhe: 'md verificado' });
});

test('EST-01 e EST-03: transição inválida lança, faz rollback de toda a transação e não grava evento', () => {
  const store = abrir();
  const exec = store.iniciarExecucao('extract');
  registrar(store, exec);
  store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'a.md' });
  const antes = linha(store);
  const eventosAntes = eventos(store);

  assert.throws(() => store.transacao(() => {
    registrar(store, exec, { id: '202' });
    store.mudarEstado('site-page', '101', 'md_gerado', 'de novo', { arquivo_md: 'b.md' });
  }), TransicaoInvalidaError);

  assert.deepEqual(linha(store), antes);
  assert.deepEqual(eventos(store), eventosAntes);
  assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM paginas WHERE id = '202'").get().n, 0);
});

test('segurança: mudarEstado recusa um extra fora da lista de colunas, sem gravar nada', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  const eventosAntes = eventos(store);
  assert.throws(() => store.mudarEstado('site-page', '101', 'md_gerado', 'x', { 'erro = 1; --': 'x' }), /Campo não permitido/);
  assert.equal(linha(store).estado_migracao, 'extraida');
  assert.deepEqual(eventos(store), eventosAntes);
});

test('INV-06: marcarAusentes marca só as páginas do tipo que não foram vistas na execução, sem apagar nada', () => {
  const store = abrir();
  const exec1 = store.iniciarExecucao('extract');
  registrar(store, exec1, { id: '1' });
  registrar(store, exec1, { id: '2' });
  registrar(store, exec1, { tipo: 'landing-page', id: '9' });
  const exec2 = store.iniciarExecucao('extract');
  registrar(store, exec2, { id: '1' });

  assert.equal(store.marcarAusentes('site-page', exec2), 1);

  const ausentes = store.db.prepare('SELECT tipo, id, ausente_na_listagem AS a FROM paginas ORDER BY tipo, id').all().map((r) => ({ ...r }));
  assert.deepEqual(ausentes, [
    { tipo: 'landing-page', id: '9', a: 0 },
    { tipo: 'site-page', id: '1', a: 0 },
    { tipo: 'site-page', id: '2', a: 1 },
  ]);

  // A página que volta a aparecer deixa de ser ausente.
  registrar(store, store.iniciarExecucao('extract'), { id: '2' });
  assert.equal(linha(store, 'site-page', '2').ausente_na_listagem, 0);
});

test('paginasEm devolve só as páginas no estado pedido, por tipo e id', () => {
  const store = abrir();
  const exec = store.iniciarExecucao('extract');
  registrar(store, exec, { id: '2' });
  registrar(store, exec, { id: '1' });
  registrar(store, exec, { tipo: 'landing-page', id: '3' });
  store.mudarEstado('site-page', '2', 'md_gerado', 'md verificado', { arquivo_md: 'x.md' });

  assert.deepEqual(store.paginasEm('extraida').map((p) => [p.tipo, p.id]), [['landing-page', '3'], ['site-page', '1']]);
  assert.deepEqual(store.paginasEm('md_gerado').map((p) => [p.tipo, p.id, p.arquivo_md]), [['site-page', '2', 'x.md']]);
});

test('VER-02: registrarErro grava e limpa o erro sem mudar o estado e sem evento; página inexistente lança', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  const antes = eventos(store);
  store.registrarErro('site-page', '101', 'JSON bruto difere do hash; rode extract');
  assert.equal(linha(store).erro, 'JSON bruto difere do hash; rode extract');
  assert.equal(linha(store).estado_migracao, 'extraida');
  store.registrarErro('site-page', '101', null);
  assert.equal(linha(store).erro, null);
  assert.deepEqual(eventos(store), antes);
  assert.throws(() => store.registrarErro('site-page', '999', 'x'), /Página não encontrada/);
});

// EST-01, EST-02 e REP-01 (E5): uma página que sai de layout_validado por conteudo_alterado volta para extraida sem
// as colunas do layout anterior (o CSV de inventário não pode mostrar um layout que já não vale).
const SEM_LAYOUT = { origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null, erro: null };
const colunasDoLayout = (store) => {
  const { origem_layout: origem, arquivo_layout: arquivo, hash_entrada_layout: hash, strings_descartadas: descartadas, erro, estado_migracao: estado } = linha(store);
  return { estado, origem_layout: origem, arquivo_layout: arquivo, hash_entrada_layout: hash, strings_descartadas: descartadas, erro };
};

test('EST-01 e REP-01: layout_validado com hash novo → extraida, com origem, arquivo, hash de entrada e strings descartadas limpos', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'data/markdown/pt-br/site-page-101.md' });
  store.registrarLayout('site-page', '101', {
    origem: 'mapa', arquivo: 'data/layouts/pt-br/site-page-101.json', hash: 'hh', stringsDescartadas: 2,
  });
  assert.deepEqual(colunasDoLayout(store), {
    estado: 'layout_validado', origem_layout: 'mapa', arquivo_layout: 'data/layouts/pt-br/site-page-101.json',
    hash_entrada_layout: 'hh', strings_descartadas: 2, erro: null,
  });

  assert.equal(registrar(store, store.iniciarExecucao('extract'), { hash: 'h2' }), 'alterada');

  assert.deepEqual(colunasDoLayout(store), { estado: 'extraida', ...SEM_LAYOUT });
  assert.deepEqual(eventos(store).at(-1), { tipo: 'site-page', pagina_id: '101', de: 'layout_validado', para: 'extraida', quando: AGORA, detalhe: 'conteudo_alterado' });
});

test('EST-01 e REP-01: md_gerado com erro de layout e hash novo → extraida, sem o erro do layout anterior', () => {
  const store = abrir();
  registrar(store, store.iniciarExecucao('extract'));
  store.mudarEstado('site-page', '101', 'md_gerado', 'md verificado', { arquivo_md: 'data/markdown/pt-br/site-page-101.md' });
  store.reprovarLayout('site-page', '101', 'requer agente: antigo/modules/hero-banner subtitulo');
  assert.equal(linha(store).erro, 'layout: requer agente: antigo/modules/hero-banner subtitulo');

  assert.equal(registrar(store, store.iniciarExecucao('extract'), { hash: 'h2' }), 'alterada');

  assert.deepEqual(colunasDoLayout(store), { estado: 'extraida', ...SEM_LAYOUT });
});
