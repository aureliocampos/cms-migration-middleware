// Escrita atômica: grava num temporário na mesma pasta e faz rename,
// para nunca deixar arquivo pela metade.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export async function writeJsonAtomic(caminho, dados) {
  return writeFileAtomic(caminho, JSON.stringify(dados, null, 2) + '\n');
}

export async function writeFileAtomic(caminho, conteudo) {
  const pasta = dirname(caminho);
  await mkdir(pasta, { recursive: true });
  const temporario = join(pasta, `.${basename(caminho)}.tmp-${process.pid}`);
  await writeFile(temporario, conteudo, 'utf8');
  await rename(temporario, caminho);
  return Buffer.byteLength(conteudo);
}

export function sanitizeFileName(texto) {
  return String(texto).replaceAll('/', '__').replace(/[^A-Za-z0-9._-]/g, '_');
}
