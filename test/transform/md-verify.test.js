import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContent } from '../../src/extract/content-parser.js';
import { verifyMarkdown } from '../../src/transform/md-verify.js';
import { montarFrontMatter, renderMarkdown } from '../../src/transform/to-markdown.js';

const PAGINA = {
  id: '101', name: 'Home <script>alert(1)</script>', language: 'pt-br', templatePath: 'cortex/templates/home.html',
  widgets: {
    header: { type: 'module', name: 'header', order: 1, body: { title: 'Bem-vindo', texto: 'Com ``` crases e\n---\nlinhas' } },
    rodape: { type: 'module', name: 'rodape', order: 2, body: { texto: 'Fim', itens: [{ a: 1 }, { a: 2 }] } },
  },
};
const LINHA = { tipo: 'site-page', id: '101', idioma: 'pt-br', tema: 'cortex', tema_legado: 0 };
const DEPENDENCIAS = { templateExiste: 'sim', modulos: [] };

const blocos = () => parseContent(PAGINA);
const esperado = () => ({ blocosEsperados: blocos(), frontMatterEsperado: montarFrontMatter({ pagina: PAGINA, linha: LINHA, dependencias: DEPENDENCIAS }) });
const gerar = (outrosBlocos = blocos()) => renderMarkdown({ pagina: PAGINA, linha: LINHA, dependencias: DEPENDENCIAS, blocos: outrosBlocos });

test('VER-01: um MD gerado pelo renderMarkdown passa', () => {
  assert.deepEqual(verifyMarkdown(gerar(), esperado()), { ok: true });
});

test('VER-01 (caso de borda): página sem blocos passa', () => {
  const pagina = { id: '1', name: 'Vazia' };
  const linha = { ...LINHA, id: '1' };
  const md = renderMarkdown({ pagina, linha, dependencias: DEPENDENCIAS, blocos: [] });
  assert.deepEqual(verifyMarkdown(md, { blocosEsperados: [], frontMatterEsperado: montarFrontMatter({ pagina, linha, dependencias: DEPENDENCIAS }) }), { ok: true });
});

test('VER-01: um campo removido do bloco JSON no texto do MD é reprovado, com o bloco e o campo', () => {
  const md = gerar();
  const adulterado = md.replace('    "title": "Bem-vindo",\n', '');
  assert.notEqual(adulterado, md);
  assert.deepEqual(verifyMarkdown(adulterado, esperado()), { ok: false, motivo: 'bloco 1 (widgets.header): campo campos.title diferente' });
});

test('VER-01: um valor alterado dentro de um array do bloco é reprovado, com o caminho até ele', () => {
  const md = gerar().replace('"a": 2', '"a": 3');
  assert.deepEqual(verifyMarkdown(md, esperado()), { ok: false, motivo: 'bloco 2 (widgets.rodape): campo campos.itens[1].a diferente' });
});

test('VER-01: um bloco a mais é reprovado', () => {
  const [a, b] = blocos();
  const md = gerar([a, b, { ...b, ordem: 3 }]);
  assert.deepEqual(verifyMarkdown(md, esperado()), { ok: false, motivo: 'blocos: esperados 2, encontrados 3' });
});

test('VER-01: um bloco a menos é reprovado', () => {
  const md = gerar(blocos().slice(0, 1));
  assert.deepEqual(verifyMarkdown(md, esperado()), { ok: false, motivo: 'blocos: esperados 2, encontrados 1' });
});

test('VER-01: a ordem trocada é reprovada', () => {
  const [a, b] = blocos();
  const md = gerar([b, a]);
  assert.deepEqual(verifyMarkdown(md, esperado()), { ok: false, motivo: 'bloco 1 (widgets.header): campo ordem diferente' });
});

test('VER-01: uma chave do front matter alterada é reprovada', () => {
  const md = gerar();
  const adulterado = md.replace('\nidioma: "pt-br"\n', '\nidioma: "en"\n');
  assert.notEqual(adulterado, md);
  assert.deepEqual(verifyMarkdown(adulterado, esperado()), { ok: false, motivo: 'front matter: chave idioma diferente' });
});

test('VER-01: uma chave do front matter removida ou injetada é reprovada', () => {
  const md = gerar();
  const semNome = md.replace(/\nnome: .*\n/, '\n');
  assert.deepEqual(verifyMarkdown(semNome, esperado()), { ok: false, motivo: 'front matter: chave nome ausente' });
  const comExtra = md.replace('\n---\n\n', '\npassword: "x"\n---\n\n');
  assert.deepEqual(verifyMarkdown(comExtra, esperado()), { ok: false, motivo: 'front matter: chave password inesperada' });
});

test('VER-01: MD sem front matter, com JSON quebrado ou com a cerca aberta é reprovado', () => {
  const md = gerar();
  assert.deepEqual(verifyMarkdown(md.slice(4), esperado()), { ok: false, motivo: 'front matter: ausente' });
  assert.deepEqual(verifyMarkdown(md.replace('"ordem": 2', '"ordem": 2,,'), esperado()), { ok: false, motivo: 'bloco 2: JSON inválido' });
  const semFechamento = md.slice(0, md.trimEnd().lastIndexOf('\n'));
  assert.deepEqual(verifyMarkdown(semFechamento, esperado()), { ok: false, motivo: 'bloco 2: cerca sem fechamento' });
});

test('VER-01: cada chave do front matter da MD-02 é comparada; um valor esperado diferente reprova com o nome da chave', () => {
  const md = gerar();
  const base = esperado();
  const chaves = Object.keys(base.frontMatterEsperado);
  assert.ok(chaves.length >= 20, `MD-02 tem ${chaves.length} chaves`);
  for (const chave of chaves) {
    const frontMatterEsperado = { ...base.frontMatterEsperado, [chave]: { diferente: chave } };
    assert.deepEqual(verifyMarkdown(md, { ...base, frontMatterEsperado }), { ok: false, motivo: `front matter: chave ${chave} diferente` }, chave);
  }
});
