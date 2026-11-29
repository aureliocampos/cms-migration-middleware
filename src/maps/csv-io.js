// Leitura, escrita e mescla dos CSVs de mapa (MAP-06, MAP-09, ADR-012). Na escrita, o formato é o do CSV
// da Fase 1: BOM, CRLF, todas as células entre aspas e a proteção contra fórmula da celula.
import { celula } from '../report/export-csv.js';

const BOM = '﻿';
const SEPARADORES = [',', ';'];

// A celula põe ' antes de um valor que começa com =, +, -, @, tab ou CR. Na leitura, esse ' sai,
// para que escrever e ler devolva o mesmo valor.
const PROTECAO_DE_FORMULA = /^'(?=[=+\-@\t\r])/;

export class CsvError extends Error {
  constructor(linha, mensagem) {
    super(`linha ${linha}: ${mensagem}`);
    this.name = 'CsvError';
    this.linha = linha;
  }
}

// MAP-09: o separador é o que aparece mais vezes fora de aspas na primeira linha. Empate (ou nenhum): vírgula.
function detectarSeparador(texto) {
  const contagem = { ',': 0, ';': 0 };
  let emAspas = false;
  for (const c of texto) {
    if (c === '"') emAspas = !emAspas;
    else if (!emAspas && (c === '\n' || c === '\r')) break;
    else if (!emAspas && Object.hasOwn(contagem, c)) contagem[c] += 1;
  }
  return contagem[';'] > contagem[','] ? ';' : ',';
}

// RFC 4180, com CRLF ou LF. Um campo entre aspas pode ter o separador, "" e quebras de linha.
// Devolve cada registro com o número da linha dele (1 = cabeçalho), como o Excel numera.
function registros(texto, separador) {
  const resultado = [];
  let registro = [];
  let campo = '';
  let emAspas = false;
  let i = 0;
  const fecharRegistro = () => {
    registro.push(campo);
    resultado.push(registro);
    registro = [];
    campo = '';
  };
  while (i < texto.length) {
    const c = texto[i];
    if (emAspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
      if (c === '"') emAspas = false;
      else campo += c;
      i += 1;
      continue;
    }
    if (c === '"' && campo === '') emAspas = true;
    else if (c === separador) { registro.push(campo); campo = ''; }
    else if (c === '\n') fecharRegistro();
    else if (!(c === '\r' && texto[i + 1] === '\n')) campo += c;
    i += 1;
  }
  if (emAspas) throw new CsvError(resultado.length + 1, 'aspas sem fechamento');
  if (campo !== '' || registro.length > 0) fecharRegistro();
  return resultado.map((valores, indice) => ({ numero: indice + 1, valores }));
}

const linhaEmBranco = (valores) => valores.length === 1 && valores[0] === '';

// lerCsv(texto): { cabecalho, linhas, separador }. Cada linha é um objeto { coluna: valor }, com o número
// da linha em numeroDaLinha não enumerável (MAP-08 usa no erro). Linhas em branco são ignoradas.
export function lerCsv(texto) {
  const semBom = texto.startsWith(BOM) ? texto.slice(BOM.length) : texto;
  const separador = detectarSeparador(semBom);
  const [primeiro, ...resto] = registros(semBom, separador);
  if (!primeiro) return { cabecalho: [], linhas: [], separador };
  const cabecalho = primeiro.valores;
  const linhas = [];
  for (const { numero, valores } of resto) {
    if (linhaEmBranco(valores)) continue;
    if (valores.length !== cabecalho.length) {
      throw new CsvError(numero, `esperadas ${cabecalho.length} colunas, encontradas ${valores.length}`);
    }
    const linha = Object.fromEntries(cabecalho.map((coluna, j) => [coluna, valores[j].replace(PROTECAO_DE_FORMULA, '')]));
    Object.defineProperty(linha, 'numeroDaLinha', { value: numero, enumerable: false });
    linhas.push(linha);
  }
  return { cabecalho, linhas, separador };
}

// linhas = objetos { coluna: valor }; só as colunas do cabeçalho entram, na ordem dele.
export function escreverCsv(cabecalho, linhas, separador = ',') {
  const registro = (valores) => `${valores.map(celula).join(separador)}\r\n`;
  return BOM + registro(cabecalho) + linhas.map((linha) => registro(cabecalho.map((coluna) => linha[coluna]))).join('');
}

// MAP-06 (A13): a revisão da pessoa não se perde numa nova execução.
// - linha cuja chave já existia: as colunasDaPessoa ficam como estavam, e as outras vêm da proposta;
// - linha nova: vai para o fim, na ordem da proposta;
// - linha que saiu do escopo: fica como estava, com as colunasDeUso = 0.
// chave = o nome de uma coluna ou uma lista delas (mapa-campos: módulo e campo). O cabeçalho é o da proposta.
export function mesclarCsv(existente, proposto, { chave, colunasDaPessoa, colunasDeUso = ['usos'] }) {
  const colunasDaChave = Array.isArray(chave) ? chave : [chave];
  const chaveDe = (linha) => JSON.stringify(colunasDaChave.map((coluna) => linha[coluna] ?? ''));
  const propostas = new Map(proposto.linhas.map((linha) => [chaveDe(linha), linha]));
  const { cabecalho } = proposto;
  const comCabecalho = (linha) => Object.fromEntries(cabecalho.map((coluna) => [coluna, linha[coluna] ?? '']));

  const vistas = new Set();
  const linhas = existente.linhas.map((antiga) => {
    const k = chaveDe(antiga);
    const nova = propostas.get(k);
    if (!nova) {
      const zeradas = Object.fromEntries(colunasDeUso.filter((coluna) => cabecalho.includes(coluna)).map((coluna) => [coluna, '0']));
      return comCabecalho({ ...antiga, ...zeradas });
    }
    vistas.add(k);
    const daPessoa = Object.fromEntries(colunasDaPessoa.filter((coluna) => Object.hasOwn(antiga, coluna))
      .map((coluna) => [coluna, antiga[coluna]]));
    return comCabecalho({ ...nova, ...daPessoa });
  });
  for (const nova of proposto.linhas) {
    if (!vistas.has(chaveDe(nova))) linhas.push(comCabecalho(nova));
  }
  return { cabecalho, linhas };
}
