import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/transform.js';
import { parseContent } from '../../src/extract/content-parser.js';
import { verifyMarkdown } from '../../src/transform/md-verify.js';
import { montarFrontMatter, renderMarkdown } from '../../src/transform/to-markdown.js';
import { openStore } from '../../src/store/inventory-store.js';

const TEMPLATE = 'cortex/templates/a.html';
let root;
let dataDir;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'transform-')); dataDir = join(root, 'data'); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const sha256 = (dados) => createHash('sha256').update(dados).digest('hex');
const novoStore = () => openStore(':memory:', { agora: () => '2026-11-28T12:00:00.000Z' });
const linha = (store, tipo, id) => ({ ...store.db.prepare('SELECT * FROM paginas WHERE tipo = ? AND id = ?').get(tipo, id) });

const pagina = (id, extra = {}) => ({
  id: String(id), name: `Página ${id}`, language: 'pt-br', templatePath: `/${TEMPLATE}`,
  widgets: { header: { type: 'module', name: 'header', order: 1, body: { title: `Título ${id}`, path: '/cortex/modules/h' } } },
  ...extra,
});

// Grava o JSON bruto como o extract (mesmo formato e hash) e registra a página no store.
function extrair(store, paginas, tipo = 'site-page') {
  const execucaoId = store.iniciarExecucao('extract');
  for (const p of paginas) {
    const conteudo = JSON.stringify(p, null, 2) + '\n';
    const arquivo = join(dataDir, 'raw', 'paginas', `${tipo}-${p.id}.json`);
    mkdirSync(join(dataDir, 'raw', 'paginas'), { recursive: true });
    writeFileSync(arquivo, conteudo);
    store.registrarPagina({
      tipo, id: p.id, hash: sha256(conteudo), execucaoId, arquivoRaw: `data/raw/paginas/${tipo}-${p.id}.json`,
      meta: { ...p, templatePath: TEMPLATE, tema: 'cortex', temaLegado: false },
    });
  }
}

async function executar(store, argv = []) {
  const saida = [];
  const erros = [];
  const ctx = { client: null, config: {}, dataDir, store, out: (l) => saida.push(l), err: (l) => erros.push(l) };
  const codigo = await run(argv, ctx);
  return { codigo, saida, erros };
}

function arquivosEm(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name).slice(pasta.length + 1)).sort();
}
const markdown = () => arquivosEm(join(dataDir, 'markdown'));
const estado = (store, id, tipo = 'site-page') => {
  const { estado_migracao: e, arquivo_md: arquivoMd, erro } = linha(store, tipo, id);
  return { estado: e, arquivoMd, erro };
};

test('MD-01, VER-02, VER-03 e CLI-02: 3 páginas válidas vão para md_gerado sem cliente; a segunda execução não processa nada', async () => {
  const store = novoStore();
  extrair(store, [pagina(1), pagina(2), pagina(3)]);
  store.gravarChecagem('template', TEMPLATE, { existe: 'sim', status: 200, tema: 'cortex' });
  store.substituirDependencias('site-page', '1', [{
    ordem: 1, estrutura: 'widgets', caminhoNoJson: 'widgets.header', tipoReferencia: 'absoluto',
    referencia: '/cortex/modules/h', moduleId: null, caminhoResolvido: 'cortex/modules/h', existe: 'sim', motivo: null,
  }]);

  const primeira = await executar(store);
  assert.equal(primeira.codigo, 0);
  assert.deepEqual(primeira.saida, ['transform: 3 em extraida, 3 com md_gerado, 0 com erro']);
  assert.deepEqual(markdown(), ['pt-br/site-page-1.md', 'pt-br/site-page-2.md', 'pt-br/site-page-3.md']);
  for (const id of ['1', '2', '3']) {
    assert.deepEqual(estado(store, id), { estado: 'md_gerado', arquivoMd: `data/markdown/pt-br/site-page-${id}.md`, erro: null });
  }
  const md = readFileSync(join(dataDir, 'markdown', 'pt-br', 'site-page-1.md'), 'utf8');
  const dependencias = { templateExiste: 'sim', modulos: [{ module_id: null, caminho: 'cortex/modules/h', existe: 'sim' }] };
  assert.deepEqual(verifyMarkdown(md, {
    blocosEsperados: parseContent(pagina(1)),
    frontMatterEsperado: montarFrontMatter({ pagina: pagina(1), linha: linha(store, 'site-page', '1'), dependencias }),
  }), { ok: true }, 'o MD tem o template_existe e os módulos do banco');
  assert.deepEqual(store.db.prepare("SELECT de, para, detalhe FROM eventos WHERE para = 'md_gerado' ORDER BY pagina_id").all().map((e) => ({ ...e })),
    Array(3).fill({ de: 'extraida', para: 'md_gerado', detalhe: 'md verificado' }));

  const antes = markdown().map((nome) => statSync(join(dataDir, 'markdown', nome)).mtimeMs);
  const segunda = await executar(store);
  assert.equal(segunda.codigo, 0);
  assert.deepEqual(segunda.saida, ['transform: 0 em extraida, 0 com md_gerado, 0 com erro']);
  assert.deepEqual(markdown().map((nome) => statSync(join(dataDir, 'markdown', nome)).mtimeMs), antes);
});

test('VER-02: JSON bruto alterado (o hash não bate) fica extraida com o erro; corrigido, a próxima execução conclui e limpa o erro', async () => {
  const store = novoStore();
  extrair(store, [pagina(1)]);
  const arquivo = join(dataDir, 'raw', 'paginas', 'site-page-1.json');
  const original = readFileSync(arquivo);
  writeFileSync(arquivo, JSON.stringify(pagina(1, { name: 'mexido' }), null, 2) + '\n');

  const falha = await executar(store);
  assert.equal(falha.codigo, 1);
  assert.deepEqual(falha.saida, ['transform: 1 em extraida, 0 com md_gerado, 1 com erro', '  site-page 1: JSON bruto difere do hash; rode extract']);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'JSON bruto difere do hash; rode extract' });
  assert.deepEqual(markdown(), []);

  writeFileSync(arquivo, original);
  const ok = await executar(store);
  assert.equal(ok.codigo, 0);
  assert.deepEqual(estado(store, '1'), { estado: 'md_gerado', arquivoMd: 'data/markdown/pt-br/site-page-1.md', erro: null });
});

test('VER-02: JSON bruto ausente fica extraida com o erro, sem MD', async () => {
  const store = novoStore();
  extrair(store, [pagina(1)]);
  rmSync(join(dataDir, 'raw', 'paginas', 'site-page-1.json'));
  const { codigo } = await executar(store);
  assert.equal(codigo, 1);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'JSON bruto não encontrado; rode extract' });
  assert.deepEqual(markdown(), []);
});

test('segurança: arquivo_raw fora de data/raw não é lido', async () => {
  const store = novoStore();
  extrair(store, [pagina(1)]);
  store.db.prepare("UPDATE paginas SET arquivo_raw = '../fora.json' WHERE id = '1'").run();
  const { codigo } = await executar(store);
  assert.equal(codigo, 1);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'caminho do JSON bruto fora de data/raw' });
});

test('VER-02 e VER-04: falha na verificação não deixa MD nem temporário, e a página fica extraida com o caminho no erro', async () => {
  const store = novoStore();
  extrair(store, [pagina(1, { widgets: { x: { type: 'module', body: { texto: 'ok' }, css: 'color: red' } } }), pagina(2)]);
  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 1);
  assert.deepEqual(saida, ['transform: 2 em extraida, 1 com md_gerado, 1 com erro', '  site-page 1: conteúdo fora dos blocos em widgets.x.css']);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'conteúdo fora dos blocos em widgets.x.css' });
  assert.deepEqual(markdown(), ['pt-br/site-page-2.md'], 'nem o MD nem o temporário da página reprovada');
});

test('VER-01 e VER-02: o MD lido de volta reprovado (um -0 que não sobrevive ao JSON) não deixa MD nem temporário', async () => {
  const store = novoStore();
  const p = pagina(1, { widgets: { header: { type: 'module', name: 'header', body: { title: 'x', valor: 0 } } } });
  const conteudo = (JSON.stringify(p, null, 2) + '\n').replace('"valor": 0', '"valor": -0');
  mkdirSync(join(dataDir, 'raw', 'paginas'), { recursive: true });
  writeFileSync(join(dataDir, 'raw', 'paginas', 'site-page-1.json'), conteudo);
  store.registrarPagina({
    tipo: 'site-page', id: '1', hash: sha256(conteudo), execucaoId: store.iniciarExecucao('extract'),
    arquivoRaw: 'data/raw/paginas/site-page-1.json', meta: { ...p, templatePath: TEMPLATE, tema: 'cortex', temaLegado: false },
  });
  const { codigo } = await executar(store);
  assert.equal(codigo, 1);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'bloco 1 (widgets.header): campo campos.valor diferente' });
  assert.deepEqual(markdown(), [], 'nem o MD nem o temporário');
});

test('EST-03: um erro depois de gravar o arquivo e antes do commit deixa extraida; a próxima execução conclui a página', async () => {
  const store = novoStore();
  extrair(store, [pagina(1)]);
  const interrompido = { ...store, mudarEstado: () => { throw new Error('interrompido antes do commit'); } };
  await assert.rejects(executar(interrompido), /interrompido antes do commit/);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: null });
  assert.ok(markdown().every((nome) => !nome.includes('.tmp-')), 'nenhum temporário sobra');

  const { codigo } = await executar(store);
  assert.equal(codigo, 0);
  assert.deepEqual(estado(store, '1'), { estado: 'md_gerado', arquivoMd: 'data/markdown/pt-br/site-page-1.md', erro: null });
  assert.deepEqual(markdown(), ['pt-br/site-page-1.md']);
});

test('MD-01: quando o idioma muda, o MD antigo da mesma página é removido', async () => {
  const store = novoStore();
  extrair(store, [pagina(1)]);
  await executar(store);
  assert.deepEqual(markdown(), ['pt-br/site-page-1.md']);

  extrair(store, [pagina(1, { language: 'en' })]); // INV-05: conteúdo alterado volta para extraida
  const { codigo } = await executar(store);
  assert.equal(codigo, 0);
  assert.deepEqual(markdown(), ['en/site-page-1.md']);
  assert.equal(estado(store, '1').arquivoMd, 'data/markdown/en/site-page-1.md');
});

test('OBS-01: o resumo traz as 10 primeiras falhas e a contagem do resto', async () => {
  const store = novoStore();
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  extrair(store, ids.map((id) => pagina(id)));
  for (const id of ids) rmSync(join(dataDir, 'raw', 'paginas', `site-page-${id}.json`));
  const { codigo, saida } = await executar(store);
  assert.equal(codigo, 1);
  assert.equal(saida[0], 'transform: 12 em extraida, 0 com md_gerado, 12 com erro');
  assert.equal(saida.length, 12);
  assert.ok(saida.slice(1, 11).every((l) => /^ {2}site-page \d+: JSON bruto não encontrado; rode extract$/.test(l)));
  assert.equal(saida[11], '  … e mais 2');
});

test('CLI-01: argumento inválido mostra o uso e sai com 1', async () => {
  const store = novoStore();
  const { codigo, erros } = await executar(store, ['--foo']);
  assert.equal(codigo, 1);
  assert.ok(erros.includes('Uso: npm run transform'));
});

// E4: o gerador do MD é trocado por um com erro de mapeamento; a VER-01 do transform precisa reprovar.
async function executarComGerador(store, gerador) {
  const saida = [];
  const ctx = { client: null, config: {}, dataDir, store, renderMarkdown: gerador, out: (l) => saida.push(l), err: () => {} };
  return { codigo: await run([], ctx), saida };
}

test('VER-01 (E4) e VER-02: idioma lido de outro campo no gerador deixa a página em extraida, sem MD', async () => {
  const store = novoStore();
  extrair(store, [pagina(1, { slug: 'slug-1' })]);
  const idiomaDoSlug = ({ pagina: p, ...resto }) => renderMarkdown({ ...resto, pagina: { ...p, language: p.slug } });
  const { codigo, saida } = await executarComGerador(store, idiomaDoSlug);
  assert.equal(codigo, 1);
  assert.deepEqual(saida, ['transform: 1 em extraida, 0 com md_gerado, 1 com erro', '  site-page 1: front matter: chave idioma diferente']);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'front matter: chave idioma diferente' });
  assert.deepEqual(markdown(), [], 'nem o MD nem o temporário');
});

test('VER-01 (E4): template_existe errado no MD, com o valor certo no SQLite, reprova a página; a válida vai para md_gerado', async () => {
  const store = novoStore();
  extrair(store, [pagina(1), pagina(2)]);
  store.gravarChecagem('template', TEMPLATE, { existe: 'sim', status: 200, tema: 'cortex' });
  const templateErrado = ({ linha: l, dependencias, ...resto }) => renderMarkdown({
    ...resto, linha: l, dependencias: l.id === '1' ? { ...dependencias, templateExiste: 'nao' } : dependencias,
  });
  const { codigo } = await executarComGerador(store, templateErrado);
  assert.equal(codigo, 1);
  assert.deepEqual(estado(store, '1'), { estado: 'extraida', arquivoMd: null, erro: 'front matter: chave template_existe diferente' });
  assert.deepEqual(estado(store, '2'), { estado: 'md_gerado', arquivoMd: 'data/markdown/pt-br/site-page-2.md', erro: null });
  assert.deepEqual(markdown(), ['pt-br/site-page-2.md']);
});

test('MD-02 e VER-01 (E6): o MD traz folhas_estilo do SQLite logo depois de template_existe, e uma folha alterada no gerador reprova', async () => {
  const store = novoStore();
  extrair(store, [pagina(1, { attachedStylesheets: [{ path: '/cortex/css/a.css' }] }), pagina(2, { attachedStylesheets: ['antigo/css/b.css'] })]);
  store.substituirEstilos('site-page', '1', [
    { ordem: 1, referencia: '{"path":"/cortex/css/a.css"}', caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim', motivo: null },
  ]);
  store.substituirEstilos('site-page', '2', [
    { ordem: 1, referencia: '"antigo/css/b.css"', caminho: 'antigo/css/b.css', tema: 'antigo', existe: 'nao', motivo: null },
  ]);
  const folhaTrocada = ({ linha: l, dependencias, ...resto }) => renderMarkdown({
    ...resto, linha: l, dependencias: l.id === '2' ? { ...dependencias, estilos: dependencias.estilos.map((f) => ({ ...f, existe: 'sim' })) } : dependencias,
  });
  const { codigo } = await executarComGerador(store, folhaTrocada);
  assert.equal(codigo, 1);
  assert.deepEqual(estado(store, '1'), { estado: 'md_gerado', arquivoMd: 'data/markdown/pt-br/site-page-1.md', erro: null });
  assert.deepEqual(estado(store, '2'), { estado: 'extraida', arquivoMd: null, erro: 'front matter: chave folhas_estilo diferente' });

  const linhas = readFileSync(join(dataDir, 'markdown', 'pt-br', 'site-page-1.md'), 'utf8').split('\n');
  const indice = linhas.findIndex((l) => l.startsWith('folhas_estilo: '));
  assert.ok(linhas[indice - 1].startsWith('template_existe: '));
  assert.deepEqual(JSON.parse(linhas[indice].slice('folhas_estilo: '.length)), [
    { referencia: { path: '/cortex/css/a.css' }, caminho: 'cortex/css/a.css', tema: 'cortex', existe: 'sim', motivo: null },
  ]);
});
