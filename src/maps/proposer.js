// Proposta de destino dos módulos, campos e templates legados (MAP-03 a MAP-05, A12, E1). Por script e sem
// IA: pela semelhança do nome e dos campos. É só proposta: a pessoa revisa e aprova no CSV (ADR-012).
import { temaDe } from '../extract/dependencies.js';
import { TIPOS } from './observed-fields.js';

export const LIMITE = 0.35;
export const DESCARTAR = 'descartar';
export const MOTIVOS = Object.freeze({
  SEM_CANDIDATO: 'sem candidato',
  SEM_CAMPO: 'sem campo compatível',
  SO_CONFIGURACAO: 'só configuração',
  MODULO_DESCARTADO: 'módulo com descartar proposto',
});

export const COLUNAS_MODULOS = ['modulo_legado', 'tema', 'usos', 'paginas', 'destino', 'pontuacao', 'motivo', 'aprovado'];
export const COLUNAS_CAMPOS = ['modulo_legado', 'campo_legado', 'tipo_legado', 'blocos', 'exemplo', 'destino', 'tipo_destino',
  'motivo', 'aprovado'];

// Design: os tokens saem de separar por -, _, / e espaço, em minúsculas, sem module, modules, sections nem o tema.
const PALAVRAS_DO_CAMINHO = new Set(['module', 'modules', 'sections']);
const SEPARADORES = /[-_/\s]+/;
// Nos campos, o "." do grupo e o "[]" da lista também separam.
const SEPARADORES_DE_CAMPO = /[-_.\s[\]]+/;
const TAMANHO_DO_EXEMPLO = 60;

// Design (compatibilidade legado → catálogo). config → choice depende dos valores; lista → occurrence.
const COMPATIVEIS = {
  [TIPOS.TEXTO]: ['text', 'richtext', 'html', 'email', 'url'],
  [TIPOS.HTML]: ['richtext', 'html'],
  [TIPOS.IMAGEM]: ['image', 'backgroundimage'],
  [TIPOS.LINK]: ['link', 'url'],
  [TIPOS.NUMERO]: ['number'],
  [TIPOS.BOOLEANO]: ['boolean'],
  [TIPOS.COR]: ['color'],
  [TIPOS.CONFIG]: ['choice', 'text', 'alignment'],
  [TIPOS.GRUPO]: ['group'],
};
const SO_CONFIGURACAO = new Set([TIPOS.CONFIG, TIPOS.COR]);
const CONTEINERES = new Set([TIPOS.GRUPO, TIPOS.LISTA]);

const tokens = (texto, separadores, removidos = new Set()) => new Set(String(texto).toLowerCase().split(separadores)
  .filter((token) => token !== '' && !removidos.has(token)));

export function jaccard(a, b) {
  const uniao = new Set([...a, ...b]);
  if (uniao.size === 0) return 0;
  let comuns = 0;
  for (const token of a) if (b.has(token)) comuns += 1;
  return comuns / uniao.size;
}

export const tokensDoModulo = (caminho) => tokens(caminho, SEPARADORES, new Set([...PALAVRAS_DO_CAMINHO, temaDe(caminho)]));
const tokensDoCampo = (caminho) => tokens(caminho, SEPARADORES_DE_CAMPO);
const listasNoCaminho = (caminho) => caminho.split('[]').length - 1;
const formatar = (numero) => numero.toFixed(2);

// Os campos do catálogo como caminhos, na ordem do fields (pré-ordem): o grupo abre em "grupo.filho"; um
// campo com occurrence é a lista ("cards") e o item dela ("cards[]", com os filhos em "cards[].filho").
export function caminhosDoCatalogo(campos, prefixo = '', saida = []) {
  for (const campo of campos ?? []) {
    const caminho = `${prefixo}${campo.nome}`;
    saida.push({ caminho, campo });
    const item = campo.repetidor ? `${caminho}[]` : null;
    if (item) saida.push({ caminho: item, campo: { ...campo, repetidor: null } });
    if (campo.tipo === 'group') caminhosDoCatalogo(campo.filhos, `${item ?? caminho}.`, saida);
  }
  return saida;
}

// Compatibilidade de tipo e de estrutura: o número de [] tem de bater dos dois lados (LAY-04). valores =
// os valores observados de um campo config; sem eles (null), o choice é aceito e a VAL-03 confere depois.
export function compativel(caminhoLegado, tipoLegado, { caminho, campo }, valores = null) {
  if (listasNoCaminho(caminhoLegado) !== listasNoCaminho(caminho)) return false;
  if (tipoLegado === TIPOS.LISTA) return campo.repetidor !== null && campo.repetidor !== undefined;
  if (campo.repetidor) return false;
  if (!(COMPATIVEIS[tipoLegado] ?? []).includes(campo.tipo)) return false;
  if (tipoLegado === TIPOS.CONFIG && campo.tipo === 'choice' && valores !== null) {
    return valores.every((valor) => (campo.opcoes ?? []).includes(valor));
  }
  return true;
}

// O campo do catálogo para um campo observado: compatível e de nome parecido (Jaccard > 0). Vence o de
// maior Jaccard; no empate, o primeiro na ordem do fields. null se não há nenhum.
function melhorCampo(caminhoLegado, observado, caminhosCatalogo) {
  const nome = tokensDoCampo(caminhoLegado);
  let melhor = null;
  for (const entrada of caminhosCatalogo) {
    if (!compativel(caminhoLegado, observado.tipo, entrada, observado.valores ?? [])) continue;
    const semelhanca = jaccard(nome, tokensDoCampo(entrada.caminho));
    if (semelhanca > 0 && (melhor === null || semelhanca > melhor.semelhanca)) melhor = { ...entrada, semelhanca };
  }
  return melhor;
}

// pontuacao = 0,4 × nome + 0,6 × campos (design). campos = fração dos campos observados com um campo
// compatível no candidato, pelo nome e pelo tipo; um módulo sem campo observado tem fração 0.
export function pontuar(moduloLegado, campos, candidato) {
  const nome = jaccard(tokensDoModulo(moduloLegado), tokensDoModulo(candidato.caminho));
  const caminhosCatalogo = caminhosDoCatalogo(candidato.campos);
  let compativeis = 0;
  for (const [caminho, observado] of campos) if (melhorCampo(caminho, observado, caminhosCatalogo)) compativeis += 1;
  const fracao = campos.size === 0 ? 0 : compativeis / campos.size;
  return 0.4 * nome + 0.6 * fracao;
}

// E1: só configuração = tem algum campo folha, e todos os campos folha são config ou cor. Grupos e listas
// não guardam texto, então não contam.
function soConfiguracao(campos) {
  const folhas = [...campos.values()].filter(({ tipo }) => !CONTEINERES.has(tipo));
  return folhas.length > 0 && folhas.every(({ tipo }) => SO_CONFIGURACAO.has(tipo));
}

function propostaDoModulo(modulo, campos, catalogo) {
  if (soConfiguracao(campos)) return { destino: DESCARTAR, pontuacao: '', motivo: MOTIVOS.SO_CONFIGURACAO };
  const candidatos = catalogo.modulos
    .map((candidato) => ({ caminho: candidato.caminho, pontuacao: pontuar(modulo, campos, candidato) }))
    .sort((a, b) => b.pontuacao - a.pontuacao || (a.caminho < b.caminho ? -1 : a.caminho > b.caminho ? 1 : 0));
  const [melhor, ...seguintes] = candidatos;
  if (!melhor || melhor.pontuacao < LIMITE) return { destino: '', pontuacao: '', motivo: MOTIVOS.SEM_CANDIDATO };
  const outros = seguintes.slice(0, 2).map(({ caminho, pontuacao }) => `${caminho} (${formatar(pontuacao)})`);
  return {
    destino: melhor.caminho, pontuacao: formatar(melhor.pontuacao),
    motivo: `pontuação ${formatar(melhor.pontuacao)}; seguintes: ${outros.length ? outros.join(', ') : 'nenhum'}`,
  };
}

// MAP-03. observados = camposObservados; usos = usosDosModulos (Map<modulo, { tema, usos, paginas }>);
// catalogo = { modulos: [{ caminho, campos }] }. Linhas do mapa-modulos.csv, por usos e depois pelo módulo.
export function proporModulos(observados, catalogo, usos) {
  return [...usos].map(([modulo, uso]) => ({
    modulo_legado: modulo, tema: uso.tema ?? temaDe(modulo), usos: String(uso.usos), paginas: String(uso.paginas),
    ...propostaDoModulo(modulo, observados.get(modulo) ?? new Map(), catalogo), aprovado: '',
  })).sort((a, b) => Number(b.usos) - Number(a.usos) || (a.modulo_legado < b.modulo_legado ? -1 : 1));
}

function propostaDoCampo(caminho, observado, destinoModulo, catalogo) {
  if (destinoModulo === DESCARTAR) return { destino: DESCARTAR, tipo_destino: '', motivo: MOTIVOS.MODULO_DESCARTADO };
  const candidato = catalogo.modulos.find((modulo) => modulo.caminho === destinoModulo);
  const melhor = candidato ? melhorCampo(caminho, observado, caminhosDoCatalogo(candidato.campos)) : null;
  if (melhor) return { destino: melhor.caminho, tipo_destino: melhor.campo.tipo, motivo: '' };
  // E1: só proposta. O campo config ou cor sem compatível vem com descartar; a pessoa decide.
  if (SO_CONFIGURACAO.has(observado.tipo)) return { destino: DESCARTAR, tipo_destino: '', motivo: MOTIVOS.SO_CONFIGURACAO };
  return { destino: '', tipo_destino: '', motivo: MOTIVOS.SEM_CAMPO };
}

// MAP-04. linhasModulos = proporModulos (na ordem delas). Uma linha por campo observado de cada módulo,
// na ordem em que os campos apareceram. Os tipos que perderam na inferência vão para o motivo.
export function proporCampos(observados, linhasModulos, catalogo) {
  const linhas = [];
  for (const { modulo_legado: modulo, destino: destinoModulo } of linhasModulos) {
    for (const [caminho, observado] of observados.get(modulo) ?? []) {
      const proposta = propostaDoCampo(caminho, observado, destinoModulo, catalogo);
      const outros = observado.outrosTipos.map(({ tipo, blocos }) => `${tipo} (${blocos})`).join(', ');
      linhas.push({
        modulo_legado: modulo, campo_legado: caminho, tipo_legado: observado.tipo, blocos: String(observado.blocos),
        exemplo: observado.exemplo.slice(0, TAMANHO_DO_EXEMPLO), ...proposta,
        motivo: [proposta.motivo, outros && `outros tipos: ${outros}`].filter(Boolean).join('; '),
        aprovado: '',
      });
    }
  }
  return linhas;
}

export const COLUNAS_TEMPLATES = ['template_legado', 'tema', 'existe', 'paginas', 'tipo_pagina', 'destino', 'area', 'motivo', 'aprovado'];
export const JA_NO_TEMA_NOVO = 'já no tema novo';
const TIPO_LANDING = 'landing-page';
const TOKENS_DE_LANDING = ['lp', 'landing'];

// O nome-base do template: o nome do arquivo sem a extensão (como o nome-base da R6 na Fase 1).
const tokensDoTemplate = (caminho) => tokens(caminho.split('/').at(-1).replace(/\.[^.]*$/, ''), SEPARADORES);
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Design: o maior Jaccard de nome-base; no empate, o de uma área só, depois (para landing) o de nome com lp
// ou landing (cx_lp vira os tokens cx e lp), depois a ordem alfabética. Sem nenhum token em comum, não há
// candidato.
function destinoDoTemplate(caminho, landing, catalogo) {
  const nome = tokensDoTemplate(caminho);
  const ehLp = (candidato) => TOKENS_DE_LANDING.some((token) => tokensDoTemplate(candidato.caminho).has(token));
  const [melhor] = catalogo.templates
    .map((candidato) => ({ ...candidato, semelhanca: jaccard(nome, tokensDoTemplate(candidato.caminho)) }))
    .sort((a, b) => b.semelhanca - a.semelhanca
      || Number(b.areas.length === 1) - Number(a.areas.length === 1)
      || (landing ? Number(ehLp(b)) - Number(ehLp(a)) : 0)
      || comparar(a.caminho, b.caminho));
  if (!melhor || melhor.semelhanca === 0) return { destino: '', area: '', motivo: MOTIVOS.SEM_CANDIDATO };
  return { destino: melhor.caminho, area: melhor.areas[0], motivo: `nome ${formatar(melhor.semelhanca)}` };
}

// MAP-05. templatesUsados = [{ caminho, existe, paginas, tiposPagina }] (um por templatePath do escopo,
// inclusive os que não existem mais). Um template de temaNovo com existe = sim é o próprio destino.
// Linhas do mapa-templates.csv, por páginas e depois pelo template.
export function proporTemplates(templatesUsados, catalogo, { temaNovo }) {
  return templatesUsados.map(({ caminho, existe, paginas, tiposPagina }) => {
    const tipos = [...tiposPagina].sort();
    const noCatalogo = catalogo.templates.find((template) => template.caminho === caminho);
    const proposta = temaDe(caminho) === temaNovo && existe === 'sim'
      ? { destino: caminho, area: noCatalogo?.areas[0] ?? '', motivo: JA_NO_TEMA_NOVO }
      : destinoDoTemplate(caminho, tipos.includes(TIPO_LANDING), catalogo);
    return {
      template_legado: caminho, tema: temaDe(caminho), existe: existe ?? '', paginas: String(paginas),
      tipo_pagina: tipos.join(', '), ...proposta, aprovado: '',
    };
  }).sort((a, b) => Number(b.paginas) - Number(a.paginas) || comparar(a.template_legado, b.template_legado));
}
