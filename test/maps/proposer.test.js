// Proposta de módulos e campos (MAP-03, MAP-04, A12, E1). As pontuações esperadas foram calculadas à mão
// pela fórmula do design: 0,4 × Jaccard do nome + 0,6 × fração de campos compatíveis, com limite 0,35.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proporCampos, proporModulos } from '../../src/maps/proposer.js';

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
