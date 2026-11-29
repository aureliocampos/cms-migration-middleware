import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../src/commands/extract.js';
import { HubSpotError, createHubSpotClient } from '../../src/core/hubspot-client.js';
import { createLogger } from '../../src/core/logger.js';
import { createAdapter } from '../../src/extract/adapters/cms-page.js';
import { openStore } from '../../src/store/inventory-store.js';
import { fakeResponse, fakeStream } from '../helpers/fake-fetch.js';

const SITE = '/cms/pages/2026-09/site-pages';
const LANDING = '/cms/pages/2026-09/landing-pages';
const MODULOS = '/content/api/v4/custom_widgets';
const TEMPLATES = '/content/api/v2/templates';
const PREFIXO_META = '/cms/source-code/2026-09/published/metadata/';
const TIPOS = [
  createAdapter({ id: 'site-page', label: 'Site page', basePath: SITE }),
  createAdapter({ id: 'landing-page', label: 'Landing page', basePath: LANDING }),
];
const CONFIG = {
  hubspot: {
    pageSize: 100, modulesListPath: MODULOS, templatesListPath: TEMPLATES,
    sourceCode: { metadataPath: '/cms/source-code/2026-09/{environment}/metadata/{path}', environments: ['published', 'draft'] },
  },
};
const MIGRACAO = { temaNovo: 'cortex', temasNativos: ['@hubspot'], ambienteSourceCode: 'published' };
const TEMPLATE_OK = 'cortex/templates/a.html';

let root;
let dataDir;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'extract-')); dataDir = join(root, 'data'); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const erroHubSpot = (status, path) => new HubSpotError(`HubSpot respondeu ${status} em ${path}`, { status, path });
const pagina = (id, extra = {}) => ({ id: String(id), name: `Página ${id}`, templatePath: TEMPLATE_OK, ...extra });
const paginas = (inicio, n, extra) => Array.from({ length: n }, (_, i) => pagina(inicio + i, extra));

// listagens: { path: [lote, lote, ...] }, cada lote é uma lista de páginas ou um Error.
// existentes: caminhos (como a Source Code recebe) que respondem 200; os outros respondem 404.
// erros: path da API (ou caminho da Source Code) → Error lançado.
function clienteFalso({ listagens = {}, modulos = [], templates = [], existentes = [], erros = {} } = {}) {
  const chamadas = [];
  const fatia = (itens, { limit, offset }) => ({ objects: itens.slice(offset, offset + limit), total: itens.length });
  return {
    chamadas,
    get: async (path, query) => {
      chamadas.push({ path, query });
      if (erros[path]) throw erros[path];
      const ok = (body) => ({ status: 200, headers: new Headers(), body });
      if (listagens[path]) {
        const lotes = listagens[path];
        const indice = query.after === undefined ? 0 : Number(query.after);
        if (lotes[indice] instanceof Error) throw lotes[indice];
        const total = lotes.flat().filter((p) => !(p instanceof Error)).length;
        return ok({ total, results: lotes[indice], ...(indice + 1 < lotes.length ? { paging: { next: { after: String(indice + 1) } } } : {}) });
      }
      if (path === MODULOS) return ok(fatia(modulos, query));
      if (path === TEMPLATES) return ok(fatia(templates, query));
      if (path.startsWith(PREFIXO_META)) {
        const caminho = path.slice(PREFIXO_META.length).split('/').map(decodeURIComponent).join('/');
        if (erros[caminho]) throw erros[caminho];
        if (existentes.includes(caminho)) return ok({ path: caminho, folder: false });
        throw erroHubSpot(404, path);
      }
      throw erroHubSpot(404, path);
    },
  };
}

const metadataChamadas = (client) => client.chamadas.filter((c) => c.path.startsWith(PREFIXO_META))
  .map((c) => c.path.slice(PREFIXO_META.length).split('/').map(decodeURIComponent).join('/'));

function novoStore() {
  return openStore(':memory:', { agora: () => '2026-11-28T12:00:00.000Z' });
}

async function executar(client, { store, argv = [], contentTypes = TIPOS } = {}) {
  const saida = [];
  const erros = [];
  const ctx = {
    client, config: CONFIG, contentTypes, dataDir, migracao: MIGRACAO, store,
    out: (linha) => saida.push(linha), err: (linha) => erros.push(linha),
  };
  const codigo = await run(argv, ctx);
  return { codigo, saida, erros };
}

const linhas = (store, sql, ...params) => store.db.prepare(sql).all(...params).map((r) => ({ ...r }));
const arquivosRaw = () => (existsSync(join(dataDir, 'raw', 'paginas')) ? readdirSync(join(dataDir, 'raw', 'paginas')).sort() : []);
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

const TRES_LOTES = [paginas(1, 100), paginas(101, 100), paginas(201, 50)];

test('INV-01, INV-02 e INV-04: 250 páginas viram 250 linhas e 250 arquivos; a segunda execução dá 250 inalteradas sem mudar arquivo', async () => {
  const store = novoStore();
  const cliente = () => clienteFalso({ listagens: { [SITE]: TRES_LOTES, [LANDING]: [[]] }, existentes: [TEMPLATE_OK] });

  const primeira = await executar(cliente(), { store });
  assert.equal(primeira.codigo, 0);
  assert.ok(primeira.saida.includes('site-page: 250 listadas, 250 novas, 0 alteradas, 0 inalteradas, 0 ausentes'), primeira.saida.join('\n'));
  assert.ok(primeira.saida.includes('landing-page: 0 listadas, 0 novas, 0 alteradas, 0 inalteradas, 0 ausentes'));
  assert.equal(linhas(store, "SELECT COUNT(*) AS n FROM paginas WHERE tipo = 'site-page' AND estado_migracao = 'extraida'")[0].n, 250);
  assert.equal(arquivosRaw().length, 250);

  const arquivo = join(dataDir, 'raw', 'paginas', 'site-page-7.json');
  const conteudo = readFileSync(arquivo, 'utf8');
  assert.equal(conteudo, JSON.stringify(pagina(7), null, 2) + '\n');
  assert.deepEqual(linhas(store, "SELECT hash_raw, arquivo_raw, template_path, tema, tema_legado FROM paginas WHERE id = '7'"), [{
    hash_raw: sha256(conteudo), arquivo_raw: 'data/raw/paginas/site-page-7.json', template_path: TEMPLATE_OK, tema: 'cortex', tema_legado: 0,
  }]);

  const antes = new Map(arquivosRaw().map((nome) => {
    const caminho = join(dataDir, 'raw', 'paginas', nome);
    return [nome, { mtime: statSync(caminho).mtimeMs, hash: sha256(readFileSync(caminho)) }];
  }));
  const eventosAntes = linhas(store, 'SELECT COUNT(*) AS n FROM eventos')[0].n;

  const segunda = await executar(cliente(), { store });
  assert.equal(segunda.codigo, 0);
  assert.ok(segunda.saida.includes('site-page: 250 listadas, 0 novas, 0 alteradas, 250 inalteradas, 0 ausentes'), segunda.saida.join('\n'));
  for (const [nome, { mtime, hash }] of antes) {
    const caminho = join(dataDir, 'raw', 'paginas', nome);
    assert.equal(statSync(caminho).mtimeMs, mtime, nome);
    assert.equal(sha256(readFileSync(caminho)), hash, nome);
  }
  assert.equal(linhas(store, 'SELECT COUNT(*) AS n FROM eventos')[0].n, eventosAntes);
});

test('INV-05, INV-06 e INV-08: página alterada volta a extraida e reescreve o JSON; a que sumiu da listagem completa fica ausente, sem apagar', async () => {
  const store = novoStore();
  await executar(clienteFalso({ listagens: { [SITE]: [paginas(1, 3)], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] }), { store });

  const alterada = pagina(1, { name: 'Novo nome' });
  const { codigo, saida } = await executar(clienteFalso({ listagens: { [SITE]: [[alterada, pagina(2)]], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] }), { store });
  assert.equal(codigo, 0);
  assert.ok(saida.includes('site-page: 2 listadas, 0 novas, 1 alteradas, 1 inalteradas, 1 ausentes'), saida.join('\n'));
  assert.equal(readFileSync(join(dataDir, 'raw', 'paginas', 'site-page-1.json'), 'utf8'), JSON.stringify(alterada, null, 2) + '\n');
  assert.deepEqual(linhas(store, "SELECT id, nome, ausente_na_listagem FROM paginas WHERE tipo = 'site-page' ORDER BY id"), [
    { id: '1', nome: 'Novo nome', ausente_na_listagem: 0 },
    { id: '2', nome: 'Página 2', ausente_na_listagem: 0 },
    { id: '3', nome: 'Página 3', ausente_na_listagem: 1 },
  ]);
  assert.ok(existsSync(join(dataDir, 'raw', 'paginas', 'site-page-3.json')));
  assert.deepEqual(linhas(store, "SELECT pagina_id, detalhe FROM eventos WHERE detalhe = 'conteudo_alterado'"), [{ pagina_id: '1', detalhe: 'conteudo_alterado' }]);
});

test('DEP-02, DEP-07 e caminhos canônicos: template e módulo usados por várias páginas, com e sem "/" e ".module", geram uma checagem cada', async () => {
  const store = novoStore();
  const modulo = (ordem, params) => ({ type: 'cell', params: {}, rows: [{ 0: { type: 'module', name: `m${ordem}`, params } }] });
  const listagem = [[
    pagina(1, { templatePath: `/${TEMPLATE_OK}`, layoutSections: { a: modulo(1, { path: '/cortex/modules/hero' }) } }),
    pagina(2, { templatePath: TEMPLATE_OK, widgets: { w: { type: 'custom_widget', module_id: 555, body: {} } } }),
    pagina(3, { templatePath: TEMPLATE_OK, layoutSections: { a: modulo(1, { path: '../modules/hero' }) } }),
    pagina(4, { templatePath: `/${TEMPLATE_OK}`, layoutSections: { a: modulo(1, { path: 'cortex/modules/hero.module' }) } }),
  ]];
  const client = clienteFalso({
    listagens: { [SITE]: listagem, [LANDING]: [[]] },
    modulos: [{ id: 9001, moduleId: 555, path: '/cortex/modules/hero.module', deleted: false, source: 'x' }],
    templates: [{ path: TEMPLATE_OK, deleted: false }],
    existentes: [TEMPLATE_OK, 'cortex/modules/hero.module'],
  });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 0);
  assert.deepEqual(metadataChamadas(client), [TEMPLATE_OK, 'cortex/modules/hero.module']);
  // OBS-01: o resumo conta caminhos únicos checados, não referências por página.
  assert.ok(saida.includes('templates checados: 1 (1 existem, 0 não existem, 0 indeterminados)'), saida.join('\n'));
  assert.ok(saida.includes('módulos checados: 1 (1 existem, 0 não existem, 0 indeterminados)'), saida.join('\n'));
  assert.deepEqual(linhas(store, 'SELECT caminho, tema, na_listagem, existe, status FROM templates'), [
    { caminho: TEMPLATE_OK, tema: 'cortex', na_listagem: 1, existe: 'sim', status: 200 },
  ]);
  assert.deepEqual(linhas(store, 'SELECT caminho, tema, module_id, id_sandbox, na_listagem, existe FROM modulos'), [
    { caminho: 'cortex/modules/hero', tema: 'cortex', module_id: '555', id_sandbox: '9001', na_listagem: 1, existe: 'sim' },
  ]);
  assert.deepEqual(linhas(store, 'SELECT DISTINCT template_path FROM paginas'), [{ template_path: TEMPLATE_OK }]);
  assert.deepEqual(linhas(store, 'SELECT pagina_id, tipo_referencia, modulo_caminho, existe FROM pagina_modulos ORDER BY pagina_id'), [
    { pagina_id: '1', tipo_referencia: 'absoluto', modulo_caminho: 'cortex/modules/hero', existe: 'sim' },
    { pagina_id: '2', tipo_referencia: 'module_id', modulo_caminho: 'cortex/modules/hero', existe: 'sim' },
    { pagina_id: '3', tipo_referencia: 'relativo', modulo_caminho: 'cortex/modules/hero', existe: 'sim' },
    { pagina_id: '4', tipo_referencia: 'absoluto', modulo_caminho: 'cortex/modules/hero', existe: 'sim' },
  ]);
  assert.deepEqual(linhas(store, 'SELECT DISTINCT depende_de_legado AS d FROM paginas'), [{ d: 0 }]);
});

test('DEP-01, DEP-03, DEP-08 e DEP-09: legado, módulo fora da listagem, sem templatePath e módulo nativo', async () => {
  const store = novoStore();
  const widget = (body, extra = {}) => ({ w: { type: 'module', body, ...extra } });
  const listagem = [[
    pagina(1, { templatePath: 'antigo/templates/x.html' }),
    pagina(2, { widgets: widget({}, { module_id: 999 }) }),
    pagina(3, { templatePath: undefined }),
    pagina(4, { widgets: widget({ path: '@hubspot/rich_text' }) }),
    pagina(5, { widgets: widget({ path: '/velho/modules/m' }) }),
  ]];
  const client = clienteFalso({
    listagens: { [SITE]: listagem, [LANDING]: [[]] },
    existentes: [TEMPLATE_OK, 'antigo/templates/x.html', 'velho/modules/m.module'],
  });
  const { codigo } = await executar(client, { store });

  assert.equal(codigo, 0);
  assert.deepEqual(linhas(store, 'SELECT id, template_path, tema, tema_legado, depende_de_legado FROM paginas ORDER BY id'), [
    { id: '1', template_path: 'antigo/templates/x.html', tema: 'antigo', tema_legado: 1, depende_de_legado: 1 },
    { id: '2', template_path: TEMPLATE_OK, tema: 'cortex', tema_legado: 0, depende_de_legado: 1 },
    { id: '3', template_path: null, tema: 'ausente', tema_legado: 1, depende_de_legado: 1 },
    { id: '4', template_path: TEMPLATE_OK, tema: 'cortex', tema_legado: 0, depende_de_legado: 0 },
    { id: '5', template_path: TEMPLATE_OK, tema: 'cortex', tema_legado: 0, depende_de_legado: 1 },
  ]);
  assert.deepEqual(linhas(store, 'SELECT pagina_id, referencia, module_id, modulo_caminho, existe, motivo FROM pagina_modulos ORDER BY pagina_id'), [
    { pagina_id: '2', referencia: '999', module_id: '999', modulo_caminho: null, existe: 'nao_encontrado', motivo: 'module_id fora da listagem' },
    { pagina_id: '4', referencia: '@hubspot/rich_text', module_id: null, modulo_caminho: '@hubspot/rich_text', existe: 'nao', motivo: null },
    { pagina_id: '5', referencia: '/velho/modules/m', module_id: null, modulo_caminho: 'velho/modules/m', existe: 'sim', motivo: null },
  ]);
  // DEP-03 e DEP-08: nenhuma chamada para a página sem template nem para o module_id fora do mapa.
  assert.deepEqual(metadataChamadas(client).sort(), ['@hubspot/rich_text.module', 'antigo/templates/x.html', TEMPLATE_OK, 'velho/modules/m.module']);
});

test('INV-07: falha na página 2 da listagem mantém o gravado, não marca ausentes nesse tipo, segue para o próximo e sai com 1', async () => {
  const store = novoStore();
  await executar(clienteFalso({ listagens: { [SITE]: [paginas(1, 100), paginas(101, 50)], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] }), { store });

  const client = clienteFalso({
    listagens: { [SITE]: [paginas(1, 100), erroHubSpot(503, SITE)], [LANDING]: [[pagina(900)]] },
    existentes: [TEMPLATE_OK],
  });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 1);
  const falha = saida.find((linha) => linha.startsWith('site-page: listagem interrompida'));
  assert.ok(falha, saida.join('\n'));
  assert.match(falha, /página 2/);
  assert.match(falha, /FALHOU \(503\)/);
  assert.equal(linhas(store, "SELECT COUNT(*) AS n FROM paginas WHERE tipo = 'site-page'")[0].n, 150);
  assert.equal(linhas(store, 'SELECT COUNT(*) AS n FROM paginas WHERE ausente_na_listagem = 1')[0].n, 0);
  assert.equal(arquivosRaw().filter((nome) => nome.startsWith('site-page-')).length, 150);
  assert.deepEqual(linhas(store, "SELECT id FROM paginas WHERE tipo = 'landing-page'"), [{ id: '900' }]);
  assert.ok(saida.some((linha) => linha.startsWith('site-page: 100 listadas,') && linha.includes('ausentes não marcados')), saida.join('\n'));
});

test('Borda: falha na listagem de módulos deixa as referências por module_id indeterminado, o inventário segue e sai com 1', async () => {
  const store = novoStore();
  const client = clienteFalso({
    listagens: { [SITE]: [[
      pagina(1, { widgets: { w: { type: 'custom_widget', module_id: 555, body: {} } } }),
      pagina(2, { widgets: { w: { type: 'module', body: { path: '/cortex/modules/a' } } } }),
    ]], [LANDING]: [[]] },
    erros: { [MODULOS]: erroHubSpot(500, MODULOS) },
    existentes: [TEMPLATE_OK, 'cortex/modules/a.module'],
  });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 1);
  assert.ok(saida.some((linha) => linha.includes('módulos') && linha.includes('FALHOU (500)')), saida.join('\n'));
  assert.equal(linhas(store, 'SELECT COUNT(*) AS n FROM paginas')[0].n, 2);
  assert.deepEqual(linhas(store, 'SELECT pagina_id, existe, motivo FROM pagina_modulos ORDER BY pagina_id'), [
    { pagina_id: '1', existe: 'indeterminado', motivo: 'listagem de módulos indisponível' },
    { pagina_id: '2', existe: 'sim', motivo: null },
  ]);
});

test('Design: falha na listagem de templates gera aviso e não muda o código de saída', async () => {
  const store = novoStore();
  const client = clienteFalso({
    listagens: { [SITE]: [[pagina(1)]], [LANDING]: [[]] }, erros: { [TEMPLATES]: erroHubSpot(500, TEMPLATES) }, existentes: [TEMPLATE_OK],
  });
  const { codigo, saida } = await executar(client, { store });
  assert.equal(codigo, 0);
  assert.ok(saida.some((linha) => linha.includes('templates') && linha.includes('indisponível')), saida.join('\n'));
});

test('DEP-02: Source Code com 503 grava indeterminado com a mensagem e sai com 1', async () => {
  const store = novoStore();
  const client = clienteFalso({ listagens: { [SITE]: [[pagina(1)]], [LANDING]: [[]] }, erros: { [TEMPLATE_OK]: erroHubSpot(503, 'meta') } });
  const { codigo, saida } = await executar(client, { store });
  assert.equal(codigo, 1);
  assert.deepEqual(linhas(store, 'SELECT existe, status, mensagem FROM templates'), [{ existe: 'indeterminado', status: 503, mensagem: 'HubSpot respondeu 503 em meta' }]);
  assert.ok(saida.some((linha) => linha.startsWith('templates checados: 1') && linha.includes('1 indeterminados')), saida.join('\n'));
});

test('Borda: a mesma página duas vezes na listagem é gravada uma vez só', async () => {
  const store = novoStore();
  const { saida } = await executar(clienteFalso({ listagens: { [SITE]: [paginas(1, 2), [pagina(2), pagina(3)]], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] }), { store });
  assert.deepEqual(linhas(store, 'SELECT id FROM paginas ORDER BY id'), [{ id: '1' }, { id: '2' }, { id: '3' }]);
  assert.ok(saida.includes('site-page: 3 listadas, 3 novas, 0 alteradas, 0 inalteradas, 0 ausentes'), saida.join('\n'));
});

test('Borda: página que não é objeto (ou com id inválido) não é gravada, e o motivo vai para a saída', async () => {
  const store = novoStore();
  const { saida } = await executar(clienteFalso({
    listagens: { [SITE]: [[pagina(1), null, 'texto', [1], { id: '../../x', name: 'ruim' }]], [LANDING]: [[]] }, existentes: [TEMPLATE_OK],
  }), { store });
  assert.deepEqual(linhas(store, 'SELECT id FROM paginas'), [{ id: '1' }]);
  assert.deepEqual(arquivosRaw(), ['site-page-1.json']);
  assert.equal(saida.filter((linha) => linha.startsWith('site-page: item ignorado')).length, 4, saida.join('\n'));
  assert.ok(saida.includes('site-page: 1 listadas, 1 novas, 0 alteradas, 0 inalteradas, 0 ausentes, 4 ignoradas'), saida.join('\n'));
});

test('EST-03: se a escrita do JSON bruto falha, a página não ganha linha, estado nem evento, e o extract falha', async () => {
  const store = novoStore();
  const pasta = join(dataDir, 'raw', 'paginas');
  mkdirSync(pasta, { recursive: true });
  // Pasta sem permissão de escrita: a leitura do hash dá ENOENT e a escrita do temporário dá EACCES.
  chmodSync(pasta, 0o555);
  try {
    const client = clienteFalso({ listagens: { [SITE]: [[pagina(1)]], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] });
    await assert.rejects(executar(client, { store }), { code: 'EACCES' });
  } finally {
    chmodSync(pasta, 0o755);
  }
  assert.deepEqual(arquivosRaw(), []);
  assert.deepEqual(linhas(store, 'SELECT tipo, id, estado_migracao FROM paginas'), []);
  assert.deepEqual(linhas(store, 'SELECT pagina_id, detalhe FROM eventos'), []);
});

test('EST-04: sem store no ctx, abre data/migracao.db dentro da raiz', async () => {
  const { codigo } = await executar(clienteFalso({ listagens: { [SITE]: [[pagina(1)]], [LANDING]: [[]] }, existentes: [TEMPLATE_OK] }));
  assert.equal(codigo, 0);
  const store = openStore(join(dataDir, 'migracao.db'));
  try {
    assert.deepEqual(linhas(store, 'SELECT tipo, id, estado_migracao FROM paginas'), [{ tipo: 'site-page', id: '1', estado_migracao: 'extraida' }]);
    assert.deepEqual(linhas(store, 'SELECT comando, resultado IS NOT NULL AS finalizada FROM execucoes'), [{ comando: 'extract', finalizada: 1 }]);
  } finally {
    store.fechar();
  }
});

test('CLI-01: argumento inválido mostra o uso e sai com 1, sem chamar a API', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(client, { store: novoStore(), argv: ['--foo'] });
  assert.equal(codigo, 1);
  assert.ok(erros.includes('Uso: npm run extract'));
  assert.deepEqual(client.chamadas, []);
});

test('OBS-01: com o cliente real, o token não aparece na saída, nos erros nem no log, mesmo quando a API o devolve', async () => {
  const TOKEN = 'pat-na1-00000000-SEGREDO-TOKEN-1234';
  const log = fakeStream();
  const fetch = async (url) => {
    const { pathname } = new URL(url);
    if (pathname === SITE) return fakeResponse(500, { message: `token ${TOKEN} recusado` });
    if (pathname === MODULOS || pathname === TEMPLATES) return fakeResponse(200, { objects: [], total: 0 });
    if (pathname === LANDING) return fakeResponse(200, { total: 1, results: [pagina(1)] });
    return fakeResponse(503, { message: `erro com ${TOKEN}` });
  };
  const logger = createLogger({ secrets: [TOKEN], stream: log });
  const client = createHubSpotClient({ token: TOKEN, logger, fetch, sleep: async () => {}, minIntervalMs: 0 });
  const { codigo, saida, erros } = await executar(client, { store: novoStore() });

  assert.equal(codigo, 1);
  const tudo = [...saida, ...erros, ...log.writes].join('\n');
  assert.ok(saida.some((linha) => linha.includes('***')), saida.join('\n'));
  assert.equal(tudo.includes(TOKEN), false);
});

// DEP-11, DEP-09 e OBS-01 (E5 e E6): folhas de estilo no fluxo completo do extract.
const estilosGravados = (store) => linhas(store, 'SELECT pagina_id, ordem, referencia, caminho, tema, existe, motivo FROM pagina_estilos ORDER BY pagina_id, ordem');

test('DEP-11 e OBS-01: a mesma folha em duas páginas gera uma checagem; URL absoluta e caminho inválido não chamam a API', async () => {
  const store = novoStore();
  const listagem = [[
    pagina(1, { attachedStylesheets: ['/cortex/css/main.css', 'https://cdn.test/x.css'] }),
    pagina(2, { attachedStylesheets: [{ path: 'cortex/css/main.css' }, '../fora.css'] }),
  ]];
  const client = clienteFalso({ listagens: { [SITE]: listagem, [LANDING]: [[]] }, existentes: [TEMPLATE_OK, 'cortex/css/main.css'] });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 0);
  assert.deepEqual(metadataChamadas(client), [TEMPLATE_OK, 'cortex/css/main.css']);
  assert.ok(saida.includes('folhas de estilo checadas: 1 (1 existem, 0 não existem, 0 indeterminadas)'), saida.join('\n'));
  assert.deepEqual(estilosGravados(store), [
    { pagina_id: '1', ordem: 1, referencia: '"/cortex/css/main.css"', caminho: 'cortex/css/main.css', tema: 'cortex', existe: 'sim', motivo: null },
    { pagina_id: '1', ordem: 2, referencia: '"https://cdn.test/x.css"', caminho: null, tema: null, existe: 'indeterminado', motivo: 'URL absoluta: origem não verificável' },
    { pagina_id: '2', ordem: 1, referencia: '{"path":"cortex/css/main.css"}', caminho: 'cortex/css/main.css', tema: 'cortex', existe: 'sim', motivo: null },
    { pagina_id: '2', ordem: 2, referencia: '"../fora.css"', caminho: null, tema: null, existe: 'indeterminado', motivo: 'caminho inválido' },
  ]);
});

test('DEP-09 (E6): uma página só com uma folha legada fica com depende_de_legado = 1; a página sem folha, 0', async () => {
  const store = novoStore();
  const listagem = [[pagina(1, { attachedStylesheets: ['antigo/css/velho.css'] }), pagina(2)]];
  const client = clienteFalso({ listagens: { [SITE]: listagem, [LANDING]: [[]] }, existentes: [TEMPLATE_OK, 'antigo/css/velho.css'] });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 0);
  assert.deepEqual(linhas(store, 'SELECT id, depende_de_legado FROM paginas ORDER BY id'), [{ id: '1', depende_de_legado: 1 }, { id: '2', depende_de_legado: 0 }]);
  assert.deepEqual(estilosGravados(store), [
    { pagina_id: '1', ordem: 1, referencia: '"antigo/css/velho.css"', caminho: 'antigo/css/velho.css', tema: 'antigo', existe: 'sim', motivo: null },
  ]);
  assert.ok(saida.includes('páginas que dependem de legado: 1'), saida.join('\n'));
});

test('DEP-11 e OBS-01: folha inexistente dá nao; erro 5xx da Source Code dá indeterminado com a mensagem e sai com 1', async () => {
  const store = novoStore();
  const listagem = [[pagina(1, { attachedStylesheets: ['cortex/css/sumiu.css', 'cortex/css/instavel.css'] })]];
  const client = clienteFalso({
    listagens: { [SITE]: listagem, [LANDING]: [[]] }, existentes: [TEMPLATE_OK],
    erros: { 'cortex/css/instavel.css': erroHubSpot(503, 'instavel') },
  });
  const { codigo, saida } = await executar(client, { store });

  assert.equal(codigo, 1);
  assert.ok(saida.includes('folhas de estilo checadas: 2 (0 existem, 1 não existem, 1 indeterminadas)'), saida.join('\n'));
  assert.deepEqual(linhas(store, 'SELECT caminho, existe, motivo FROM pagina_estilos ORDER BY ordem'), [
    { caminho: 'cortex/css/sumiu.css', existe: 'nao', motivo: null },
    { caminho: 'cortex/css/instavel.css', existe: 'indeterminado', motivo: 'HubSpot respondeu 503 em instavel' },
  ]);
  assert.equal(linhas(store, 'SELECT depende_de_legado AS d FROM paginas')[0].d, 1);
});
