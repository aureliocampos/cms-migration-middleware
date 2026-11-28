import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../../src/store/inventory-store.js';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION, migrar } from '../../src/store/schema.js';

const TABELAS = ['eventos', 'execucoes', 'modulos', 'pagina_estilos', 'pagina_modulos', 'paginas', 'templates'];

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

test('EST-04: um banco novo fica com user_version = 2 e as 7 tabelas', () => {
  const store = openStore(':memory:');
  assert.equal(SCHEMA_VERSION, 2);
  assert.equal(versao(store.db), 2);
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
  assert.equal(versao(segundo.db), 2);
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

test('EST-04 (E6): um banco v1 com dados migra para v2 sem perder linhas e ganha pagina_estilos', (t) => {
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
  assert.equal(versao(store.db), 2);
  assert.deepEqual(tabelas(store.db), TABELAS);
  const contar = (tabela) => store.db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
  assert.deepEqual(TABELAS.map((tabela) => [tabela, contar(tabela)]), [
    ['eventos', 0], ['execucoes', 2], ['modulos', 0], ['pagina_estilos', 0], ['pagina_modulos', 1], ['paginas', 2], ['templates', 1],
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
