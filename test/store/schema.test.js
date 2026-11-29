import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../../src/store/inventory-store.js';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION, migrar } from '../../src/store/schema.js';

// Fase 2 (schema v3): catalogo_modulos, catalogo_templates e agente_chamadas.
const TABELAS = ['agente_chamadas', 'catalogo_modulos', 'catalogo_templates', 'eventos', 'execucoes', 'modulos',
  'pagina_estilos', 'pagina_modulos', 'paginas', 'templates'];

const tabelas = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
const versao = (db) => db.prepare('PRAGMA user_version').get().user_version;

function inserirExecucao(db) {
  return db.prepare("INSERT INTO execucoes (comando, inicio) VALUES ('extract', '2026-11-28T00:00:00.000Z')").run().lastInsertRowid;
}

function inserirPagina(db, { estado = 'extraida', id = '1' } = {}) {
  const execucao = inserirExecucao(db);
  db.prepare(`INSERT INTO paginas (tipo, id, tema, tema_legado, estado_migracao, hash_raw, arquivo_raw, vista_em_execucao)
    VALUES ('site-page', ?, 'cortex', 0, ?, 'h', 'data/raw/paginas/site-page-1.json', ?)`).run(id, estado, execucao);
}

test('EST-04: um banco novo fica com user_version = 3 e as 10 tabelas', () => {
  const store = openStore(':memory:');
  assert.equal(SCHEMA_VERSION, 3);
  assert.equal(versao(store.db), 3);
  assert.deepEqual(tabelas(store.db), TABELAS);
  store.fechar();
});

test('EST-04: cria a pasta do banco e reabrir não recria nem apaga nada', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'store-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'sub', 'migracao.db');

  const primeiro = openStore(caminho);
  assert.ok(existsSync(caminho));
  inserirPagina(primeiro.db);
  primeiro.fechar();

  const segundo = openStore(caminho);
  assert.equal(versao(segundo.db), 3);
  assert.deepEqual(tabelas(segundo.db), TABELAS);
  assert.equal(segundo.db.prepare('SELECT COUNT(*) AS n FROM execucoes').get().n, 1);
  assert.deepEqual(segundo.db.prepare('SELECT tipo, id FROM paginas').all().map((r) => ({ ...r })), [{ tipo: 'site-page', id: '1' }]);
  segundo.fechar();
});

test('EST-03: um erro dentro de transacao desfaz tudo o que foi gravado nela e o erro sobe', () => {
  const store = openStore(':memory:');
  const falha = new Error('falha simulada');
  assert.throws(() => store.transacao(() => {
    inserirExecucao(store.db);
    inserirExecucao(store.db);
    throw falha;
  }), (e) => e === falha);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM execucoes').get().n, 0);
  assert.equal(store.db.isTransaction, false);
  store.fechar();
});

test('EST-03: transacao sem erro faz commit e devolve o valor da função', () => {
  const store = openStore(':memory:');
  const id = store.transacao(() => inserirExecucao(store.db));
  assert.equal(id, 1);
  assert.equal(store.db.isTransaction, false);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM execucoes').get().n, 1);
  store.fechar();
});

test('EST-03: transacao dentro de transacao: um erro na externa desfaz também o que a interna gravou', () => {
  const store = openStore(':memory:');
  assert.throws(() => store.transacao(() => {
    store.transacao(() => inserirExecucao(store.db));
    throw new Error('falha depois da interna');
  }), /falha depois da interna/);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM execucoes').get().n, 0);
  store.fechar();
});

test('CHECK: estado_migracao fora de extraida/md_gerado é rejeitado', () => {
  const store = openStore(':memory:');
  assert.throws(() => inserirPagina(store.db, { estado: 'publicada' }), /CHECK constraint failed/);
  assert.doesNotThrow(() => inserirPagina(store.db, { estado: 'md_gerado', id: '2' }));
  store.fechar();
});

test('CHECK: existe inválido é rejeitado em templates, modulos e pagina_modulos', () => {
  const store = openStore(':memory:');
  const { db } = store;
  assert.throws(() => db.prepare("INSERT INTO templates (caminho, tema, existe) VALUES ('t/a.html', 't', ?)").run('nao_encontrado'), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO modulos (caminho, tema, existe) VALUES ('t/m', 't', ?)").run('talvez'), /CHECK constraint failed/);
  inserirPagina(db);
  const ref = db.prepare(`INSERT INTO pagina_modulos (tipo, pagina_id, ordem, estrutura, caminho_no_json, tipo_referencia, referencia, existe)
    VALUES ('site-page', '1', ?, 'widgets', 'widgets.a', 'module_id', '10', ?)`);
  assert.throws(() => ref.run(1, 'talvez'), /CHECK constraint failed/);
  assert.doesNotThrow(() => ref.run(2, 'nao_encontrado'));
  store.fechar();
});

test('EST-04 (E6): um banco v1 com dados migra até a versão atual sem perder linhas e ganha pagina_estilos', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'store-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'migracao.db');
  const v1 = new DatabaseSync(caminho);
  migrar(v1, 1);
  assert.equal(versao(v1), 1);
  assert.ok(!tabelas(v1).includes('pagina_estilos'));
  inserirPagina(v1, { id: '1' });
  inserirPagina(v1, { id: '2', estado: 'md_gerado' });
  v1.prepare("INSERT INTO templates (caminho, tema, existe) VALUES ('cortex/templates/a.html', 'cortex', 'sim')").run();
  v1.prepare(`INSERT INTO pagina_modulos (tipo, pagina_id, ordem, estrutura, caminho_no_json, tipo_referencia, referencia, existe)
    VALUES ('site-page', '1', 1, 'widgets', 'widgets.a', 'module_id', '10', 'nao_encontrado')`).run();
  v1.close();

  const store = openStore(caminho);
  t.after(() => store.fechar());
  assert.equal(versao(store.db), 3);
  assert.deepEqual(tabelas(store.db), TABELAS);
  const contar = (tabela) => store.db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
  assert.deepEqual(TABELAS.map((tabela) => [tabela, contar(tabela)]), [
    ['agente_chamadas', 0], ['catalogo_modulos', 0], ['catalogo_templates', 0], ['eventos', 0], ['execucoes', 2], ['modulos', 0], ['pagina_estilos', 0], ['pagina_modulos', 1], ['paginas', 2], ['templates', 1],
  ]);
  assert.deepEqual(store.db.prepare('SELECT id, estado_migracao FROM paginas ORDER BY id').all().map((r) => ({ ...r })),
    [{ id: '1', estado_migracao: 'extraida' }, { id: '2', estado_migracao: 'md_gerado' }]);
});

test('CHECK (E6): existe de pagina_estilos só aceita sim, nao ou indeterminado', () => {
  const store = openStore(':memory:');
  inserirPagina(store.db);
  const estilo = store.db.prepare(`INSERT INTO pagina_estilos (tipo, pagina_id, ordem, referencia, existe)
    VALUES ('site-page', '1', ?, '"a.css"', ?)`);
  assert.throws(() => estilo.run(1, 'nao_encontrado'), /CHECK constraint failed/);
  for (const [ordem, existe] of [[1, 'sim'], [2, 'nao'], [3, 'indeterminado']]) assert.doesNotThrow(() => estilo.run(ordem, existe));
  store.fechar();
});

// Fase 2 (schema v3, EST-01 e E1): paginas é recriada com o CHECK novo e as colunas do layout.

// Banco de fixture em v2 com 3 páginas, dependências, estilos, um template, um módulo e um evento.
function bancoV2(caminho) {
  const v2 = new DatabaseSync(caminho);
  migrar(v2, 2);
  assert.equal(versao(v2), 2);
  inserirPagina(v2, { id: '1' });
  inserirPagina(v2, { id: '2', estado: 'md_gerado' });
  inserirPagina(v2, { id: '10', estado: 'md_gerado' });
  v2.prepare(`UPDATE paginas SET nome = 'Home', template_path = 'antigo/templates/home.html', depende_de_legado = 1,
    arquivo_md = 'data/markdown/pt-br/site-page-2.md', erro = 'x', ausente_na_listagem = 1 WHERE id = '2'`).run();
  v2.prepare("INSERT INTO templates (caminho, tema, existe) VALUES ('antigo/templates/home.html', 'antigo', 'nao')").run();
  v2.prepare("INSERT INTO modulos (caminho, tema, module_id, existe) VALUES ('antigo/modules/a.module', 'antigo', '10', 'sim')").run();
  v2.prepare(`INSERT INTO pagina_modulos (tipo, pagina_id, ordem, estrutura, caminho_no_json, tipo_referencia, referencia,
    module_id, modulo_caminho, existe) VALUES ('site-page', '2', 1, 'widgets', 'widgets.a', 'module_id', '10', '10',
    'antigo/modules/a.module', 'sim')`).run();
  v2.prepare(`INSERT INTO pagina_estilos (tipo, pagina_id, ordem, referencia, caminho, tema, existe)
    VALUES ('site-page', '10', 1, '"antigo/css/a.css"', 'antigo/css/a.css', 'antigo', 'sim')`).run();
  v2.prepare(`INSERT INTO eventos (tipo, pagina_id, de, para, quando) VALUES ('site-page', '2', 'extraida', 'md_gerado',
    '2026-11-28T00:00:00.000Z')`).run();
  return v2;
}

// Foto de todas as tabelas de um banco, para comparar antes e depois.
const TABELAS_V2 = ['eventos', 'execucoes', 'modulos', 'pagina_estilos', 'pagina_modulos', 'paginas', 'templates'];
const foto = (db, lista = TABELAS_V2) => Object.fromEntries(lista.map((tabela) => [tabela,
  db.prepare(`SELECT * FROM ${tabela} ORDER BY rowid`).all().map((r) => ({ ...r }))]));
const indices = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name")
  .all().map((r) => r.name);

test('EST-01 (v3): um banco v2 com 3 páginas, dependências e estilos migra para v3 sem perder nem mudar nada', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'store-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'migracao.db');
  const v2 = bancoV2(caminho);
  const antes = foto(v2);
  v2.close();

  const store = openStore(caminho);
  t.after(() => store.fechar());
  assert.equal(versao(store.db), 3);
  assert.deepEqual(tabelas(store.db), TABELAS);
  const depois = foto(store.db);
  // As páginas mantêm cada valor e ganham as 4 colunas novas vazias. As outras tabelas ficam iguais.
  const NOVAS = { origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null };
  assert.equal(depois.paginas.length, 3);
  assert.deepEqual(depois.paginas, antes.paginas.map((pagina) => ({ ...pagina, ...NOVAS })));
  for (const tabela of TABELAS_V2.filter((nome) => nome !== 'paginas')) assert.deepEqual(depois[tabela], antes[tabela], tabela);
  assert.deepEqual(indices(store.db), ['idx_paginas_template', 'idx_pm_modulo']);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE name = ?').get('paginas_nova').n, 0);
  // As chaves estrangeiras continuam ligadas e apontam para a paginas nova.
  assert.equal(store.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.throws(() => store.db.prepare(`INSERT INTO pagina_modulos (tipo, pagina_id, ordem, estrutura, caminho_no_json,
    tipo_referencia, referencia, existe) VALUES ('site-page', '999', 1, 'widgets', 'widgets.a', 'module_id', '10', 'sim')`).run(),
  /FOREIGN KEY constraint failed/);
});

test('EST-01 (v3): estado_migracao aceita layout_validado e rejeita um estado desconhecido', () => {
  const store = openStore(':memory:');
  assert.doesNotThrow(() => inserirPagina(store.db, { estado: 'layout_validado', id: '1' }));
  assert.throws(() => inserirPagina(store.db, { estado: 'layout_reprovado', id: '2' }), /CHECK constraint failed/);
  store.fechar();
});

test('E1 (v3): origem_layout só aceita mapa, agente ou vazio, e as colunas do layout gravam os valores', () => {
  const store = openStore(':memory:');
  inserirPagina(store.db, { estado: 'layout_validado', id: '1' });
  const gravar = store.db.prepare(`UPDATE paginas SET origem_layout = ?, arquivo_layout = ?, hash_entrada_layout = ?,
    strings_descartadas = ? WHERE id = '1'`);
  assert.throws(() => gravar.run('manual', null, null, null), /CHECK constraint failed/);
  for (const origem of ['mapa', 'agente', null]) assert.doesNotThrow(() => gravar.run(origem, 'data/layouts/pt-br/site-page-1.json', 'abc', 2));
  assert.deepEqual({ ...store.db.prepare(`SELECT origem_layout, arquivo_layout, hash_entrada_layout, strings_descartadas
    FROM paginas WHERE id = '1'`).get() }, {
    origem_layout: null, arquivo_layout: 'data/layouts/pt-br/site-page-1.json', hash_entrada_layout: 'abc', strings_descartadas: 2,
  });
  store.fechar();
});

test('OBS-01 e MAP-01 (v3): as tabelas do catálogo e das chamadas do agente têm as colunas do design', () => {
  const store = openStore(':memory:');
  const colunas = (tabela) => store.db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name);
  assert.deepEqual(colunas('catalogo_modulos'), ['caminho', 'module_id', 'campos', 'hash']);
  assert.deepEqual(colunas('catalogo_templates'), ['caminho', 'areas', 'hash']);
  assert.deepEqual(colunas('agente_chamadas'), ['execucao_id', 'tipo', 'pagina_id', 'tentativa', 'hash_requisicao',
    'reaproveitada', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'resultado']);
  store.fechar();
});

test('EST-01 (v3): uma falha no meio da migração deixa o banco em v2, sem nenhuma mudança', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'store-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'migracao.db');
  const v2 = bancoV2(caminho);
  // Uma tabela com o nome da última criada pela v3 faz a migração falhar depois de paginas já ter sido recriada.
  v2.exec('CREATE TABLE agente_chamadas (x TEXT)');
  const schemaAntes = v2.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all().map((r) => ({ ...r }));
  const antes = foto(v2);
  v2.close();

  assert.throws(() => openStore(caminho), /already exists/);

  const db = new DatabaseSync(caminho);
  t.after(() => db.close());
  assert.equal(versao(db), 2);
  assert.deepEqual(db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all().map((r) => ({ ...r })), schemaAntes);
  assert.deepEqual(foto(db), antes);
  assert.throws(() => inserirPagina(db, { estado: 'layout_validado', id: '3' }), /CHECK constraint failed/);
});
