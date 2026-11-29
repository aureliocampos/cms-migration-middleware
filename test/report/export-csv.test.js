// Exportação do CSV do inventário (REP-01, REP-02, R8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportCsv } from '../../src/report/export-csv.js';

const BOM = '﻿';
const CABECALHO = [
  'ID', 'tipo', 'nome', 'URL', 'slug', 'idioma', 'ID da página original', 'tema', 'tema legado', 'template',
  'template existe', 'depende de legado', 'quantidade de módulos', 'módulos não encontrados', 'folhas de estilo com problema', 'estado HubSpot',
  'arquivada', 'criada em', 'atualizada em', 'publicada em', 'estado da migração', 'caminho do MD',
  'origem do layout', 'caminho do layout', 'strings descartadas', 'erro',
];

const linha = (extra = {}) => ({
  tipo: 'site-page', id: '123', nome: 'Home', url: 'https://x.com/', slug: 'home', idioma: 'pt-br', id_original: '100',
  tema: 'antigo', tema_legado: 1, template_path: 'antigo/templates/home.html', template_existe: 'nao', depende_de_legado: 1,
  quantidade_modulos: 4, modulos_nao_encontrados: 2, folhas_estilo_com_problema: 3, estado_hubspot: 'PUBLISHED', arquivada: 0,
  criada_em: '2026-01-01T00:00:00Z', atualizada_em: '2026-02-01T00:00:00Z', publicada_em: '2026-03-01T00:00:00Z',
  estado_migracao: 'md_gerado', arquivo_md: 'data/markdown/pt-br/site-page-123.md', erro: null, ...extra,
});

// Leitor RFC 4180 mínimo: registros separados por CRLF, campos entre aspas com "" para aspas internas.
function lerCsv(texto) {
  const registros = [];
  let registro = [];
  let campo = '';
  let i = 0;
  while (i < texto.length) {
    assert.equal(texto[i], '"', `campo sem aspas na posição ${i}`);
    i++;
    for (;;) {
      if (texto[i] === '"' && texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
      if (texto[i] === '"') { i++; break; }
      campo += texto[i++];
    }
    registro.push(campo);
    campo = '';
    if (texto[i] === ',') { i++; continue; }
    assert.equal(texto.slice(i, i + 2), '\r\n', `fim de registro esperado na posição ${i}`);
    registros.push(registro);
    registro = [];
    i += 2;
  }
  return registros;
}

test('REP-01: começa com o BOM e o cabeçalho com as 26 colunas na ordem da spec', () => {
  const csv = exportCsv([]);
  assert.ok(csv.startsWith(BOM));
  const registros = lerCsv(csv.slice(BOM.length));
  assert.equal(registros.length, 1);
  assert.equal(registros[0].length, 26);
  assert.deepEqual(registros[0], CABECALHO);
});

test('REP-01: uma linha por página, com os valores na ordem das colunas', () => {
  const [, primeira, segunda] = lerCsv(exportCsv([linha(), linha({ id: '124', tema_legado: 0, arquivada: 1, template_existe: null })]).slice(1));
  assert.deepEqual(primeira, [
    '123', 'site-page', 'Home', 'https://x.com/', 'home', 'pt-br', '100', 'antigo', 'sim', 'antigo/templates/home.html',
    'nao', 'sim', '4', '2', '3', 'PUBLISHED', 'não', '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z',
    'md_gerado', 'data/markdown/pt-br/site-page-123.md', '', '', '', '',
  ]);
  assert.equal(segunda[0], '124');
  assert.equal(segunda[8], 'não');
  assert.equal(segunda[10], '');
  assert.equal(segunda[16], 'sim');
});

test('REP-02: valores que começam com =, +, -, @, tab ou CR ganham o prefixo \'', () => {
  const cargas = ['=HYPERLINK("http://evil","x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd'];
  const registros = lerCsv(exportCsv(cargas.map((nome, i) => linha({ id: String(i), nome }))).slice(1));
  assert.deepEqual(registros.slice(1).map((r) => r[2]), cargas.map((carga) => `'${carga}`));
});

test('REP-02: um valor que só contém = no meio não ganha prefixo', () => {
  const [, registro] = lerCsv(exportCsv([linha({ nome: 'a=b', erro: 'x - y' })]).slice(1));
  assert.equal(registro[2], 'a=b');
  assert.equal(registro[25], 'x - y');
});

test('REP-02: todo valor vai entre aspas, e as aspas internas são duplicadas', () => {
  const csv = exportCsv([linha({ nome: 'Diz "olá", tchau' })]);
  assert.ok(csv.includes('"Diz ""olá"", tchau"'));
  const [, registro] = lerCsv(csv.slice(1));
  assert.equal(registro[2], 'Diz "olá", tchau');
  for (const fisica of csv.slice(1).split('\r\n').filter(Boolean)) {
    assert.ok(fisica.startsWith('"') && fisica.endsWith('"'));
  }
});

test('REP-02: uma quebra de linha dentro de um valor não quebra o registro do CSV', () => {
  const registros = lerCsv(exportCsv([linha({ erro: 'linha 1\nlinha 2\r\nlinha 3' }), linha({ id: '2' })]).slice(1));
  assert.equal(registros.length, 3);
  assert.equal(registros[1].length, 26);
  assert.equal(registros[1][25], 'linha 1\nlinha 2\r\nlinha 3');
  assert.equal(registros[2][0], '2');
});

test('R8: campos fora das 23 colunas, como password e publicAccessRules, não entram no CSV', () => {
  const csv = exportCsv([linha({ password: 'segredo-123', publicAccessRules: [{ type: 'x' }] })]);
  assert.ok(!csv.includes('segredo-123'));
  assert.ok(!/password|publicAccessRules/.test(csv));
});

test('REP-01 (E6): "folhas de estilo com problema" vem logo depois de "módulos não encontrados", com a contagem da página', () => {
  const [cabecalho, primeira, segunda] = lerCsv(exportCsv([linha(), linha({ id: '2', folhas_estilo_com_problema: 0 })]).slice(1));
  const coluna = cabecalho.indexOf('folhas de estilo com problema');
  assert.equal(coluna, cabecalho.indexOf('módulos não encontrados') + 1);
  assert.equal(primeira[coluna], '3');
  assert.equal(segunda[coluna], '0');
});

test('REP-01 com a E1: "origem do layout", "caminho do layout" e "strings descartadas" vêm logo depois de "caminho do MD"', () => {
  const validada = linha({ estado_migracao: 'layout_validado', origem_layout: 'agente', arquivo_layout: 'data/layouts/pt-br/site-page-123.json',
    strings_descartadas: 0 });
  const [cabecalho, primeira, segunda] = lerCsv(exportCsv([validada, linha({ id: '2' })]).slice(1));
  const md = cabecalho.indexOf('caminho do MD');
  assert.deepEqual(cabecalho.slice(md + 1, md + 4), ['origem do layout', 'caminho do layout', 'strings descartadas']);
  assert.deepEqual(primeira.slice(md - 1, md + 4),
    ['layout_validado', 'data/markdown/pt-br/site-page-123.md', 'agente', 'data/layouts/pt-br/site-page-123.json', '0']);
  assert.deepEqual(segunda.slice(md + 1, md + 4), ['', '', '']);
});
