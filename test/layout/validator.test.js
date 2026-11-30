// Validador do layout (VAL-01 a VAL-05, VAL-07, A4, A11): cada regra com um caso que passa e um que reprova,
// com o motivo exato; a tabela de tipos do design linha a linha; a VAL-04 por bloco e a string curta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarLayout } from '../../src/layout/validator.js';

const campo = (nome, tipo, extra = {}) => ({
  nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [], ...extra,
});
const CATALOGO = {
  modulos: [{ caminho: 'cortex/modules/hero', moduleId: '501', hash: 'h1', campos: [
    campo('titulo', 'text', { obrigatorio: true }), campo('corpo', 'richtext'), campo('codigo', 'html'), campo('contato', 'email'),
    campo('imagem', 'image'), campo('fundo', 'backgroundimage'), campo('botao', 'link'), campo('endereco', 'url'),
    campo('ativo', 'boolean'), campo('quantidade', 'number'),
    campo('estilo', 'choice', { opcoes: ['claro', 'escuro'] }), campo('tags', 'choice', { multiplo: true, opcoes: ['a', 'b'] }),
    campo('cor', 'color'), campo('grupo', 'group', { filhos: [campo('rotulo', 'text')] }),
    campo('cards', 'group', { repetidor: { min: 0, max: 4 }, filhos: [campo('titulo', 'text')] }),
    campo('formulario', 'form'),
  ] }],
  templates: [{ caminho: 'cortex/templates/home.html', areas: ['main'], hash: 'h2' }],
};
const MODULE_MAP = { modulos: {
  'antigo/modules/hero': { destino: 'cortex/modules/hero', campos: { titulo: 'titulo', imagem: 'imagem', modo: 'descartar' } },
} };

// Blocos já identificados (identificarBlocos): um legado mapeado e um nativo copiado.
const legado = (caminho, campos) => ({
  bloco: { estrutura: caminho.split(/[.[]/)[0], ordem: 1, caminho_no_json: caminho, modulo: { path: '/antigo/modules/hero' }, campos },
  classe: 'legado', modulo: 'antigo/modules/hero',
});
const BLOCOS = [
  legado('layoutSections.dnd_area.rows[0].0', { path: '/antigo/modules/hero', titulo: 'Olá mundo', imagem: { src: 'https://cdn/a.png', alt: 'Foto' }, modo: 'escuro' }),
  { bloco: { estrutura: 'widgets', ordem: 2, caminho_no_json: 'widgets.texto', modulo: { path: '@hubspot/rich_text', name: 'texto' },
    campos: { path: '@hubspot/rich_text', html: '<p>Oi</p>' } }, classe: 'nativo', modulo: '@hubspot/rich_text' },
];

function layoutValido() {
  return {
    pagina: { tipo: 'site-page', id: '7' },
    templatePath: 'cortex/templates/home.html',
    layoutSections: { main: { type: 'cell', name: 'main', params: {}, w: 12, x: 0, rows: [
      { 0: { type: 'custom_widget', name: 'modulo-1-1', w: 12, x: 0,
        params: { path: '/cortex/modules/hero', titulo: 'Olá mundo', imagem: { src: 'https://cdn/a.png', alt: 'Foto' } } } },
      { 0: { type: 'custom_widget', name: 'texto', w: 12, x: 0, params: { path: '@hubspot/rich_text', html: '<p>Oi</p>' } } },
    ] } },
    origens: {
      'layoutSections.dnd_area.rows[0].0': ['layoutSections.main.rows[0].0'],
      'widgets.texto': ['layoutSections.main.rows[1].0'],
    },
  };
}
const hero = (layout) => layout.layoutSections.main.rows[0][0];
const validar = (layout, extra = {}) => validarLayout({ layout, blocos: BLOCOS, catalogo: CATALOGO, moduleMap: MODULE_MAP, origem: 'mapa', ...extra });
const comParams = (params) => {
  const layout = layoutValido();
  Object.assign(hero(layout).params, params);
  return validar(layout);
};

test('VAL-01 a VAL-05: o layout correto passa (e o descartar aprovado não é cobrado)', () => {
  assert.deepEqual(validar(layoutValido()), { ok: true });
});

test('VAL-01: um template fora do catálogo reprova com o caminho', () => {
  const layout = layoutValido();
  layout.templatePath = 'antigo/templates/home.html';
  assert.deepEqual(validar(layout), { ok: false, motivo: 'template fora do catálogo: antigo/templates/home.html' });
});

test('VAL-02: um módulo fora do catálogo reprova com a referência; o nativo copiado sem mudança passa', () => {
  const fora = layoutValido();
  hero(fora).params.path = '/cortex/modules/inexistente';
  assert.deepEqual(validar(fora), { ok: false, motivo: 'módulo fora do catálogo: /cortex/modules/inexistente' });
  const nativoAlterado = layoutValido();
  nativoAlterado.layoutSections.main.rows[1][0].params.html = '<p>Outro</p><p>Oi</p>';
  assert.deepEqual(validar(nativoAlterado), { ok: false, motivo: 'módulo fora do catálogo: @hubspot/rich_text' });
});

test('VAL-03: cada linha da tabela de tipos aceita o valor certo', () => {
  assert.deepEqual(comParams({
    corpo: '<p>x</p>', codigo: '<div></div>', contato: 'a@b.c', fundo: { src: 'https://cdn/f.png' },
    botao: { url: { href: 'https://site/a', type: 'EXTERNAL' } }, endereco: { href: 'https://site/b' },
    ativo: true, quantidade: 3, estilo: 'claro', tags: ['a', 'b'], cor: { color: '#fff' },
    grupo: { rotulo: 'R' }, cards: [{ titulo: 'Um' }, { titulo: 'Dois' }], formulario: { form_id: '1' },
  }), { ok: true });
  // As formas alternativas da tabela: url e color como string.
  assert.deepEqual(comParams({ endereco: 'https://site/b', cor: '#000' }), { ok: true });
});

test('VAL-03: cada linha da tabela de tipos reprova o valor errado, com o módulo e o caminho do campo', () => {
  const casos = [
    [{ corpo: 1 }, 'tipo incompatível: cortex/modules/hero corpo'],
    [{ codigo: {} }, 'tipo incompatível: cortex/modules/hero codigo'],
    [{ contato: false }, 'tipo incompatível: cortex/modules/hero contato'],
    [{ fundo: { alt: 'sem src' } }, 'tipo incompatível: cortex/modules/hero fundo'],
    [{ imagem: 'https://cdn/a.png Foto' }, 'tipo incompatível: cortex/modules/hero imagem'],
    [{ botao: { url: 'https://site/a' } }, 'tipo incompatível: cortex/modules/hero botao'],
    [{ endereco: { href: 1 } }, 'tipo incompatível: cortex/modules/hero endereco'],
    [{ ativo: 'true' }, 'tipo incompatível: cortex/modules/hero ativo'],
    [{ quantidade: '3' }, 'tipo incompatível: cortex/modules/hero quantidade'],
    [{ estilo: 'azul' }, 'opção inválida: cortex/modules/hero estilo'],
    [{ tags: ['a', 'c'] }, 'opção inválida: cortex/modules/hero tags'],
    [{ cor: 3 }, 'tipo incompatível: cortex/modules/hero cor'],
    [{ grupo: 'R' }, 'tipo incompatível: cortex/modules/hero grupo'],
    [{ grupo: { inexistente: 'x' } }, 'campo inexistente: cortex/modules/hero grupo.inexistente'],
    [{ cards: { titulo: 'Um' } }, 'tipo incompatível: cortex/modules/hero cards'],
    [{ cards: [{ titulo: 'Um' }, { titulo: 2 }] }, 'tipo incompatível: cortex/modules/hero cards[1].titulo'],
    [{ formulario: null }, 'tipo incompatível: cortex/modules/hero formulario'],
    [{ nao_existe: 'x' }, 'campo inexistente: cortex/modules/hero nao_existe'],
  ];
  for (const [params, motivo] of casos) assert.deepEqual(comParams(params), { ok: false, motivo }, JSON.stringify(params));
});

test('VAL-03: um campo obrigatório ausente ou vazio reprova com o módulo e o campo', () => {
  const ausente = layoutValido();
  delete hero(ausente).params.titulo;
  assert.deepEqual(validar(ausente), { ok: false, motivo: 'campo obrigatório vazio: cortex/modules/hero titulo' });
  assert.deepEqual(comParams({ titulo: '' }), { ok: false, motivo: 'campo obrigatório vazio: cortex/modules/hero titulo' });
});

test('VAL-04: um alt de imagem faltando reprova com o caminho do alt', () => {
  const layout = layoutValido();
  delete hero(layout).params.imagem.alt;
  assert.deepEqual(validar(layout), { ok: false, motivo: 'conteúdo perdido: layoutSections.dnd_area.rows[0].0.imagem.alt' });
});

test('VAL-04: a string pode estar dentro de outra, mas só nos módulos do mesmo bloco de origem', () => {
  const dentro = layoutValido();
  hero(dentro).params.titulo = 'Título: Olá mundo!';
  assert.deepEqual(validar(dentro), { ok: true });

  // A mesma string em dois blocos: o segundo bloco não é coberto pelo módulo do primeiro.
  const blocos = [...BLOCOS, legado('widgets.outro', { titulo: 'Olá mundo' })];
  assert.deepEqual(validar(layoutValido(), { blocos }), { ok: false, motivo: 'conteúdo perdido: widgets.outro.titulo' });
  const comOutro = layoutValido();
  comOutro.layoutSections.main.rows.push({ 0: { type: 'custom_widget', name: 'modulo-3-1', w: 12, x: 0,
    params: { path: '/cortex/modules/hero', titulo: 'Olá mundo' } } });
  comOutro.origens['widgets.outro'] = ['layoutSections.main.rows[2].0'];
  assert.deepEqual(validar(comOutro, { blocos }), { ok: true });
});

test('VAL-04: uma string de até 3 caracteres só é coberta pelo valor inteiro de um campo', () => {
  const blocos = [legado('layoutSections.dnd_area.rows[0].0', { titulo: 'Sim', imagem: { src: 'https://cdn/a.png', alt: 'Foto' } }), BLOCOS[1]];
  const trecho = layoutValido();
  hero(trecho).params.titulo = 'Sim, claro';
  assert.deepEqual(validar(trecho, { blocos }), { ok: false, motivo: 'conteúdo perdido: layoutSections.dnd_area.rows[0].0.titulo' });
  const inteiro = layoutValido();
  hero(inteiro).params.titulo = 'Sim';
  assert.deepEqual(validar(inteiro, { blocos }), { ok: true });
});

// VAL-04 (V04d): a fronteira da string curta. Com 4 caracteres, a string já pode ser só um trecho de outra do layout;
// com 3, só o valor inteiro cobre. Uma de 4 que falta no layout reprova.
test('VAL-04: uma string de 4 caracteres pode ser trecho de outra, uma de 4 ausente reprova e uma de 3 só passa por igualdade', () => {
  const comTitulo = (titulo) => [legado('layoutSections.dnd_area.rows[0].0', { titulo, imagem: { src: 'https://cdn/a.png', alt: 'Foto' } }), BLOCOS[1]];
  const noLayout = (titulo) => {
    const layout = layoutValido();
    hero(layout).params.titulo = titulo;
    return layout;
  };
  assert.deepEqual(validar(noLayout('Título: Olá!'), { blocos: comTitulo('Olá!') }), { ok: true });
  assert.deepEqual(validar(noLayout('Título: Oi!'), { blocos: comTitulo('Olá!') }),
    { ok: false, motivo: 'conteúdo perdido: layoutSections.dnd_area.rows[0].0.titulo' });
  assert.deepEqual(validar(noLayout('Título: Olá'), { blocos: comTitulo('Olá') }),
    { ok: false, motivo: 'conteúdo perdido: layoutSections.dnd_area.rows[0].0.titulo' });
  assert.deepEqual(validar(noLayout('Olá'), { blocos: comTitulo('Olá') }), { ok: true });
});

// VAL-04 (V04e): com duas strings faltando, o motivo cita a primeira na ordem do MD (o corpo vem antes do alt).
test('VAL-04: com duas strings faltando, o motivo cita a primeira na ordem do MD', () => {
  const blocos = [legado('layoutSections.dnd_area.rows[0].0', {
    titulo: 'Olá mundo', corpo: 'Um texto que se perde', imagem: { src: 'https://cdn/a.png', alt: 'Foto' },
  }), BLOCOS[1]];
  const layout = layoutValido();
  delete hero(layout).params.imagem.alt;
  assert.deepEqual(validar(layout, { blocos }), { ok: false, motivo: 'conteúdo perdido: layoutSections.dnd_area.rows[0].0.corpo' });
});

test('Caso de borda: a página em branco passa só com o template e a área vazia', () => {
  const layout = { templatePath: 'cortex/templates/home.html', layoutSections: { main: { type: 'cell', name: 'main', params: {}, rows: [], w: 12, x: 0 } }, origens: {} };
  assert.deepEqual(validarLayout({ layout, blocos: [], catalogo: CATALOGO, moduleMap: MODULE_MAP, origem: 'mapa' }), { ok: true });
});

test('VAL-05: a forma de layoutSections, linhas, células, w e x e a área do template', () => {
  const casos = [
    [(l) => { l.layoutSections.extra = { type: 'cell', params: {}, rows: [] }; }, 'estrutura inválida: layoutSections precisa de uma área só'],
    [(l) => {
      l.layoutSections = { outra: l.layoutSections.main };
      l.origens = JSON.parse(JSON.stringify(l.origens).replaceAll('.main.', '.outra.'));
    }, 'área inexistente: outra em cortex/templates/home.html'],
    [(l) => { l.layoutSections.main.rows = { ...l.layoutSections.main.rows }; }, 'estrutura inválida: layoutSections.main: rows não é uma lista'],
    [(l) => { l.layoutSections.main.rows.push('linha'); }, 'estrutura inválida: layoutSections.main.rows[2]: linha não é um objeto'],
    [(l) => { delete hero(l).type; }, 'estrutura inválida: layoutSections.main.rows[0].0: sem type'],
    [(l) => { hero(l).w = 13; }, 'estrutura inválida: layoutSections.main.rows[0].0: w fora de 1 a 12'],
    [(l) => { hero(l).w = 0; }, 'estrutura inválida: layoutSections.main.rows[0].0: w fora de 1 a 12'],
    [(l) => { hero(l).x = -1; }, 'estrutura inválida: layoutSections.main.rows[0].0: x negativo ou não inteiro'],
    [(l) => { hero(l).w = 6; l.layoutSections.main.rows[0][1] = { type: 'cell', params: {}, rows: [], w: 7, x: 6 }; },
      'estrutura inválida: layoutSections.main.rows[0]: soma de w maior que 12'],
    [(l) => { l.layoutSections.main.rows[0][1] = { type: 'cell', params: {}, w: 6, x: 6 }; hero(l).w = 6; },
      'estrutura inválida: layoutSections.main.rows[0].1: rows não é uma lista'],
    [(l) => { l.layoutSections.main.rows[0][1] = { type: 'custom_widget', name: 'x', w: 6, x: 6 }; hero(l).w = 6; },
      'estrutura inválida: layoutSections.main.rows[0].1: módulo sem params.path'],
  ];
  for (const [mudar, motivo] of casos) {
    const layout = layoutValido();
    mudar(layout);
    assert.deepEqual(validar(layout), { ok: false, motivo }, motivo);
  }
  // Duas colunas que somam 12, uma célula com linhas internas, e o nativo só por module_id (A3).
  const valido = layoutValido();
  hero(valido).w = 6;
  valido.layoutSections.main.rows[0][1] = { type: 'cell', params: {}, w: 6, x: 6, rows: [
    { 0: { type: 'custom_widget', name: 'porId', params: { module_id: 123 }, w: 12, x: 0 } },
  ] };
  const blocos = [...BLOCOS, { bloco: { estrutura: 'widgets', ordem: 3, caminho_no_json: 'widgets.porId', modulo: { module_id: 123 },
    campos: { module_id: 123 } }, classe: 'nativo', modulo: null }];
  valido.origens['widgets.porId'] = ['layoutSections.main.rows[0].1.rows[0].0'];
  assert.deepEqual(validar(valido, { blocos }), { ok: true });
});

test('VAL-07: no layout do agente, URL e HTML ativo que não estavam no MD reprovam', () => {
  const md = '---\nid: "7"\n---\n\n```json bloco\n{"titulo":"Olá mundo","imagem":{"src":"https://cdn/a.png","alt":"Foto"}}\n```\n';
  const casos = [
    [{ botao: { url: { href: 'https://malicioso/x' } } }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.botao.url.href'],
    [{ corpo: '<p>Olá</p><script>roubar()</script>' }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.corpo'],
    [{ corpo: '<p>x</p><iframe></iframe>' }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.corpo'],
    [{ codigo: '<style>p{}</style>' }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.codigo'],
    [{ corpo: '<p onclick="x()">Olá</p>' }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.corpo'],
    [{ endereco: 'javascript:alert(1)' }, 'conteúdo novo do agente: layoutSections.main.rows[0].0.params.endereco'],
  ];
  for (const [params, motivo] of casos) {
    const layout = layoutValido();
    Object.assign(hero(layout).params, params);
    assert.deepEqual(validar(layout, { origem: 'agente', mdTexto: md }), { ok: false, motivo }, motivo);
    // VAL-07 só vale para o agente: o mesmo layout pelo mapa passa.
    assert.deepEqual(validar(layout, { origem: 'mapa', mdTexto: md }), { ok: true });
  }
  // O texto novo não é barrado (A11).
  const textoNovo = layoutValido();
  hero(textoNovo).params.corpo = '<p>Um texto que o agente escreveu</p>';
  assert.deepEqual(validar(textoNovo, { origem: 'agente', mdTexto: md }), { ok: true });
});

test('VAL-07: a URL, o <script, o onclick= e o javascript: que já estavam no MD passam', () => {
  const md = '---\nid: "7"\n---\n\n```json bloco\n{"titulo":"Olá mundo","imagem":{"src":"https://cdn/a.png"},"link":"https://site/conhecido",'
    + '"html":"<p onclick=\\"x()\\">Oi</p><script>a()</script><a href=\\"javascript:void(0)\\">j</a>"}\n```\n';
  const layout = layoutValido();
  Object.assign(hero(layout).params, {
    botao: { url: { href: 'https://site/conhecido' } },
    corpo: '<p onClick = "y()">a</p><script>b()</script><a href="javascript:void(0)">j</a>',
  });
  assert.deepEqual(validar(layout, { origem: 'agente', mdTexto: md }), { ok: true });
});
