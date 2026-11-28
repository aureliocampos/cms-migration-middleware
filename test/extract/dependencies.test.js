import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  temaDe, resolverReferencia, dependeDeLegado, normalizarCaminho, normalizarCaminhoModulo, caminhoSourceModulo, extrairEstilos,
} from '../../src/extract/dependencies.js';
import { openStore } from '../../src/store/inventory-store.js';
import { parseContent } from '../../src/extract/content-parser.js';

const TEMPLATE = 't/templates/a.html';
const MAPA = new Map([['555', '/cortex/modules/hero.module'], ['777', 'cortex/modules/rodape']]);
const bloco = (modulo, { ordem = 3, estrutura = 'widgets', caminho = 'widgets.m' } = {}) => ({
  estrutura, ordem, caminho_no_json: caminho, modulo, campos: {},
});
const base = { ordem: 3, estrutura: 'widgets', caminhoNoJson: 'widgets.m' };

test('A3: temaDe dá o primeiro segmento sem a / inicial, e ausente para vazio ou indefinido', () => {
  assert.equal(temaDe(''), 'ausente');
  assert.equal(temaDe(undefined), 'ausente');
  assert.equal(temaDe(null), 'ausente');
  assert.equal(temaDe('/cortex/x'), 'cortex');
  assert.equal(temaDe('cortex-intelligence/templates/about.html'), 'cortex-intelligence');
  assert.equal(temaDe('@hubspot/rich_text'), '@hubspot');
});

test('Forma canônica: sem / inicial; no módulo, também sem o sufixo .module, que volta só na Source Code', () => {
  assert.equal(normalizarCaminho('/cortex/templates/a.html'), 'cortex/templates/a.html');
  assert.equal(normalizarCaminho('cortex/templates/a.html'), 'cortex/templates/a.html');
  assert.equal(normalizarCaminho(''), null);
  assert.equal(normalizarCaminho(undefined), null);
  assert.equal(normalizarCaminhoModulo('/cortex/modules/hero.module'), 'cortex/modules/hero');
  assert.equal(normalizarCaminhoModulo('cortex/modules/hero'), 'cortex/modules/hero');
  assert.equal(caminhoSourceModulo('cortex/modules/hero'), 'cortex/modules/hero.module');
  assert.equal(caminhoSourceModulo('/cortex/modules/hero.module'), 'cortex/modules/hero.module');
});

test('DEP-05: path absoluto é usado como está, na forma canônica', () => {
  assert.deepEqual(resolverReferencia(bloco({ path: '/cortex/modules/cx-lp-01-hero', type: 'module' }), TEMPLATE, MAPA), {
    ...base, tipoReferencia: 'absoluto', referencia: '/cortex/modules/cx-lp-01-hero', moduleId: null,
    caminhoResolvido: 'cortex/modules/cx-lp-01-hero',
  });
});

test('DEP-05: path relativo resolve contra a pasta do templatePath (../modules/X com t/templates/a.html → t/modules/X)', () => {
  assert.deepEqual(resolverReferencia(bloco({ path: '../modules/X' }), TEMPLATE, MAPA), {
    ...base, tipoReferencia: 'relativo', referencia: '../modules/X', moduleId: null, caminhoResolvido: 't/modules/X',
  });
  assert.equal(resolverReferencia(bloco({ path: './parte' }), '/t/templates/a.html', MAPA).caminhoResolvido, 't/templates/parte');
});

test('DEP-05: só module_id presente no mapa resolve para o caminho do mapa', () => {
  assert.deepEqual(resolverReferencia(bloco({ module_id: 555, type: 'custom_widget' }), TEMPLATE, MAPA), {
    ...base, tipoReferencia: 'module_id', referencia: '555', moduleId: '555', caminhoResolvido: 'cortex/modules/hero',
  });
});

test('DEP-08: module_id fora do mapa dá nao_encontrado, com o motivo, sem caminho', () => {
  assert.deepEqual(resolverReferencia(bloco({ module_id: '999' }), TEMPLATE, MAPA), {
    ...base, tipoReferencia: 'module_id', referencia: '999', moduleId: '999', caminhoResolvido: null,
    existe: 'nao_encontrado', motivo: 'module_id fora da listagem',
  });
});

test('DEP-06: com path e module_id, o path resolve e o module_id é gravado também', () => {
  assert.deepEqual(resolverReferencia(bloco({ path: '../modules/Y', module_id: 777 }), TEMPLATE, MAPA), {
    ...base, tipoReferencia: 'relativo', referencia: '../modules/Y', moduleId: '777', caminhoResolvido: 't/modules/Y',
  });
});

test('DEP-08 e S7: relativo que sai da raiz dá nao_encontrado, com o motivo "caminho relativo inválido"', () => {
  for (const [path, template] of [['../../../x', TEMPLATE], ['../modules/X', undefined], ['../m', 'a/../../b/c.html']]) {
    assert.deepEqual(resolverReferencia(bloco({ path }), template, MAPA), {
      ...base, tipoReferencia: 'relativo', referencia: path, moduleId: null, caminhoResolvido: null,
      existe: 'nao_encontrado', motivo: 'caminho relativo inválido',
    }, `${path} com ${template}`);
  }
});

test('S7: path absoluto com segmento . ou .. dá nao_encontrado, sem caminho resolvido', () => {
  const ref = resolverReferencia(bloco({ path: '/cortex/../segredo' }), TEMPLATE, MAPA);
  assert.equal(ref.existe, 'nao_encontrado');
  assert.equal(ref.caminhoResolvido, null);
  assert.equal(ref.motivo, 'caminho inválido');
});

test('DEP-10: type cell sem path nem module_id é ignorado (null)', () => {
  assert.equal(resolverReferencia(bloco({ type: 'cell' }), TEMPLATE, MAPA), null);
  assert.equal(resolverReferencia(bloco({ type: 'rich_text', name: 'x' }), TEMPLATE, MAPA), null);
});

test('Borda: sem a listagem de módulos (mapa null), a referência só por module_id fica indeterminado', () => {
  assert.deepEqual(resolverReferencia(bloco({ module_id: 555 }), TEMPLATE, null), {
    ...base, tipoReferencia: 'module_id', referencia: '555', moduleId: '555', caminhoResolvido: null,
    existe: 'indeterminado', motivo: 'listagem de módulos indisponível',
  });
  assert.equal(resolverReferencia(bloco({ path: '/cortex/modules/a', module_id: 555 }), TEMPLATE, null).caminhoResolvido, 'cortex/modules/a');
});

// DEP-09 com a E2: a mesma tabela passa pela função pura e pelo SQL do store, que precisam concordar.
const CASOS_DEP09 = [
  ['template e módulos em cortex, todos existem', { tema: 'cortex', existe: 'sim' }, [['cortex', 'sim'], ['cortex', 'sim']], false],
  ['sem módulos, template em ordem', { tema: 'cortex', existe: 'sim' }, [], false],
  ['template legado', { tema: 'antigo', existe: 'sim' }, [['cortex', 'sim']], true],
  ['template inexistente', { tema: 'cortex', existe: 'nao' }, [['cortex', 'sim']], true],
  ['template indeterminado', { tema: 'cortex', existe: 'indeterminado' }, [], true],
  ['sem templatePath (ausente)', { tema: 'ausente', existe: null }, [], true],
  ['módulo legado', { tema: 'cortex', existe: 'sim' }, [['antigo', 'sim']], true],
  ['módulo nao_encontrado', { tema: 'cortex', existe: 'sim' }, [[null, 'nao_encontrado']], true],
  ['módulo indeterminado', { tema: 'cortex', existe: 'sim' }, [['cortex', 'indeterminado']], true],
  ['módulo inexistente', { tema: 'cortex', existe: 'sim' }, [['cortex', 'nao']], true],
  ['E2: módulo @hubspot inexistente não conta', { tema: 'cortex', existe: 'sim' }, [['@hubspot', 'nao']], false],
  ['E2: módulo @hubspot indeterminado não conta', { tema: 'cortex', existe: 'sim' }, [['@hubspot', 'indeterminado'], ['cortex', 'sim']], false],
  ['@marketplace conta como legado', { tema: 'cortex', existe: 'sim' }, [['@marketplace', 'sim']], true],
];
const CONFIG = { temaNovo: 'cortex', temasNativos: ['@hubspot'] };

function legadoPeloStore(template, modulos, estilos = []) {
  const store = openStore(':memory:', { agora: () => '2026-11-28T00:00:00.000Z' });
  const templatePath = template.tema === 'ausente' ? null : `${template.tema}/templates/p.html`;
  store.registrarPagina({
    tipo: 'site-page', id: '1', hash: 'h', arquivoRaw: 'x', execucaoId: store.iniciarExecucao('extract'),
    meta: { templatePath, tema: template.tema, temaLegado: template.tema !== CONFIG.temaNovo },
  });
  if (templatePath && template.existe) store.gravarChecagem('template', templatePath, { existe: template.existe, tema: template.tema });
  const refs = modulos.map(([tema, existe], i) => {
    const caminho = tema === null ? null : `${tema}/modules/m${i}`;
    if (caminho) store.gravarChecagem('modulo', caminho, { existe, tema });
    return {
      ordem: i + 1, estrutura: 'widgets', caminhoNoJson: `widgets.m${i}`, tipoReferencia: caminho ? 'absoluto' : 'module_id',
      referencia: caminho ?? '999', moduleId: null, caminhoResolvido: caminho, existe, motivo: null,
    };
  });
  store.substituirDependencias('site-page', '1', refs);
  store.substituirEstilos('site-page', '1', estilos.map(([tema, existe], i) => ({
    ordem: i + 1, referencia: `"f${i}.css"`, caminho: tema === null ? null : `${tema}/css/f${i}.css`, tema, existe, motivo: null,
  })));
  store.recalcularLegado(CONFIG.temaNovo, CONFIG.temasNativos);
  const valor = store.db.prepare('SELECT depende_de_legado AS d FROM paginas').get().d;
  store.fechar();
  return valor === 1;
}

test('DEP-09 e E2: dependeDeLegado e recalcularLegado do store dão o mesmo resultado na mesma tabela de casos', () => {
  for (const [nome, template, modulos, esperado] of CASOS_DEP09) {
    const pura = dependeDeLegado({
      temaTemplate: template.tema, templateExiste: template.existe,
      modulos: modulos.map(([tema, existe]) => ({ tema, existe })),
    }, CONFIG);
    assert.equal(pura, esperado, `função pura: ${nome}`);
    assert.equal(legadoPeloStore(template, modulos), esperado, `store: ${nome}`);
  }
});

// DEP-09 com a E6: as folhas de estilo entram na mesma regra, e as duas implementações seguem concordando.
const EM_ORDEM = { tema: 'cortex', existe: 'sim' };
const CASOS_DEP09_ESTILOS = [
  ['folha em cortex que existe', [['cortex', 'sim']], [['cortex', 'sim']], false],
  ['folha em tema legado', [['cortex', 'sim']], [['antigo', 'sim']], true],
  ['folha inexistente', [], [['cortex', 'nao']], true],
  ['folha indeterminado', [], [['cortex', 'indeterminado']], true],
  ['folha sem caminho nem tema (URL absoluta ou sem caminho)', [], [[null, 'indeterminado']], true],
  ['folha @hubspot inexistente não conta', [], [['@hubspot', 'nao']], false],
  ['folha @hubspot indeterminado não conta, com outra em ordem', [], [['@hubspot', 'indeterminado'], ['cortex', 'sim']], false],
  ['folha legada com módulos em ordem', [['cortex', 'sim']], [['cortex', 'sim'], ['@marketplace', 'sim']], true],
];

test('DEP-09 e E6: dependeDeLegado e recalcularLegado concordam nos casos com folhas de estilo', () => {
  for (const [nome, modulos, estilos, esperado] of CASOS_DEP09_ESTILOS) {
    const pura = dependeDeLegado({
      temaTemplate: EM_ORDEM.tema, templateExiste: EM_ORDEM.existe,
      modulos: modulos.map(([tema, existe]) => ({ tema, existe })),
      estilos: estilos.map(([tema, existe]) => ({ tema, existe })),
    }, CONFIG);
    assert.equal(pura, esperado, `função pura: ${nome}`);
    assert.equal(legadoPeloStore(EM_ORDEM, modulos, estilos), esperado, `store: ${nome}`);
  }
});

// DEP-11 (E6) e E5: um resultado exato por formato de item de attachedStylesheets.
const folhas = (...itens) => extrairEstilos({ attachedStylesheets: itens });
const indeterminada = (ordem, item, motivo) => ({
  ordem, referencia: JSON.stringify(item), caminho: null, tema: null, existe: 'indeterminado', motivo,
});

test('DEP-11: item string é o caminho do Design Manager, na forma canônica, com o tema e sem existe (vai para a checagem)', () => {
  assert.deepEqual(folhas('/cortex/css/main.css', 'antigo/css/a.css'), [
    { ordem: 1, referencia: '"/cortex/css/main.css"', caminho: 'cortex/css/main.css', tema: 'cortex' },
    { ordem: 2, referencia: '"antigo/css/a.css"', caminho: 'antigo/css/a.css', tema: 'antigo' },
  ]);
});

test('DEP-11: objeto com path, com url só do Design Manager ou com href dá o caminho, nessa ordem de preferência', () => {
  const comPath = { path: '/cortex/css/a.css', id: 9 };
  const comUrl = { url: 'cortex/css/b.css' };
  const comHref = { href: 'velho/css/c.css' };
  const comTodos = { href: 'x/c.css', url: 'y/b.css', path: 'z/a.css' };
  const pathVazio = { path: '', url: 'y/b.css' };
  assert.deepEqual(folhas(comPath, comUrl, comHref, comTodos, pathVazio), [
    { ordem: 1, referencia: JSON.stringify(comPath), caminho: 'cortex/css/a.css', tema: 'cortex' },
    { ordem: 2, referencia: JSON.stringify(comUrl), caminho: 'cortex/css/b.css', tema: 'cortex' },
    { ordem: 3, referencia: JSON.stringify(comHref), caminho: 'velho/css/c.css', tema: 'velho' },
    { ordem: 4, referencia: JSON.stringify(comTodos), caminho: 'z/a.css', tema: 'z' },
    { ordem: 5, referencia: JSON.stringify(pathVazio), caminho: 'y/b.css', tema: 'y' },
  ]);
});

test('DEP-11: URL absoluta (http, https, //cdn, também num objeto) dá indeterminado, sem caminho para a API', () => {
  const itens = ['http://cdn.test/a.css', 'https://cdn.test/b.css', '//cdn.test/c.css', 'HTTPS://cdn.test/d.css', { url: 'https://cdn.test/e.css' }];
  assert.deepEqual(folhas(...itens), itens.map((item, i) => indeterminada(i + 1, item, 'URL absoluta: origem não verificável')));
});

test('DEP-11: objeto sem caminho e outros formatos dão indeterminado, folha de estilo sem caminho', () => {
  const itens = [{ id: 5, name: 'x' }, { path: '' }, { path: 7 }, '', '/', 42, null, ['a.css']];
  assert.deepEqual(folhas(...itens), itens.map((item, i) => indeterminada(i + 1, item, 'folha de estilo sem caminho')));
});

test('DEP-11: caminho com outro esquema (ftp:, data:, file:, javascript:) dá indeterminado, folha de estilo sem caminho', () => {
  const itens = ['ftp://x.test/a.css', 'data:text/css,body{}', 'file:///etc/a.css', { href: 'javascript:alert(1)' },
    'FTP://x.test/a.css', 'Data:text/css,a{}', 'git+https://x.test/a.css', 'svn+ssh://x.test/a.css', 'a.b-c:x/y.css'];
  assert.deepEqual(folhas(...itens), itens.map((item, i) => indeterminada(i + 1, item, 'folha de estilo sem caminho')));
});

test('DEP-11 e E5: caminho com segmento . ou .. dá indeterminado, caminho inválido, sem chamar a API', () => {
  const itens = ['../outro/css/a.css', 'cortex/../segredo.css', './cortex/a.css', { path: 'cortex/./a.css' }];
  assert.deepEqual(folhas(...itens), itens.map((item, i) => indeterminada(i + 1, item, 'caminho inválido')));
});

test('DEP-11: attachedStylesheets ausente, null ou vazio não dá nenhuma folha', () => {
  assert.deepEqual(extrairEstilos({}), []);
  assert.deepEqual(extrairEstilos({ attachedStylesheets: null }), []);
  assert.deepEqual(extrairEstilos({ attachedStylesheets: [] }), []);
});

test('DEP-05 (E8): o bloco de uma seção type cell com params.path resolve para o caminho absoluto', () => {
  const pagina = { layoutSections: { topo: { type: 'cell', params: { path: '/cortex-intelligence/modules/landing-page-logo', logo_cortex: { src: 'x.png', alt: 'X' } } } } };
  const [blocoDaSecao] = parseContent(pagina);
  assert.deepEqual(resolverReferencia(blocoDaSecao, TEMPLATE, MAPA), {
    ordem: 1, estrutura: 'layoutSections', caminhoNoJson: 'layoutSections.topo',
    tipoReferencia: 'absoluto', referencia: '/cortex-intelligence/modules/landing-page-logo', moduleId: null,
    caminhoResolvido: 'cortex-intelligence/modules/landing-page-logo',
  });
});
