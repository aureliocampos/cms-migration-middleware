// fase0:amostras: salva a listagem e 1 página de cada tipo habilitado (AMO-01 a AMO-05).
import { join } from 'node:path';
import { runCommand } from '../../src/core/bootstrap.js';
import { fetchSamples } from '../../src/extract/pages.js';
import { descreverErro, lerArgumentos } from '../../src/commands/comum.js';
import { chamadoDireto } from './comum.js';

const USO = 'npm run fase0:amostras';

export async function run(argv, { client, contentTypes, dataDir, out, err }) {
  if (!lerArgumentos(argv, { uso: USO }, err)) return 1;
  const outDir = join(dataDir, 'raw', 'amostras');
  const { failures } = await fetchSamples({ client, types: contentTypes, outDir, out });
  for (const { type, error } of failures) out(`${type}: ${descreverErro(error)}`);
  return failures.length ? 1 : 0;
}

if (chamadoDireto(import.meta.url)) await runCommand(run);
