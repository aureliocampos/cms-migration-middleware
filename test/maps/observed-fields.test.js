// Identidade dos blocos (A3) e campos observados dos módulos legados (MAP-02, A4). Fixtures sintéticas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSES, identificarBloco, identificarBlocos } from '../../src/maps/identidade.js';
import { camposObservados, tipoDoValor, usosDosModulos } from '../../src/maps/observed-fields.js';

const OPCOES = { temaNovo: 'cortex', temasNativos: ['@hubspot', '@marketplace'] };

// Uma linha de pagina_modulos como o store devolve (tema e existe_modulo vêm da tabela modulos).
const dep = (caminhoNoJson, extra = {}) => ({
  caminho_no_json: caminhoNoJson, module_id: null, modulo_caminho: null, referencia: '', existe: 'sim', tema: null,
  existe_modulo: null, ...extra,
});
const bloco = (caminhoNoJson, campos) => ({ caminho_no_json: caminhoNoJson, modulo: { path: 'ignorado' }, campos });

test('A3: a identidade vem da referência resolvida da Fase 1, e não do modulo.path do bloco', () => {
  assert.deepEqual(identificarBloco(dep('a', { modulo_caminho: '@hubspot/rich_text' }), OPCOES),
    { classe: CLASSES.NATIVO, modulo: '@hubspot/rich_text', tema: '@hubspot', moduleId: null, existe: 'sim' });
  assert.deepEqual(identificarBloco(dep('a', { module_id: '77', existe: 'indeterminado' }), OPCOES),
    { classe: CLASSES.NATIVO, modulo: null, tema: null, moduleId: '77', existe: 'indeterminado' });
  assert.deepEqual(identificarBloco(dep('a', { modulo_caminho: 'cortex/modules/hero', tema: 'cortex', existe_modulo: 'sim' }), OPCOES),
    { classe: CLASSES.TEMA_NOVO, modulo: 'cortex/modules/hero', tema: 'cortex', moduleId: null, existe: 'sim' });
  // Um módulo de temaNovo que não existe mais é legado: precisa de mapa.
  assert.equal(identificarBloco(dep('a', { modulo_caminho: 'cortex/modules/velho', existe: 'sim', existe_modulo: 'nao' }), OPCOES).classe,
    CLASSES.LEGADO);
  // Por module_id resolvido pela listagem: a chave é o caminho resolvido.
  assert.deepEqual(identificarBloco(dep('a', { module_id: '9', modulo_caminho: 'antigo/modules/cta', tema: 'antigo', existe: 'nao' }), OPCOES),
    { classe: CLASSES.LEGADO, modulo: 'antigo/modules/cta', tema: 'antigo', moduleId: '9', existe: 'nao' });
  // Referência que não se resolveu: a chave é o texto dela, canônico.
  assert.equal(identificarBloco(dep('a', { referencia: '/antigo/modules/x.module', existe: 'nao_encontrado' }), OPCOES).modulo,
    'antigo/modules/x');
  assert.deepEqual(identificarBloco(undefined, OPCOES),
    { classe: CLASSES.SEM_MODULO, modulo: null, tema: null, moduleId: null, existe: null });
});

test('A3: identificarBlocos cruza cada bloco com a linha de mesmo caminho_no_json', () => {
  const blocos = [bloco('widgets.a', {}), bloco('widgets.b', {}), bloco('widgets.c', {})];
  const identificados = identificarBlocos(blocos, [
    dep('widgets.b', { modulo_caminho: 'antigo/modules/b' }), dep('widgets.a', { modulo_caminho: '@marketplace/x/y' }),
  ], OPCOES);
  assert.deepEqual(identificados.map(({ bloco: b, classe, modulo }) => [b.caminho_no_json, classe, modulo]), [
    ['widgets.a', CLASSES.NATIVO, '@marketplace/x/y'],
    ['widgets.b', CLASSES.LEGADO, 'antigo/modules/b'],
    ['widgets.c', CLASSES.SEM_MODULO, null],
  ]);
});

test('MAP-02: as 10 regras de tipo, na ordem do design', () => {
  assert.equal(tipoDoValor(false), 'booleano');
  assert.equal(tipoDoValor(12.5), 'número');
  assert.equal(tipoDoValor({ src: 'https://x/a.png', alt: 'A', url: 'y' }), 'imagem');
  assert.equal(tipoDoValor({ url: { href: 'https://x' } }), 'link');
  assert.equal(tipoDoValor({ href: 'https://x' }), 'link');
  assert.equal(tipoDoValor([1]), 'lista');
  assert.equal(tipoDoValor({ a: 1 }), 'grupo');
  assert.equal(tipoDoValor('<p>Oi</p>'), 'html');
  assert.equal(tipoDoValor('#1a2B3c'), 'cor');
  assert.equal(tipoDoValor('rgba(0, 0, 0, 0.5)'), 'cor');
  assert.equal(tipoDoValor('align-left_2'), 'config');
  // Sem espaço e só [a-z0-9_-], mas com mais de 24 caracteres, ou com maiúscula: texto.
  assert.equal(tipoDoValor('a'.repeat(25)), 'texto');
  assert.equal(tipoDoValor('Contato'), 'texto');
  assert.equal(tipoDoValor('Fale com a gente'), 'texto');
  assert.equal(tipoDoValor('2 < 3'), 'texto');
});

test('MAP-02: caminhos com [] e ".", sem as chaves técnicas da MD-03 e sem a configuração de imagem e link (A4)', () => {
  const paginas = [{
    blocos: [bloco('layoutSections.s.rows[0][0]', {
      titulo: 'Título',
      css: '.x{}', module_id: 9, path: '/antigo/modules/hero', type: 'module', schema_version: 2,
      imagem: { src: 'https://x/a.png', alt: 'Foto', width: 300, loading: 'lazy' },
      botao: { url: { href: 'https://x', type: 'EXTERNAL' }, open_in_new_tab: true },
      itens: [{ titulo: 'Item 1', id: 'x' }, { titulo: 'Item 2' }],
      tags: ['um', 'dois'],
      estilo: { fundo: '#fff', styles: { a: 'b' } },
      vazio: '', nulo: null, lista_vazia: [],
    })],
    dependencias: [dep('layoutSections.s.rows[0][0]', { modulo_caminho: 'antigo/modules/hero', tema: 'antigo' })],
  }];
  const campos = camposObservados(paginas, OPCOES).get('antigo/modules/hero');
  assert.deepEqual([...campos.keys()], [
    'titulo', 'imagem', 'botao', 'itens', 'itens[]', 'itens[].titulo', 'tags', 'tags[]', 'estilo', 'estilo.fundo',
  ]);
  assert.deepEqual([...campos].map(([caminho, { tipo }]) => [caminho, tipo]), [
    ['titulo', 'texto'], ['imagem', 'imagem'], ['botao', 'link'], ['itens', 'lista'], ['itens[]', 'grupo'],
    ['itens[].titulo', 'texto'], ['tags', 'lista'], ['tags[]', 'config'], ['estilo', 'grupo'], ['estilo.fundo', 'cor'],
  ]);
  assert.equal(campos.get('imagem').exemplo, 'https://x/a.png');
  assert.equal(campos.get('botao').exemplo, 'https://x');
  assert.deepEqual(campos.get('tags[]').valores, ['dois', 'um']);
});

test('A3: os blocos nativos, os só por module_id sem caminho, os de temaNovo e os sem módulo ficam fora; os legados inexistentes entram', () => {
  const campos = { titulo: 'Oi' };
  const paginas = [{
    blocos: ['a', 'b', 'c', 'd', 'e', 'f'].map((c) => bloco(c, campos)),
    dependencias: [
      dep('a', { modulo_caminho: '@hubspot/rich_text' }),
      dep('b', { module_id: '42' }),
      dep('c', { modulo_caminho: 'cortex/modules/hero', tema: 'cortex', existe_modulo: 'sim' }),
      dep('d', { modulo_caminho: 'antigo/modules/hero', tema: 'antigo', existe_modulo: 'nao' }),
      dep('f', { modulo_caminho: '@marketplace/v/m' }),
    ],
  }];
  assert.deepEqual([...camposObservados(paginas, OPCOES).keys()], ['antigo/modules/hero']);
  assert.deepEqual([...usosDosModulos(paginas, OPCOES)], [['antigo/modules/hero', { tema: 'antigo', usos: 1, paginas: 1 }]]);
});

test('MAP-02: um campo com tipos diferentes fica com o mais frequente, e os outros vão em outrosTipos', () => {
  const modulo = 'antigo/modules/cta';
  const pagina = (valores) => ({
    blocos: valores.map((valor, i) => bloco(`w${i}`, { rotulo: valor })),
    dependencias: valores.map((_, i) => dep(`w${i}`, { modulo_caminho: modulo })),
  });
  const campos = camposObservados([pagina(['saiba-mais', 'Saiba mais']), pagina(['Fale conosco', '<b>Oi</b>'])], OPCOES).get(modulo);
  assert.deepEqual(campos.get('rotulo'), {
    tipo: 'texto', blocos: 4, outrosTipos: [{ tipo: 'config', blocos: 1 }, { tipo: 'html', blocos: 1 }],
    exemplo: 'Saiba mais', valores: [],
  });
});

test('MAP-02 e MAP-03: as contagens de blocos por campo e os usos e páginas por módulo', () => {
  const hero = 'antigo/modules/hero';
  const cta = 'antigo/modules/cta';
  const paginas = [
    {
      blocos: [bloco('a', { titulo: 'A', itens: [{ t: 'x' }, { t: 'y' }] }), bloco('b', { titulo: 'B' }), bloco('c', { rotulo: 'Ir' })],
      dependencias: [dep('a', { modulo_caminho: hero }), dep('b', { modulo_caminho: hero }), dep('c', { modulo_caminho: cta })],
    },
    {
      blocos: [bloco('a', { titulo: '', itens: [{ t: 'z' }] })],
      dependencias: [dep('a', { modulo_caminho: hero })],
    },
    { blocos: [bloco('a', {})], dependencias: [dep('a', { modulo_caminho: 'antigo/modules/vazio' })] },
  ];
  const observados = camposObservados(paginas, OPCOES);
  const blocosPorCampo = (modulo) => [...observados.get(modulo)].map(([caminho, { blocos }]) => [caminho, blocos]);
  // Um campo conta uma vez por bloco, mesmo com vários itens; o valor vazio não conta.
  assert.deepEqual(blocosPorCampo(hero), [['titulo', 2], ['itens', 2], ['itens[]', 2], ['itens[].t', 2]]);
  assert.deepEqual(blocosPorCampo(cta), [['rotulo', 1]]);
  // O módulo usado sem nenhum campo com valor também entra.
  assert.deepEqual(blocosPorCampo('antigo/modules/vazio'), []);
  assert.deepEqual(Object.fromEntries(usosDosModulos(paginas, OPCOES)), {
    [hero]: { tema: 'antigo', usos: 3, paginas: 2 },
    [cta]: { tema: 'antigo', usos: 1, paginas: 1 },
    'antigo/modules/vazio': { tema: 'antigo', usos: 1, paginas: 1 },
  });
});
