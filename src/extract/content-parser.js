// Parser das três estruturas de conteúdo da página (PAR-01 a PAR-04). Puro: sem rede, sem disco,
// e a mesma entrada dá sempre a mesma saída.
//
// Bloco = { estrutura, ordem, caminho_no_json, modulo: { path?, module_id?, type?, name?, label? }, campos }
// - ordem: 1, 2, 3… na lista única (layoutSections, depois widgets, depois widgetContainers);
// - modulo: só as chaves que existem na página, com o valor original;
// - campos: cópia do params ou do body original (ou do objeto inteiro, num formato inesperado).

const ESTRUTURAS = ['layoutSections', 'widgets', 'widgetContainers'];
const SEGMENTO_SIMPLES = /^[A-Za-z0-9_$-]+$/;
const CHAVE_NUMERICA = /^\d+$/;
const CONTEINERES_LAYOUT = ['rows', 'cells'];

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const vazio = (valor) => valor === undefined || valor === null
  || (Array.isArray(valor) ? valor.length === 0 : ehObjeto(valor) && Object.keys(valor).length === 0);

// O caminho exato até o nó. Uma chave com espaço ou ponto vai entre colchetes, para não ficar ambígua.
const segmento = (chave) => (typeof chave === 'number' ? `[${chave}]`
  : SEGMENTO_SIMPLES.test(chave) ? `.${chave}` : `[${JSON.stringify(chave)}]`);

function referencia(pares) {
  const modulo = {};
  for (const [chave, valor] of pares) if (valor !== undefined && valor !== null) modulo[chave] = valor;
  return modulo;
}

// PAR-03: primeiro as entradas com order (numérico), na ordem dele; depois as outras, pela chave.
// Chaves de texto comparadas por código (determinístico, sem depender do locale do sistema).
function compararChaves(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function ordenarEntradas(colecao) {
  const entradas = Array.isArray(colecao) ? colecao.map((valor, i) => [i, valor]) : Object.entries(colecao);
  const ordemDe = ([, valor]) => (Number.isFinite(valor?.order) ? valor.order : null);
  return entradas.sort((a, b) => {
    const [oa, ob] = [ordemDe(a), ordemDe(b)];
    if (oa !== null && ob !== null && oa !== ob) return oa - ob;
    if ((oa === null) !== (ob === null)) return oa === null ? 1 : -1;
    return compararChaves(a[0], b[0]);
  });
}

// PAR-01 (E8): um nó com params (objeto) é um bloco quando o type é diferente de cell ou quando os
// params trazem path ou module_id (um módulo, mesmo com type: cell). Sem isso, o cell é só contêiner.
const presente = (valor) => valor !== undefined && valor !== null;
const ehBlocoDeLayout = (no) => ehObjeto(no.params)
  && (no.type !== 'cell' || presente(no.params.path) || presente(no.params.module_id));

// PAR-02: profundidade primeiro, sem limite. Linhas, células e seções são contêineres: a descida
// segue nas chaves numéricas (como número), em rows e em cells, também abaixo de um bloco.
function blocosDeLayout(secoes, emitir) {
  function percorrer(no, caminho) {
    if (Array.isArray(no)) {
      no.forEach((item, i) => percorrer(item, caminho + segmento(i)));
      return;
    }
    if (!ehObjeto(no)) return;
    if (ehBlocoDeLayout(no)) {
      emitir('layoutSections', caminho, referencia([
        ['path', no.params.path], ['module_id', no.params.module_id], ['type', no.type], ['name', no.name], ['label', no.label],
      ]), no.params);
    }
    const numericas = Object.keys(no).filter((chave) => CHAVE_NUMERICA.test(chave)).sort((a, b) => Number(a) - Number(b));
    for (const chave of numericas) percorrer(no[chave], `${caminho}.${chave}`);
    for (const chave of CONTEINERES_LAYOUT) if (Object.hasOwn(no, chave)) percorrer(no[chave], caminho + segmento(chave));
  }
  if (!ehObjeto(secoes)) return;
  for (const [nome, secao] of Object.entries(secoes)) percorrer(secao, `layoutSections${segmento(nome)}`);
}

// Regra dos widgets (E8): campos = body ou, sem body, params; a referência vem de module_id (da
// entrada, do body ou dos params), path (do body ou dos params), type, name e label. Uma entrada que
// não é objeto vira bloco com o valor original.
function emitirWidget(estrutura, entrada, caminho, emitir) {
  if (!ehObjeto(entrada)) {
    emitir(estrutura, caminho, {}, entrada);
    return;
  }
  emitir(estrutura, caminho, referencia([
    ['path', entrada.body?.path ?? entrada.params?.path],
    ['module_id', entrada.module_id ?? entrada.body?.module_id ?? entrada.params?.module_id],
    ['type', entrada.type], ['name', entrada.name], ['label', entrada.label],
  ]), entrada.body ?? entrada.params ?? null);
}

function blocosDeWidgets(widgets, emitir) {
  if (!ehObjeto(widgets)) return;
  for (const [nome, entrada] of ordenarEntradas(widgets)) emitirWidget('widgets', entrada, `widgets${segmento(nome)}`, emitir);
}

// R3: o formato real de widgetContainers não é conhecido. Os itens de <contêiner>.widgets (array ou
// objeto) seguem a regra dos widgets; qualquer outro formato vira um bloco com o objeto inteiro.
function blocosDeContainers(containers, emitir) {
  if (!ehObjeto(containers)) {
    emitir('widgetContainers', 'widgetContainers', {}, containers);
    return;
  }
  for (const [nome, container] of ordenarEntradas(containers)) {
    const caminho = `widgetContainers${segmento(nome)}`;
    const itens = container?.widgets;
    if (Array.isArray(itens) || ehObjeto(itens)) {
      for (const [chave, entrada] of ordenarEntradas(itens)) {
        emitirWidget('widgetContainers', entrada, `${caminho}.widgets${segmento(chave)}`, emitir);
      }
    } else {
      emitir('widgetContainers', caminho, {}, container);
    }
  }
}

const LEITORES = { layoutSections: blocosDeLayout, widgets: blocosDeWidgets, widgetContainers: blocosDeContainers };

export function parseContent(pagina) {
  const blocos = [];
  // campos é uma cópia: quem usa o bloco não consegue alterar a página original.
  const emitir = (estrutura, caminho, modulo, campos) => blocos.push({
    estrutura, ordem: blocos.length + 1, caminho_no_json: caminho, modulo, campos: structuredClone(campos),
  });
  for (const estrutura of ESTRUTURAS) {
    // PAR-04: ausente, null ou vazia → nenhum bloco, sem erro.
    if (!vazio(pagina?.[estrutura])) LEITORES[estrutura](pagina[estrutura], emitir);
  }
  return blocos;
}
