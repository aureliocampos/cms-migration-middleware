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

// DEP-09 com a E2 e a E6: false só se o template está em temaNovo com existe = sim e todo módulo e toda
// folha de estilo não nativos também. É a mesma regra do recalcularLegado do store (um teste confere que
// as duas concordam).
export function dependeDeLegado({ temaTemplate, templateExiste, modulos = [], estilos = [] }, { temaNovo, temasNativos }) {
  const emOrdem = ({ tema, existe }) => temasNativos.includes(tema) || (tema === temaNovo && existe === 'sim');
  return !(temaTemplate === temaNovo && templateExiste === 'sim' && modulos.every(emOrdem) && estilos.every(emOrdem));
}
