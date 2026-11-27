// Checagem de existência de templates e módulos na Source Code API (SRC).
// 200 = existe, 404 = não existe, qualquer outro erro = indeterminado (nunca "não existe").
import { join } from 'node:path';
import { sanitizeFileName, writeJsonAtomic } from '../core/files.js';
import { HubSpotError, NetworkError } from '../core/hubspot-client.js';

export function encodeSourcePath(caminho) {
  return String(caminho).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
}

export function createAssetsChecker({ client, metadataPath }) {
  // Guarda a promise, não o resultado: chamadas simultâneas reaproveitam a mesma requisição (SRC-07).
  const cache = new Map();

  async function consultar(caminho, environment) {
    const path = metadataPath
      .replace('{environment}', encodeURIComponent(environment))
      .replace('{path}', encodeSourcePath(caminho));
    try {
      const resposta = await client.get(path);
      return { caminho, environment, status: resposta.status, existe: true, resposta: resposta.body };
    } catch (erro) {
      if (erro instanceof HubSpotError) {
        return { caminho, environment, status: erro.status, existe: erro.status === 404 ? false : null, resposta: erro.body ?? null, mensagem: erro.message };
      }
      if (erro instanceof NetworkError) {
        return { caminho, environment, status: null, existe: null, resposta: null, mensagem: erro.message };
      }
      throw erro;
    }
  }

  return {
    check(caminho, environment) {
      const chave = `${environment}:${caminho}`;
      if (!cache.has(chave)) cache.set(chave, consultar(caminho, environment));
      return cache.get(chave);
    },
  };
}

export async function saveCheck({ caminho, environment, status, existe, resposta }, outDir) {
  const file = join(outDir, `${sanitizeFileName(environment)}--${sanitizeFileName(caminho)}.json`);
  const bytes = await writeJsonAtomic(file, { caminho, environment, status, existe, resposta });
  return { file, bytes };
}
