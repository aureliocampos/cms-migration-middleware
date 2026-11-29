// Comando aprovar-mapas (MAP-07, MAP-08, OBS-01, SEG-01): roda offline e sem token. Lê os 3 CSVs de
// data/mapas e o catálogo salvo no SQLite pelo mapear, e escreve config/module-map.json e
// config/template-map.json de forma atômica, só com as linhas aprovadas. Com qualquer linha com erro,
// lista os erros, sai com 1 e não cria nem altera nenhum dos dois JSONs.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { writeFileAtomic } from '../core/files.js';
import { ARQUIVOS, aprovarMapas, ordenarChaves } from '../maps/approve.js';
import { lerCsv } from '../maps/csv-io.js';
import { openStore } from '../store/inventory-store.js';
import { lerArgumentos } from './comum.js';

const USO = 'npm run aprovar-mapas';
export const RODE_MAPEAR = 'Rode npm run mapear antes.';
export const ARQUIVOS_JSON = Object.freeze({ moduleMap: 'module-map.json', templateMap: 'template-map.json' });

const jsonDoMapa = (mapa) => `${JSON.stringify(ordenarChaves(mapa), null, 2)}\n`;

// OBS-01: as linhas de cada CSV e quantas entraram no mapa.
function contagens(csvs, { moduleMap, templateMap }) {
  const total = (nome) => lerCsv(csvs[nome]).linhas.length;
  const campos = Object.values(moduleMap.modulos).reduce((soma, { campos: c }) => soma + Object.keys(c).length, 0);
  return [
    [ARQUIVOS.modulos, Object.keys(moduleMap.modulos).length, total('modulos')],
    [ARQUIVOS.campos, campos, total('campos')],
    [ARQUIVOS.templates, Object.keys(templateMap.templates).length, total('templates')],
  ];
}

async function aprovar(ctx, store, pastaMapas) {
  const csvs = {};
  for (const [nome, arquivo] of Object.entries(ARQUIVOS)) csvs[nome] = await readFile(join(pastaMapas, arquivo), 'utf8');
  const resultado = aprovarMapas({ csvs, catalogo: store.lerCatalogo() });
  if (resultado.erros) {
    ctx.err(`aprovar-mapas: ${resultado.erros.length} linhas com erro; nenhum mapa foi escrito`);
    for (const { arquivo, linha, motivo } of resultado.erros) ctx.err(`  ${arquivo} linha ${linha}: ${motivo}`);
    return 1;
  }

  const raiz = dirname(ctx.dataDir);
  const destinos = [join(ctx.configDir, ARQUIVOS_JSON.moduleMap), join(ctx.configDir, ARQUIVOS_JSON.templateMap)];
  await writeFileAtomic(destinos[0], jsonDoMapa(resultado.moduleMap));
  await writeFileAtomic(destinos[1], jsonDoMapa(resultado.templateMap));

  for (const [arquivo, aprovadas, linhas] of contagens(csvs, resultado)) {
    ctx.out(`aprovar-mapas: ${arquivo}: ${aprovadas} aprovadas de ${linhas} linhas`);
  }
  for (const aviso of resultado.avisos) ctx.out(`  aviso: ${aviso}`);
  ctx.out(`arquivos: ${destinos.map((destino) => relative(raiz, destino)).join(', ')}`);
  return 0;
}

// SEG-01: não usa ctx.client nem a rede. ctx.configDir vem do bootstrap (config/); ctx.store é opcional
// (testes); sem ele, lê data/migracao.db, onde o mapear gravou o catálogo.
export async function run(argv, ctx) {
  if (!lerArgumentos(argv, { uso: USO }, ctx.err)) return 1;
  const pastaMapas = join(ctx.dataDir, 'mapas');
  const banco = join(ctx.dataDir, 'migracao.db');
  const faltando = Object.values(ARQUIVOS).map((arquivo) => join(pastaMapas, arquivo)).filter((arquivo) => !existsSync(arquivo));
  if (!ctx.store && !existsSync(banco)) faltando.push(banco);
  if (faltando.length) {
    const raiz = dirname(ctx.dataDir);
    ctx.err(`aprovar-mapas: não encontrado: ${faltando.map((arquivo) => relative(raiz, arquivo)).join(', ')}. ${RODE_MAPEAR}`);
    return 1;
  }
  const store = ctx.store ?? openStore(banco);
  try {
    return await aprovar(ctx, store, pastaMapas);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
