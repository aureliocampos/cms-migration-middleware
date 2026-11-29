// CSVs de mapa: leitura (MAP-09), escrita com a proteção da Fase 1 e mescla que preserva a revisão (MAP-06).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerCsv, escreverCsv, mesclarCsv, CsvError } from '../../src/maps/csv-io.js';

const BOM = '﻿';
const CABECALHO = ['modulo_legado', 'usos', 'destino', 'motivo', 'aprovado'];
// O motivo da primeira linha tem o separador dos dois tipos, aspas e uma quebra de linha.
const ESPERADAS = [
  { modulo_legado: 'antigo/modules/hero', usos: '12', destino: 'cortex/modules/banner', motivo: 'a, b; "c"\nd', aprovado: 'sim' },
  { modulo_legado: 'antigo/modules/cta', usos: '3', destino: '', motivo: 'sem candidato', aprovado: '' },
];

// Monta o mesmo conteúdo como o Excel salvaria: só o que precisa vai entre aspas, e a quebra dentro da
// célula é LF mesmo num arquivo CRLF.
function variante({ bom, separador, fimDeLinha }) {
  const linhas = [
    CABECALHO.join(separador),
    ['antigo/modules/hero', '12', 'cortex/modules/banner', '"a, b; ""c""\nd"', 'sim'].join(separador),
    ['antigo/modules/cta', '3', '', 'sem candidato', ''].join(separador),
  ];
  return (bom ? BOM : '') + linhas.join(fimDeLinha) + fimDeLinha;
}

const VARIANTES = [
  { bom: true, separador: ';', fimDeLinha: '\r\n' },
  { bom: false, separador: ',', fimDeLinha: '\n' },
  { bom: true, separador: ',', fimDeLinha: '\r\n' },
  { bom: false, separador: ';', fimDeLinha: '\n' },
];

for (const opcoes of VARIANTES) {
  test(`MAP-09: lê igual com BOM ${opcoes.bom ? 'sim' : 'não'}, separador ${opcoes.separador} e ${JSON.stringify(opcoes.fimDeLinha)}`, () => {
    const { cabecalho, linhas, separador } = lerCsv(variante(opcoes));
    assert.deepEqual(cabecalho, CABECALHO);
    assert.deepEqual(linhas, ESPERADAS);
    assert.equal(separador, opcoes.separador);
  });
}

test('MAP-09: o separador vem da primeira linha e não conta o que está entre aspas', () => {
  const { cabecalho, separador } = lerCsv('"a,b,c";d\r\n1;2\r\n');
  assert.equal(separador, ';');
  assert.deepEqual(cabecalho, ['a,b,c', 'd']);
});

test('MAP-08: uma linha com número errado de colunas gera um erro com o número da linha', () => {
  // A linha 2 tem uma quebra dentro das aspas: a numeração é por registro, como no Excel.
  const texto = 'a;b;c\r\n"1\r\nx";2;3\r\n4;5;6\r\n7;8\r\n';
  assert.throws(() => lerCsv(texto), (e) => e instanceof CsvError && e.linha === 4
    && e.message === 'linha 4: esperadas 3 colunas, encontradas 2');
  assert.throws(() => lerCsv('a,b\r\n1,2,3\r\n'), (e) => e instanceof CsvError && e.linha === 2);
});

test('MAP-08: cada linha lida guarda o número dela, fora das colunas', () => {
  const { linhas } = lerCsv('a;b\r\n"1\r\nx";2\r\n3;4\r\n');
  assert.deepEqual(linhas.map((linha) => linha.numeroDaLinha), [2, 3]);
  assert.deepEqual(Object.keys(linhas[0]), ['a', 'b']);
});

test('MAP-09: aspas sem fechamento geram um erro com o número da linha', () => {
  assert.throws(() => lerCsv('a,b\r\n1,2\r\n"3,4\r\n'), (e) => e instanceof CsvError && e.linha === 3
    && e.message === 'linha 3: aspas sem fechamento');
});

for (const separador of [',', ';']) {
  test(`MAP-09: escreverCsv → lerCsv devolve os mesmos valores com ${separador}, inclusive os que começam com =, +, - e @`, () => {
    const linhas = [
      { modulo_legado: '=HYPERLINK("http://x")', usos: '-1', destino: '+cortex', motivo: '@soma;\r\n"x", y', aprovado: 'sim' },
      { modulo_legado: 'antigo/modules/a', usos: '7', destino: '', motivo: '', aprovado: '' },
    ];
    const texto = escreverCsv(CABECALHO, linhas, separador);

    // Formato da Fase 1: BOM, todas as células entre aspas, CRLF e a proteção contra fórmula.
    assert.ok(texto.startsWith(`${BOM}"modulo_legado"${separador}"usos"`));
    assert.ok(texto.includes(`"'=HYPERLINK(""http://x"")"${separador}"'-1"${separador}"'+cortex"${separador}"'@soma;`));
    assert.ok(texto.endsWith(`"antigo/modules/a"${separador}"7"${separador}""${separador}""${separador}""\r\n`));

    const lido = lerCsv(texto);
    assert.deepEqual(lido.cabecalho, CABECALHO);
    assert.deepEqual(lido.linhas, linhas);
    assert.equal(lido.separador, separador);
  });
}

test('MAP-06: a mescla mantém destino e aprovado editados, atualiza o resto, põe as novas no fim e zera os usos das que saíram', () => {
  const existente = {
    cabecalho: CABECALHO,
    linhas: [
      { modulo_legado: 'antigo/modules/b', usos: '5', destino: 'cortex/modules/editado', motivo: 'pontuação 0,40', aprovado: 'sim' },
      { modulo_legado: 'antigo/modules/saiu', usos: '9', destino: 'descartar', motivo: 'só configuração', aprovado: 'sim' },
      { modulo_legado: 'antigo/modules/a', usos: '2', destino: '', motivo: 'sem candidato', aprovado: 'nao' },
    ],
  };
  const proposto = {
    cabecalho: CABECALHO,
    linhas: [
      { modulo_legado: 'antigo/modules/novo', usos: 50, destino: 'cortex/modules/x', motivo: 'pontuação 0,90', aprovado: '' },
      { modulo_legado: 'antigo/modules/a', usos: 8, destino: 'cortex/modules/y', motivo: 'pontuação 0,50', aprovado: '' },
      { modulo_legado: 'antigo/modules/b', usos: 6, destino: 'cortex/modules/proposto', motivo: 'pontuação 0,45', aprovado: '' },
      { modulo_legado: 'antigo/modules/outro', usos: 1, destino: '', motivo: 'sem candidato', aprovado: '' },
    ],
  };

  const { cabecalho, linhas } = mesclarCsv(existente, proposto, { chave: 'modulo_legado', colunasDaPessoa: ['destino', 'aprovado'] });

  assert.deepEqual(cabecalho, CABECALHO);
  assert.deepEqual(linhas, [
    { modulo_legado: 'antigo/modules/b', usos: 6, destino: 'cortex/modules/editado', motivo: 'pontuação 0,45', aprovado: 'sim' },
    { modulo_legado: 'antigo/modules/saiu', usos: '0', destino: 'descartar', motivo: 'só configuração', aprovado: 'sim' },
    { modulo_legado: 'antigo/modules/a', usos: 8, destino: '', motivo: 'pontuação 0,50', aprovado: 'nao' },
    { modulo_legado: 'antigo/modules/novo', usos: 50, destino: 'cortex/modules/x', motivo: 'pontuação 0,90', aprovado: '' },
    { modulo_legado: 'antigo/modules/outro', usos: 1, destino: '', motivo: 'sem candidato', aprovado: '' },
  ]);
});

test('MAP-06: a mescla aceita uma chave de duas colunas (mapa-campos) e zera a coluna de uso pedida', () => {
  const cab = ['modulo_legado', 'campo_legado', 'blocos', 'destino', 'aprovado'];
  const existente = {
    cabecalho: cab,
    linhas: [
      { modulo_legado: 'm', campo_legado: 'titulo', blocos: '4', destino: 'heading', aprovado: 'sim' },
      { modulo_legado: 'm', campo_legado: 'cor', blocos: '4', destino: 'descartar', aprovado: 'sim' },
    ],
  };
  const proposto = {
    cabecalho: cab,
    linhas: [
      { modulo_legado: 'm', campo_legado: 'titulo', blocos: 7, destino: 'title', aprovado: '' },
      { modulo_legado: 'n', campo_legado: 'titulo', blocos: 1, destino: '', aprovado: '' },
    ],
  };

  const { linhas } = mesclarCsv(existente, proposto, {
    chave: ['modulo_legado', 'campo_legado'], colunasDaPessoa: ['destino', 'aprovado'], colunasDeUso: ['blocos'],
  });

  assert.deepEqual(linhas, [
    { modulo_legado: 'm', campo_legado: 'titulo', blocos: 7, destino: 'heading', aprovado: 'sim' },
    { modulo_legado: 'm', campo_legado: 'cor', blocos: '0', destino: 'descartar', aprovado: 'sim' },
    { modulo_legado: 'n', campo_legado: 'titulo', blocos: 1, destino: '', aprovado: '' },
  ]);
});
