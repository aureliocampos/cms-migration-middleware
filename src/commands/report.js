// Comando report: roda offline e sem token (CLI-02). Lê o inventário no SQLite e gera
// data/relatorios/inventario.csv (REP-01, REP-02) e data/relatorios/painel.html (REP-03 a REP-05 e, na
// Fase 2, REP-02), com escrita atômica, e imprime o resumo (OBS-01). Não grava nada no banco.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { writeFileAtomic } from '../core/files.js';
import { renderDashboard } from '../report/dashboard-html.js';
import { exportCsv } from '../report/export-csv.js';
import { openStore } from '../store/inventory-store.js';
import { ARQUIVOS_JSON } from './aprovar-mapas.js';
import { lerArgumentos } from './comum.js';

const USO = 'npm run report';
export const SEM_PAGINAS = 'Nenhuma página no inventário. Rode extract antes.';

// REP-02: os módulos com linha aprovada são as chaves de modulos do config/module-map.json. Sem o arquivo
// (aprovar-mapas ainda não rodou), nenhum módulo tem mapa aprovado.
async function modulosAprovados(ctx) {
  const arquivo = join(ctx.configDir ?? join(dirname(ctx.dataDir), 'config'), ARQUIVOS_JSON.moduleMap);
  if (!existsSync(arquivo)) return [];
  return Object.keys(JSON.parse(await readFile(arquivo, 'utf8')).modulos ?? {});
}

async function gerar(ctx, store) {
  const totais = store.totais();
  if (totais.paginas === 0) {
    ctx.err(SEM_PAGINAS);
    return 1;
  }
  const paginas = store.listarPaginas(ctx.migracao.temaNovo, ctx.migracao.temasNativos);
  const candidatos = store.candidatosExclusao(ctx.migracao.temaNovo, ctx.migracao.temasNativos);
  const { temaNovo, temasNativos } = ctx.migracao;
  const layout = {
    ...store.resumoLayout(), modulosSemMapa: store.modulosSemMapa({ aprovados: await modulosAprovados(ctx), temaNovo, temasNativos }),
  };
  const html = renderDashboard({
    totais, usoPorTema: store.usoPorTema(), paginas, candidatos, mesmoNomeBase: store.templatesComMesmoNomeBase(), layout,
  });

  const pasta = join(ctx.dataDir, 'relatorios');
  const csvArquivo = join(pasta, 'inventario.csv');
  const htmlArquivo = join(pasta, 'painel.html');
  await writeFileAtomic(csvArquivo, exportCsv(paginas));
  await writeFileAtomic(htmlArquivo, html);

  const raiz = dirname(ctx.dataDir);
  ctx.out(`report: ${totais.paginas} páginas, ${totais.dependemDeLegado} dependem de legado, `
    + `${totais.templatesInexistentes} templates inexistentes, ${totais.modulosNaoEncontrados} módulos não encontrados`);
  ctx.out(`candidatos à exclusão: ${candidatos.templates.length} templates, ${candidatos.modulos.length} módulos`);
  ctx.out(`arquivos: ${relative(raiz, csvArquivo)}, ${relative(raiz, htmlArquivo)}`);
  return 0;
}

// ctx.store é opcional (testes); sem ele, lê data/migracao.db (EST-04). Não usa ctx.client.
export async function run(argv, ctx) {
  if (!lerArgumentos(argv, { uso: USO }, ctx.err)) return 1;
  const caminho = join(ctx.dataDir, 'migracao.db');
  // REP-06: openStore criaria um banco vazio; sem o arquivo, não há inventário e nada é criado.
  if (!ctx.store && !existsSync(caminho)) {
    ctx.err(SEM_PAGINAS);
    return 1;
  }
  const store = ctx.store ?? openStore(caminho);
  try {
    return await gerar(ctx, store);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
