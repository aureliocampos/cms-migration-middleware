// Comando report (REP-01, REP-03, REP-06, OBS-01, CLI-02).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/report.js';
import { openStore } from '../../src/store/inventory-store.js';
import { AVISO_CANDIDATOS } from '../../src/report/dashboard-html.js';

const REP06 = 'Nenhuma página no inventário. Rode extract antes.';
const MIGRACAO = { temaNovo: 'cortex', temasNativos: ['@hubspot'], ambienteSourceCode: 'published' };
let root;
let dataDir;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'report-')); dataDir = join(root, 'data'); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

// Inventário de fixture: 2 páginas (uma com nome malicioso), um template órfão e um módulo órfão.
function popular(store) {
  const exec = store.iniciarExecucao('extract');
  store.upsertTemplateListado({ caminho: 'cortex/templates/home.html', tema: 'cortex', deleted: false });
  store.upsertTemplateListado({ caminho: 'antigo/templates/orfao.html', tema: 'antigo', deleted: false });
  store.upsertModulo({ moduleId: '300', idSandbox: '9300', caminho: 'antigo/modules/orfao', tema: 'antigo' });
  for (const [id, nome, templatePath] of [['1', '=HYPERLINK("http://evil")', 'cortex/templates/home.html'], ['2', '</script><script>alert(1)</script>', 'velho/templates/x.html']]) {
    const tema = templatePath.split('/')[0];
    store.registrarPagina({
      tipo: 'site-page', id, hash: `h${id}`, execucaoId: exec, arquivoRaw: `data/raw/paginas/site-page-${id}.json`,
      meta: { name: nome, templatePath, tema, temaLegado: tema !== 'cortex' },
    });
  }
  store.gravarChecagem('template', 'cortex/templates/home.html', { existe: 'sim', status: 200, tema: 'cortex' });
  store.gravarChecagem('template', 'velho/templates/x.html', { existe: 'nao', status: 404, tema: 'velho' });
  store.recalcularLegado('cortex', ['@hubspot']);
  return store;
}

async function executar({ store, argv = [] } = {}) {
  const saida = [];
  const erros = [];
  // Sem client e sem token (CLI-02): o report só lê o SQLite.
  const ctx = { client: null, config: {}, dataDir, migracao: MIGRACAO, out: (l) => saida.push(l), err: (l) => erros.push(l) };
  if (store) ctx.store = store;
  const codigo = await run(argv, ctx);
  return { codigo, saida, erros };
}

const relatorios = () => join(dataDir, 'relatorios');
const arquivosNaRaiz = () => readdirSync(root, { recursive: true });

test('REP-01, REP-03 e OBS-01: com um banco de fixture, gera o CSV e o painel e imprime o resumo com os totais', async () => {
  const { codigo, saida, erros } = await executar({ store: popular(openStore(':memory:')) });
  assert.equal(codigo, 0);
  assert.deepEqual(erros, []);
  assert.deepEqual(saida, [
    'report: 2 páginas, 1 dependem de legado, 1 templates inexistentes, 0 módulos não encontrados',
    'candidatos à exclusão: 1 templates, 1 módulos',
    'arquivos: data/relatorios/inventario.csv, data/relatorios/painel.html',
  ]);
  assert.deepEqual(readdirSync(relatorios()).sort(), ['inventario.csv', 'painel.html']);

  const csv = readFileSync(join(relatorios(), 'inventario.csv'), 'utf8');
  assert.ok(csv.startsWith('﻿"ID","tipo","nome",'));
  assert.equal(csv.split('\r\n').filter(Boolean).length, 3);
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));

  const html = readFileSync(join(relatorios(), 'painel.html'), 'utf8');
  assert.ok(html.includes('<dt>Páginas</dt><dd>2</dd>'));
  assert.ok(html.includes(AVISO_CANDIDATOS));
  assert.ok(html.includes('<li>antigo/templates/orfao.html</li>'));
  assert.ok(html.includes('<li>antigo/modules/orfao (module_id 300)</li>'));
  assert.ok(!html.includes('<script>alert(1)'));
});

test('REP-06: com o banco vazio, imprime a mensagem, não gera arquivo e sai com 1', async () => {
  const { codigo, saida, erros } = await executar({ store: openStore(':memory:') });
  assert.equal(codigo, 1);
  assert.deepEqual(erros, [REP06]);
  assert.deepEqual(saida, []);
  assert.equal(existsSync(relatorios()), false);
});

test('REP-06: sem data/migracao.db, imprime a mensagem, sai com 1 e não cria nem o banco nem os relatórios', async () => {
  const { codigo, erros } = await executar();
  assert.equal(codigo, 1);
  assert.deepEqual(erros, [REP06]);
  assert.deepEqual(arquivosNaRaiz(), []);
});

test('REP-06: com data/migracao.db existente mas sem páginas, sai com 1 e não gera relatórios', async () => {
  openStore(join(dataDir, 'migracao.db')).fechar();
  const { codigo, erros } = await executar();
  assert.equal(codigo, 1);
  assert.deepEqual(erros, [REP06]);
  assert.equal(existsSync(relatorios()), false);
});

test('EST-04 e ADR-006: sem ctx.store, lê data/migracao.db; a segunda execução gera os mesmos bytes', async () => {
  popular(openStore(join(dataDir, 'migracao.db'))).fechar();
  assert.equal((await executar()).codigo, 0);
  const csv = readFileSync(join(relatorios(), 'inventario.csv'));
  const html = readFileSync(join(relatorios(), 'painel.html'));
  assert.equal((await executar()).codigo, 0);
  assert.deepEqual(readFileSync(join(relatorios(), 'inventario.csv')), csv);
  assert.deepEqual(readFileSync(join(relatorios(), 'painel.html')), html);
  assert.deepEqual(readdirSync(relatorios()).sort(), ['inventario.csv', 'painel.html']);
});

test('CLI-01: argumento inválido mostra o uso e sai com 1, sem gerar arquivos', async () => {
  const { codigo, erros } = await executar({ store: popular(openStore(':memory:')), argv: ['--foo'] });
  assert.equal(codigo, 1);
  assert.equal(erros.at(-1), 'Uso: npm run report');
  assert.equal(existsSync(relatorios()), false);
});

test('REP-01 e REP-03 (E6): o CSV tem 26 colunas e conta as folhas com problema por temaNovo; o painel conta as páginas por folha', async () => {
  const store = popular(openStore(':memory:'));
  store.substituirEstilos('site-page', '1', [
    { ordem: 1, referencia: '"cortex/css/a.css"', caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim', motivo: null },
  ]);
  store.substituirEstilos('site-page', '2', [
    { ordem: 1, referencia: '"antigo/css/b.css"', caminho: 'antigo/css/b.css', tema: 'antigo', existe: 'sim', motivo: null },
    { ordem: 2, referencia: '"cortex/css/a.css"', caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim', motivo: null },
  ]);
  const { codigo } = await executar({ store });
  assert.equal(codigo, 0);

  const [cabecalho, ...registros] = readFileSync(join(relatorios(), 'inventario.csv'), 'utf8').slice(1).split('\r\n').filter(Boolean)
    .map((registro) => registro.slice(1, -1).split('","'));
  assert.equal(cabecalho.length, 26);
  const coluna = cabecalho.indexOf('folhas de estilo com problema');
  assert.equal(coluna, 14);
  assert.deepEqual(registros.map((r) => [r[0], r[coluna]]), [['1', '0'], ['2', '1']]);

  const html = readFileSync(join(relatorios(), 'painel.html'), 'utf8');
  assert.ok(html.includes('<tr><td>antigo</td><td>0</td><td>0</td><td>1</td></tr>'), 'antigo: 1 página pela folha');
  assert.ok(html.includes('<tr><td>cortex</td><td>1</td><td>0</td><td>2</td></tr>'), 'cortex: 2 páginas pela folha');
});

test('REP-01 (E6, SPG-6): uma folha de temasNativos fica fora da coluna folhas de estilo com problema, mesmo com existe = nao', async () => {
  const store = popular(openStore(':memory:'));
  store.substituirEstilos('site-page', '1', [
    { ordem: 1, referencia: '"@hubspot/css/x.css"', caminho: '@hubspot/css/x.css', tema: '@hubspot', existe: 'nao', motivo: null },
  ]);
  const { codigo } = await executar({ store });
  assert.equal(codigo, 0);
  const [cabecalho, ...registros] = readFileSync(join(relatorios(), 'inventario.csv'), 'utf8').slice(1).split('\r\n').filter(Boolean)
    .map((registro) => registro.slice(1, -1).split('","'));
  const coluna = cabecalho.indexOf('folhas de estilo com problema');
  assert.deepEqual(registros.map((r) => [r[0], r[coluna]]), [['1', '0'], ['2', '0']]);
});

test('REP-04 (E9): o painel não lista templates nem módulos sem uso do temaNovo ou de temasNativos', async () => {
  const store = popular(openStore(':memory:'));
  store.upsertTemplateListado({ caminho: 'cortex/templates/sobra.html', tema: 'cortex', deleted: false });
  store.upsertTemplateListado({ caminho: '@hubspot/templates/nativo.html', tema: '@hubspot', deleted: false });
  store.upsertModulo({ moduleId: '500', idSandbox: '9500', caminho: 'cortex/modules/sobra', tema: 'cortex' });
  const { codigo, saida } = await executar({ store });
  assert.equal(codigo, 0);
  assert.equal(saida[1], 'candidatos à exclusão: 1 templates, 1 módulos');
  const html = readFileSync(join(relatorios(), 'painel.html'), 'utf8');
  assert.ok(html.includes('<li>antigo/templates/orfao.html</li>'));
  assert.ok(!html.includes('cortex/templates/sobra.html'));
  assert.ok(!html.includes('@hubspot/templates/nativo.html'));
  assert.ok(!html.includes('cortex/modules/sobra'));
});

test('REP-01 e REP-02: o CSV traz a origem, o caminho do layout e as strings descartadas; o painel, o resumo do layout pelo module-map aprovado', async () => {
  const store = popular(openStore(':memory:'));
  const exec = store.iniciarExecucao('extract');
  for (const id of ['3', '4']) {
    store.registrarPagina({ tipo: 'site-page', id, hash: `h${id}`, execucaoId: exec, arquivoRaw: `data/raw/paginas/site-page-${id}.json`,
      meta: { name: `Página ${id}`, templatePath: 'velho/templates/x.html', tema: 'velho', temaLegado: true } });
  }
  store.recalcularLegado('cortex', ['@hubspot']);
  for (const id of ['2', '3', '4']) store.mudarEstado('site-page', id, 'md_gerado', 'md verificado', { arquivo_md: `data/markdown/pt-br/site-page-${id}.md` });
  store.registrarLayout('site-page', '2', { origem: 'mapa', arquivo: 'data/layouts/pt-br/site-page-2.json', hash: 'h', stringsDescartadas: 4 });
  store.reprovarLayout('site-page', '3', 'requer agente: velho/modules/sem-mapa titulo');
  store.reprovarLayout('site-page', '4', 'requer agente: velho/modules/sem-mapa texto');
  for (const id of ['3', '4']) {
    store.substituirDependencias('site-page', id, ['velho/modules/sem-mapa', 'velho/modules/aprovado'].map((caminho, i) => ({
      ordem: i + 1, estrutura: 'widgets', caminhoNoJson: `widgets.m${i + 1}`, tipoReferencia: 'absoluto', referencia: caminho,
      moduleId: null, caminhoResolvido: caminho, existe: 'sim', motivo: null,
    })));
  }
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config', 'module-map.json'), JSON.stringify({ versao: 'v1', modulos: { 'velho/modules/aprovado': { destino: 'descartar', campos: {} } } }));

  const { codigo, erros } = await executar({ store });
  assert.equal(codigo, 0, erros.join('\n'));
  const [cabecalho, ...registros] = readFileSync(join(relatorios(), 'inventario.csv'), 'utf8').slice(1).split('\r\n').filter(Boolean)
    .map((registro) => registro.slice(1, -1).split('","'));
  const origem = cabecalho.indexOf('origem do layout');
  assert.deepEqual(registros.map((r) => [r[0], r[origem - 2], ...r.slice(origem, origem + 3)]), [
    ['1', 'extraida', '', '', ''],
    ['2', 'layout_validado', 'mapa', 'data/layouts/pt-br/site-page-2.json', '4'],
    ['3', 'md_gerado', '', '', ''],
    ['4', 'md_gerado', '', '', ''],
  ]);

  const layout = readFileSync(join(relatorios(), 'painel.html'), 'utf8').split('<section id="layout">')[1].split('</section>')[0];
  assert.ok(layout.includes('<dt>Validadas pelo mapa</dt><dd>1</dd><dt>Validadas pelo agente</dt><dd>0</dd>'));
  assert.ok(layout.includes('<tr><td>requer agente</td><td>2</td></tr>'));
  assert.ok(layout.includes('<tr><td>velho/modules/sem-mapa</td><td>2</td></tr>'));
  assert.ok(!layout.includes('velho/modules/aprovado'));
});
