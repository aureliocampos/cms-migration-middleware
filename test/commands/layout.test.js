// Comando layout sem agente (LAY-01, LAY-02, LAY-06, VAL-06, EST-02, EST-03, CLI-01, CLI-02, OBS-01, AGT-06):
// ctx falso, MDs sintéticos num diretório temporário, mapas aprovados escritos à mão e SQLite em memória.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/layout.js';
import { ConfigError } from '../../src/core/config.js';
import { parseContent } from '../../src/extract/content-parser.js';
import { openStore } from '../../src/store/inventory-store.js';
import { renderMarkdown } from '../../src/transform/to-markdown.js';
import { createFakeFetch, fakeResponse } from '../helpers/fake-fetch.js';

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
// pagina_modulos e o catálogo do tema novo gravado pelo mapear. T24 (E3): o JSON bruto de cada página fica
// em data/raw/paginas, com o hash_raw do inventário = sha256 dos bytes; p.bruto troca o bruto gravado (o MD
// continua o da página) e p.semBruto não grava nenhum.
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const arquivoBruto = (id) => join(dataDir, 'raw', 'paginas', `site-page-${id}.json`);
function inventario(paginas) {
  const store = openStore(':memory:', { agora: () => '2026-11-29T12:00:00.000Z' });
  const execucaoId = store.iniciarExecucao('extract');
  for (const caminho of [...MODULOS_LEGADOS, 'cortex/modules/hero']) {
    const tema = caminho.split('/')[0];
    store.upsertModulo({ moduleId: null, idSandbox: null, caminho, tema });
    store.gravarChecagem('modulo', caminho, { existe: 'sim', tema });
  }
  for (const p of paginas) {
    const idioma = p.idioma ?? 'pt-br';
    const pagina = { id: p.id, name: `Página ${p.id}`, language: idioma, templatePath: p.templatePath, widgets: p.widgets,
      ...(p.layoutSections && { layoutSections: p.layoutSections }) };
    const bruto = JSON.stringify(p.bruto ?? pagina);
    if (!p.semBruto) {
      mkdirSync(join(dataDir, 'raw', 'paginas'), { recursive: true });
      writeFileSync(arquivoBruto(p.id), bruto);
    }
    store.registrarPagina({ tipo: 'site-page', id: p.id, hash: sha256(bruto), execucaoId, arquivoRaw: `data/raw/paginas/site-page-${p.id}.json`,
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
    const arquivoMd = `data/markdown/${idioma}/site-page-${p.id}.md`;
    mkdirSync(join(dataDir, 'markdown', idioma), { recursive: true });
    writeFileSync(join(root, arquivoMd), md);
    store.mudarEstado('site-page', p.id, 'md_gerado', 'md verificado', { arquivo_md: arquivoMd });
  }
  store.substituirCatalogo(CATALOGO);
  return store;
}

// AGT-06 e SEG-01: um fetch falso no lugar do global registra qualquer chamada de rede durante o comando.
async function executar(store, argv = [], extra = {}) {
  const saida = [];
  const erros = [];
  const chamadasDeRede = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    chamadasDeRede.push(args);
    throw new Error('rede proibida no teste');
  };
  try {
    const ctx = { configDir, dataDir, migracao: MIGRACAO, store, out: (l) => saida.push(l), err: (l) => erros.push(l), ...extra };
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

test('CLI-01 com a E4: --agente sem --limite mostra o uso e sai com 1, sem processar páginas, sem rede e sem pedir a chave', async () => {
  const store = inventario([MAPEADA, CAMPO_SEM_MAPA]);
  escreverMapas();
  const eventosAntes = ['1', '3'].map((id) => eventos(store, id));
  const { codigo, erros, saida, chamadasDeRede } = await executar(store, ['--agente']);
  assert.equal(codigo, 1);
  assert.deepEqual(erros, ['--agente exige --limite <n>', 'Uso: npm run layout [-- --agente] [--limite <n>]']);
  assert.deepEqual(saida, []);
  assert.deepEqual(chamadasDeRede, []);
  assert.deepEqual(['1', '3'].map((id) => eventos(store, id)), eventosAntes);
  assert.deepEqual(['1', '3'].map((id) => [estado(store, id).estado_migracao, estado(store, id).erro]), [['md_gerado', null], ['md_gerado', null]]);
});

// T20: com --agente o agente passa a ser chamado; o caso da A7 e da AGT-06 é a execução sem --agente (a raiz do
// teste não tem .env nem config/agente.json, então a chave e a config do agente não são exigidas).
test('A7 e AGT-06: sem --agente, a página que precisaria do agente fica pendente com requer agente, sem rede e sem a chave', async () => {
  const store = inventario([MAPEADA, CAMPO_SEM_MAPA]);
  escreverMapas();
  const { codigo, chamadasDeRede } = await executar(store, []);
  assert.equal(codigo, 0);
  assert.deepEqual(chamadasDeRede, []);
  assert.equal(estado(store, '1').estado_migracao, 'layout_validado');
  assert.equal(estado(store, '3').erro, 'layout: requer agente: antigo/modules/hero-banner subtitulo');
});

// VAL-06 e LAY-06 (V06a): o plano do mapa resolve, mas o layout montado reprova na validação (VAL-03: o catálogo
// marca o subtitulo do hero como obrigatório e o mapa não o preenche). O validador do caminho do mapa é a garantia
// de nunca gravar um layout inválido.
test('VAL-06 e LAY-06: o plano do mapa resolve, mas o layout montado reprova no validador; a página fica pendente e nada é gravado', async () => {
  const store = inventario([MAPEADA, COM_CTA]);
  const hero = CATALOGO.modulos[0];
  store.substituirCatalogo({ ...CATALOGO, modulos: [
    { ...hero, campos: hero.campos.map((c) => (c.nome === 'subtitulo' ? { ...c, obrigatorio: true } : c)) }, CATALOGO.modulos[1],
  ] });
  escreverMapas();
  const { codigo, saida, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));

  const reprovada = estado(store, '1');
  assert.deepEqual(reprovada, {
    estado_migracao: 'md_gerado', erro: 'layout: campo obrigatório vazio: cortex/modules/hero subtitulo',
    origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null,
  });
  assert.equal(existsSync(arquivoLayout('1')), false);
  assert.equal(estado(store, '5').estado_migracao, 'layout_validado');
  assert.equal(existsSync(arquivoLayout('5')), true);
  assert.deepEqual(saida, [
    'layout: 2 páginas no escopo, 1 validadas pelo mapa, 0 validadas pelo agente, 1 pendentes (0 sem mudança desde a última execução)',
    'motivos de pendência mais frequentes:',
    '  1 × campo obrigatório vazio: cortex/modules/hero subtitulo',
  ]);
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

// E3 (E3d): o arquivo_md vem do banco e só é lido dentro de data/markdown. O arquivo existe fora (na raiz e em data/),
// então sem a guarda a página seria validada em vez de ficar pendente.
test('E3: arquivo_md fora de data/markdown deixa a página pendente com o motivo exato, mesmo que o arquivo exista', async () => {
  const pagina = (id) => ({ ...MAPEADA, id });
  const store = inventario([pagina('40'), pagina('41'), pagina('42')]);
  escreverMapas();
  const md = readFileSync(join(dataDir, 'markdown', 'pt-br', 'site-page-40.md'), 'utf8');
  writeFileSync(join(root, 'fora.md'), md);
  writeFileSync(join(dataDir, 'fora.md'), md);
  const mudarMd = (id, arquivo) => store.db.prepare("UPDATE paginas SET arquivo_md = ? WHERE tipo = 'site-page' AND id = ?").run(arquivo, id);
  mudarMd('40', 'fora.md');
  mudarMd('41', 'data/fora.md');
  const { codigo, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assert.deepEqual(['40', '41', '42'].map((id) => [estado(store, id).estado_migracao, estado(store, id).erro]), [
    ['md_gerado', 'layout: MD inválido: fora de data/markdown'],
    ['md_gerado', 'layout: MD inválido: fora de data/markdown'],
    ['layout_validado', null],
  ]);
  for (const id of ['40', '41']) assert.equal(existsSync(arquivoLayout(id)), false);
});

// OBS-01 (O01a e O01b): o resumo mostra só os 10 motivos mais frequentes, do mais para o menos frequente. 11 motivos
// distintos (um template sem mapa por motivo): um com 3 páginas, um com 2 e nove com 1. Os empates ficam de fora da
// asserção (a ordem entre eles não é da spec): só a contagem de cada linha.
test('OBS-01: com 11 motivos, o resumo lista só os 10 mais frequentes, do mais para o menos frequente', async () => {
  const contagens = [3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  const paginas = [];
  contagens.forEach((n, modelo) => {
    for (let i = 0; i < n; i++) {
      paginas.push({ ...TEMPLATE_SEM_MAPA, id: String(100 + paginas.length), templatePath: `antigo/templates/t${String(modelo).padStart(2, '0')}.html` });
    }
  });
  const store = inventario(paginas);
  escreverMapas();
  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 0);
  assert.equal(saida[0], 'layout: 14 páginas no escopo, 0 validadas pelo mapa, 0 validadas pelo agente, 14 pendentes (0 sem mudança desde a última execução)');
  assert.equal(saida[1], 'motivos de pendência mais frequentes:');
  const linhas = saida.slice(2);
  assert.equal(linhas.length, 10);
  assert.deepEqual(linhas.slice(0, 2), ['  3 × template sem mapa: antigo/templates/t00.html', '  2 × template sem mapa: antigo/templates/t01.html']);
  assert.deepEqual(linhas.slice(2).map((linha) => linha.replace(/ ×.*/, '')), Array(8).fill('  1'));
  assert.ok(linhas.slice(2).every((linha) => /^ {2}1 × template sem mapa: antigo\/templates\/t(0[2-9]|10)\.html$/.test(linha)));
});

// LAY-06 e MD-01: o layout vai para data/layouts/<idioma>/, com o idioma da página.
test('LAY-06: o layout de uma página em en vai para data/layouts/en/ e o arquivo_layout aponta para lá', async () => {
  const store = inventario([{ ...MAPEADA, id: '30', idioma: 'en' }]);
  escreverMapas();
  const { codigo, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assert.deepEqual([estado(store, '30').estado_migracao, estado(store, '30').arquivo_layout], ['layout_validado', 'data/layouts/en/site-page-30.json']);
  assert.equal(existsSync(join(dataDir, 'layouts', 'en', 'site-page-30.json')), true);
  assert.equal(existsSync(join(dataDir, 'layouts', 'pt-br')), false);
});

// --- EST-02 (S02a, S02d, S02e, S02f, S02g): cada entrada do hash de entrada refaz a página -----------------
// Duas páginas em templates diferentes (a MAPEADA usa o hero e o home; a OUTRA_PAGINA usa o cta e o outro), para
// que mudar uma entrada refaça só a página que a usa. O hash_raw não muda em nenhum dos casos.
const OUTRO = 'antigo/templates/outro.html';
const OUTRA_PAGINA = { id: '20', templatePath: OUTRO, widgets: {
  cta: widget(1, { path: 'antigo/modules/cta', link: { url: { href: 'https://site/c' } }, texto_extra: 'Clique' }),
} };
const TEMPLATE_OUTRO = { caminho: 'cortex/templates/outro.html', areas: ['dnd_area', 'dnd_alt'] };
const catalogoDois = (alterar = (c) => c) => alterar({ ...CATALOGO, templates: [...CATALOGO.templates, TEMPLATE_OUTRO] });
const TEMPLATE_MAP_DOIS = { versao: 'v1', templates: { ...TEMPLATE_MAP.templates,
  [OUTRO]: { area: 'dnd_area', destino: 'cortex/templates/outro.html' } } };

function inventarioDeDois() {
  const store = inventario([MAPEADA, OUTRA_PAGINA]);
  store.substituirCatalogo(catalogoDois());
  escreverMapas(MODULE_MAP, TEMPLATE_MAP_DOIS);
  return store;
}
const fotografia = (store, id) => ({ mtime: instante(arquivoLayout(id)), eventos: eventos(store, id), hash: estado(store, id).hash_entrada_layout });
function assertRefeita(store, id, antes) {
  const depois = estado(store, id);
  assert.equal(depois.estado_migracao, 'layout_validado', depois.erro);
  assert.notEqual(depois.hash_entrada_layout, antes.hash, `a página ${id} devia ter um hash novo`);
  assert.deepEqual(eventos(store, id).slice(antes.eventos.length).map(({ de, para }) => [de, para]),
    [['layout_validado', 'md_gerado'], ['md_gerado', 'layout_validado']], `a página ${id} devia ser refeita`);
}
function assertIntacta(store, id, antes) {
  assert.deepEqual(fotografia(store, id), antes, `a página ${id} não devia ser refeita`);
}

test('EST-02: mudar só o texto do MD (o mesmo hash_raw) refaz só a página dele', async () => {
  const store = inventarioDeDois();
  await executar(store);
  const antes = { 1: fotografia(store, '1'), 20: fotografia(store, '20') };
  const hashRaw = store.db.prepare("SELECT hash_raw FROM paginas WHERE id = '1'").get().hash_raw;

  const arquivoMd = join(dataDir, 'markdown', 'pt-br', 'site-page-1.md');
  const novoMd = `${readFileSync(arquivoMd, 'utf8')}\nNota editorial nova.\n`;
  writeFileSync(arquivoMd, novoMd);
  const { codigo, saida, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));

  assert.equal(store.db.prepare("SELECT hash_raw FROM paginas WHERE id = '1'").get().hash_raw, hashRaw);
  assertRefeita(store, '1', antes[1]);
  assertIntacta(store, '20', antes[20]);
  assert.equal(JSON.parse(readFileSync(arquivoLayout('1'), 'utf8')).hashes.md, sha256(novoMd));
  assert.equal(saida[0], 'layout: 2 páginas no escopo, 2 validadas pelo mapa, 0 validadas pelo agente, 0 pendentes (1 sem mudança desde a última execução)');
});

test('EST-02: mudar só a linha do template-map (a área, o mesmo destino) refaz só a página do template', async () => {
  const store = inventarioDeDois();
  await executar(store);
  const antes = { 1: fotografia(store, '1'), 20: fotografia(store, '20') };

  const templateMap = structuredClone(TEMPLATE_MAP_DOIS);
  templateMap.templates[OUTRO].area = 'dnd_alt';
  escreverMapas(MODULE_MAP, templateMap);
  const { codigo, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));

  assertRefeita(store, '20', antes[20]);
  assertIntacta(store, '1', antes[1]);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(arquivoLayout('20'), 'utf8')).layoutSections), ['dnd_alt']);
});

test('EST-02: mudar um campo do módulo do catálogo usado, ou as áreas do template do catálogo, refaz só a página que os usa', async () => {
  const store = inventarioDeDois();
  await executar(store);

  // O hero ganha um campo (o hash do módulo muda): só a MAPEADA, que o usa pelo mapa, é refeita.
  let antes = { 1: fotografia(store, '1'), 20: fotografia(store, '20') };
  store.substituirCatalogo(catalogoDois((c) => ({ ...c, modulos: c.modulos.map((m) => (m.caminho === 'cortex/modules/hero'
    ? { ...m, campos: [...m.campos, campo('legenda_nova', 'text')] } : m)) })));
  assert.equal((await executar(store)).codigo, 0);
  assertRefeita(store, '1', antes[1]);
  assertIntacta(store, '20', antes[20]);

  // O template outro ganha uma área (o hash do template muda, a linha do template-map não): só a página dele é refeita.
  antes = { 1: fotografia(store, '1'), 20: fotografia(store, '20') };
  store.substituirCatalogo(catalogoDois((c) => ({
    modulos: c.modulos.map((m) => (m.caminho === 'cortex/modules/hero' ? { ...m, campos: [...m.campos, campo('legenda_nova', 'text')] } : m)),
    templates: [c.templates[0], { ...TEMPLATE_OUTRO, areas: [...TEMPLATE_OUTRO.areas, 'dnd_extra'] }],
  })));
  assert.equal((await executar(store)).codigo, 0);
  assertRefeita(store, '20', antes[20]);
  assertIntacta(store, '1', antes[1]);
});

// EST-02 (N14): um módulo do tema novo copiado sem mudança também entra no hash pelo hash dele no catálogo, porque a
// VAL-02 e a VAL-03 conferem os campos dele. Mudar só os campos dele refaz a página que o copia e nenhuma outra.
test('EST-02: mudar um campo do módulo do tema novo copiado sem mudança refaz só a página que o copia', async () => {
  const copia = { id: '60', templatePath: HOME, widgets: { novo: widget(1, { path: '/cortex/modules/hero', titulo: 'Já no tema novo' }) } };
  const store = inventario([copia, COM_CTA]);
  store.substituirCatalogo(CATALOGO);
  escreverMapas();
  const primeira = await executar(store);
  assert.equal(primeira.codigo, 0, primeira.erros.join('\n'));
  assert.equal(estado(store, '60').estado_migracao, 'layout_validado', estado(store, '60').erro);
  assert.equal(estado(store, '5').estado_migracao, 'layout_validado', estado(store, '5').erro);
  const antes = { 60: fotografia(store, '60'), 5: fotografia(store, '5') };

  store.substituirCatalogo({ ...CATALOGO, modulos: CATALOGO.modulos.map((m) => (m.caminho === 'cortex/modules/hero'
    ? { ...m, campos: [...m.campos, campo('legenda_nova', 'text')] } : m)) });
  const { codigo, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assertRefeita(store, '60', antes[60]);
  assertIntacta(store, '5', antes[5]);
});

// --- T24: a grade original lida do JSON bruto (A6, LAY-05 e LAY-06 com a E3, EST-02) -----------------------
const coluna = (w, x, path, campos) => ({ type: 'custom_widget', w, x, params: { path, ...campos } });
const GRADE = { id: '7', templatePath: HOME, widgets: {}, layoutSections: { dnd_area: { name: 'dnd_area', type: 'cell', w: 12, x: 0, rows: [{
  0: coluna(8, 0, '/antigo/modules/hero-banner', { titulo: 'Olá' }),
  1: coluna(4, 8, 'antigo/modules/cta', { link: { url: { href: 'https://site/c' } }, texto_extra: 'Clique' }),
}] } } };
// Troca o JSON bruto gravado e, com novoHash, o hash_raw do inventário (como faria uma nova extração).
function trocarBruto(store, id, texto, { novoHash = true } = {}) {
  writeFileSync(arquivoBruto(id), texto);
  if (novoHash) store.db.prepare("UPDATE paginas SET hash_raw = ? WHERE tipo = 'site-page' AND id = ?").run(sha256(texto), id);
}
const primeiraLinha = (id) => JSON.parse(readFileSync(arquivoLayout(id), 'utf8')).layoutSections.dnd_area.rows[0];
const posicoes = (linha) => Object.fromEntries(Object.entries(linha).map(([chave, { w, x }]) => [chave, { w, x }]));

test('LAY-05 com a E3 e EST-02: o layout usa o w e o x do JSON bruto; o mesmo bruto não refaz, e mudar só o w (hash_raw novo) refaz', async () => {
  const store = inventario([GRADE]);
  escreverMapas();
  const primeira = await executar(store);
  assert.equal(primeira.codigo, 0, primeira.erros.join('\n'));
  assert.equal(estado(store, '7').estado_migracao, 'layout_validado', estado(store, '7').erro);
  assert.deepEqual(posicoes(primeiraLinha('7')), { 0: { w: 8, x: 0 }, 1: { w: 4, x: 8 } });

  // O mesmo JSON bruto: nada é refeito.
  const antes = { mtime: instante(arquivoLayout('7')), eventos: eventos(store, '7'), hash: estado(store, '7').hash_entrada_layout };
  const segunda = await executar(store);
  assert.equal(segunda.saida[0], 'layout: 1 páginas no escopo, 1 validadas pelo mapa, 0 validadas pelo agente, 0 pendentes (1 sem mudança desde a última execução)');
  assert.deepEqual({ mtime: instante(arquivoLayout('7')), eventos: eventos(store, '7'), hash: estado(store, '7').hash_entrada_layout }, antes);

  // Só o w da 2ª coluna muda no bruto, com o hash_raw novo: a página é refeita com o w novo.
  const bruto = JSON.parse(readFileSync(arquivoBruto('7'), 'utf8'));
  bruto.layoutSections.dnd_area.rows[0][1].w = 3;
  trocarBruto(store, '7', JSON.stringify(bruto));
  const terceira = await executar(store);
  assert.equal(terceira.saida[0], 'layout: 1 páginas no escopo, 1 validadas pelo mapa, 0 validadas pelo agente, 0 pendentes (0 sem mudança desde a última execução)');
  assert.notEqual(estado(store, '7').hash_entrada_layout, antes.hash);
  assert.deepEqual(eventos(store, '7').slice(-2).map(({ de, para }) => [de, para]), [['layout_validado', 'md_gerado'], ['md_gerado', 'layout_validado']]);
  assert.deepEqual(posicoes(primeiraLinha('7')), { 0: { w: 8, x: 0 }, 1: { w: 3, x: 8 } });
});

test('A1 com a E3: o layout não leva nenhuma string do JSON bruto que não esteja no MD', async () => {
  // O bruto tem a mesma grade, mas com textos que o MD não tem: rótulos e classes nos contêineres e um
  // título diferente no módulo. O conteúdo tem de vir do MD (titulo = Olá).
  const bruto = structuredClone(GRADE);
  Object.assign(bruto.layoutSections.dnd_area, { label: 'SO-NO-BRUTO rótulo', cssClass: 'so-no-bruto-classe', rowMetaData: [{ styles: 'SO-NO-BRUTO estilo' }] });
  bruto.layoutSections.dnd_area.rows[0][0].params.titulo = 'SO-NO-BRUTO título';
  bruto.layoutSections.dnd_area.rows[0][1].cssId = 'SO-NO-BRUTO-id';
  const store = inventario([{ ...GRADE, bruto }]);
  escreverMapas();
  const { codigo, erros } = await executar(store);
  assert.equal(codigo, 0, erros.join('\n'));
  assert.equal(estado(store, '7').estado_migracao, 'layout_validado', estado(store, '7').erro);
  const texto = readFileSync(arquivoLayout('7'), 'utf8');
  assert.equal(/SO-NO-BRUTO|so-no-bruto/.test(texto), false);
  assert.equal(primeiraLinha('7')[0].params.titulo, 'Olá');
  assert.deepEqual(posicoes(primeiraLinha('7')), { 0: { w: 8, x: 0 }, 1: { w: 4, x: 8 } });
});

test('E3: JSON bruto ausente, ilegível, com outro hash ou fora de data/raw deixa a página pendente com o motivo exato', async () => {
  const pagina = (id, extra = {}) => ({ ...MAPEADA, id, ...extra });
  const store = inventario([pagina('8', { semBruto: true }), pagina('9'), pagina('10'), pagina('11', { semBruto: true }), pagina('12')]);
  escreverMapas();
  trocarBruto(store, '9', '{ isto não é JSON');
  trocarBruto(store, '10', JSON.stringify({ ...MAPEADA, id: '10', name: 'Outra versão' }), { novoHash: false });
  mkdirSync(arquivoBruto('11'));
  store.db.prepare("UPDATE paginas SET arquivo_raw = 'data/../fora.json' WHERE tipo = 'site-page' AND id = '12'").run();
  const { codigo } = await executar(store);
  assert.equal(codigo, 0);
  assert.deepEqual(['8', '9', '10', '11', '12'].map((id) => [estado(store, id).estado_migracao, estado(store, id).erro]), [
    ['md_gerado', 'layout: JSON bruto inválido: arquivo não encontrado'],
    ['md_gerado', 'layout: JSON bruto inválido: JSON inválido'],
    ['md_gerado', 'layout: JSON bruto inválido: hash diferente do inventário'],
    ['md_gerado', 'layout: JSON bruto inválido: não foi possível ler (EISDIR)'],
    ['md_gerado', 'layout: JSON bruto inválido: fora de data/raw'],
  ]);
  for (const id of ['8', '9', '10', '11', '12']) assert.equal(existsSync(arquivoLayout(id)), false);
});

// --- T20: layout --agente (AGT-01, AGT-03, AGT-05, AGT-06, VAL-07, OBS-01, SEG-02) ---------------------------
// Cliente Claude falso (ctx.claude) ou o cliente de verdade com um fetch falso (ctx.fetch) e uma chave sintética.
const CHAVE = 'sk-ant-teste-123';
const AGENTE = { modelo: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: 'default' };
const CATALOGO_AGENTE = { ...CATALOGO, modulos: [...CATALOGO.modulos,
  { caminho: 'cortex/modules/galeria', moduleId: '503', campos: [campo('foto', 'image'), campo('endereco', 'url'), campo('legenda', 'text')] }] };
const GALERIA = { id: '6', templatePath: HOME, widgets: {
  galeria: widget(1, { path: '/antigo/modules/galeria', legenda: 'Praia', foto: { src: 'https://x/p.png', alt: 'Praia ao sol' } }),
} };
const planoDe = (origem, modulo, campos) => ({ blocos: [{ origem, modulos: [{ modulo, campos, valores: [] }] }] });
// 1ª tentativa: só o src da foto vai para um campo url, e o alt se perde (VAL-04).
const PLANO_SEM_ALT = planoDe('widgets.galeria', 'cortex/modules/galeria',
  [{ destino: 'legenda', origem: 'legenda' }, { destino: 'endereco', origem: 'foto.src' }]);
const PLANO_GALERIA = planoDe('widgets.galeria', 'cortex/modules/galeria',
  [{ destino: 'legenda', origem: 'legenda' }, { destino: 'foto', origem: 'foto' }]);
const PLANO_HERO = planoDe('widgets.hero', 'cortex/modules/hero',
  [{ destino: 'titulo', origem: 'titulo' }, { destino: 'subtitulo', origem: 'subtitulo' }]);
const USO = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 800, cache_creation_input_tokens: 0 };
const respostaDoAgente = (plano) => ({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(plano) }],
  stop_reason: 'end_turn', usage: USO });

// Responde com o plano de cada página (pela origem pendente no enum do esquema), na ordem das tentativas.
function claudeFalso(planosPorOrigem) {
  const corpos = [];
  return { corpos, criarMensagem: async (body) => {
    corpos.push(body);
    const [origem] = body.output_config.format.schema.properties.blocos.items.properties.origem.enum;
    const planos = planosPorOrigem[origem];
    const tentativa = corpos.filter((c) => c.output_config.format.schema.properties.blocos.items.properties.origem.enum[0] === origem).length;
    const resposta = respostaDoAgente(planos[Math.min(tentativa, planos.length) - 1]);
    return { resposta, usage: resposta.usage };
  } };
}

function inventarioComAgente(paginas) {
  const store = inventario(paginas);
  store.substituirCatalogo(CATALOGO_AGENTE);
  writeFileSync(join(configDir, 'agente.json'), JSON.stringify(AGENTE));
  escreverMapas();
  return store;
}
const chamadasDoAgente = (store) => store.db.prepare(`SELECT pagina_id, tentativa, reaproveitada, input_tokens, output_tokens,
  cache_read_tokens, resultado, hash_requisicao FROM agente_chamadas ORDER BY rowid`).all().map((linha) => ({ ...linha }));
const arquivoReprovado = (id) => join(dataDir, 'layouts', '_reprovados', `site-page-${id}.json`);

test('AGT-03 e VAL-07: com o cliente falso, a página reprovada na 1ª tentativa (falta um alt) passa na 2ª', async () => {
  const store = inventarioComAgente([GALERIA]);
  const claude = claudeFalso({ 'widgets.galeria': [PLANO_SEM_ALT, PLANO_GALERIA] });
  const { codigo, saida, erros, chamadasDeRede } = await executar(store, ['--agente', '--limite', '5'], { claude });
  assert.equal(codigo, 0, erros.join('\n'));
  assert.deepEqual(chamadasDeRede, []);
  assert.equal(claude.corpos.length, 2);
  // A 2ª tentativa recebe o motivo da 1ª (AGT-03).
  assert.equal(claude.corpos[0].messages[0].content.includes('A tentativa anterior foi reprovada'), false);
  assert.ok(claude.corpos[1].messages[0].content.includes('- conteúdo perdido: widgets.galeria.foto.alt'));

  const validada = estado(store, '6');
  assert.deepEqual([validada.estado_migracao, validada.erro, validada.origem_layout], ['layout_validado', null, 'agente']);
  const layout = JSON.parse(readFileSync(arquivoLayout('6'), 'utf8'));
  assert.equal(layout.origem, 'agente');
  assert.deepEqual(layout.layoutSections.dnd_area.rows[0][0].params,
    { path: '/cortex/modules/galeria', legenda: 'Praia', foto: { src: 'https://x/p.png', alt: 'Praia ao sol' } });
  assert.equal(existsSync(arquivoReprovado('6')), false);

  assert.deepEqual(chamadasDoAgente(store).map(({ hash_requisicao: hash, ...resto }) => ({ ...resto, hash: /^[0-9a-f]{64}$/.test(hash) })), [
    { pagina_id: '6', tentativa: 1, reaproveitada: 0, input_tokens: 1000, output_tokens: 200, cache_read_tokens: 800,
      resultado: 'conteúdo perdido: widgets.galeria.foto.alt', hash: true },
    { pagina_id: '6', tentativa: 2, reaproveitada: 0, input_tokens: 1000, output_tokens: 200, cache_read_tokens: 800, resultado: 'validado', hash: true },
  ]);
  assert.deepEqual(saida, [
    'layout: 1 páginas no escopo, 0 validadas pelo mapa, 1 validadas pelo agente, 0 pendentes (0 sem mudança desde a última execução)',
    'agente: 2 chamadas, 0 respostas reaproveitadas, 2000 tokens de entrada, 400 tokens de saída',
  ]);
});

test('AGT-03, AGT-04 e SEG-02: reprovada nas duas, a página fica pendente com o motivo e _reprovados; a 2ª execução usa o cache', async () => {
  const store = inventarioComAgente([GALERIA]);
  const { fetch, calls } = createFakeFetch([() => fakeResponse(200, respostaDoAgente(PLANO_SEM_ALT))]);
  const extra = { fetch, config: { anthropicKey: CHAVE } };
  const primeira = await executar(store, ['--agente', '--limite', '5'], extra);
  assert.equal(primeira.codigo, 0, primeira.erros.join('\n'));
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ url, options }) => url === 'https://api.anthropic.com/v1/messages' && options.headers['x-api-key'] === CHAVE));

  assert.deepEqual([estado(store, '6').estado_migracao, estado(store, '6').erro],
    ['md_gerado', 'layout: agente: conteúdo perdido: widgets.galeria.foto.alt']);
  assert.equal(existsSync(arquivoLayout('6')), false);
  const reprovado = JSON.parse(readFileSync(arquivoReprovado('6'), 'utf8'));
  assert.deepEqual(reprovado.pagina, { tipo: 'site-page', id: '6' });
  assert.deepEqual(reprovado.tentativas.map(({ tentativa, motivo, resposta }) => ({ tentativa, motivo, texto: resposta.content[1].text })), [
    { tentativa: 1, motivo: 'conteúdo perdido: widgets.galeria.foto.alt', texto: JSON.stringify(PLANO_SEM_ALT) },
    { tentativa: 2, motivo: 'conteúdo perdido: widgets.galeria.foto.alt', texto: JSON.stringify(PLANO_SEM_ALT) },
  ]);
  assert.deepEqual(primeira.saida, [
    'layout: 1 páginas no escopo, 0 validadas pelo mapa, 0 validadas pelo agente, 1 pendentes (0 sem mudança desde a última execução)',
    'motivos de pendência mais frequentes:',
    '  1 × agente: conteúdo perdido: widgets.galeria.foto.alt',
    'agente: 2 chamadas, 0 respostas reaproveitadas, 2000 tokens de entrada, 400 tokens de saída',
  ]);

  // AGT-04: a mesma entrada na segunda execução não chama a API.
  const segunda = await executar(store, ['--agente', '--limite', '5'], extra);
  assert.equal(segunda.codigo, 0);
  assert.equal(calls.length, 2);
  assert.equal(segunda.saida.at(-1), 'agente: 0 chamadas, 2 respostas reaproveitadas, 0 tokens de entrada, 0 tokens de saída');
  assert.deepEqual(chamadasDoAgente(store).slice(2).map(({ tentativa, reaproveitada }) => [tentativa, reaproveitada]), [[1, 1], [2, 1]]);

  // SEG-02: a chave não aparece no cache, nos _reprovados nem em agente_chamadas.
  const respostas = join(dataDir, 'agente', 'respostas');
  assert.equal(readdirSync(respostas).length, 2);
  const gravados = [...readdirSync(respostas).map((arquivo) => readFileSync(join(respostas, arquivo), 'utf8')),
    readFileSync(arquivoReprovado('6'), 'utf8'), JSON.stringify(chamadasDoAgente(store))];
  for (const texto of gravados) assert.equal(texto.includes(CHAVE), false);
});

// AGT-03 (A03c): as duas tentativas reprovam com motivos diferentes; o erro da página é o da última.
test('AGT-03: reprovada nas duas tentativas com motivos diferentes, o erro da página é o motivo da segunda', async () => {
  const store = inventarioComAgente([GALERIA]);
  // 1ª: o alt se perde; 2ª: a foto inteira (src e alt) fica de fora.
  const SO_LEGENDA = planoDe('widgets.galeria', 'cortex/modules/galeria', [{ destino: 'legenda', origem: 'legenda' }]);
  const claude = claudeFalso({ 'widgets.galeria': [PLANO_SEM_ALT, SO_LEGENDA] });
  const { codigo, saida, erros } = await executar(store, ['--agente', '--limite', '5'], { claude });
  assert.equal(codigo, 0, erros.join('\n'));
  assert.equal(claude.corpos.length, 2);
  assert.ok(claude.corpos[1].messages[0].content.includes('- conteúdo perdido: widgets.galeria.foto.alt'));

  assert.deepEqual([estado(store, '6').estado_migracao, estado(store, '6').erro],
    ['md_gerado', 'layout: agente: conteúdo perdido: widgets.galeria.foto.src']);
  assert.deepEqual(JSON.parse(readFileSync(arquivoReprovado('6'), 'utf8')).tentativas.map(({ tentativa, motivo }) => [tentativa, motivo]), [
    [1, 'conteúdo perdido: widgets.galeria.foto.alt'], [2, 'conteúdo perdido: widgets.galeria.foto.src'],
  ]);
  assert.deepEqual(chamadasDoAgente(store).map(({ tentativa, resultado }) => [tentativa, resultado]), [
    [1, 'conteúdo perdido: widgets.galeria.foto.alt'], [2, 'conteúdo perdido: widgets.galeria.foto.src'],
  ]);
  assert.equal(saida[2], '  1 × agente: conteúdo perdido: widgets.galeria.foto.src');
});

// LAY-02 (com --agente): o template sem mapa deixa a página pendente antes de qualquer chamada, mesmo que o mapa não
// resolvesse os blocos dela e o agente pudesse ser chamado.
test('LAY-02 com --agente: a página com template sem mapa não chama o agente e fica pendente com template sem mapa', async () => {
  const semMapa = { id: '21', templatePath: 'antigo/templates/sem-mapa.html', widgets: {
    hero: widget(1, { path: '/antigo/modules/hero-banner', titulo: 'Oi', subtitulo: 'Sem linha no mapa' }),
  } };
  const store = inventarioComAgente([semMapa]);
  const claude = claudeFalso({ 'widgets.hero': [PLANO_HERO] });
  const { codigo, saida, erros } = await executar(store, ['--agente', '--limite', '5'], { claude });
  assert.equal(codigo, 0, erros.join('\n'));
  assert.equal(claude.corpos.length, 0);
  assert.deepEqual(chamadasDoAgente(store), []);
  assert.deepEqual([estado(store, '21').estado_migracao, estado(store, '21').erro],
    ['md_gerado', 'layout: template sem mapa: antigo/templates/sem-mapa.html']);
  assert.equal(saida.at(-1), 'agente: 0 chamadas, 0 respostas reaproveitadas, 0 tokens de entrada, 0 tokens de saída');
});

test('AGT-01 e A7: --limite 1 com 2 páginas candidatas chama o agente para uma só', async () => {
  const store = inventarioComAgente([CAMPO_SEM_MAPA, GALERIA]);
  const claude = claudeFalso({ 'widgets.hero': [PLANO_HERO], 'widgets.galeria': [PLANO_GALERIA] });
  const { codigo, saida } = await executar(store, ['--agente', '--limite', '1'], { claude });
  assert.equal(codigo, 0);
  assert.equal(claude.corpos.length, 1);
  assert.deepEqual(new Set(chamadasDoAgente(store).map(({ pagina_id: id }) => id)), new Set(['3']));
  assert.deepEqual([estado(store, '3').estado_migracao, estado(store, '3').origem_layout], ['layout_validado', 'agente']);
  assert.deepEqual([estado(store, '6').estado_migracao, estado(store, '6').erro], ['md_gerado', 'layout: requer agente: antigo/modules/galeria legenda']);
  assert.equal(saida[0], 'layout: 2 páginas no escopo, 0 validadas pelo mapa, 1 validadas pelo agente, 1 pendentes (0 sem mudança desde a última execução)');
});

test('AGT-05 e SEG-02: um 401 para a execução com código 1, sem a chave na mensagem, e não marca as páginas restantes', async () => {
  const store = inventarioComAgente([MAPEADA, CAMPO_SEM_MAPA, GALERIA]);
  const eventosAntes = ['3', '6'].map((id) => eventos(store, id));
  const { fetch, calls } = createFakeFetch([() => fakeResponse(401, { type: 'error', error: { type: 'authentication_error', message: `chave ${CHAVE}` } })]);
  const { codigo, saida, erros } = await executar(store, ['--agente', '--limite', '5'], { fetch, config: { anthropicKey: CHAVE } });
  assert.equal(codigo, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(erros, ['layout: Claude API recusou a chave (401: authentication_error). Confira ANTHROPIC_API_KEY no .env.']);
  assert.deepEqual(saida, []);
  // A página antes da falha já tinha sido validada pelo mapa; a da falha e a seguinte ficam como estavam.
  assert.equal(estado(store, '1').estado_migracao, 'layout_validado');
  for (const id of ['3', '6']) assert.deepEqual([estado(store, id).estado_migracao, estado(store, id).erro], ['md_gerado', null]);
  assert.deepEqual(['3', '6'].map((id) => eventos(store, id)), eventosAntes);
  assert.deepEqual(chamadasDoAgente(store), []);
});

test('AGT-06 e SEG-02: com --agente e sem a chave, o comando para com ConfigError antes de processar páginas', async () => {
  const store = inventarioComAgente([CAMPO_SEM_MAPA]);
  writeFileSync(join(configDir, 'hubspot.json'), JSON.stringify({ baseUrl: 'https://api.hubapi.com' }));
  await assert.rejects(executar(store, ['--agente', '--limite', '5']), (e) => e instanceof ConfigError && e.message.startsWith('ANTHROPIC_API_KEY não definida'));
  assert.deepEqual([estado(store, '3').estado_migracao, estado(store, '3').erro], ['md_gerado', null]);
});
