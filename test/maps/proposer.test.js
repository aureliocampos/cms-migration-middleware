// Proposta de módulos e campos (MAP-03, MAP-04, A12, E1). As pontuações esperadas foram calculadas à mão
// pela fórmula do design: 0,4 × Jaccard do nome + 0,6 × fração de campos compatíveis, com limite 0,35.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proporCampos, proporModulos, proporTemplates } from '../../src/maps/proposer.js';

const campo = (nome, tipo, extra = {}) => ({
  nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [], ...extra,
});
const obs = (tipo, extra = {}) => ({ tipo, blocos: 1, outrosTipos: [], exemplo: '', valores: [], ...extra });
const mapa = (entradas) => new Map(Object.entries(entradas));

const CATALOGO = {
  modulos: [
    { caminho: 'cortex/modules/hero', campos: [campo('titulo', 'text'), campo('imagem_fundo', 'image'), campo('descricao', 'richtext')] },
    { caminho: 'cortex/modules/banner-cta', campos: [campo('titulo', 'text'), campo('botao', 'link')] },
    { caminho: 'cortex/modules/rodape', campos: [campo('texto', 'text')] },
  ],
  templates: [],
};

const OBSERVADOS = new Map([
  // Nome {hero, banner}. hero: Jaccard 1/2; campos titulo e imagem (2 de 4) → 0,4×0,5 + 0,6×0,5 = 0,50.
  // banner-cta: Jaccard {banner}/{hero, banner, cta} = 1/3; campos só titulo (1 de 4) → 0,1333 + 0,15 = 0,2833.
  // rodape: Jaccard 0; nenhum campo com nome parecido → 0.
  ['antigo/modules/hero-banner', mapa({
    titulo: obs('texto', { exemplo: 'x'.repeat(70) }), imagem: obs('imagem'), subtitulo: obs('texto'), cor_fundo: obs('cor'),
  })],
  // Nome {rodape, simples} × rodape: Jaccard 1/2; campos: só texto (1 de 4) → 0,4×0,5 + 0,6×0,25 = 0,35: no limite, entra.
  ['antigo/modules/rodape-simples', mapa({ texto: obs('texto'), logo: obs('imagem'), ano: obs('número'), ativo: obs('booleano') })],
  // Nome {hero, contador} × hero: Jaccard 1/2; nenhum campo number no catálogo → 0,4×0,5 + 0 = 0,20 < 0,35.
  ['antigo/modules/hero-contador', mapa({ numero: obs('número') })],
  // Só cor e config nas folhas (o grupo não conta) → descartar proposto (E1).
  ['antigo/modules/color-theme-config', mapa({
    cor_primaria: obs('cor'), tema: obs('config', { valores: ['escuro'] }), estilo: obs('grupo'), 'estilo.fundo': obs('cor'),
  })],
]);
const USOS = new Map([
  ['antigo/modules/hero-banner', { tema: 'antigo', usos: 5, paginas: 3 }],
  ['antigo/modules/rodape-simples', { tema: 'antigo', usos: 2, paginas: 2 }],
  ['antigo/modules/hero-contador', { tema: 'antigo', usos: 9, paginas: 4 }],
  ['antigo/modules/color-theme-config', { tema: 'antigo', usos: 5, paginas: 5 }],
]);

test('MAP-03: pontuação calculada à mão, limite 0,35, os 2 candidatos seguintes no motivo e a ordem por usos e nome', () => {
  assert.deepEqual(proporModulos(OBSERVADOS, CATALOGO, USOS), [
    {
      modulo_legado: 'antigo/modules/hero-contador', tema: 'antigo', usos: '9', paginas: '4',
      destino: '', pontuacao: '', motivo: 'sem candidato', aprovado: '',
    },
    // Empate em usos (5): pela ordem do nome.
    {
      modulo_legado: 'antigo/modules/color-theme-config', tema: 'antigo', usos: '5', paginas: '5',
      destino: 'descartar', pontuacao: '', motivo: 'só configuração', aprovado: '',
    },
    {
      modulo_legado: 'antigo/modules/hero-banner', tema: 'antigo', usos: '5', paginas: '3',
      destino: 'cortex/modules/hero', pontuacao: '0.50',
      motivo: 'pontuação 0.50; seguintes: cortex/modules/banner-cta (0.28), cortex/modules/rodape (0.00)', aprovado: '',
    },
    {
      modulo_legado: 'antigo/modules/rodape-simples', tema: 'antigo', usos: '2', paginas: '2',
      destino: 'cortex/modules/rodape', pontuacao: '0.35',
      motivo: 'pontuação 0.35; seguintes: cortex/modules/banner-cta (0.00), cortex/modules/hero (0.00)', aprovado: '',
    },
  ]);
});

test('MAP-04 e E1: campos pelo módulo proposto; config e cor sem compatível com descartar; o resto sem campo compatível', () => {
  const linhas = proporCampos(OBSERVADOS, proporModulos(OBSERVADOS, CATALOGO, USOS), CATALOGO);
  const resumo = linhas.map(({ modulo_legado: m, campo_legado: c, tipo_legado: t, destino, tipo_destino: td, motivo, aprovado }) =>
    [m.replace('antigo/modules/', ''), c, t, destino, td, motivo, aprovado]);
  assert.deepEqual(resumo, [
    ['hero-contador', 'numero', 'número', '', '', 'sem campo compatível', ''],
    ['color-theme-config', 'cor_primaria', 'cor', 'descartar', '', 'módulo com descartar proposto', ''],
    ['color-theme-config', 'tema', 'config', 'descartar', '', 'módulo com descartar proposto', ''],
    ['color-theme-config', 'estilo', 'grupo', 'descartar', '', 'módulo com descartar proposto', ''],
    ['color-theme-config', 'estilo.fundo', 'cor', 'descartar', '', 'módulo com descartar proposto', ''],
    ['hero-banner', 'titulo', 'texto', 'titulo', 'text', '', ''],
    ['hero-banner', 'imagem', 'imagem', 'imagem_fundo', 'image', '', ''],
    ['hero-banner', 'subtitulo', 'texto', '', '', 'sem campo compatível', ''],
    ['hero-banner', 'cor_fundo', 'cor', 'descartar', '', 'só configuração', ''],
    ['rodape-simples', 'texto', 'texto', 'texto', 'text', '', ''],
    ['rodape-simples', 'logo', 'imagem', '', '', 'sem campo compatível', ''],
    ['rodape-simples', 'ano', 'número', '', '', 'sem campo compatível', ''],
    ['rodape-simples', 'ativo', 'booleano', '', '', 'sem campo compatível', ''],
  ]);
  // O exemplo traz os 60 primeiros caracteres; blocos vem da contagem observada.
  assert.equal(linhas[5].exemplo, 'x'.repeat(60));
  assert.equal(linhas[5].blocos, '1');
});

test('MAP-04: tipos incompatíveis nunca são propostos; o empate fica com o primeiro do fields; [] tem de bater', () => {
  const catalogo = {
    modulos: [{
      caminho: 'cortex/modules/y',
      campos: [
        campo('titulo', 'image'),
        campo('titulo_principal', 'text'),
        campo('descricao_longa', 'richtext'),
        campo('descricao_curta', 'text'),
        campo('alinhamento', 'choice', { opcoes: ['left', 'center'] }),
        campo('fundo', 'color'),
        campo('cards', 'group', { repetidor: { min: 0, max: 6 }, filhos: [campo('titulo', 'text')] }),
      ],
    }],
  };
  const observados = new Map([['antigo/modules/x', mapa({
    titulo: obs('texto', { outrosTipos: [{ tipo: 'html', blocos: 1 }] }),
    descricao: obs('texto'),
    alinhamento: obs('config', { valores: ['left'] }),
    alinhamento_texto: obs('config', { valores: ['right'] }),
    fundo: obs('cor'),
    cards: obs('lista'),
    'cards[]': obs('grupo'),
    'cards[].titulo': obs('texto'),
    cards_titulo: obs('número'),
  })]]);
  const linhas = proporCampos(observados, [{ modulo_legado: 'antigo/modules/x', destino: 'cortex/modules/y' }], catalogo);
  assert.deepEqual(linhas.map(({ campo_legado: c, destino, tipo_destino: td, motivo }) => [c, destino, td, motivo]), [
    // titulo (image) é incompatível com texto; cards[].titulo tem outra profundidade de lista.
    ['titulo', 'titulo_principal', 'text', 'outros tipos: html (1)'],
    // Empate em Jaccard (1/2): o primeiro na ordem do fields.
    ['descricao', 'descricao_longa', 'richtext', ''],
    ['alinhamento', 'alinhamento', 'choice', ''],
    // right não está nas opções do choice, e nenhum text tem nome parecido.
    ['alinhamento_texto', 'descartar', '', 'só configuração'],
    ['fundo', 'fundo', 'color', ''],
    ['cards', 'cards', 'group', ''],
    ['cards[]', 'cards[]', 'group', ''],
    ['cards[].titulo', 'cards[].titulo', 'text', ''],
    // Nome parecido com titulo e com cards, mas nenhum campo number no módulo.
    ['cards_titulo', '', '', 'sem campo compatível'],
  ]);
});

// MAP-05. Templates do catálogo com uma ou várias áreas; o nome-base é o nome do arquivo sem extensão.
const CATALOGO_TEMPLATES = {
  modulos: [],
  templates: [
    { caminho: 'cortex/templates/home.html', areas: ['cs_area_1', 'cs_area_2'] },
    { caminho: 'cortex/templates/oferta-base.html', areas: ['dnd_area'] },
    { caminho: 'cortex/templates/oferta-lp.html', areas: ['cx_lp'] },
    { caminho: 'cortex/templates/sub/home.html', areas: ['main'] },
  ],
};
const usado = (caminho, existe, paginas, tiposPagina) => ({ caminho, existe, paginas, tiposPagina });
const OPCOES_TEMPLATES = { temaNovo: 'cortex' };

test('MAP-05: um template inexistente entra com existe = nao; um template cortex existente vem com ele mesmo como destino', () => {
  const linhas = proporTemplates([
    usado('antigo/templates/sumiu.html', 'nao', 52, ['site-page']),
    usado('cortex/templates/home.html', 'sim', 10, new Set(['site-page', 'landing-page'])),
  ], CATALOGO_TEMPLATES, OPCOES_TEMPLATES);
  assert.deepEqual(linhas, [
    // Nenhum template do catálogo tem token em comum com "sumiu".
    {
      template_legado: 'antigo/templates/sumiu.html', tema: 'antigo', existe: 'nao', paginas: '52', tipo_pagina: 'site-page',
      destino: '', area: '', motivo: 'sem candidato', aprovado: '',
    },
    {
      template_legado: 'cortex/templates/home.html', tema: 'cortex', existe: 'sim', paginas: '10',
      tipo_pagina: 'landing-page, site-page', destino: 'cortex/templates/home.html', area: 'cs_area_1',
      motivo: 'já no tema novo', aprovado: '',
    },
  ]);
});

test('MAP-05: desempate 1, no mesmo Jaccard vence o template de uma área só (antes da ordem alfabética)', () => {
  const [linha] = proporTemplates([usado('antigo/templates/home.html', 'sim', 3, ['site-page'])], CATALOGO_TEMPLATES, OPCOES_TEMPLATES);
  // home.html e sub/home.html têm Jaccard 1; home.html viria antes na ordem alfabética, mas tem 2 áreas.
  assert.deepEqual([linha.destino, linha.area, linha.motivo], ['cortex/templates/sub/home.html', 'main', 'nome 1.00']);
});

test('MAP-05: desempate 2, uma landing prefere o nome com lp; desempate 3, sem isso vale a ordem alfabética', () => {
  // {promo, oferta} × {oferta, base} e × {oferta, lp}: Jaccard 1/3 nos dois, e os dois têm uma área só.
  const [landing] = proporTemplates([usado('antigo/templates/promo-oferta.html', 'sim', 1, ['landing-page'])],
    CATALOGO_TEMPLATES, OPCOES_TEMPLATES);
  assert.deepEqual([landing.destino, landing.area, landing.motivo], ['cortex/templates/oferta-lp.html', 'cx_lp', 'nome 0.33']);
  const [site] = proporTemplates([usado('antigo/templates/promo-oferta.html', 'sim', 1, ['site-page'])],
    CATALOGO_TEMPLATES, OPCOES_TEMPLATES);
  assert.deepEqual([site.destino, site.area], ['cortex/templates/oferta-base.html', 'dnd_area']);
});

// MAP-05 com a E5 (P6): as linhas do mapa-templates.csv vêm em ordem decrescente de páginas (numérica: 10 vem antes de 9)
// e, em empate, pelo template legado.
test('MAP-05 (E5, P6): as linhas dos templates saem por páginas decrescentes e, no empate, pelo template legado', () => {
  const linhas = proporTemplates([
    usado('antigo/templates/a.html', 'sim', 2, ['site-page']),
    usado('antigo/templates/z.html', 'sim', 10, ['site-page']),
    usado('antigo/templates/m.html', 'sim', 9, ['site-page']),
    usado('antigo/templates/b.html', 'sim', 10, ['site-page']),
  ], CATALOGO_TEMPLATES, OPCOES_TEMPLATES);
  assert.deepEqual(linhas.map((l) => [l.template_legado, l.paginas]), [
    ['antigo/templates/b.html', '10'], ['antigo/templates/z.html', '10'], ['antigo/templates/m.html', '9'], ['antigo/templates/a.html', '2'],
  ]);
});
