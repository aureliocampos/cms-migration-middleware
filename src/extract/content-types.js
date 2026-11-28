// Registro de tipos de conteúdo (ADR-003): cada entrada de config/content-types.json aponta
// para um adaptador em adapters/<nome>.js. Incluir o blog é só adicionar adaptador + entrada.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ConfigError } from '../core/config.js';

const ADAPTERS_DIR = fileURLToPath(new URL('./adapters/', import.meta.url));
// Só letras minúsculas, dígitos e hífen: impede path traversal no nome do adaptador.
const NOME_ADAPTADOR = /^[a-z0-9-]+$/;

export class UnknownContentTypeError extends Error {
  constructor(id, validos) {
    super(`Tipo de conteúdo desconhecido: ${id}. Tipos válidos: ${validos.join(', ')}`);
    this.name = 'UnknownContentTypeError';
    this.validos = validos;
  }
}

export async function loadContentTypes({ configPath, adaptersDir = ADAPTERS_DIR }) {
  const { types } = JSON.parse(await readFile(configPath, 'utf8'));
  const tipos = [];
  for (const entrada of types.filter((t) => t.enabled === true)) {
    if (!NOME_ADAPTADOR.test(String(entrada.adapter))) {
      throw new ConfigError(`Tipo ${entrada.id}: nome de adaptador inválido (${entrada.adapter})`);
    }
    const arquivo = join(adaptersDir, `${entrada.adapter}.js`);
    if (!existsSync(arquivo)) {
      throw new ConfigError(`Tipo ${entrada.id}: adaptador "${entrada.adapter}" não encontrado (${arquivo})`);
    }
    const { createAdapter } = await import(pathToFileURL(arquivo).href);
    tipos.push(createAdapter(entrada));
  }
  return tipos;
}

export function getContentType(tipos, id) {
  const tipo = tipos.find((t) => t.id === id);
  if (!tipo) throw new UnknownContentTypeError(id, tipos.map((t) => t.id));
  return tipo;
}
