import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, relative } from 'node:path';
import { parseContent } from '../../src/extract/content-parser.js';
import { caminhoDoMarkdown, renderMarkdown } from '../../src/transform/to-markdown.js';

const DATA = join('/tmp', 'raiz-falsa', 'data');

const PAGINA = {
  id: '101', name: 'Home', url: 'https://exemplo.test/home', slug: 'home', domain: 'exemplo.test', language: 'pt-br',
  translatedFromId: '100', translations: { en: { id: '102' }, es: { id: '103' } },
  templatePath: '/cortex/templates/home.html', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z',
  publishDate: '2026-01-15T00:00:00Z', state: 'PUBLISHED', archivedInDashboard: false,
  htmlTitle: 'Título HTML', metaDescription: 'Descrição',
  password: 'senha-super-secreta', publicAccessRules: [{ type: 'regra-secreta-xyz' }],
  widgets: {
    header: { type: 'module', name: 'header', body: { title: 'Bem-vindo', texto: 'Parágrafo simples', path: '/cortex/modules/header' }, order: 1 },
  },
};
const LINHA = { tipo: 'site-page', id: '101', idioma: 'pt-br', tema: 'cortex', tema_legado: 0 };
const ESTILOS = [
  { referencia: '/cortex/css/main.css', caminho: 'cortex/css/main.css', tema: 'cortex', existe: 'sim', motivo: null },
  { referencia: { url: 'https://cdn.test/a.css' }, caminho: null, tema: null, existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' },
];
const DEPENDENCIAS = {
  templateExiste: 'sim',
  estilos: ESTILOS,
  modulos: [
    { module_id: null, caminho: 'cortex/modules/header', existe: 'sim' },
    { module_id: '7', caminho: null, existe: 'nao_encontrado' },
    { module_id: null, caminho: 'cortex/modules/header', existe: 'sim' },
    { module_id: null, caminho: 'velho/modules/x', existe: 'nao' },
    { module_id: '9', caminho: null, existe: 'indeterminado' },
  ],
};

const render = (pagina = PAGINA, { linha = LINHA, dependencias = DEPENDENCIAS } = {}) =>
  renderMarkdown({ pagina, linha, dependencias, blocos: parseContent(pagina) });

// Leitores independentes do md-verify: front matter linha a linha e as cercas "json bloco".
function lerFrontMatter(md) {
  const linhas = md.split('\n');
  assert.equal(linhas[0], '---');
  const fim = linhas.indexOf('---', 1);
  assert.ok(fim > 0, 'front matter sem fechamento');
  return linhas.slice(1, fim).map((linha) => {
    const i = linha.indexOf(': ');
    return [linha.slice(0, i), JSON.parse(linha.slice(i + 2)), linha];
  });
}
function lerBlocos(md) {
  const linhas = md.split('\n');
  const blocos = [];
  for (let i = 0; i < linhas.length; i++) {
    const abertura = /^(`{3,})json bloco$/.exec(linhas[i]);
    if (!abertura) continue;
    const fim = linhas.indexOf(abertura[1], i + 1);
    assert.ok(fim > i, 'cerca sem fechamento');
    blocos.push(JSON.parse(linhas.slice(i + 1, fim).join('\n')));
    i = fim;
  }
  return blocos;
}
const corpo = (md) => md.slice(md.indexOf('\n---\n') + 5);

test('MD-02: front matter na ordem fixa, com os valores do JSON bruto e os campos opcionais que existem', () => {
  const frontMatter = lerFrontMatter(render());
  assert.deepEqual(frontMatter.map(([chave, valor]) => [chave, valor]), [
    ['id', '101'], ['tipo', 'site-page'], ['nome', 'Home'], ['url', 'https://exemplo.test/home'], ['slug', 'home'],
    ['dominio', 'exemplo.test'], ['idioma', 'pt-br'], ['id_original', '100'], ['traducoes', ['en', 'es']],
    ['tema', 'cortex'], ['tema_legado', false], ['template', '/cortex/templates/home.html'], ['template_existe', 'sim'],
    ['folhas_estilo', ESTILOS],
    ['modulos', [
      { module_id: null, caminho: 'cortex/modules/header', existe: 'sim' },
      { module_id: '7', caminho: null, existe: 'nao_encontrado' },
      { module_id: null, caminho: 'velho/modules/x', existe: 'nao' },
      { module_id: '9', caminho: null, existe: 'indeterminado' },
    ]],
    ['modulos_ausentes', [
      { module_id: '7', caminho: null, existe: 'nao_encontrado' },
      { module_id: null, caminho: 'velho/modules/x', existe: 'nao' },
    ]],
    ['criada_em', '2026-01-01T00:00:00Z'], ['atualizada_em', '2026-02-01T00:00:00Z'], ['publicada_em', '2026-01-15T00:00:00Z'],
    ['estado_hubspot', 'PUBLISHED'], ['arquivada', false],
    ['htmlTitle', 'Título HTML'], ['metaDescription', 'Descrição'],
  ]);
});

test('MD-02: sem os campos opcionais e com tradução, arquivada e legado ausentes no JSON, os valores ficam null, [] ou false', () => {
  const pagina = { id: '5', name: 'Mínima' };
  const frontMatter = Object.fromEntries(lerFrontMatter(render(pagina, {
    linha: { tipo: 'landing-page', id: '5', idioma: null, tema: 'ausente', tema_legado: 1 }, dependencias: { templateExiste: null, modulos: [] },
  })));
  assert.deepEqual(frontMatter, {
    id: '5', tipo: 'landing-page', nome: 'Mínima', url: null, slug: null, dominio: null, idioma: null, id_original: null,
    traducoes: [], tema: 'ausente', tema_legado: true, template: null, template_existe: null, folhas_estilo: [],
    modulos: [], modulos_ausentes: [], criada_em: null, atualizada_em: null, publicada_em: null, estado_hubspot: null, arquivada: false,
  });
  assert.equal(Object.fromEntries(lerFrontMatter(render({ ...pagina, archivedInDashboard: true }))).arquivada, true);
});

test('MD-02 e casos de borda: ---, crases, aspas, <script> e caracteres de controle ficam escapados, numa linha, e voltam iguais', () => {
  const nome = 'x\n---\nid: "999"\n```\u0001\u007f\u0085\u2028\u2029"\\<script>alert(1)</script>=cmd';
  const pagina = { ...PAGINA, name: nome, metaDescription: '---', featuredImage: 'https://img.test/a.png', featuredImageAltText: '`alt`' };
  const md = render(pagina);
  const frontMatter = lerFrontMatter(md);
  assert.deepEqual(frontMatter.map(([chave]) => chave).filter((chave) => chave === 'id'), ['id'], 'nenhuma chave injetada');
  const porChave = Object.fromEntries(frontMatter.map(([chave, valor]) => [chave, valor]));
  assert.equal(porChave.nome, nome);
  assert.equal(porChave.id, '101');
  assert.equal(porChave.metaDescription, '---');
  assert.equal(porChave.featuredImage, 'https://img.test/a.png');
  assert.equal(porChave.featuredImageAltText, '`alt`');
  for (const [, , linha] of frontMatter) {
    assert.doesNotMatch(linha, /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/, `caractere não imprimível cru em ${linha}`);
  }
});

test('MD-04: a mesma entrada gera a mesma saída byte a byte', () => {
  const primeira = render(structuredClone(PAGINA));
  const segunda = render(structuredClone(PAGINA));
  assert.equal(Buffer.compare(Buffer.from(primeira), Buffer.from(segunda)), 0);
});

test('MD-03: título do bloco, parte legível (título, parágrafo, rich text, imagem e link) e o bloco inteiro em json bloco', () => {
  const html = '<p>Texto <strong>rico</strong></p>';
  const pagina = {
    id: '1', widgets: {
      a: {
        type: 'module', name: 'hero', order: 1, body: {
          heading: 'Grande título', descricao: 'Um parágrafo', rich: html, css_class: 'oculto-css',
          imagem: { src: 'https://img.test/x.png', alt: 'Uma foto' },
          cta: { url: { href: 'https://exemplo.test/cta', type: 'EXTERNAL' }, text: 'Clique' },
          link: { href: 'https://exemplo.test/l' },
        },
      },
      b: { type: 'rich_text', order: 2, body: { html } },
    },
  };
  const blocos = parseContent(pagina);
  const md = renderMarkdown({ pagina, linha: { ...LINHA, id: '1' }, dependencias: { modulos: [] }, blocos });
  const texto = corpo(md);
  assert.ok(texto.includes('## 1. hero\n'), texto);
  assert.ok(texto.includes('## 2. rich_text\n'), 'sem name, o título usa o type');
  assert.ok(texto.includes('\n### Grande título\n'));
  assert.ok(texto.includes('\nUm parágrafo\n'));
  assert.ok(texto.includes(`\n${html}\n`), 'rich text sai como o HTML original (A5)');
  assert.ok(texto.includes('\n![Uma foto](https://img.test/x.png)\n'));
  assert.ok(texto.includes('\n[Clique](https://exemplo.test/cta)\n'));
  assert.ok(texto.includes('\n[https://exemplo.test/l](https://exemplo.test/l)\n'), 'sem texto, o link usa a URL');
  assert.ok(!texto.slice(0, texto.indexOf('```json bloco')).includes('oculto-css'), 'chave técnica fica fora da parte legível');
  assert.deepEqual(lerBlocos(md), blocos);
});

test('MD-03: um bloco sem name nem type tem o título "bloco"', () => {
  const pagina = { id: '1', widgets: { solto: 'valor fora do formato' } };
  assert.ok(corpo(render(pagina)).startsWith('\n## 1. bloco\n'));
});

test('casos de borda: crases no conteúdo fazem a cerca crescer, e o bloco continua legível de volta', () => {
  const pagina = { id: '1', widgets: { a: { type: 'module', name: 'codigo', body: { texto: 'antes ``````` depois', outro: '```' } } } };
  const md = render(pagina);
  assert.ok(md.includes('\n````````json bloco\n'), 'sete crases no conteúdo → cerca de oito');
  assert.deepEqual(lerBlocos(md), parseContent(pagina));
});

test('casos de borda: uma linha do conteúdo que imita uma cerca json bloco não vira um bloco na leitura de volta', () => {
  const falso = '```json bloco\n{"ordem": 99}\n```';
  const pagina = { id: '1', widgets: { a: { type: 'module', name: 'm', body: { rich: `<div>\n${falso}\n</div>`, texto: falso } } } };
  const md = render(pagina);
  assert.deepEqual(lerBlocos(md), parseContent(pagina));
  assert.equal(lerBlocos(md).length, 1);
});

test('PAR-02 e MD-03: aninhamento com mais de 8 níveis chega ao MD na ordem do parser', () => {
  let no = { type: 'cell', params: {}, cells: [{ type: 'module', name: 'fundo', params: { texto: 'no fundo' } }] };
  for (let i = 0; i < 10; i++) no = { type: 'cell', params: {}, rows: [{ 0: no }] };
  const pagina = { id: '1', layoutSections: { dnd: { type: 'cell', params: {}, rows: [{ 0: { type: 'module', name: 'topo', params: { texto: 'topo' } } }, { 0: no }] } } };
  const md = render(pagina);
  const blocos = lerBlocos(md);
  assert.deepEqual(blocos.map((b) => b.modulo.name), ['topo', 'fundo']);
  assert.deepEqual(blocos, parseContent(pagina));
  assert.ok(md.indexOf('## 1. topo') < md.indexOf('## 2. fundo'));
});

test('R8: nem password nem publicAccessRules aparecem no MD', () => {
  const md = render();
  for (const proibido of ['password', 'senha-super-secreta', 'publicAccessRules', 'regra-secreta-xyz']) {
    assert.ok(!md.includes(proibido), `${proibido} apareceu no MD`);
  }
});

test('casos de borda: página sem blocos sai com o front matter e só "Nenhum bloco de conteúdo."', () => {
  const md = render({ id: '1', name: 'Vazia', layoutSections: {}, widgets: null });
  assert.equal(corpo(md), '\nNenhum bloco de conteúdo.\n');
  assert.deepEqual(lerBlocos(md), []);
});

test('MD-01, A6 e A7: o caminho é data/markdown/<idioma>/<tipo>-<id>.md, com o idioma sanitizado', () => {
  const pasta = join(DATA, 'markdown');
  const rel = (linha) => relative(pasta, caminhoDoMarkdown(DATA, linha));
  assert.equal(rel({ tipo: 'site-page', id: '1', idioma: 'pt-BR' }), join('pt-br', 'site-page-1.md'));
  assert.equal(rel({ tipo: 'landing-page', id: '2', idioma: '../x' }), join('___x', 'landing-page-2.md'));
  assert.equal(rel({ tipo: 'site-page', id: '3', idioma: '..' }), join('__', 'site-page-3.md'));
  assert.equal(rel({ tipo: 'site-page', id: '4', idioma: 'a/b\\c' }), join('a_b_c', 'site-page-4.md'));
  for (const idioma of [undefined, null, '']) {
    assert.equal(rel({ tipo: 'site-page', id: '5', idioma }), join('sem-idioma', 'site-page-5.md'));
  }
  for (const idioma of ['../x', '..', '/etc', 'a/../../b']) {
    assert.ok(!rel({ tipo: 'site-page', id: '6', idioma }).startsWith('..'), `${idioma} saiu de data/markdown/`);
  }
});

test('MD-01: tipo ou id fora do formato não viram nome de arquivo', () => {
  assert.throws(() => caminhoDoMarkdown(DATA, { tipo: 'site-page', id: '../1', idioma: 'pt' }), /id inválido/);
  assert.throws(() => caminhoDoMarkdown(DATA, { tipo: '../site', id: '1', idioma: 'pt' }), /inválido/);
});
