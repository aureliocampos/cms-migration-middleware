// Montador do layout a partir do plano (LAY-05, LAY-06, A6). Puro: sem rede e sem disco. O mapa e o agente
// usam o mesmo montador (E1): o conteúdo sempre vem dos campos do bloco do MD, nunca do plano.
//
// Layout = { pagina: { tipo, id }, templatePath, layoutSections: { <área>: seção }, origens }:
// - layoutSections tem uma chave só, a área drag and drop do template de destino. A seção é um nó cell com
//   as linhas das seções antigas, na ordem do MD, e depois uma linha de w = 12 por bloco de widgets e
//   widgetContainers, também na ordem do MD (A6);
// - origens = { <caminho_no_json do bloco>: [<caminho do nó de módulo no layout>] }, no mesmo formato de
//   caminho do content-parser. A VAL-04 confere cada bloco só contra os módulos que vieram dele.
//
// A6 com a E3: a grade é refeita pelos caminhos dos blocos (seção, linhas, colunas e células na mesma
// ordem), e cada coluna e célula leva o w e o x do seu nó na geometria do JSON bruto (geometria.js). Uma
// coluna que fica sem módulo (sem bloco no MD, descartar, omitir) sai da linha, e as outras mantêm o w e o
// x; a soma pode ficar abaixo de 12, o que a VAL-05 aceita. Uma linha em que alguma coluna não tem w e x
// numéricos na geometria (bruto num formato inesperado, ou sem geometria) divide as 12 posições em partes
// iguais, com a sobra na última.
import { ordenarChaves } from '../maps/approve.js';
import { COPIAR, lerValores, partesDoCaminho } from './plan.js';

const LARGURA = 12;
const ESTRUTURA_EM_GRADE = 'layoutSections';
const SEGMENTO_SIMPLES = /^[A-Za-z0-9_$-]+$/;
const CHAVE_NUMERICA = /^\d+$/;
const TOKEN = /\.([A-Za-z0-9_$-]+)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]/y;
// Segurança: um caminho de destino nunca escreve no protótipo de um objeto.
const CHAVES_PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);

// O formato de caminho do content-parser: [i] para índice, .chave para chave simples, ["chave"] para as outras.
export const segmento = (chave) => (typeof chave === 'number' ? `[${chave}]`
  : SEGMENTO_SIMPLES.test(chave) ? `.${chave}` : `[${JSON.stringify(chave)}]`);

// As partes de um caminho no formato do content-parser: layoutSections.dnd_area.rows[0].1 →
// ['layoutSections', 'dnd_area', 'rows', 0, '1'] (o índice de lista vira número). null se não é desse formato.
export function partesDoCaminhoNoJson(caminho) {
  const primeira = /^[A-Za-z0-9_$-]+/.exec(caminho);
  if (!primeira) return null;
  const partes = [primeira[0]];
  TOKEN.lastIndex = primeira[0].length;
  while (TOKEN.lastIndex < caminho.length) {
    const inicio = TOKEN.lastIndex;
    const token = TOKEN.exec(caminho);
    if (!token || token.index !== inicio) return null;
    partes.push(token[1] ?? (token[2] !== undefined ? Number(token[2]) : JSON.parse(token[3])));
  }
  return partes;
}

// O valor num caminho do content-parser a partir de uma raiz que tem a primeira parte como chave.
export function valorNoCaminho(raiz, caminho) {
  const partes = partesDoCaminhoNoJson(caminho);
  if (partes === null) return undefined;
  let atual = raiz;
  for (const parte of partes) {
    if (atual === null || typeof atual !== 'object' || !Object.hasOwn(atual, parte)) return undefined;
    atual = atual[parte];
  }
  return atual;
}

// Grava o valor no caminho de destino (com "[]" para item de lista), criando os grupos e as listas. Os
// índices são os do item de origem, na ordem dos "[]" (itens[1].titulo → cards[1].titulo).
function gravar(raiz, caminho, indices, valor) {
  const partes = partesDoCaminho(caminho);
  let atual = raiz;
  let indice = 0;
  for (const [p, parte] of partes.entries()) {
    const chave = parte === '[]' ? indices[indice++] : parte;
    if (CHAVES_PROIBIDAS.has(chave)) throw new Error(`Caminho de destino inválido: ${caminho}`);
    if (p === partes.length - 1) {
      atual[chave] = valor;
      return;
    }
    const vazio = partes[p + 1] === '[]' ? [] : {};
    if (atual[chave] === null || typeof atual[chave] !== 'object') atual[chave] = vazio;
    atual = atual[chave];
  }
}

// Nome estável de um módulo gerado: o bloco de origem (ordem no MD) e o índice do módulo.
const nomeDoModulo = (bloco, indice) => `modulo-${bloco.ordem}-${indice + 1}`;

// Só as chaves com valor, para não gravar undefined.
const semIndefinidos = (objeto) => Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined));

// Os nós de módulo de um bloco, pela entrada do plano (decisão do orquestrador para o formato do nó):
// - copiar de layoutSections: o nó original (type, name, label e params = os campos);
// - copiar de widgets e widgetContainers: um custom_widget com os campos e o path original;
// - módulos: um custom_widget por módulo, com params.path = "/" + caminho no tema novo e os valores levados
//   do caminho de origem para o de destino, item a item;
// - descartar e omitir: nenhum nó.
function nosDoBloco(bloco, modulos) {
  const campos = ehObjeto(bloco.campos) ? bloco.campos : {};
  if (modulos === COPIAR) {
    if (bloco.estrutura === ESTRUTURA_EM_GRADE) {
      const { type, name, label } = bloco.modulo ?? {};
      return [semIndefinidos({ type: type ?? 'custom_widget', name, label, params: structuredClone(campos) })];
    }
    const params = structuredClone(campos);
    if (bloco.modulo?.path !== undefined) params.path = bloco.modulo.path;
    return [{ type: 'custom_widget', name: bloco.modulo?.name ?? nomeDoModulo(bloco, 0), params }];
  }
  if (!Array.isArray(modulos)) return [];
  return modulos.map(({ modulo, campos: deCampos = [], valores = [] }, i) => {
    const params = {};
    for (const { destino, origem } of deCampos) {
      for (const { indices, valor } of lerValores(campos, origem)) gravar(params, destino, indices, structuredClone(valor));
    }
    for (const { destino, valor_json: valorJson } of valores) gravar(params, destino, [], JSON.parse(valorJson));
    params.path = `/${modulo}`;
    return { type: 'custom_widget', name: nomeDoModulo(bloco, i), params };
  });
}

// Um bloco que virou mais de um módulo vira uma célula com linhas internas de coluna única, uma por módulo.
function juntar(nos) {
  if (nos.length <= 1) return nos[0] ?? null;
  return { type: 'cell', params: {}, rows: nos.map((no) => ({ 0: Object.assign(no, { w: LARGURA, x: 0 }) })) };
}

// Esqueleto da grade: um nó por caminho (o caminho no JSON bruto, no formato do content-parser), com os
// filhos pela parte seguinte do caminho e o bloco que está nele.
const novoEsqueleto = (caminho) => ({ caminho, filhos: new Map(), bloco: null });
function filho(esqueleto, parte) {
  if (!esqueleto.filhos.has(parte)) esqueleto.filhos.set(parte, novoEsqueleto(esqueleto.caminho + segmento(parte)));
  return esqueleto.filhos.get(parte);
}
const numericas = (esqueleto) => [...esqueleto.filhos.keys()].filter((chave) => typeof chave === 'string' && CHAVE_NUMERICA.test(chave))
  .sort((a, b) => Number(a) - Number(b));
const indices = (esqueleto) => (esqueleto ? [...esqueleto.filhos.keys()].filter((chave) => typeof chave === 'number').sort((a, b) => a - b) : []);

function montarGrade(nosDe, geometria) {
  // E3: o w e o x do nó na geometria do JSON bruto, ou null quando ela não traz os dois como números.
  const original = (esqueleto) => {
    const { w, x } = valorNoCaminho(geometria, esqueleto.caminho) ?? {};
    return Number.isFinite(w) && Number.isFinite(x) ? { w, x } : null;
  };
  // Uma linha: as colunas (chaves numéricas) que ficaram com algum nó, com o w e o x originais (A6 com a E3).
  function linha(esqueleto) {
    const colunas = numericas(esqueleto).map((chave) => esqueleto.filhos.get(chave))
      .map((coluna) => ({ no: no(coluna), posicao: original(coluna) })).filter(({ no: coluna }) => coluna);
    if (colunas.length === 0) return null;
    if (colunas.every(({ posicao }) => posicao)) {
      return Object.fromEntries(colunas.map(({ no: coluna, posicao }, i) => [String(i), Object.assign(coluna, posicao)]));
    }
    const largura = Math.max(1, Math.floor(LARGURA / colunas.length));
    let x = 0;
    return Object.fromEntries(colunas.map(({ no: coluna }, i) => {
      const w = i === colunas.length - 1 ? Math.max(1, LARGURA - x) : largura;
      Object.assign(coluna, { w, x });
      x += w;
      return [String(i), coluna];
    }));
  }
  // As linhas de um nó: as de rows e, num formato inesperado, as chaves numéricas do próprio nó como uma linha.
  const linhas = (esqueleto) => [
    ...indices(esqueleto.filhos.get('rows')).map((i) => linha(esqueleto.filhos.get('rows').filhos.get(i))),
    ...(numericas(esqueleto).length ? [linha(esqueleto)] : []),
  ].filter(Boolean);
  // Um nó: os módulos do bloco que está nele (se há um) e os nós abaixo dele, em rows e em cells.
  function no(esqueleto) {
    const deLinhas = linhas(esqueleto);
    const celulas = indices(esqueleto.filhos.get('cells')).map((i) => esqueleto.filhos.get('cells').filhos.get(i))
      .map((celula) => {
        const resultado = no(celula);
        const posicao = resultado && original(celula);
        return posicao ? Object.assign(resultado, posicao) : resultado;
      }).filter(Boolean);
    let resultado = esqueleto.bloco ? juntar(nosDe(esqueleto.bloco)) : null;
    if (resultado === null && deLinhas.length === 0 && celulas.length === 0) return null;
    resultado ??= { type: 'cell', params: {} };
    if (deLinhas.length) resultado.rows = [...(resultado.rows ?? []), ...deLinhas];
    if (celulas.length) resultado.cells = celulas;
    return resultado;
  }
  // As linhas de uma seção antiga: as dela, ou, se a própria seção é um bloco, uma linha com ele.
  const linhasDaSecao = (esqueleto) => {
    if (!esqueleto.bloco && !esqueleto.filhos.has('cells')) return linhas(esqueleto);
    const unico = no(esqueleto);
    return unico ? [{ 0: Object.assign(unico, { w: LARGURA, x: 0 }) }] : [];
  };
  return { linhasDaSecao };
}

// Os caminhos de cada nó de módulo no layout, pela marca que o montador deixou neles.
function caminhosDasOrigens(layoutSections, origemDe) {
  const origens = {};
  const percorrer = (valor, caminho) => {
    if (valor === null || typeof valor !== 'object') return;
    if (origemDe.has(valor)) (origens[origemDe.get(valor)] ??= []).push(caminho);
    const entradas = Array.isArray(valor) ? valor.map((item, i) => [i, item]) : Object.entries(valor);
    for (const [chave, item] of entradas) if (chave !== 'params') percorrer(item, caminho + segmento(chave));
  };
  percorrer(layoutSections, 'layoutSections');
  return origens;
}

// pagina = { tipo, id }; blocos = saída de identificarBlocos (na ordem do MD); plano = { blocos: [{ origem,
// modulos }] } (plan.js); template = { caminho, area } do template-map; geometria = geometriaDaPagina do
// JSON bruto (E3). Da geometria só saem números (w e x): nenhuma string do bruto entra no layout.
export function montarLayout({ pagina, blocos, plano, template, geometria = {} }) {
  const doPlano = new Map(plano.blocos.map(({ origem, modulos }) => [origem, modulos]));
  const origemDe = new WeakMap();
  const nosDe = (bloco) => {
    const nos = nosDoBloco(bloco, doPlano.get(bloco.caminho_no_json));
    for (const no of nos) origemDe.set(no, bloco.caminho_no_json);
    return nos;
  };

  // A6: os blocos de layoutSections no esqueleto da grade, por seção, na ordem do MD.
  const secoes = new Map();
  for (const { bloco } of blocos) {
    if (bloco.estrutura !== ESTRUTURA_EM_GRADE) continue;
    const [, nomeDaSecao, ...resto] = partesDoCaminhoNoJson(bloco.caminho_no_json) ?? [];
    if (nomeDaSecao === undefined) continue;
    if (!secoes.has(nomeDaSecao)) secoes.set(nomeDaSecao, novoEsqueleto(`${ESTRUTURA_EM_GRADE}${segmento(nomeDaSecao)}`));
    let esqueleto = secoes.get(nomeDaSecao);
    for (const parte of resto) esqueleto = filho(esqueleto, parte);
    esqueleto.bloco = bloco;
  }
  const { linhasDaSecao } = montarGrade(nosDe, geometria);
  const rows = [...secoes.values()].flatMap(linhasDaSecao);
  // A6: cada bloco de widgets e widgetContainers vira uma linha de coluna única, depois da grade.
  for (const { bloco } of blocos) {
    if (bloco.estrutura === ESTRUTURA_EM_GRADE) continue;
    const no = juntar(nosDe(bloco));
    if (no) rows.push({ 0: Object.assign(no, { w: LARGURA, x: 0 }) });
  }
  const layoutSections = { [template.area]: { type: 'cell', name: template.area, params: {}, rows, w: LARGURA, x: 0 } };
  return {
    pagina: { tipo: pagina.tipo, id: String(pagina.id) },
    templatePath: template.caminho,
    layoutSections,
    origens: caminhosDasOrigens(layoutSections, origemDe),
  };
}

// LAY-06: o JSON com as chaves ordenadas e indentado. A mesma entrada dá sempre os mesmos bytes.
export const serializarLayout = (layout) => `${JSON.stringify(ordenarChaves(layout), null, 2)}\n`;
