// Comando layout sem agente (LAY-01, LAY-02, LAY-06, VAL-06, EST-02, EST-03, CLI-01, CLI-02, OBS-01, AGT-06):
// ctx falso, MDs sintéticos num diretório temporário, mapas aprovados escritos à mão e SQLite em memória.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/layout.js';
import { parseContent } from '../../src/extract/content-parser.js';
import { openStore } from '../../src/store/inventory-store.js';
import { renderMarkdown } from '../../src/transform/to-markdown.js';

const MIGRACAO = { temaNovo: 'cortex', temasNativos: ['@hubspot', '@marketplace'] };
const campo = (nome, tipo) => ({ nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [] });
const CATALOGO = {
  modulos: [
    { caminho: 'cortex/modules/hero', moduleId: '501', campos: [campo('titulo', 'text'), campo('imagem_fundo', 'image'), campo('subtitulo', 'text')] },
    { caminho: 'cortex/modules/cta', moduleId: '502', campos: [campo('botao', 'link'), campo('rotulo', 'text')] },
  ],
  templates: [{ caminho: 'cortex/templates/home.html', areas: ['dnd_area'] }],
};
const MODULE_MAP = { versao: 'v1', modulos: {
  'antigo/modules/cores': { campos: {}, destino: 'descartar' },
  'antigo/modules/cta': { campos: { link: 'botao', texto_extra: 'rotulo' }, destino: 'cortex/modules/cta' },
  'antigo/modules/hero-banner': { campos: { imagem: 'imagem_fundo', titulo: 'titulo' }, destino: 'cortex/modules/hero' },
} };
const TEMPLATE_MAP = { versao: 'v1', templates: {
  'antigo/templates/home.html': { area: 'dnd_area', destino: 'cortex/templates/home.html' },
} };
const MODULOS_LEGADOS = ['antigo/modules/hero-banner', 'antigo/modules/cores', 'antigo/modules/cta'];

const widget = (order, body) => ({ type: 'module', order, body });
const HOME = 'antigo/templates/home.html';
const MAPEADA = { id: '1', templatePath: HOME, widgets: {
  hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Olá', imagem: { src: 'https://x/a.png', alt: 'A' } }),
  texto: widget(2, { path: '@hubspot/rich_text', html: '<p>nativo</p>' }),
  cores: widget(3, { path: 'antigo/modules/cores', primaria: '#fff' }),
} };
const TEMPLATE_SEM_MAPA = { id: '2', templatePath: 'antigo/templates/sem-mapa.html', widgets: {
  hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Oi' }),
} };
const CAMPO_SEM_MAPA = { id: '3', templatePath: HOME, widgets: {
  hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Oi', subtitulo: 'Sem linha no mapa' }),
} };
const MD_ADULTERADO = { id: '4', templatePath: HOME, adulterar: true, widgets: {
  hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Oi' }),
} };
const COM_CTA = { id: '5', templatePath: HOME, widgets: {
  cta: widget(1, { path: 'antigo/modules/cta', link: { url: { href: 'https://site/c' } }, texto_extra: 'Clique' }),
} };

let root;
let dataDir;
let configDir;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'layout-'));
  dataDir = join(root, 'data');
  configDir = join(root, 'config');
  mkdirSync(configDir);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const caminhoDe = (body) => String(body.path).replace(/^\//, '');
const escreverMapas = (moduleMap = MODULE_MAP, templateMap = TEMPLATE_MAP) => {
  writeFileSync(join(configDir, 'module-map.json'), JSON.stringify(moduleMap));
  writeFileSync(join(configDir, 'template-map.json'), JSON.stringify(templateMap));
};

// Inventário da Fase 1 com as páginas em md_gerado, o MD do renderMarkdown, as referências resolvidas em
// pagina_modulos e o catálogo do tema novo gravado pelo mapear.
function inventario(paginas) {
  const store = openStore(':memory:', { agora: () => '2026-11-29T12:00:00.000Z' });
  const execucaoId = store.iniciarExecucao('extract');
  for (const caminho of [...MODULOS_LEGADOS, 'cortex/modules/hero']) {
    const tema = caminho.split('/')[0];
    store.upsertModulo({ moduleId: null, idSandbox: null, caminho, tema });
    store.gravarChecagem('modulo', caminho, { existe: 'sim', tema });
  }
  for (const p of paginas) {
    const pagina = { id: p.id, name: `Página ${p.id}`, language: 'pt-br', templatePath: p.templatePath, widgets: p.widgets };
    store.registrarPagina({ tipo: 'site-page', id: p.id, hash: `h${p.id}`, execucaoId, arquivoRaw: `data/raw/paginas/site-page-${p.id}.json`,
      meta: { ...pagina, tema: 'antigo', temaLegado: true } });
    store.gravarChecagem('template', p.templatePath, { existe: 'sim', tema: 'antigo' });
    const blocos = parseContent(pagina);
    store.substituirDependencias('site-page', p.id, blocos.map((bloco) => ({
      ordem: bloco.ordem, estrutura: bloco.estrutura, caminhoNoJson: bloco.caminho_no_json, tipoReferencia: 'absoluto',
      referencia: bloco.modulo.path, moduleId: null, caminhoResolvido: caminhoDe(bloco.campos), existe: 'sim', motivo: null,
    })));
    const linha = store.db.prepare('SELECT * FROM paginas WHERE tipo = ? AND id = ?').get('site-page', p.id);
    let md = renderMarkdown({ pagina, linha, dependencias: {}, blocos });
    if (p.adulterar) md = md.replace('```json bloco\n{', '```json bloco\n{{');
    const arquivoMd = `data/markdown/pt-br/site-page-${p.id}.md`;
    mkdirSync(join(dataDir, 'markdown', 'pt-br'), { recursive: true });
    writeFileSync(join(root, arquivoMd), md);
    store.mudarEstado('site-page', p.id, 'md_gerado', 'md verificado', { arquivo_md: arquivoMd });
  }
  store.substituirCatalogo(CATALOGO);
  return store;
}

// AGT-06 e SEG-01: um fetch falso no lugar do global registra qualquer chamada de rede durante o comando.
async function executar(store, argv = []) {
  const saida = [];
  const erros = [];
  const chamadasDeRede = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    chamadasDeRede.push(args);
    throw new Error('rede proibida no teste');
  };
  try {
    const ctx = { configDir, dataDir, migracao: MIGRACAO, store, out: (l) => saida.push(l), err: (l) => erros.push(l) };
    const codigo = await run(argv, ctx);
    return { codigo, saida, erros, chamadasDeRede };
  } finally {
    globalThis.fetch = fetchOriginal;
  }
}

const estado = (store, id) => ({ ...store.db.prepare(`SELECT estado_migracao, erro, origem_layout, arquivo_layout, hash_entrada_layout,
  strings_descartadas FROM paginas WHERE tipo = 'site-page' AND id = ?`).get(id) });
const eventos = (store, id) => store.db.prepare("SELECT de, para, detalhe FROM eventos WHERE pagina_id = ? ORDER BY id").all(id)
  .map((e) => ({ ...e }));
const arquivoLayout = (id) => join(dataDir, 'layouts', 'pt-br', `site-page-${id}.json`);
const instante = (arquivo) => statSync(arquivo, { bigint: true }).mtimeNs;

test('LAY-01, LAY-02, LAY-06, VAL-06 e OBS-01: 4 páginas dão 1 layout_validado e 3 pendentes com os motivos exatos', async () => {
  const store = inventario([MAPEADA, TEMPLATE_SEM_MAPA, CAMPO_SEM_MAPA, MD_ADULTERADO]);
  escreverMapas();
  const { codigo, saida, erros, chamadasDeRede } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assert.deepEqual(chamadasDeRede, []);

  const validada = estado(store, '1');
  assert.deepEqual({ ...validada, hash_entrada_layout: typeof validada.hash_entrada_layout }, {
    estado_migracao: 'layout_validado', erro: null, origem_layout: 'mapa', arquivo_layout: 'data/layouts/pt-br/site-page-1.json',
    hash_entrada_layout: 'string', strings_descartadas: 1,
  });
  assert.match(validada.hash_entrada_layout, /^[0-9a-f]{64}$/);
  assert.deepEqual([2, 3, 4].map((id) => [estado(store, String(id)).estado_migracao, estado(store, String(id)).erro]), [
    ['md_gerado', 'layout: template sem mapa: antigo/templates/sem-mapa.html'],
    ['md_gerado', 'layout: requer agente: antigo/modules/hero-banner subtitulo'],
    ['md_gerado', 'layout: MD inválido: bloco 1: JSON inválido'],
  ]);

  // LAY-06: o arquivo da página validada, com o template, a origem, os hashes e a grade da A6 (os widgets em
  // linhas de w = 12, na ordem do MD; o módulo de cores, com descartar aprovado, sai).
  const md = readFileSync(join(dataDir, 'markdown', 'pt-br', 'site-page-1.md'), 'utf8');
  const layout = JSON.parse(readFileSync(arquivoLayout('1'), 'utf8'));
  assert.deepEqual(layout, {
    pagina: { tipo: 'site-page', id: '1' },
    templatePath: 'cortex/templates/home.html',
    origem: 'mapa',
    hashes: { entrada: validada.hash_entrada_layout, md: createHash('sha256').update(md).digest('hex') },
    layoutSections: { dnd_area: { type: 'cell', name: 'dnd_area', params: {}, w: 12, x: 0, rows: [
      { 0: { type: 'custom_widget', name: 'modulo-1-1', w: 12, x: 0,
        params: { path: '/cortex/modules/hero', titulo: 'Olá', imagem_fundo: { src: 'https://x/a.png', alt: 'A' } } } },
      { 0: { type: 'custom_widget', name: 'modulo-2-1', w: 12, x: 0, params: { path: '@hubspot/rich_text', html: '<p>nativo</p>' } } },
    ] } },
    origens: { 'widgets.hero': ['layoutSections.dnd_area.rows[0].0'], 'widgets.texto': ['layoutSections.dnd_area.rows[1].0'] },
  });
  // Nada é gravado para as páginas que não passaram.
  for (const id of ['2', '3', '4']) assert.equal(existsSync(arquivoLayout(id)), false);

  assert.deepEqual(saida, [
    'layout: 4 páginas no escopo, 1 validadas pelo mapa, 0 validadas pelo agente, 3 pendentes (0 sem mudança desde a última execução)',
    'motivos de pendência mais frequentes:',
    '  1 × MD inválido: bloco 1: JSON inválido',
    '  1 × requer agente: antigo/modules/hero-banner subtitulo',
    '  1 × template sem mapa: antigo/templates/sem-mapa.html',
  ]);
});

test('EST-02: uma segunda execução sem mudança não regrava nada (mesmo mtime e mesmo conteúdo)', async () => {
  const store = inventario([MAPEADA, COM_CTA]);
  escreverMapas();
  await executar(store);
  const antes = ['1', '5'].map((id) => ({ conteudo: readFileSync(arquivoLayout(id), 'utf8'), mtime: instante(arquivoLayout(id)) }));
  const eventosAntes = ['1', '5'].map((id) => eventos(store, id));

  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 0);
  assert.deepEqual(['1', '5'].map((id) => ({ conteudo: readFileSync(arquivoLayout(id), 'utf8'), mtime: instante(arquivoLayout(id)) })), antes);
  assert.deepEqual(['1', '5'].map((id) => eventos(store, id)), eventosAntes);
  assert.deepEqual(saida, ['layout: 2 páginas no escopo, 2 validadas pelo mapa, 0 validadas pelo agente, 0 pendentes (2 sem mudança desde a última execução)']);
});

test('EST-02: mudar uma linha do mapa usada por uma página refaz só ela', async () => {
  const store = inventario([MAPEADA, COM_CTA]);
  escreverMapas();
  await executar(store);
  const mtimeMapeada = instante(arquivoLayout('1'));
  const eventosMapeada = eventos(store, '1');
  const hashAntes = estado(store, '5').hash_entrada_layout;

  // A pessoa aprova descartar o texto_extra do cta: só a página 5 usa essa linha.
  const moduleMap = structuredClone(MODULE_MAP);
  moduleMap.modulos['antigo/modules/cta'].campos.texto_extra = 'descartar';
  escreverMapas(moduleMap);
  const { saida } = await executar(store);

  assert.equal(instante(arquivoLayout('1')), mtimeMapeada);
  assert.deepEqual(eventos(store, '1'), eventosMapeada);
  const refeita = estado(store, '5');
  assert.equal(refeita.estado_migracao, 'layout_validado');
  assert.notEqual(refeita.hash_entrada_layout, hashAntes);
  assert.equal(refeita.strings_descartadas, 1);
  assert.deepEqual(eventos(store, '5').slice(-2).map(({ de, para }) => [de, para]), [['layout_validado', 'md_gerado'], ['md_gerado', 'layout_validado']]);
  const { layoutSections } = JSON.parse(readFileSync(arquivoLayout('5'), 'utf8'));
  assert.deepEqual(layoutSections.dnd_area.rows[0][0].params, { path: '/cortex/modules/cta', botao: { url: { href: 'https://site/c' } } });
  assert.deepEqual(saida, ['layout: 2 páginas no escopo, 2 validadas pelo mapa, 0 validadas pelo agente, 0 pendentes (1 sem mudança desde a última execução)']);
});

test('CLI-01: --limite sem --agente, --limite 0, --limite que não é inteiro e um argumento desconhecido mostram o uso e saem com 1', async () => {
  const store = inventario([MAPEADA]);
  escreverMapas();
  for (const argv of [['--limite', '3'], ['--agente', '--limite', '0'], ['--agente', '--limite', '2.5'], ['--desconhecido']]) {
    const { codigo, erros, saida } = await executar(store, argv);
    assert.equal(codigo, 1, argv.join(' '));
    assert.equal(erros.at(-1), 'Uso: npm run layout [-- --agente] [--limite <n>]', argv.join(' '));
    assert.deepEqual(saida, []);
  }
  assert.equal(estado(store, '1').estado_migracao, 'md_gerado');
});

test('A7 e AGT-06: com --agente --limite, a página que precisaria do agente fica pendente com requer agente, sem rede', async () => {
  const store = inventario([MAPEADA, CAMPO_SEM_MAPA]);
  escreverMapas();
  const { codigo, chamadasDeRede } = await executar(store, ['--agente', '--limite', '2']);
  assert.equal(codigo, 0);
  assert.deepEqual(chamadasDeRede, []);
  assert.equal(estado(store, '1').estado_migracao, 'layout_validado');
  assert.equal(estado(store, '3').erro, 'layout: requer agente: antigo/modules/hero-banner subtitulo');
});

test('CLI-02: sem os JSONs de mapa, sai com 1, diz para rodar aprovar-mapas e não processa nenhuma página', async () => {
  const store = inventario([MAPEADA]);
  const eventosAntes = eventos(store, '1');
  const { codigo, erros, saida } = await executar(store);
  assert.equal(codigo, 1);
  assert.deepEqual(erros, ['layout: não encontrado: config/module-map.json, config/template-map.json. Rode npm run aprovar-mapas antes.']);
  assert.deepEqual(saida, []);
  assert.deepEqual(estado(store, '1'), {
    estado_migracao: 'md_gerado', erro: null, origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null,
  });
  assert.deepEqual(eventos(store, '1'), eventosAntes);
  assert.equal(existsSync(join(dataDir, 'layouts')), false);
});
