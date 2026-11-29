// Resolução das referências a módulos e regra de dependência de legado (DEP-01 a DEP-10, E2).
//
// Forma canônica de todo caminho gravado no store: sem a "/" inicial (a página traz o templatePath
// com ou sem ela, a listagem v2 vem sem). Nos módulos, também sem o sufixo ".module": as páginas
// apontam sem ele e a listagem v4 pode trazê-lo; ele só volta na consulta à Source Code API.
import { posix } from 'node:path';

export const MOTIVOS = Object.freeze({
  FORA_DA_LISTAGEM: 'module_id fora da listagem',
  RELATIVO_INVALIDO: 'caminho relativo inválido',
  CAMINHO_INVALIDO: 'caminho inválido',
  SEM_LISTAGEM: 'listagem de módulos indisponível',
  URL_ABSOLUTA: 'URL absoluta: origem não verificável',
  SEM_CAMINHO: 'folha de estilo sem caminho',
});

const SUFIXO_MODULO = '.module';

export function normalizarCaminho(caminho) {
  if (caminho === undefined || caminho === null) return null;
  const canonico = String(caminho).replace(/^\/+/, '');
  return canonico === '' ? null : canonico;
}

export function normalizarCaminhoModulo(caminho) {
  const canonico = normalizarCaminho(caminho);
  if (canonico === null || !canonico.endsWith(SUFIXO_MODULO)) return canonico;
  return normalizarCaminho(canonico.slice(0, -SUFIXO_MODULO.length));
}

// DEP-07: o caminho que a Source Code API espera para um módulo (o assets-check tira a "/" inicial).
export const caminhoSourceModulo = (caminho) => `${normalizarCaminhoModulo(caminho)}${SUFIXO_MODULO}`;

// A3 e DEP-03: o primeiro segmento do caminho, ou "ausente".
export function temaDe(caminho) {
  return normalizarCaminho(caminho)?.split('/')[0] || 'ausente';
}

// Segurança (S7): um segmento "." ou ".." faria a Source Code API consultar outro caminho.
const temSegmentoPonto = (caminho) => caminho.split('/').some((parte) => parte === '.' || parte === '..');
const valido = (caminho) => caminho !== null && !temSegmentoPonto(caminho);
const ehRelativo = (path) => path.startsWith('./') || path.startsWith('../');

function resolverPath(path, templatePath) {
  if (!ehRelativo(path)) {
    const caminho = normalizarCaminhoModulo(path);
    return valido(caminho) ? { tipoReferencia: 'absoluto', caminho } : { tipoReferencia: 'absoluto', motivo: MOTIVOS.CAMINHO_INVALIDO };
  }
  const template = normalizarCaminho(templatePath);
  if (!valido(template)) return { tipoReferencia: 'relativo', motivo: MOTIVOS.RELATIVO_INVALIDO };
  // posix.join já normaliza: sobra ".." no começo só quando o caminho sai da raiz.
  const caminho = normalizarCaminhoModulo(posix.join(posix.dirname(template), path));
  return valido(caminho) ? { tipoReferencia: 'relativo', caminho } : { tipoReferencia: 'relativo', motivo: MOTIVOS.RELATIVO_INVALIDO };
}

// DEP-05, DEP-06, DEP-08 e DEP-10. Devolve null quando o bloco não referencia módulo (nem path nem
// module_id). Sem existe, a referência ainda precisa da checagem na Source Code (DEP-07); com existe,
// ela já está decidida (nao_encontrado ou, sem a listagem de módulos, indeterminado).
// mapaModulos: Map(moduleId em texto → caminho), ou null quando a listagem de módulos falhou.
export function resolverReferencia(bloco, templatePath, mapaModulos) {
  const { path, module_id: idBruto } = bloco.modulo ?? {};
  const temPath = typeof path === 'string' && path !== '';
  const moduleId = idBruto === undefined || idBruto === null || idBruto === '' ? null : String(idBruto);
  if (!temPath && moduleId === null) return null;

  const base = { ordem: bloco.ordem, estrutura: bloco.estrutura, caminhoNoJson: bloco.caminho_no_json };
  if (temPath) {
    const { tipoReferencia, caminho, motivo } = resolverPath(path, templatePath);
    if (motivo) return { ...base, tipoReferencia, referencia: path, moduleId, caminhoResolvido: null, existe: 'nao_encontrado', motivo };
    return { ...base, tipoReferencia, referencia: path, moduleId, caminhoResolvido: caminho };
  }
  const porId = { ...base, tipoReferencia: 'module_id', referencia: moduleId, moduleId };
  if (mapaModulos === null) return { ...porId, caminhoResolvido: null, existe: 'indeterminado', motivo: MOTIVOS.SEM_LISTAGEM };
  const caminho = normalizarCaminhoModulo(mapaModulos.get(moduleId));
  if (!valido(caminho)) return { ...porId, caminhoResolvido: null, existe: 'nao_encontrado', motivo: MOTIVOS.FORA_DA_LISTAGEM };
  return { ...porId, caminhoResolvido: caminho };
}

// DEP-11 (E6): http://, https:// e // apontam para fora do Design Manager (o esquema não diferencia caixa).
const URL_ABSOLUTA = /^(?:https?:)?\/\//i;
// Qualquer outro esquema (ftp:, data:, file:, javascript:…) não é caminho do Design Manager (DEP-11: outro formato).
const OUTRO_ESQUEMA = /^[a-z][a-z0-9+.-]*:/i;
const CAMPOS_DO_CAMINHO = ['path', 'url', 'href'];

// O texto do caminho de um item de attachedStylesheets: a própria string, ou o primeiro texto não vazio
// em path, url ou href, nessa ordem. Qualquer outro formato dá null.
function textoDaFolha(item) {
  if (typeof item === 'string') return item === '' ? null : item;
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
  const campo = CAMPOS_DO_CAMINHO.find((chave) => typeof item[chave] === 'string' && item[chave] !== '');
  return campo === undefined ? null : item[campo];
}

// DEP-11 e E5. Uma entrada por item de attachedStylesheets, na ordem do array (ordem a partir de 1).
// Sem existe, a folha ainda precisa da checagem na Source Code (caminho canônico, sem a "/" inicial);
// com existe, ela já está decidida e não chama a API. caminho e tema só existem para um caminho válido
// do Design Manager.
export function extrairEstilos(pagina) {
  const itens = Array.isArray(pagina?.attachedStylesheets) ? pagina.attachedStylesheets : [];
  return itens.map((item, i) => {
    const base = { ordem: i + 1, referencia: JSON.stringify(item) };
    const decidida = (motivo) => ({ ...base, caminho: null, tema: null, existe: 'indeterminado', motivo });
    const bruto = textoDaFolha(item);
    if (bruto === null) return decidida(MOTIVOS.SEM_CAMINHO);
    if (URL_ABSOLUTA.test(bruto)) return decidida(MOTIVOS.URL_ABSOLUTA);
    if (OUTRO_ESQUEMA.test(bruto)) return decidida(MOTIVOS.SEM_CAMINHO);
    const caminho = normalizarCaminho(bruto);
    if (caminho === null) return decidida(MOTIVOS.SEM_CAMINHO);
    if (!valido(caminho)) return decidida(MOTIVOS.CAMINHO_INVALIDO);
    return { ...base, caminho, tema: temaDe(caminho) };
  });
}

// DEP-09 com a E2 e a E6: false só se o template está em temaNovo com existe = sim e todo módulo e toda
// folha de estilo não nativos também. É a mesma regra do recalcularLegado do store (um teste confere que
// as duas concordam).
export function dependeDeLegado({ temaTemplate, templateExiste, modulos = [], estilos = [] }, { temaNovo, temasNativos }) {
  const emOrdem = ({ tema, existe }) => temasNativos.includes(tema) || (tema === temaNovo && existe === 'sim');
  return !(temaTemplate === temaNovo && templateExiste === 'sim' && modulos.every(emOrdem) && estilos.every(emOrdem));
}
