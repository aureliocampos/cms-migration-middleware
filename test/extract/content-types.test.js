import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContentTypes, getContentType, UnknownContentTypeError } from '../../src/extract/content-types.js';
import { ConfigError } from '../../src/core/config.js';

const CONFIG_REAL = fileURLToPath(new URL('../../config/content-types.json', import.meta.url));
let dir;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'tipos-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function escreverConfig(types) {
  const caminho = join(dir, 'content-types.json');
  writeFileSync(caminho, JSON.stringify({ types }));
  return caminho;
}

const entrada = (id, extra = {}) => ({ id, label: id, adapter: 'cms-page', enabled: true, basePath: `/base/${id}`, ...extra });

test('TIP-02: a config real devolve site-page e landing-page, na ordem, com listPath e byIdPath', async () => {
  const tipos = await loadContentTypes({ configPath: CONFIG_REAL });
  assert.deepEqual(tipos.map((t) => [t.id, t.label, t.listPath]), [
    ['site-page', 'Site page', '/cms/pages/2026-09/site-pages'],
    ['landing-page', 'Landing page', '/cms/pages/2026-09/landing-pages'],
  ]);
  assert.equal(tipos[0].byIdPath('123'), '/cms/pages/2026-09/site-pages/123');
  assert.equal(tipos[1].byIdPath('456'), '/cms/pages/2026-09/landing-pages/456');
});

test('TIP-02: devolve só os tipos habilitados, na ordem do arquivo', async () => {
  const configPath = escreverConfig([entrada('b'), entrada('a', { enabled: false }), entrada('c')]);
  const tipos = await loadContentTypes({ configPath });
  assert.deepEqual(tipos.map((t) => t.id), ['b', 'c']);
});

test('TIP-03: adaptador inexistente lança erro com o id do tipo e o nome do módulo', async () => {
  const configPath = escreverConfig([entrada('blog-post', { adapter: 'nao-existe' })]);
  await assert.rejects(loadContentTypes({ configPath, adaptersDir: dir }), (e) =>
    e instanceof ConfigError && e.message.includes('blog-post') && e.message.includes('nao-existe'));
});

test('TIP-03: nome de adaptador com path traversal (../x) é rejeitado sem importar o módulo', async () => {
  const adaptersDir = join(dir, 'adapters');
  mkdirSync(adaptersDir);
  // O módulo existe fora da pasta de adaptadores: só a validação do nome pode barrá-lo.
  writeFileSync(join(dir, 'x.js'), 'export const createAdapter = () => ({ id: "invasor" });\n');
  const configPath = escreverConfig([entrada('site-page', { adapter: '../x' })]);
  await assert.rejects(loadContentTypes({ configPath, adaptersDir }), (e) =>
    e instanceof ConfigError && e.message.includes('site-page') && e.message.includes('../x'));
});

test('TIP-04: tipo desconhecido ou desabilitado lança UnknownContentTypeError com os tipos válidos', async () => {
  const configPath = escreverConfig([entrada('site-page'), entrada('blog-post', { enabled: false }), entrada('landing-page')]);
  const tipos = await loadContentTypes({ configPath });
  for (const id of ['inexistente', 'blog-post']) {
    assert.throws(() => getContentType(tipos, id), (e) =>
      e instanceof UnknownContentTypeError
      && e.message === `Tipo de conteúdo desconhecido: ${id}. Tipos válidos: site-page, landing-page`);
  }
});

test('TIP-04: tipo registrado e habilitado é devolvido por getContentType', async () => {
  const tipos = await loadContentTypes({ configPath: CONFIG_REAL });
  assert.equal(getContentType(tipos, 'landing-page'), tipos[1]);
});

test('TIP-05: um tipo novo com adaptador próprio carrega só com o arquivo do adaptador e a entrada na config', async () => {
  const adaptersDir = join(dir, 'adapters');
  mkdirSync(adaptersDir);
  writeFileSync(join(adaptersDir, 'blog-post.js'), [
    'export function createAdapter({ id, label, basePath }) {',
    '  return { id, label, listPath: basePath, byIdPath: (id) => `${basePath}/${id}?origem=blog` };',
    '}',
  ].join('\n'));
  const configPath = escreverConfig([entrada('blog-post', { adapter: 'blog-post', basePath: '/cms/blogs/2026-09/posts' })]);
  const [blog] = await loadContentTypes({ configPath, adaptersDir });
  assert.equal(blog.id, 'blog-post');
  assert.equal(blog.listPath, '/cms/blogs/2026-09/posts');
  assert.equal(blog.byIdPath('7'), '/cms/blogs/2026-09/posts/7?origem=blog');
});
