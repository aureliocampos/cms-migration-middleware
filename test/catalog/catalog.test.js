// Catálogo do tema novo (MAP-01, SEG-01): listagens v4 e v2 por um cliente falso, sem rede e sem dados reais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areasDnd, montarCatalogo, normalizarCampos } from '../../src/catalog/catalog.js';

const MODULOS = '/content/api/v4/custom_widgets';
const TEMPLATES = '/content/api/v2/templates';
const CONFIG = { hubspot: { modulesListPath: MODULOS, templatesListPath: TEMPLATES, pageSize: 2 } };

// Os objetos da API trazem o código-fonte; nenhum valor destes pode sair do catálogo.
const SEGREDOS = { source: '<div>SEGREDO-SOURCE</div>', css: '.SEGREDO-CSS{}', js: 'SEGREDO-JS()', body: 'SEGREDO-BODY' };
const CAMPO_TITULO = { name: 'titulo', type: 'text', required: true, default: 'Olá' };

const modulo = (path, extra = {}) => ({ id: 1, moduleId: 500, path, deleted: false, fields: [CAMPO_TITULO], ...SEGREDOS, ...extra });

const cabecalho = ({ tipo = 'page', disponivel = 'true' } = {}) => `<!--\n  templateType: ${tipo}\n  isAvailableForNewContent: ${disponivel}\n  label: Teste\n-->\n`;
const template = (path, source, extra = {}) => ({
  id: 2, path, deleted: false, template_type: 4, is_available_for_new_content: true, ...SEGREDOS, source, ...extra,
});
const DND = '{% dnd_area "dnd_area" label="Principal" %}{% end_dnd_area %}<p>SEGREDO-SOURCE</p>';

// respostas: por caminho, uma lista de páginas (objects) na ordem do offset. O Proxy registra toda
// propriedade lida no cliente, para provar que só o get é usado (SEG-01).
function clienteFalso(respostas) {
  const chamadas = [];
  const lidas = new Set();
  const alvo = {
    get: async (path, query) => {
      chamadas.push({ path, query });
      const paginas = respostas[path];
      const indice = query.offset / query.limit;
      return { status: 200, headers: new Headers(), body: { objects: paginas[indice] ?? [], total: paginas.flat().length } };
    },
  };
  const client = new Proxy(alvo, { get: (o, prop) => { lidas.add(prop); return o[prop]; } });
  return { client, chamadas, lidas };
}

function cenario() {
  return clienteFalso({
    [MODULOS]: [
      [modulo('/cortex/modules/hero.module', { moduleId: 501 }), modulo('antigo/modules/velho', { moduleId: 502 })],
      [
        modulo('cortex/modules/apagado', { deleted: true }),
        modulo('/cortex/modules/sem-fields', { fields: undefined }),
      ],
      [modulo('cortex/modules/fields-texto-ruim', { fields: '{nao e json' }), modulo('cortex/modules/a-card', { moduleId: 503 })],
    ],
    [TEMPLATES]: [
      [
        template('/cortex/templates/home.html', cabecalho() + DND),
        template('cortex/templates/partials/header.html', cabecalho() + DND),
      ],
      [
        template('cortex/templates/email.html', cabecalho({ tipo: 'email' }) + DND),
        template('cortex/templates/oculto.html', cabecalho({ disponivel: 'false' }) + DND),
      ],
      [
        template('cortex/templates/sem-dnd.html', `${cabecalho()}<div>{{ content }}</div>`),
        template('antigo/templates/home.html', cabecalho() + DND),
      ],
      [template('cortex/modules/nao-e-templates.html', cabecalho() + DND)],
    ],
  });
}

test('MAP-01: só entram os módulos de temaNovo não excluídos e com fields, e os templates de página com área, disponíveis e fora de partials', async () => {
  const { client, chamadas } = cenario();
  const catalogo = await montarCatalogo({ client, config: CONFIG, temaNovo: 'cortex' });

  // As duas listagens são percorridas por offset até o total (as 3 páginas da v4 e as 4 da v2).
  assert.deepEqual(chamadas.map(({ path, query }) => [path, query.offset]), [
    [MODULOS, 0], [MODULOS, 2], [MODULOS, 4],
    [TEMPLATES, 0], [TEMPLATES, 2], [TEMPLATES, 4], [TEMPLATES, 6],
  ]);
  const campos = [{ nome: 'titulo', tipo: 'text', obrigatorio: true, multiplo: false, repetidor: null, opcoes: null, filhos: [] }];
  // Caminho canônico (sem "/" e sem ".module"), ordenado por caminho.
  assert.deepEqual(catalogo.modulos, [
    { caminho: 'cortex/modules/a-card', moduleId: '503', campos },
    { caminho: 'cortex/modules/hero', moduleId: '501', campos },
  ]);
  assert.deepEqual(catalogo.templates, [{ caminho: 'cortex/templates/home.html', areas: ['dnd_area'] }]);
  assert.deepEqual(catalogo.avisos, [
    'módulo cortex/modules/apagado: excluído',
    'módulo cortex/modules/fields-texto-ruim: fields não é um JSON válido',
    'módulo cortex/modules/sem-fields: sem fields',
    'template cortex/templates/email.html: não é template de página (email)',
    'template cortex/templates/oculto.html: indisponível para conteúdo novo',
    'template cortex/templates/partials/header.html: partial',
    'template cortex/templates/sem-dnd.html: sem área drag and drop',
  ]);
});

test('MAP-01: sem cabeçalho no source, valem o template_type e o is_available_for_new_content da listagem v2', async () => {
  const { client } = clienteFalso({
    [MODULOS]: [[]],
    [TEMPLATES]: [[
      template('cortex/templates/lp.html', DND),
      template('cortex/templates/blog.html', DND, { template_type: 6 }),
      template('cortex/templates/fechado.html', DND, { is_available_for_new_content: false }),
    ]],
  });
  const catalogo = await montarCatalogo({ client, config: { hubspot: { ...CONFIG.hubspot, pageSize: 100 } }, temaNovo: 'cortex' });
  assert.deepEqual(catalogo.templates, [{ caminho: 'cortex/templates/lp.html', areas: ['dnd_area'] }]);
  assert.deepEqual(catalogo.avisos, [
    'template cortex/templates/blog.html: não é template de página (6)',
    'template cortex/templates/fechado.html: indisponível para conteúdo novo',
  ]);
});

test('MAP-01: normalizarCampos mantém group com filhos, occurrence, choices e required', () => {
  const campos = normalizarCampos([
    { name: 'titulo', type: 'text', required: true, default: 'x' },
    {
      name: 'cards', type: 'group', occurrence: { min: 1, max: 6, default: 3 },
      children: [
        { name: 'imagem', type: 'image', default: { src: '', alt: '' } },
        { name: 'estilo', type: 'choice', choices: [['claro', 'Claro'], ['escuro', 'Escuro']], multiple: true },
      ],
    },
    { name: 'sem_minimo', type: 'text', occurrence: { max: 2 } },
  ]);
  assert.deepEqual(campos, [
    { nome: 'titulo', tipo: 'text', obrigatorio: true, multiplo: false, repetidor: null, opcoes: null, filhos: [] },
    {
      nome: 'cards', tipo: 'group', obrigatorio: false, multiplo: false, repetidor: { min: 1, max: 6 }, opcoes: null,
      filhos: [
        { nome: 'imagem', tipo: 'image', obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [] },
        { nome: 'estilo', tipo: 'choice', obrigatorio: false, multiplo: true, repetidor: null, opcoes: ['claro', 'escuro'], filhos: [] },
      ],
    },
    { nome: 'sem_minimo', tipo: 'text', obrigatorio: false, multiplo: false, repetidor: { min: null, max: 2 }, opcoes: null, filhos: [] },
  ]);
});

test('MAP-01: areasDnd acha dnd_area, cx_lp e várias áreas num template, com aspas simples e duplas e com {%-', () => {
  assert.deepEqual(areasDnd('{% dnd_area "dnd_area" %}{% end_dnd_area %}'), ['dnd_area']);
  assert.deepEqual(areasDnd("{%- dnd_area 'cx_lp' label='LP' -%}"), ['cx_lp']);
  const varias = '{% dnd_area "cs_area_1" %}{% end_dnd_area %}\n{%-  dnd_area \'cs_area_2\' %}\n{% dnd_area "cs_area_1" %}';
  assert.deepEqual(areasDnd(varias), ['cs_area_1', 'cs_area_2']);
  assert.deepEqual(areasDnd('{% module "x" path="@hubspot/rich_text" %}'), []);
  assert.deepEqual(areasDnd(undefined), []);
});

test('Segurança (ADR-009): o catálogo serializado não contém nenhum valor de source, css, js ou body da fixture', async () => {
  const { client } = cenario();
  const texto = JSON.stringify(await montarCatalogo({ client, config: CONFIG, temaNovo: 'cortex' }));
  assert.doesNotMatch(texto, /SEGREDO|end_dnd_area|templateType|label/);
  for (const chave of ['"source"', '"css"', '"js"', '"body"']) assert.equal(texto.includes(chave), false, chave);
});

test('SEG-01: o cliente falso só recebe get', async () => {
  const { client, lidas } = cenario();
  await montarCatalogo({ client, config: CONFIG, temaNovo: 'cortex' });
  assert.deepEqual([...lidas].filter((prop) => typeof prop === 'string'), ['get']);
});

test('MAP-01: um erro da listagem v4 sobe para quem chama, sem ler a v2', async () => {
  const chamadas = [];
  const client = { get: async (path) => { chamadas.push(path); throw new Error('falhou v4'); } };
  await assert.rejects(montarCatalogo({ client, config: CONFIG, temaNovo: 'cortex' }), /falhou v4/);
  assert.deepEqual(chamadas, [MODULOS]);
});
