// Auditoria estática do ADR-002: nenhum método de escrita fora do cliente HubSpot,
// e dentro dele só POST (para o inspectToken).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = join(import.meta.dirname, '..', '..');
const CLIENTE = join('src', 'core', 'hubspot-client.js');

function arquivosJs(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true, recursive: true })
    .filter((item) => item.isFile() && item.name.endsWith('.js'))
    .map((item) => join(item.parentPath, item.name));
}

test('HSC-01: só o cliente HubSpot menciona métodos de escrita, e só POST', () => {
  const arquivos = [...arquivosJs(join(RAIZ, 'src')), ...arquivosJs(join(RAIZ, 'scripts'))];
  assert.ok(arquivos.some((f) => relative(RAIZ, f) === CLIENTE), 'o cliente HubSpot deve existir');
  const violacoes = [];
  for (const arquivo of arquivos) {
    const rel = relative(RAIZ, arquivo);
    const proibidos = rel === CLIENTE ? /['"`](put|patch|delete)['"`]/i : /['"`](post|put|patch|delete)['"`]/i;
    readFileSync(arquivo, 'utf8').split('\n').forEach((linha, i) => {
      if (proibidos.test(linha)) violacoes.push(`${rel}:${i + 1}: ${linha.trim()}`);
    });
  }
  assert.deepEqual(violacoes, []);
});
