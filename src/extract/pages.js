// Amostras por tipo e busca de página por ID, gravando o JSON bruto (AMO, PAG).
import { join } from 'node:path';
import { writeJsonAtomic } from '../core/files.js';
import { HubSpotError } from '../core/hubspot-client.js';
import { getContentType } from './content-types.js';

// Segurança (S3): o ID vira segmento de URL e nome de arquivo. Só dígitos impede que
// um "../" (digitado ou vindo da API) troque o endpoint ou escape da pasta de saída.
const ID_VALIDO = /^\d+$/;

export class InvalidPageIdError extends Error {
  constructor(id) {
    super(`ID de página inválido: ${JSON.stringify(id)} (use só dígitos)`);
    this.name = 'InvalidPageIdError';
  }
}

export class PageNotFoundError extends Error {
  constructor(id, tipos) {
    super(`Página ${id} não encontrada em: ${tipos.join(', ')}`);
    this.name = 'PageNotFoundError';
  }
}

function validarId(id) {
  if (!ID_VALIDO.test(String(id))) throw new InvalidPageIdError(id);
  return String(id);
}

export function formatSavedLine({ type, id, name, file, bytes }) {
  const nome = name == null ? '' : ` ${JSON.stringify(name)}`;
  return `salvo: ${type} ${id}${nome} → ${file} (${bytes} bytes)`;
}

async function salvar(outDir, type, id, corpo) {
  const file = join(outDir, `${type}-${id}.json`);
  const bytes = await writeJsonAtomic(file, corpo);
  return { type, id, name: id === 'lista' ? undefined : corpo?.name, file, bytes };
}

export async function fetchSamples({ client, types, outDir, out }) {
  const saved = [];
  const failures = [];
  for (const tipo of types) {
    try {
      const lista = await client.get(tipo.listPath, { limit: 1 });
      saved.push(await salvar(outDir, tipo.id, 'lista', lista.body));
      out(formatSavedLine(saved.at(-1)));

      const primeiro = lista.body?.results?.[0];
      if (!primeiro) {
        out(`${tipo.id}: nenhuma página encontrada`);
        continue;
      }
      const id = validarId(primeiro.id);
      const pagina = await client.get(tipo.byIdPath(id));
      saved.push(await salvar(outDir, tipo.id, id, pagina.body));
      out(formatSavedLine(saved.at(-1)));
    } catch (error) {
      failures.push({ type: tipo.id, error });
    }
  }
  return { saved, failures };
}

export async function fetchPageById({ client, types, id, typeId, outDir }) {
  const idValido = validarId(id);
  const candidatos = typeId ? [getContentType(types, typeId)] : types;
  for (const tipo of candidatos) {
    let resposta;
    try {
      resposta = await client.get(tipo.byIdPath(idValido));
    } catch (erro) {
      if (erro instanceof HubSpotError && erro.status === 404) continue;
      throw erro;
    }
    return salvar(outDir, tipo.id, idValido, resposta.body);
  }
  throw new PageNotFoundError(idValido, candidatos.map((t) => t.id));
}

// INV-07: o erro da listagem leva o tipo e o número da página da paginação. A mensagem do
// cliente já vem mascarada; o erro original fica em cause.
export class ListagemError extends Error {
  constructor(tipo, numeroPagina, causa) {
    super(`Falha na listagem de ${tipo}, página ${numeroPagina}: ${causa?.message}`, { cause: causa });
    this.name = 'ListagemError';
    this.tipo = tipo;
    this.numeroPagina = numeroPagina;
  }
}

// INV-01: percorre a listagem seguindo paging.next.after até ele não vir mais. Devolve cada página
// com o número da página da paginação. A deduplicação por (tipo, id) fica com quem chama.
export async function* listAllPages({ client, type, pageSize = 100 }) {
  let after;
  for (let numeroPagina = 1; ; numeroPagina++) {
    const query = after === undefined ? { limit: pageSize } : { limit: pageSize, after };
    let resposta;
    try {
      resposta = await client.get(type.listPath, query);
    } catch (erro) {
      throw new ListagemError(type.id, numeroPagina, erro);
    }
    const { results = [], total, paging } = resposta.body ?? {};
    for (const pagina of results) yield { pagina, numeroPagina, total };
    after = paging?.next?.after;
    if (after === undefined || after === null) return;
  }
}
