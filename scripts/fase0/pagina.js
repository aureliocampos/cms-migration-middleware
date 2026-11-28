// fase0:pagina: busca páginas pelo ID e salva o JSON bruto (PAG-01 a PAG-06).
import { join } from 'node:path';
import { runCommand } from '../../src/core/bootstrap.js';
import { HubSpotError, NetworkError } from '../../src/core/hubspot-client.js';
import { UnknownContentTypeError, getContentType } from '../../src/extract/content-types.js';
import { InvalidPageIdError, PageNotFoundError, fetchPageById, formatSavedLine } from '../../src/extract/pages.js';
import { descreverErro, lerArgumentos } from '../../src/commands/comum.js';
import { chamadoDireto } from './comum.js';

const USO = 'npm run fase0:pagina -- <id> [<id>...] [--tipo <tipo>]';

function descreverFalha(id, erro) {
  if (erro instanceof InvalidPageIdError || erro instanceof PageNotFoundError) return erro.message;
  if (erro instanceof HubSpotError || erro instanceof NetworkError) return `${id}: ${descreverErro(erro)}`;
  return null;
}

export async function run(argv, { client, contentTypes, dataDir, out, err }) {
  const argumentos = lerArgumentos(argv, { options: { tipo: { type: 'string' } }, allowPositionals: true, uso: USO }, err);
  if (!argumentos) return 1;
  const { positionals: ids, values: { tipo } } = argumentos;
  if (ids.length === 0) {
    err('Informe ao menos um ID de página.');
    err(`Uso: ${USO}`);
    return 1;
  }
  // TIP-04: o --tipo é validado antes de qualquer chamada.
  if (tipo !== undefined) {
    try {
      getContentType(contentTypes, tipo);
    } catch (erro) {
      if (!(erro instanceof UnknownContentTypeError)) throw erro;
      err(erro.message);
      return 1;
    }
  }

  const outDir = join(dataDir, 'raw', 'paginas');
  let falhas = 0;
  for (const id of ids) {
    try {
      out(formatSavedLine(await fetchPageById({ client, types: contentTypes, id, typeId: tipo, outDir })));
    } catch (erro) {
      const linha = descreverFalha(id, erro);
      if (linha === null) throw erro;
      out(linha);
      falhas++;
    }
  }
  return falhas ? 1 : 0;
}

if (chamadoDireto(import.meta.url)) await runCommand(run);
