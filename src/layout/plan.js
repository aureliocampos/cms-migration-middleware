// Plano de uma página pelo mapa aprovado (LAY-03, LAY-04, E1). Puro: sem rede e sem disco. O plano diz o
// que cada bloco do MD vira; o montador (builder.js) faz o layout a partir dele. O agente (Fase D, E1)
// devolve um plano no mesmo formato, para o mesmo montador e o mesmo validador.
//
// Plano = { blocos: [{ origem: caminho_no_json, modulos }] }, na ordem do MD, com modulos =
// - 'copiar': nativo, só por module_id ou de temaNovo com existe = sim (LAY-03): vai com a mesma referência
//   e os mesmos campos;
// - 'descartar': módulo legado com destino descartar aprovado (E1);
// - 'omitir': bloco sem módulo e sem conteúdo (emenda E2, decisão do orquestrador): fica fora do layout e
//   não conta como descarte;
// - [{ modulo, campos: [{ destino, origem }], valores: [{ destino, valor_json }] }]: os módulos de destino,
//   com o caminho de origem de cada campo de destino. valores são os literais (só o agente usa; vazio aqui).
import { CLASSES } from '../maps/identidade.js';
import { DESCARTAR } from '../maps/proposer.js';
import { caminhoAbstrato, destinoDoCampo, stringsDeConteudo } from './content-strings.js';

export const COPIAR = 'copiar';
export const OMITIR = 'omitir';
export { DESCARTAR };

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
export const partesDoCaminho = (caminho) => caminho.match(/\[\]|[^.[\]]+/g) ?? [];
const listasNoCaminho = (caminho) => partesDoCaminho(caminho).filter((parte) => parte === '[]').length;

// Os valores de um caminho de campo (com "[]" para os itens de lista) nos campos do bloco, item a item:
// [{ indices, valor }], com os índices de cada "[]" na ordem. Um caminho que não existe não dá nenhum.
export function lerValores(campos, caminho) {
  const saida = [];
  const descer = (valor, partes, indices) => {
    if (partes.length === 0) {
      if (valor !== undefined) saida.push({ indices, valor });
      return;
    }
    const [parte, ...resto] = partes;
    if (parte === '[]') {
      if (Array.isArray(valor)) valor.forEach((item, i) => descer(item, resto, [...indices, i]));
    } else if (ehObjeto(valor) && Object.hasOwn(valor, parte)) {
      descer(valor[parte], resto, indices);
    }
  };
  descer(campos, partesDoCaminho(caminho), []);
  return saida;
}

// LAY-04: o primeiro campo com conteúdo (A4) do bloco sem destino aprovado, em caminho abstrato. Com o
// módulo fora do mapa, qualquer campo com conteúdo serve; sem conteúdo nenhum, null.
function primeiroSemDestino(identificado, doModulo) {
  const { strings } = stringsDeConteudo([identificado], null);
  const semDestino = strings.find(({ campo }) => !doModulo || destinoDoCampo(doModulo.campos, caminhoAbstrato(campo)) === undefined);
  return semDestino ? caminhoAbstrato(semDestino.campo) : null;
}

// Um bloco legado com linha aprovada: os campos com destino aprovado presentes no bloco, na ordem do mapa.
// O número de "[]" tem de bater dos dois lados (itens[].titulo → cards[].titulo); senão o plano é inválido.
function planoDoLegado(identificado, doModulo) {
  const campos = [];
  for (const [origem, destino] of Object.entries(doModulo.campos ?? {})) {
    if (destino === DESCARTAR || lerValores(identificado.bloco.campos, origem).length === 0) continue;
    if (listasNoCaminho(origem) !== listasNoCaminho(destino)) {
      return { erro: `plano inválido: ${identificado.modulo} ${origem} → ${destino} (número de [] diferente)` };
    }
    campos.push({ destino, origem });
  }
  return { modulos: [{ modulo: doModulo.destino, campos, valores: [] }] };
}

function planoDoBloco(identificado, moduleMap) {
  const { classe, modulo, bloco } = identificado;
  if (classe === CLASSES.NATIVO || classe === CLASSES.TEMA_NOVO) return { modulos: COPIAR };
  if (classe === CLASSES.SEM_MODULO) {
    // E2: sem caminho e sem module_id não há módulo a mapear. Com conteúdo, só o agente resolve.
    return primeiroSemDestino(identificado, null) === null ? { modulos: OMITIR }
      : { requerAgente: `bloco sem módulo ${bloco.caminho_no_json}` };
  }
  const doModulo = moduleMap?.modulos?.[modulo];
  if (doModulo?.destino === DESCARTAR) return { modulos: DESCARTAR };
  const semDestino = primeiroSemDestino(identificado, doModulo);
  if (semDestino !== null) return { requerAgente: `${modulo} ${semDestino}` };
  // LAY-04: o módulo fora do mapa precisa do agente mesmo sem conteúdo, porque não há destino para ele.
  if (!doModulo) return { requerAgente: modulo };
  return planoDoLegado(identificado, doModulo);
}

// blocos = saída de identificarBlocos, na ordem do MD; moduleMap = config/module-map.json. Devolve
// { plano }, { requerAgente: motivo } (o primeiro caso na ordem do MD, LAY-04) ou { erro: motivo } (mapa
// com "[]" desigual). O motivo do requerAgente vai para o erro como "requer agente: <motivo>".
export function planoPorMapa({ blocos, moduleMap }) {
  const saida = [];
  for (const identificado of blocos) {
    const resultado = planoDoBloco(identificado, moduleMap);
    if (resultado.requerAgente || resultado.erro) return resultado;
    saida.push({ origem: identificado.bloco.caminho_no_json, modulos: resultado.modulos });
  }
  return { plano: { blocos: saida } };
}

// Fase D (decisão do orquestrador): o agente só planeja os blocos que o mapa não resolveu. Devolve
// { plano, pendentes } com o plano dos blocos que o mapa resolve (copiar, descartar, omitir ou módulos
// mapeados) e os pendentes [{ origem, motivo }], na ordem do MD, com o motivo do requerAgente de cada um
// (um bloco sem_modulo com conteúdo, da emenda E2, também é pendente). Um mapa com "[]" desigual dá { erro }:
// o agente não corrige o mapa.
export function planoParcial({ blocos, moduleMap }) {
  const saida = [];
  const pendentes = [];
  for (const identificado of blocos) {
    const origem = identificado.bloco.caminho_no_json;
    const resultado = planoDoBloco(identificado, moduleMap);
    if (resultado.erro) return resultado;
    if (resultado.requerAgente) pendentes.push({ origem, motivo: resultado.requerAgente });
    else saida.push({ origem, modulos: resultado.modulos });
  }
  return { plano: { blocos: saida }, pendentes };
}
