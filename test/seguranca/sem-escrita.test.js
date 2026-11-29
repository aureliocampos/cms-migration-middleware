// Auditoria estática do ADR-002 e do ADR-011: nenhum método de escrita fora dos clientes. No cliente HubSpot,
// só POST (para o inspectToken); no cliente da Claude API, só POST, e a única origem é https://api.anthropic.com.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = join(import.meta.dirname, '..', '..');
const CLIENTE = join('src', 'core', 'hubspot-client.js');
const CLIENTE_CLAUDE = join('src', 'agent', 'claude-client.js');
const ORIGEM_CLAUDE = 'https://api.anthropic.com';
const URL_ABSOLUTA = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`<>()]+/gi;

function arquivosJs(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true, recursive: true })
    .filter((item) => item.isFile() && item.name.endsWith('.js'))
    .map((item) => join(item.parentPath, item.name));
}

const origemDe = (url) => {
  try { return new URL(url).origin; } catch { return null; }
};

// arquivos = [{ rel, texto }]. Devolve as violações, uma por linha: "<rel>:<linha>: <trecho>".
function auditar(arquivos) {
  const violacoes = [];
  for (const { rel, texto } of arquivos) {
    const cliente = rel === CLIENTE || rel === CLIENTE_CLAUDE;
    const proibidos = cliente ? /['"`](put|patch|delete)['"`]/i : /['"`](post|put|patch|delete)['"`]/i;
    texto.split('\n').forEach((linha, i) => {
      if (proibidos.test(linha)) violacoes.push(`${rel}:${i + 1}: ${linha.trim()}`);
      if (rel !== CLIENTE_CLAUDE) return;
      for (const [url] of linha.matchAll(URL_ABSOLUTA)) {
        if (origemDe(url) !== ORIGEM_CLAUDE) violacoes.push(`${rel}:${i + 1}: origem não permitida: ${url}`);
      }
    });
  }
  return violacoes;
}

test('HSC-01 e ADR-011: só os clientes HubSpot e Claude mencionam métodos de escrita, só POST, e o da Claude só fala com a Anthropic', () => {
  const arquivos = [...arquivosJs(join(RAIZ, 'src')), ...arquivosJs(join(RAIZ, 'scripts'))]
    .map((arquivo) => ({ rel: relative(RAIZ, arquivo), texto: readFileSync(arquivo, 'utf8') }));
  assert.ok(arquivos.some(({ rel }) => rel === CLIENTE), 'o cliente HubSpot deve existir');
  const claude = arquivos.find(({ rel }) => rel === CLIENTE_CLAUDE);
  assert.ok(claude, 'o cliente da Claude API deve existir');
  assert.match(claude.texto, /'https:\/\/api\.anthropic\.com\/v1\/messages'/);
  assert.deepEqual(auditar(arquivos), []);
});

test('T18: a auditoria reprova um POST em outro arquivo de src/ e uma outra URL no cliente da Claude API (fixtures em memória)', () => {
  assert.deepEqual(auditar([
    { rel: join('src', 'commands', 'layout.js'), texto: "fetch(url, { method: 'POST' });" },
    { rel: join('src', 'agent', 'layout-agent.js'), texto: 'const m = "post";' },
    { rel: CLIENTE_CLAUDE, texto: "const A = 'https://api.anthropic.com/v1/messages';\nconst B = 'https://evil.example/v1/messages';" },
    { rel: CLIENTE_CLAUDE, texto: "const C = 'http://api.anthropic.com/v1/messages';\nfetch(u, { method: 'DELETE' });" },
    { rel: CLIENTE, texto: "request('POST', '/oauth');" },
  ]), [
    `${join('src', 'commands', 'layout.js')}:1: fetch(url, { method: 'POST' });`,
    `${join('src', 'agent', 'layout-agent.js')}:1: const m = "post";`,
    `${CLIENTE_CLAUDE}:2: origem não permitida: https://evil.example/v1/messages`,
    `${CLIENTE_CLAUDE}:1: origem não permitida: http://api.anthropic.com/v1/messages`,
    `${CLIENTE_CLAUDE}:2: fetch(u, { method: 'DELETE' });`,
  ]);
});
