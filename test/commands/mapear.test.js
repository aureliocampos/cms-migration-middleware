// Comando mapear (MAP-01 a MAP-06, OBS-01, SEG-01): ctx falso, cliente HubSpot falso, MDs sintéticos num
// diretório temporário e SQLite em memória.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/mapear.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';
import { parseContent } from '../../src/extract/content-parser.js';
import { escreverCsv, lerCsv } from '../../src/maps/csv-io.js';
import { openStore } from '../../src/store/inventory-store.js';
import { renderMarkdown } from '../../src/transform/to-markdown.js';

const MODULOS = '/content/api/v4/custom_widgets';
const TEMPLATES = '/content/api/v2/templates';
const CONFIG = { hubspot: { modulesListPath: MODULOS, templatesListPath: TEMPLATES, pageSize: 100 } };
const MIGRACAO = { temaNovo: 'cortex', temasNativos: ['@hubspot', '@marketplace'] };
const CABECALHO = '<!--\n  templateType: page\n  isAvailableForNewContent: true\n-->\n';

let root;
let dataDir;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'mapear-')); dataDir = join(root, 'data'); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

// Cliente HubSpot falso: as duas listagens numa página só; erro = lançado no lugar da listagem v4.
function clienteFalso({ erro } = {}) {
  const chamadas = [];
  const respostas = {
    [MODULOS]: [
      { path: '/cortex/modules/hero.module', moduleId: 501, deleted: false, source: 'SEGREDO',
        fields: [{ name: 'titulo', type: 'text' }, { name: 'imagem_fundo', type: 'image' }] },
      { path: 'antigo/modules/hero-banner', moduleId: 9, deleted: false, fields: [] },
    ],
    [TEMPLATES]: [
      { path: '/cortex/templates/home.html', source: `${CABECALHO}{% dnd_area "dnd_area" %}` },
      { path: 'cortex/templates/oferta-lp.html', source: `${CABECALHO}{%- dnd_area 'cx_lp' %}` },
    ],
  };
  return {
    chamadas,
    get: async (path, query) => {
      chamadas.push(path);
      if (erro && path === MODULOS) throw erro;
      const objects = query.offset === 0 ? respostas[path] : [];
      return { status: 200, headers: new Headers(), body: { objects, total: respostas[path].length } };
    },
  };
}

const widget = (order, body) => ({ type: 'module', order, body });
const PAGINAS = [
  {
    tipo: 'site-page', id: '1', templatePath: 'antigo/templates/home.html', templateExiste: 'sim',
    widgets: {
      hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Olá', imagem: { src: 'https://x/a.png', alt: 'A' } }),
      texto: widget(2, { path: '@hubspot/rich_text', html: '<p>nativo</p>' }),
    },
    refs: { hero: 'antigo/modules/hero-banner', texto: '@hubspot/rich_text' },
  },
  {
    tipo: 'landing-page', id: '2', templatePath: 'antigo/templates/promo-oferta.html', templateExiste: 'nao',
    widgets: {
      cores: widget(1, { path: 'antigo/modules/color-theme-config', cor_primaria: '#fff', modo: 'escuro' }),
      hero: widget(2, { path: 'antigo/modules/hero-banner', titulo: 'Oi', subtitulo: 'Sub' }),
      novo: widget(3, { path: 'cortex/modules/hero', titulo: 'Já no tema novo' }),
    },
    refs: { cores: 'antigo/modules/color-theme-config', hero: 'antigo/modules/hero-banner', novo: 'cortex/modules/hero' },
  },
];

// Inventário da Fase 1: páginas em md_gerado com o MD gerado pelo renderMarkdown, as referências resolvidas
// em pagina_modulos e a existência de módulos e templates.
function inventario() {
  const store = openStore(':memory:', { agora: () => '2026-11-29T12:00:00.000Z' });
  const execucaoId = store.iniciarExecucao('extract');
  for (const [caminho, tema] of [['antigo/modules/hero-banner', 'antigo'], ['antigo/modules/color-theme-config', 'antigo'],
    ['cortex/modules/hero', 'cortex']]) {
    store.upsertModulo({ moduleId: null, idSandbox: null, caminho, tema });
    store.gravarChecagem('modulo', caminho, { existe: 'sim', tema });
  }
  for (const p of PAGINAS) {
    const pagina = { id: p.id, name: `Página ${p.id}`, language: 'pt-br', templatePath: p.templatePath, widgets: p.widgets };
    const tema = p.templatePath.split('/')[0];
    store.registrarPagina({ tipo: p.tipo, id: p.id, hash: `h${p.id}`, execucaoId, arquivoRaw: `data/raw/paginas/${p.tipo}-${p.id}.json`,
      meta: { ...pagina, tema, temaLegado: true } });
    store.gravarChecagem('template', p.templatePath, { existe: p.templateExiste, tema });
    const blocos = parseContent(pagina);
    store.substituirDependencias(p.tipo, p.id, blocos.map((bloco) => ({
      ordem: bloco.ordem, estrutura: bloco.estrutura, caminhoNoJson: bloco.caminho_no_json, tipoReferencia: 'absoluto',
      referencia: bloco.modulo.path, moduleId: null, caminhoResolvido: p.refs[bloco.caminho_no_json.split('.')[1]], existe: 'sim', motivo: null,
    })));
    const linha = store.db.prepare('SELECT * FROM paginas WHERE tipo = ? AND id = ?').get(p.tipo, p.id);
    const md = renderMarkdown({ pagina, linha, dependencias: {}, blocos });
    const arquivoMd = `data/markdown/pt-br/${p.tipo}-${p.id}.md`;
    mkdirSync(join(dataDir, 'markdown', 'pt-br'), { recursive: true });
    writeFileSync(join(root, arquivoMd), md);
    store.mudarEstado(p.tipo, p.id, 'md_gerado', 'md verificado', { arquivo_md: arquivoMd });
  }
  return store;
}

async function executar(store, { argv = [], client = clienteFalso() } = {}) {
  const saida = [];
  const erros = [];
  const ctx = { client, config: CONFIG, migracao: MIGRACAO, dataDir, store, out: (l) => saida.push(l), err: (l) => erros.push(l) };
  const codigo = await run(argv, ctx);
  return { codigo, saida, erros };
}

const lerMapa = (nome) => lerCsv(readFileSync(join(dataDir, 'mapas', nome), 'utf8'));

test('MAP-01 a MAP-05 e OBS-01: gera os 3 CSVs e o catálogo com o conteúdo esperado', async () => {
  const store = inventario();
  const { codigo, saida, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));

  // Proposta calculada à mão: hero-banner × hero = 0,4 × 1/2 ({hero, banner} × {hero}) + 0,6 × 2/3 (titulo e
  // imagem de 3 campos) = 0,60. color-theme-config só tem cor e config: descartar.
  assert.deepEqual(lerMapa('mapa-modulos.csv').linhas, [
    { modulo_legado: 'antigo/modules/hero-banner', tema: 'antigo', usos: '2', paginas: '2', destino: 'cortex/modules/hero',
      pontuacao: '0.60', motivo: 'pontuação 0.60; seguintes: nenhum', aprovado: '' },
    { modulo_legado: 'antigo/modules/color-theme-config', tema: 'antigo', usos: '1', paginas: '1', destino: 'descartar',
      pontuacao: '', motivo: 'só configuração', aprovado: '' },
  ]);
  assert.deepEqual(lerMapa('mapa-campos.csv').linhas.map((l) => [l.modulo_legado.split('/').at(-1), l.campo_legado, l.tipo_legado,
    l.blocos, l.exemplo, l.destino, l.tipo_destino, l.motivo]), [
    // O escopo vem por tipo e id: a landing-page 2 é lida antes da site-page 1.
    ['hero-banner', 'titulo', 'texto', '2', 'Oi', 'titulo', 'text', ''],
    ['hero-banner', 'subtitulo', 'texto', '1', 'Sub', '', '', 'sem campo compatível'],
    ['hero-banner', 'imagem', 'imagem', '1', 'https://x/a.png', 'imagem_fundo', 'image', ''],
    ['color-theme-config', 'cor_primaria', 'cor', '1', '#fff', 'descartar', '', 'módulo com descartar proposto'],
    ['color-theme-config', 'modo', 'config', '1', 'escuro', 'descartar', '', 'módulo com descartar proposto'],
  ]);
  assert.deepEqual(lerMapa('mapa-templates.csv').linhas, [
    { template_legado: 'antigo/templates/home.html', tema: 'antigo', existe: 'sim', paginas: '1', tipo_pagina: 'site-page',
      destino: 'cortex/templates/home.html', area: 'dnd_area', motivo: 'nome 1.00', aprovado: '' },
    { template_legado: 'antigo/templates/promo-oferta.html', tema: 'antigo', existe: 'nao', paginas: '1', tipo_pagina: 'landing-page',
      destino: 'cortex/templates/oferta-lp.html', area: 'cx_lp', motivo: 'nome 0.33', aprovado: '' },
  ]);

  const campos = [
    { filhos: [], multiplo: false, nome: 'titulo', obrigatorio: false, opcoes: null, repetidor: null, tipo: 'text' },
    { filhos: [], multiplo: false, nome: 'imagem_fundo', obrigatorio: false, opcoes: null, repetidor: null, tipo: 'image' },
  ];
  assert.equal(readFileSync(join(dataDir, 'catalogo', 'modulos.json'), 'utf8'),
    `${JSON.stringify([{ caminho: 'cortex/modules/hero', campos, moduleId: '501' }], null, 2)}\n`);
  assert.equal(readFileSync(join(dataDir, 'catalogo', 'templates.json'), 'utf8'), `${JSON.stringify([
    { areas: ['dnd_area'], caminho: 'cortex/templates/home.html' }, { areas: ['cx_lp'], caminho: 'cortex/templates/oferta-lp.html' },
  ], null, 2)}\n`);
  assert.doesNotMatch(readFileSync(join(dataDir, 'catalogo', 'modulos.json'), 'utf8'), /SEGREDO/);
  const noBanco = store.lerCatalogo();
  assert.deepEqual(noBanco.modulos.map(({ caminho, campos: c }) => ({ caminho, campos: c })), [{ caminho: 'cortex/modules/hero', campos }]);
  assert.deepEqual(noBanco.templates.map(({ caminho, areas }) => [caminho, areas]),
    [['cortex/templates/home.html', ['dnd_area']], ['cortex/templates/oferta-lp.html', ['cx_lp']]]);

  assert.deepEqual(saida, [
    'mapear: catálogo com 1 módulos e 2 templates de cortex, 0 avisos',
    'escopo: 2 páginas, 2 com MD lido, 0 sem MD',
    'data/mapas/mapa-modulos.csv: 2 linhas propostas, 2 novas, 0 fora do escopo',
    'data/mapas/mapa-campos.csv: 5 linhas propostas, 5 novas, 0 fora do escopo',
    'data/mapas/mapa-templates.csv: 2 linhas propostas, 2 novas, 0 fora do escopo',
    'catálogo: data/catalogo/modulos.json, data/catalogo/templates.json',
  ]);
});

test('MAP-06 e MAP-09: a segunda execução preserva o destino e o aprovado editados e o separador ; do Excel', async () => {
  const store = inventario();
  await executar(store);
  const { cabecalho, linhas } = lerMapa('mapa-modulos.csv');
  linhas[0].aprovado = 'sim';
  linhas[1].destino = 'cortex/modules/hero';
  linhas[1].aprovado = 'nao';
  linhas[0].usos = '999';
  writeFileSync(join(dataDir, 'mapas', 'mapa-modulos.csv'), escreverCsv(cabecalho, linhas, ';'));

  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 0);
  const depois = lerMapa('mapa-modulos.csv');
  assert.equal(depois.separador, ';');
  assert.deepEqual(depois.linhas.map((l) => [l.modulo_legado, l.usos, l.destino, l.aprovado]), [
    ['antigo/modules/hero-banner', '2', 'cortex/modules/hero', 'sim'],
    ['antigo/modules/color-theme-config', '1', 'cortex/modules/hero', 'nao'],
  ]);
  assert.equal(saida[2], 'data/mapas/mapa-modulos.csv: 2 linhas propostas, 0 novas, 0 fora do escopo');
});

// E3 (N22): o arquivo_md vem do banco e só é lido dentro de data/markdown. O arquivo existe fora dele, então sem a
// guarda a página 1 entraria na proposta (usos 2) em vez de ficar fora dela, contada como sem MD.
test('E3: arquivo_md fora de data/markdown deixa a página fora da proposta, mesmo que o arquivo exista', async () => {
  const store = inventario();
  const md = readFileSync(join(root, 'data/markdown/pt-br/site-page-1.md'), 'utf8');
  writeFileSync(join(root, 'fora.md'), md);
  store.db.prepare("UPDATE paginas SET arquivo_md = 'fora.md' WHERE tipo = 'site-page' AND id = '1'").run();
  const { codigo, saida, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assert.ok(saida.includes('escopo: 2 páginas, 1 com MD lido, 1 sem MD'), saida.join('\n'));
  const hero = lerMapa('mapa-modulos.csv').linhas.find((l) => l.modulo_legado === 'antigo/modules/hero-banner');
  assert.deepEqual([hero.usos, hero.paginas], ['1', '1']);
});

test('MAP-01 e tratamento de erros: uma falha da listagem v4 sai com 1 e não cria CSV nem catálogo', async () => {
  const store = inventario();
  const client = clienteFalso({ erro: new HubSpotError(`HubSpot respondeu 500 em ${MODULOS}`, { status: 500, path: MODULOS }) });
  const { codigo, saida, erros } = await executar(store, { client });
  assert.equal(codigo, 1);
  assert.deepEqual(saida, []);
  assert.deepEqual(erros, [`mapear: catálogo indisponível, nada foi escrito — FALHOU (500): HubSpot respondeu 500 em ${MODULOS}`]);
  assert.equal(existsSync(join(dataDir, 'mapas')), false);
  assert.equal(existsSync(join(dataDir, 'catalogo')), false);
  assert.deepEqual(store.lerCatalogo(), { modulos: [], templates: [] });
  // SEG-01: o cliente só recebeu o GET da listagem que falhou.
  assert.deepEqual(client.chamadas, [MODULOS]);
});

test('CLI-01: um argumento desconhecido mostra o uso, sai com 1 e não chama a HubSpot', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(inventario(), { argv: ['--agente'], client });
  assert.equal(codigo, 1);
  assert.equal(erros.at(-1), 'Uso: npm run mapear');
  assert.deepEqual(client.chamadas, []);
});

// MAP-06 com a E5 (P5): a linha que saiu do escopo fica no CSV, com a coluna de uso zerada nos 3 mapas: usos (e paginas)
// no de módulos, blocos no de campos e paginas no de templates. As outras colunas ficam como estavam.
test('MAP-06 (E5, P5): a linha que saiu do escopo fica com o uso zerado nos 3 CSVs', async () => {
  const store = inventario();
  await executar(store);
  // A landing-page 2 sai do escopo (arquivada): o color-theme-config, o subtitulo do hero-banner e o template promo-oferta
  // só existiam nela.
  store.db.prepare("UPDATE paginas SET arquivada = 1 WHERE tipo = 'landing-page' AND id = '2'").run();

  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 0);

  assert.deepEqual(lerMapa('mapa-modulos.csv').linhas.map((l) => [l.modulo_legado, l.usos, l.paginas, l.destino]), [
    ['antigo/modules/hero-banner', '1', '1', 'cortex/modules/hero'],
    ['antigo/modules/color-theme-config', '0', '0', 'descartar'],
  ]);
  assert.deepEqual(lerMapa('mapa-campos.csv').linhas.map((l) => [l.modulo_legado.split('/').at(-1), l.campo_legado, l.blocos]), [
    ['hero-banner', 'titulo', '1'],
    ['hero-banner', 'subtitulo', '0'],
    ['hero-banner', 'imagem', '1'],
    ['color-theme-config', 'cor_primaria', '0'],
    ['color-theme-config', 'modo', '0'],
  ]);
  assert.deepEqual(lerMapa('mapa-templates.csv').linhas.map((l) => [l.template_legado, l.paginas, l.destino]), [
    ['antigo/templates/home.html', '1', 'cortex/templates/home.html'],
    ['antigo/templates/promo-oferta.html', '0', 'cortex/templates/oferta-lp.html'],
  ]);
  assert.deepEqual(saida.slice(2, 5), [
    'data/mapas/mapa-modulos.csv: 1 linhas propostas, 0 novas, 1 fora do escopo',
    'data/mapas/mapa-campos.csv: 2 linhas propostas, 0 novas, 3 fora do escopo',
    'data/mapas/mapa-templates.csv: 1 linhas propostas, 0 novas, 1 fora do escopo',
  ]);
});
