// Aprovação dos mapas (MAP-07, MAP-08, E1, ADR-012): só as linhas com aprovado = sim viram o module-map e o
// template-map. É tudo ou nada: com qualquer linha com erro, nenhum mapa sai. Puro: sem rede e sem disco.
import { createHash } from 'node:crypto';
import { CsvError, lerCsv } from './csv-io.js';
import { DESCARTAR, caminhosDoCatalogo, compativel } from './proposer.js';

export const ARQUIVOS = Object.freeze({
  modulos: 'mapa-modulos.csv', campos: 'mapa-campos.csv', templates: 'mapa-templates.csv',
});
const COLUNAS_EXIGIDAS = {
  modulos: ['modulo_legado', 'destino', 'aprovado'],
  campos: ['modulo_legado', 'campo_legado', 'tipo_legado', 'destino', 'aprovado'],
  templates: ['template_legado', 'destino', 'area', 'aprovado'],
};
const APROVADO_VALIDO = new Set(['sim', 'nao', '']);

// JSON com as chaves ordenadas: a mesma entrada dá sempre o mesmo texto e o mesmo hash.
export function ordenarChaves(valor) {
  if (Array.isArray(valor)) return valor.map(ordenarChaves);
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.keys(valor).sort().map((chave) => [chave, ordenarChaves(valor[chave])]));
}
export const jsonCanonico = (valor) => JSON.stringify(ordenarChaves(valor));
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

// O mapa com a versao = sha256 do conteúdo canônico (sem a própria versao).
function comVersao(chave, conteudo) {
  const ordenado = ordenarChaves(conteudo);
  return { versao: sha256(jsonCanonico({ [chave]: ordenado })), [chave]: ordenado };
}

// Lê os 3 CSVs. Um erro de leitura (CsvError) ou uma coluna que falta vira erro com o arquivo e a linha.
function lerTodos(csvs, erros) {
  const lidos = {};
  for (const [nome, arquivo] of Object.entries(ARQUIVOS)) {
    try {
      const { cabecalho, linhas } = lerCsv(csvs[nome] ?? '');
      const faltando = COLUNAS_EXIGIDAS[nome].filter((coluna) => !cabecalho.includes(coluna));
      if (faltando.length) erros.push({ arquivo, linha: 1, motivo: `coluna ausente: ${faltando.join(', ')}` });
      else lidos[nome] = linhas;
    } catch (erro) {
      if (!(erro instanceof CsvError)) throw erro;
      erros.push({ arquivo, linha: erro.linha, motivo: erro.message.replace(/^linha \d+: /, '') });
    }
  }
  return lidos;
}

// MAP-07: aprovado sem diferenciar maiúsculas e sem os espaços das pontas. MAP-08: outro valor é erro.
// Devolve só as linhas aprovadas.
function aprovadas(linhas, arquivo, erros) {
  return (linhas ?? []).filter((linha) => {
    const valor = linha.aprovado.trim().toLowerCase();
    if (APROVADO_VALIDO.has(valor)) return valor === 'sim';
    erros.push({ arquivo, linha: linha.numeroDaLinha, motivo: `aprovado inválido: ${JSON.stringify(linha.aprovado)}` });
    return false;
  });
}

function aprovarModulos(linhas, catalogo, erros) {
  const modulos = {};
  const invalidos = new Set();
  for (const linha of aprovadas(linhas, ARQUIVOS.modulos, erros)) {
    const destino = linha.destino.trim();
    const erro = (motivo) => {
      erros.push({ arquivo: ARQUIVOS.modulos, linha: linha.numeroDaLinha, motivo });
      invalidos.add(linha.modulo_legado);
    };
    if (destino === '') erro('destino vazio');
    else if (destino !== DESCARTAR && !catalogo.modulos.some((modulo) => modulo.caminho === destino)) {
      erro(`destino fora do catálogo: ${destino}`);
    } else modulos[linha.modulo_legado] = { destino, campos: {} };
  }
  return { modulos, invalidos };
}

// MAP-07: o campo aprovado só entra com a linha do módulo aprovada; senão é ignorado com aviso. Um campo de
// módulo com descartar também é ignorado: o módulo inteiro já sai do layout.
function aprovarCampos(linhas, catalogo, { modulos, invalidos }, erros, avisos) {
  for (const linha of aprovadas(linhas, ARQUIVOS.campos, erros)) {
    const { modulo_legado: modulo, campo_legado: campo, tipo_legado: tipoLegado } = linha;
    const onde = `${ARQUIVOS.campos} linha ${linha.numeroDaLinha}`;
    const erro = (motivo) => erros.push({ arquivo: ARQUIVOS.campos, linha: linha.numeroDaLinha, motivo });
    if (invalidos.has(modulo)) continue;
    const doModulo = modulos[modulo];
    if (!doModulo) {
      avisos.push(`${onde}: campo ${campo} aprovado sem o módulo ${modulo} aprovado; ignorado`);
      continue;
    }
    if (doModulo.destino === DESCARTAR) {
      avisos.push(`${onde}: campo ${campo} de módulo descartado; ignorado`);
      continue;
    }
    const destino = linha.destino.trim();
    if (destino === '') {
      erro('destino vazio');
      continue;
    }
    if (destino !== DESCARTAR) {
      const { campos } = catalogo.modulos.find((m) => m.caminho === doModulo.destino);
      const entrada = caminhosDoCatalogo(campos).find((c) => c.caminho === destino);
      if (!entrada) {
        erro(`campo inexistente: ${destino} em ${doModulo.destino}`);
        continue;
      }
      if (!compativel(campo, tipoLegado.trim(), entrada)) {
        erro(`tipo incompatível: ${campo} (${tipoLegado}) → ${destino} (${entrada.campo.tipo})`);
        continue;
      }
    }
    doModulo.campos[campo] = destino;
  }
}

// template-map: { destino, area }. A área é a do CSV, se preenchida, e senão a primeira do destino.
function aprovarTemplates(linhas, catalogo, erros) {
  const templates = {};
  for (const linha of aprovadas(linhas, ARQUIVOS.templates, erros)) {
    const destino = linha.destino.trim();
    const erro = (motivo) => erros.push({ arquivo: ARQUIVOS.templates, linha: linha.numeroDaLinha, motivo });
    const doCatalogo = catalogo.templates.find((template) => template.caminho === destino);
    if (destino === '') erro('destino vazio');
    else if (!doCatalogo) erro(`template fora do catálogo: ${destino}`);
    else {
      const area = linha.area.trim() || doCatalogo.areas[0];
      if (doCatalogo.areas.includes(area)) templates[linha.template_legado] = { destino, area };
      else erro(`área inexistente: ${area} em ${destino}`);
    }
  }
  return templates;
}

// csvs = { modulos, campos, templates } (o texto de cada CSV); catalogo = { modulos: [{ caminho, campos }],
// templates: [{ caminho, areas }] }. Devolve { moduleMap, templateMap, avisos } ou { erros: [{ arquivo,
// linha, motivo }] }, sem mapa nenhum.
export function aprovarMapas({ csvs, catalogo }) {
  const erros = [];
  const avisos = [];
  const lidos = lerTodos(csvs, erros);
  const modulos = aprovarModulos(lidos.modulos, catalogo, erros);
  aprovarCampos(lidos.campos, catalogo, modulos, erros, avisos);
  const templates = aprovarTemplates(lidos.templates, catalogo, erros);
  // Os erros na ordem dos arquivos e das linhas, como a pessoa corrige.
  const ordem = Object.values(ARQUIVOS);
  if (erros.length) return { erros: erros.sort((x, y) => ordem.indexOf(x.arquivo) - ordem.indexOf(y.arquivo) || x.linha - y.linha) };
  return {
    moduleMap: comVersao('modulos', modulos.modulos),
    templateMap: comVersao('templates', templates),
    avisos,
  };
}
