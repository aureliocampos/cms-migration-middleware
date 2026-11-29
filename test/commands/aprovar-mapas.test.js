// Comando aprovar-mapas (MAP-07, MAP-08, OBS-01, SEG-01): CSVs sintéticos num diretório temporário,
// catálogo no SQLite em memória e um configDir temporário. Sem cliente e sem rede.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/aprovar-mapas.js';
import { escreverCsv } from '../../src/maps/csv-io.js';
import { COLUNAS_CAMPOS, COLUNAS_MODULOS, COLUNAS_TEMPLATES } from '../../src/maps/proposer.js';
import { openStore } from '../../src/store/inventory-store.js';

let root;
let dataDir;
let configDir;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aprovar-'));
  dataDir = join(root, 'data');
  configDir = join(root, 'config');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const campo = (nome, tipo) => ({ nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [] });

function storeComCatalogo() {
  const store = openStore(':memory:');
  store.substituirCatalogo({
    modulos: [{ caminho: 'cortex/modules/hero', moduleId: '1', campos: [campo('titulo', 'text')] }],
    templates: [{ caminho: 'cortex/templates/home.html', areas: ['dnd_area'] }],
  });
  return store;
}

const MODULOS = [
  { modulo_legado: 'antigo/modules/hero', tema: 'antigo', usos: '3', paginas: '2', destino: 'cortex/modules/hero', pontuacao: '0.60', motivo: '', aprovado: 'sim' },
  { modulo_legado: 'antigo/modules/cor', tema: 'antigo', usos: '1', paginas: '1', destino: 'descartar', pontuacao: '', motivo: '', aprovado: '' },
];
const CAMPOS = [
  { modulo_legado: 'antigo/modules/hero', campo_legado: 'titulo', tipo_legado: 'texto', blocos: '3', exemplo: 'Oi', destino: 'titulo', tipo_destino: 'text', motivo: '', aprovado: 'Sim' },
];
const TEMPLATES = [
  { template_legado: 'antigo/templates/home.html', tema: 'antigo', existe: 'sim', paginas: '2', tipo_pagina: 'site-page', destino: 'cortex/templates/home.html', area: '', motivo: '', aprovado: 'sim' },
];

function gravarCsvs({ modulos = MODULOS, campos = CAMPOS, templates = TEMPLATES } = {}) {
  const pasta = join(dataDir, 'mapas');
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, 'mapa-modulos.csv'), escreverCsv(COLUNAS_MODULOS, modulos, ';'));
  writeFileSync(join(pasta, 'mapa-campos.csv'), escreverCsv(COLUNAS_CAMPOS, campos));
  writeFileSync(join(pasta, 'mapa-templates.csv'), escreverCsv(COLUNAS_TEMPLATES, templates));
}

// SEG-01: o ctx não tem cliente. O Proxy registra toda propriedade lida, e o fetch global é trocado por um
// falso que registra qualquer chamada de rede.
async function executar(store, argv = []) {
  const saida = [];
  const erros = [];
  const lidas = new Set();
  const ctx = new Proxy({ configDir, dataDir, store, out: (l) => saida.push(l), err: (l) => erros.push(l) }, {
    get: (alvo, prop) => { lidas.add(prop); return alvo[prop]; },
  });
  const chamadasDeRede = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (...args) => { chamadasDeRede.push(args); throw new Error('rede proibida'); };
  try {
    const codigo = await run(argv, ctx);
    return { codigo, saida, erros, lidas, chamadasDeRede };
  } finally {
    globalThis.fetch = fetchOriginal;
  }
}

const lerJson = (nome) => readFileSync(join(configDir, nome), 'utf8');

test('MAP-07 e OBS-01: o caminho feliz grava os 2 JSONs só com as linhas aprovadas e imprime as contagens', async () => {
  gravarCsvs();
  const { codigo, saida, erros, lidas, chamadasDeRede } = await executar(storeComCatalogo());
  assert.equal(codigo, 0, erros.join('\n'));

  const modulos = { 'antigo/modules/hero': { campos: { titulo: 'titulo' }, destino: 'cortex/modules/hero' } };
  const templates = { 'antigo/templates/home.html': { area: 'dnd_area', destino: 'cortex/templates/home.html' } };
  // JSON canônico (chaves ordenadas), com a versao = sha256 do conteúdo canônico.
  assert.equal(lerJson('module-map.json'), `${JSON.stringify({ modulos, versao: sha256(JSON.stringify({ modulos })) }, null, 2)}\n`);
  assert.equal(lerJson('template-map.json'),
    `${JSON.stringify({ templates, versao: sha256(JSON.stringify({ templates })) }, null, 2)}\n`);
  assert.deepEqual(saida, [
    'aprovar-mapas: mapa-modulos.csv: 1 aprovadas de 2 linhas',
    'aprovar-mapas: mapa-campos.csv: 1 aprovadas de 1 linhas',
    'aprovar-mapas: mapa-templates.csv: 1 aprovadas de 1 linhas',
    'arquivos: config/module-map.json, config/template-map.json',
  ]);
  // SEG-01: nada de cliente nem de rede.
  assert.equal(lidas.has('client'), false);
  assert.deepEqual(chamadasDeRede, []);
});

test('MAP-08: com uma linha com erro, sai com 1 e lista o erro, sem criar nenhum JSON', async () => {
  gravarCsvs({ campos: [{ ...CAMPOS[0], destino: 'inventado' }] });
  const { codigo, saida, erros } = await executar(storeComCatalogo());
  assert.equal(codigo, 1);
  assert.deepEqual(saida, []);
  assert.deepEqual(erros, [
    'aprovar-mapas: 1 linhas com erro; nenhum mapa foi escrito',
    '  mapa-campos.csv linha 2: campo inexistente: inventado em cortex/modules/hero',
  ]);
  assert.equal(existsSync(join(configDir, 'module-map.json')), false);
  assert.equal(existsSync(join(configDir, 'template-map.json')), false);
});

test('MAP-08: com uma linha com erro, os JSONs que já existiam ficam como estavam', async () => {
  mkdirSync(configDir, { recursive: true });
  writeFileSync(join(configDir, 'module-map.json'), '{"versao":"antiga"}\n');
  writeFileSync(join(configDir, 'template-map.json'), '{"versao":"antiga-t"}\n');
  const antes = ['module-map.json', 'template-map.json'].map((nome) => statSync(join(configDir, nome)).mtimeMs);
  gravarCsvs({ templates: [{ ...TEMPLATES[0], aprovado: 'ok' }] });

  const { codigo, erros } = await executar(storeComCatalogo());
  assert.equal(codigo, 1);
  assert.equal(erros[1], '  mapa-templates.csv linha 2: aprovado inválido: "ok"');
  assert.equal(lerJson('module-map.json'), '{"versao":"antiga"}\n');
  assert.equal(lerJson('template-map.json'), '{"versao":"antiga-t"}\n');
  assert.deepEqual(['module-map.json', 'template-map.json'].map((nome) => statSync(join(configDir, nome)).mtimeMs), antes);
});

test('Tratamento de erros: sem os CSVs, sai com 1 e diz para rodar o mapear', async () => {
  const { codigo, erros, chamadasDeRede } = await executar(storeComCatalogo());
  assert.equal(codigo, 1);
  assert.deepEqual(erros, ['aprovar-mapas: não encontrado: data/mapas/mapa-modulos.csv, data/mapas/mapa-campos.csv, '
    + 'data/mapas/mapa-templates.csv. Rode npm run mapear antes.']);
  assert.equal(existsSync(configDir), false);
  assert.deepEqual(chamadasDeRede, []);
});

test('Tratamento de erros: sem o banco do mapear (e sem ctx.store), sai com 1 e diz para rodar o mapear, sem criar o banco', async () => {
  gravarCsvs();
  const { codigo, erros } = await executar(undefined);
  assert.equal(codigo, 1);
  assert.deepEqual(erros, ['aprovar-mapas: não encontrado: data/migracao.db. Rode npm run mapear antes.']);
  assert.equal(existsSync(join(dataDir, 'migracao.db')), false);
});

test('CLI-01: um argumento desconhecido mostra o uso e sai com 1', async () => {
  const { codigo, erros } = await executar(storeComCatalogo(), ['--x']);
  assert.equal(codigo, 1);
  assert.equal(erros.at(-1), 'Uso: npm run aprovar-mapas');
});
