// Front matter esperado da VER-01, montado por um caminho independente do gerador (Emenda E4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { frontMatterEsperado } from '../../src/transform/front-matter-esperado.js';
import { openStore } from '../../src/store/inventory-store.js';

const FONTE = join(import.meta.dirname, '..', '..', 'src', 'transform', 'front-matter-esperado.js');
const TEMPLATE = 'cortex/templates/home.html';

// Todos os especificadores de import do arquivo: estáticos, dinâmicos e os só de efeito.
const importsDe = (codigo) => [...codigo.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)]
  .map((m) => m[1] ?? m[2] ?? m[3]);

test('E4: o módulo do front matter esperado não importa nada de to-markdown.js', () => {
  const imports = importsDe(readFileSync(FONTE, 'utf8'));
  assert.deepEqual(imports.filter((especificador) => /to-markdown(\.js)?$/.test(especificador)), []);
  // O leitor de imports enxerga um import de to-markdown quando ele existe.
  assert.deepEqual(importsDe("import { x } from './to-markdown.js';\nconst y = await import('../transform/to-markdown.js');"),
    ['./to-markdown.js', '../transform/to-markdown.js']);
});

// Design (adendo E4): o transform passa o frontMatterEsperado para a verifyMarkdown, no lugar de montarFrontMatter.
// Com o gerador correto, os dois caminhos dão o mesmo valor, então só a leitura do código separa os dois.
test('E4: o transform usa o frontMatterEsperado na VER-01 e não usa montarFrontMatter', () => {
  const transform = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'commands', 'transform.js'), 'utf8');
  assert.ok(importsDe(transform).includes('../transform/front-matter-esperado.js'));
  assert.match(transform, /frontMatterEsperado: frontMatterEsperado\(/);
  assert.doesNotMatch(transform, /montarFrontMatter/);
});

const PAGINA_RAW = {
  id: '101', name: 'Home', url: 'https://exemplo.test/home', slug: 'home', domain: 'exemplo.test', language: 'pt-br',
  translatedFromId: '100', translations: { en: {}, es: {} }, templatePath: `/${TEMPLATE}`,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z', publishDate: '2026-01-15T00:00:00Z',
  state: 'PUBLISHED', archivedInDashboard: false, htmlTitle: 'Título HTML', metaDescription: 'Descrição',
  password: 'segredo',
};

const ref = (ordem, { caminho = null, moduleId = null, existe }) => ({
  ordem, estrutura: 'widgets', caminhoNoJson: `widgets.m${ordem}`, tipoReferencia: caminho ? 'absoluto' : 'module_id',
  referencia: caminho ?? String(moduleId), moduleId, caminhoResolvido: caminho, existe, motivo: null,
});

// No SQLite, os metadados da página gravados diferem do JSON bruto (nome, idioma): o esperado usa o JSON bruto.
function cenario() {
  const store = openStore(':memory:', { agora: () => '2026-11-28T12:00:00.000Z' });
  store.registrarPagina({
    tipo: 'site-page', id: '101', hash: 'h', arquivoRaw: 'data/raw/paginas/site-page-101.json', execucaoId: store.iniciarExecucao('extract'),
    meta: { name: 'Nome antigo no banco', language: 'en', templatePath: TEMPLATE, tema: 'cortex', temaLegado: false },
  });
  store.gravarChecagem('template', TEMPLATE, { existe: 'sim', status: 200, tema: 'cortex' });
  store.substituirDependencias('site-page', '101', [
    ref(1, { caminho: 'cortex/modules/header', existe: 'sim' }),
    ref(2, { moduleId: '7', existe: 'nao_encontrado' }),
    ref(3, { caminho: 'cortex/modules/header', existe: 'sim' }),
    ref(4, { caminho: 'velho/modules/x', existe: 'nao' }),
    ref(5, { moduleId: '9', existe: 'indeterminado' }),
  ]);
  store.substituirEstilos('site-page', '101', [
    { ordem: 1, referencia: '{"path":"/cortex/css/main.css"}', caminho: 'cortex/css/main.css', tema: 'cortex', existe: 'sim', motivo: null },
    { ordem: 2, referencia: '"//cdn.test/a.css"', caminho: null, tema: null, existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' },
  ]);
  const linha = { ...store.db.prepare("SELECT * FROM paginas WHERE tipo = 'site-page' AND id = '101'").get() };
  return { store, linha };
}

test('VER-01 (E4): campos da página vêm do JSON bruto e os derivados vêm do SQLite', () => {
  const { store, linha } = cenario();
  assert.deepEqual(frontMatterEsperado({ paginaRaw: PAGINA_RAW, linha, store }), {
    id: '101', tipo: 'site-page', nome: 'Home', url: 'https://exemplo.test/home', slug: 'home', dominio: 'exemplo.test',
    idioma: 'pt-br', id_original: '100', traducoes: ['en', 'es'],
    tema: 'cortex', tema_legado: false, template: `/${TEMPLATE}`, template_existe: 'sim',
    folhas_estilo: [
      { referencia: { path: '/cortex/css/main.css' }, caminho: 'cortex/css/main.css', tema: 'cortex', existe: 'sim', motivo: null },
      { referencia: '//cdn.test/a.css', caminho: null, tema: null, existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' },
    ],
    modulos: [
      { module_id: null, caminho: 'cortex/modules/header', existe: 'sim' },
      { module_id: '7', caminho: null, existe: 'nao_encontrado' },
      { module_id: null, caminho: 'velho/modules/x', existe: 'nao' },
      { module_id: '9', caminho: null, existe: 'indeterminado' },
    ],
    modulos_ausentes: [
      { module_id: '7', caminho: null, existe: 'nao_encontrado' },
      { module_id: null, caminho: 'velho/modules/x', existe: 'nao' },
    ],
    criada_em: '2026-01-01T00:00:00Z', atualizada_em: '2026-02-01T00:00:00Z', publicada_em: '2026-01-15T00:00:00Z',
    estado_hubspot: 'PUBLISHED', arquivada: false, htmlTitle: 'Título HTML', metaDescription: 'Descrição',
  });
});

test('VER-01 (E4): o template_existe e o tema legado mudam com o SQLite, não com o JSON bruto', () => {
  const { store, linha } = cenario();
  store.gravarChecagem('template', TEMPLATE, { existe: 'nao', status: 404, tema: 'cortex' });
  const esperado = frontMatterEsperado({ paginaRaw: PAGINA_RAW, linha: { ...linha, tema: 'antigo', tema_legado: 1 }, store });
  assert.equal(esperado.template_existe, 'nao');
  assert.equal(esperado.tema, 'antigo');
  assert.equal(esperado.tema_legado, true);
});

test('VER-01 (E4): página mínima, sem template no SQLite: null, [] e false', () => {
  const store = openStore(':memory:');
  store.registrarPagina({
    tipo: 'landing-page', id: '5', hash: 'h', arquivoRaw: 'x', execucaoId: store.iniciarExecucao('extract'),
    meta: { templatePath: null, tema: 'ausente', temaLegado: true },
  });
  const linha = { ...store.db.prepare('SELECT * FROM paginas').get() };
  assert.deepEqual(frontMatterEsperado({ paginaRaw: { id: '5', name: 'Mínima', archivedInDashboard: true }, linha, store }), {
    id: '5', tipo: 'landing-page', nome: 'Mínima', url: null, slug: null, dominio: null, idioma: null, id_original: null,
    traducoes: [], tema: 'ausente', tema_legado: true, template: null, template_existe: null, folhas_estilo: [],
    modulos: [], modulos_ausentes: [], criada_em: null, atualizada_em: null, publicada_em: null, estado_hubspot: null, arquivada: true,
  });
});
