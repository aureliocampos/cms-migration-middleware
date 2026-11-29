// Aprovação dos mapas (MAP-07, MAP-08, E1): só as linhas com sim entram, tudo ou nada, e versao estável.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { aprovarMapas } from '../../src/maps/approve.js';
import { escreverCsv } from '../../src/maps/csv-io.js';
import { COLUNAS_CAMPOS, COLUNAS_MODULOS, COLUNAS_TEMPLATES } from '../../src/maps/proposer.js';

const campo = (nome, tipo, extra = {}) => ({
  nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [], ...extra,
});
const CATALOGO = {
  modulos: [
    { caminho: 'cortex/modules/hero', campos: [
      campo('titulo', 'text'), campo('imagem', 'image'),
      campo('cards', 'group', { repetidor: { min: 0, max: 4 }, filhos: [campo('titulo', 'text')] }),
    ] },
    { caminho: 'cortex/modules/cta', campos: [campo('botao', 'link')] },
  ],
  templates: [
    { caminho: 'cortex/templates/home.html', areas: ['dnd_area'] },
    { caminho: 'cortex/templates/lp.html', areas: ['cx_lp', 'extra'] },
  ],
};

const mod = (modulo, destino, aprovado) => ({ modulo_legado: modulo, tema: 'antigo', usos: '1', paginas: '1', destino, pontuacao: '', motivo: '', aprovado });
const cmp = (modulo, campoLegado, tipo, destino, aprovado) => ({
  modulo_legado: modulo, campo_legado: campoLegado, tipo_legado: tipo, blocos: '1', exemplo: '', destino, tipo_destino: '', motivo: '', aprovado,
});
const tpl = (template, destino, area, aprovado) => ({
  template_legado: template, tema: 'antigo', existe: 'sim', paginas: '1', tipo_pagina: 'site-page', destino, area, motivo: '', aprovado,
});

// Os 3 CSVs como textos, no formato do mapear (separador opcional, para simular o Excel).
function csvs({ modulos = [], campos = [], templates = [] }, separador = ',') {
  return {
    modulos: escreverCsv(COLUNAS_MODULOS, modulos, separador),
    campos: escreverCsv(COLUNAS_CAMPOS, campos, separador),
    templates: escreverCsv(COLUNAS_TEMPLATES, templates, separador),
  };
}
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

const VALIDO = {
  modulos: [
    mod('antigo/modules/hero', 'cortex/modules/hero', 'Sim'),
    mod('antigo/modules/cor', 'descartar', ' SIM '),
    mod('antigo/modules/cta', 'cortex/modules/cta', 'nao'),
    mod('antigo/modules/outro', '', ''),
  ],
  campos: [
    cmp('antigo/modules/hero', 'titulo', 'texto', 'titulo', 'sim'),
    cmp('antigo/modules/hero', 'foto', 'imagem', 'imagem', 'sim'),
    cmp('antigo/modules/hero', 'itens', 'lista', 'cards', 'sim'),
    cmp('antigo/modules/hero', 'itens[].nome', 'texto', 'cards[].titulo', 'sim'),
    cmp('antigo/modules/hero', 'fundo', 'cor', 'descartar', 'sim'),
    cmp('antigo/modules/hero', 'sub', 'texto', 'titulo', ''),
    cmp('antigo/modules/cta', 'botao', 'link', 'botao', 'sim'),
  ],
  templates: [
    tpl('antigo/templates/home.html', 'cortex/templates/home.html', '', 'sim'),
    tpl('antigo/templates/lp.html', 'cortex/templates/lp.html', 'extra', 'SIM'),
    tpl('antigo/templates/velho.html', 'cortex/templates/home.html', '', 'nao'),
  ],
};

test('MAP-07 e E1: só as linhas com sim (Sim e " SIM " aceitos) entram, com descartar; campo sem módulo aprovado vira aviso', () => {
  const resultado = aprovarMapas({ csvs: csvs(VALIDO, ';'), catalogo: CATALOGO });
  const modulos = {
    'antigo/modules/cor': { campos: {}, destino: 'descartar' },
    'antigo/modules/hero': {
      campos: { foto: 'imagem', fundo: 'descartar', itens: 'cards', 'itens[].nome': 'cards[].titulo', titulo: 'titulo' },
      destino: 'cortex/modules/hero',
    },
  };
  const templates = {
    'antigo/templates/home.html': { area: 'dnd_area', destino: 'cortex/templates/home.html' },
    'antigo/templates/lp.html': { area: 'extra', destino: 'cortex/templates/lp.html' },
  };
  assert.deepEqual(resultado, {
    moduleMap: { versao: sha256(JSON.stringify({ modulos })), modulos },
    templateMap: { versao: sha256(JSON.stringify({ templates })), templates },
    avisos: ['mapa-campos.csv linha 8: campo botao aprovado sem o módulo antigo/modules/cta aprovado; ignorado'],
  });
  // Chaves ordenadas: o texto do JSON é o canônico.
  assert.deepEqual(Object.keys(resultado.moduleMap.modulos), ['antigo/modules/cor', 'antigo/modules/hero']);
});

test('MAP-08: cada erro com arquivo, linha e motivo, e nenhum mapa no resultado', () => {
  const resultado = aprovarMapas({
    csvs: csvs({
      modulos: [
        mod('antigo/modules/hero', 'cortex/modules/hero', 'sim'),
        mod('antigo/modules/x', 'cortex/modules/inventado', 'sim'),
        mod('antigo/modules/y', 'cortex/modules/cta', 'talvez'),
      ],
      campos: [
        cmp('antigo/modules/hero', 'titulo', 'texto', 'subtitulo', 'sim'),
        cmp('antigo/modules/hero', 'foto', 'imagem', 'titulo', 'sim'),
        cmp('antigo/modules/hero', 'itens[].nome', 'texto', 'titulo', 'sim'),
        cmp('antigo/modules/x', 'a', 'texto', 'qualquer', 'sim'),
      ],
      templates: [
        tpl('antigo/templates/a.html', 'cortex/templates/sumiu.html', '', 'sim'),
        tpl('antigo/templates/b.html', 'cortex/templates/lp.html', 'main', 'sim'),
      ],
    }),
    catalogo: CATALOGO,
  });
  assert.deepEqual(resultado, {
    erros: [
      { arquivo: 'mapa-modulos.csv', linha: 3, motivo: 'destino fora do catálogo: cortex/modules/inventado' },
      { arquivo: 'mapa-modulos.csv', linha: 4, motivo: 'aprovado inválido: "talvez"' },
      { arquivo: 'mapa-campos.csv', linha: 2, motivo: 'campo inexistente: subtitulo em cortex/modules/hero' },
      { arquivo: 'mapa-campos.csv', linha: 3, motivo: 'tipo incompatível: foto (imagem) → titulo (text)' },
      { arquivo: 'mapa-campos.csv', linha: 4, motivo: 'tipo incompatível: itens[].nome (texto) → titulo (text)' },
      { arquivo: 'mapa-templates.csv', linha: 2, motivo: 'template fora do catálogo: cortex/templates/sumiu.html' },
      { arquivo: 'mapa-templates.csv', linha: 3, motivo: 'área inexistente: main em cortex/templates/lp.html' },
    ],
  });
});

test('MAP-08: uma só linha com erro basta para não sair mapa nenhum', () => {
  const comErro = { ...VALIDO, templates: [...VALIDO.templates, tpl('antigo/templates/z.html', '', '', 'sim')] };
  const resultado = aprovarMapas({ csvs: csvs(comErro), catalogo: CATALOGO });
  assert.deepEqual(resultado, { erros: [{ arquivo: 'mapa-templates.csv', linha: 5, motivo: 'destino vazio' }] });
});

test('MAP-08 e MAP-09: um CSV mal formado vira erro com o arquivo e a linha', () => {
  const textos = csvs(VALIDO);
  textos.campos += '"a","b"\r\n';
  assert.deepEqual(aprovarMapas({ csvs: textos, catalogo: CATALOGO }), {
    erros: [{ arquivo: 'mapa-campos.csv', linha: 9, motivo: 'esperadas 9 colunas, encontradas 2' }],
  });
});

test('MAP-07: a mesma entrada dá o mesmo versao, mesmo com as linhas em outra ordem e outro separador', () => {
  const a = aprovarMapas({ csvs: csvs(VALIDO), catalogo: CATALOGO });
  const invertido = { modulos: [...VALIDO.modulos].reverse(), campos: [...VALIDO.campos].reverse(), templates: [...VALIDO.templates].reverse() };
  const b = aprovarMapas({ csvs: csvs(invertido, ';'), catalogo: CATALOGO });
  assert.equal(a.moduleMap.versao, b.moduleMap.versao);
  assert.equal(a.templateMap.versao, b.templateMap.versao);
  assert.deepEqual(JSON.stringify(a.moduleMap), JSON.stringify(b.moduleMap));
  // Uma linha aprovada a mais muda a versao.
  const outro = { ...VALIDO, templates: [...VALIDO.templates.slice(0, 2), tpl('antigo/templates/velho.html', 'cortex/templates/home.html', '', 'sim')] };
  assert.notEqual(aprovarMapas({ csvs: csvs(outro), catalogo: CATALOGO }).templateMap.versao, a.templateMap.versao);
});
