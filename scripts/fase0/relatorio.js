// fase0:relatorio: gera data/raw/relatorio-campos.md a partir dos JSONs salvos (REL-01 a REL-14).
import { join } from 'node:path';
import { stdio } from '../../src/core/bootstrap.js';
import { writeFileAtomic } from '../../src/core/files.js';
import { buildFieldReport, collectSources } from '../../src/report/field-report.js';
import { lerArgumentos } from '../../src/commands/comum.js';
import { chamadoDireto } from './comum.js';

const USO = 'npm run fase0:relatorio';

export async function run(argv, { dataDir, out, err }) {
  if (!lerArgumentos(argv, { uso: USO }, err)) return 1;
  const rawDir = join(dataDir, 'raw');
  const fontes = collectSources(rawDir);
  if (fontes.pages.length === 0) {
    err('Nenhuma página em data/raw/. Rode fase0:amostras ou fase0:pagina antes.');
    return 1;
  }
  const arquivo = join(rawDir, 'relatorio-campos.md');
  await writeFileAtomic(arquivo, buildFieldReport(fontes));
  out(`relatório: ${arquivo}`);
  out(`páginas: ${fontes.pages.length} · checagens de Source Code: ${fontes.checks.length} · arquivos ignorados: ${fontes.ignored.length}`);
  return 0;
}

// Sem runCommand: o relatório só lê arquivos locais e não precisa do token nem do .env.
if (chamadoDireto(import.meta.url)) {
  process.exitCode = await run(process.argv.slice(2), { ...stdio, dataDir: join(process.cwd(), 'data') });
}
