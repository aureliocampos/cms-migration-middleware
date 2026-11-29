// Identidade de um bloco do MD (A3, LAY-03): de que módulo ele é e se ele entra nos mapas. A fonte é a
// referência que a Fase 1 resolveu e gravou em pagina_modulos (por caminho_no_json), e não o modulo.path
// do bloco, que pode ser relativo ou ter a "/" inicial. Usada pelos mapas (Fase 2, MAP-02 e MAP-03) e
// pelo plano do layout (LAY-03).
import { normalizarCaminhoModulo, temaDe } from '../extract/dependencies.js';

export const CLASSES = Object.freeze({
  // A3: de temasNativos, ou referenciado só por module_id sem caminho resolvido. Vai copiado, sem mapa.
  NATIVO: 'nativo',
  // LAY-03: módulo de temaNovo com existe = sim. Vai copiado, sem mapa.
  TEMA_NOVO: 'tema_novo',
  // Módulo legado (inclusive o de temaNovo que não existe mais): precisa de mapa.
  LEGADO: 'legado',
  // Bloco sem referência a módulo (nem path nem module_id): não há módulo a mapear.
  SEM_MODULO: 'sem_modulo',
});

// dependencia = a linha de pagina_modulos do bloco, com o tema e o existe da tabela modulos quando o
// caminho resolvido está nela: { caminho_no_json, module_id, modulo_caminho, referencia, existe, tema,
// existe_modulo }. Devolve { classe, modulo, tema, moduleId, existe }; modulo é a chave dos mapas.
export function identificarBloco(dependencia, { temaNovo, temasNativos }) {
  if (!dependencia) return { classe: CLASSES.SEM_MODULO, modulo: null, tema: null, moduleId: null, existe: null };
  const moduleId = dependencia.module_id ?? null;
  const caminho = dependencia.modulo_caminho ?? null;
  const existe = dependencia.existe_modulo ?? dependencia.existe ?? null;
  if (caminho === null && moduleId !== null) return { classe: CLASSES.NATIVO, modulo: null, tema: null, moduleId, existe };
  // Sem caminho e sem module_id, a referência não se resolveu (caminho inválido): a chave é o texto dela.
  const modulo = caminho ?? normalizarCaminhoModulo(dependencia.referencia);
  const tema = dependencia.tema ?? temaDe(modulo);
  const classe = temasNativos.includes(tema) ? CLASSES.NATIVO
    : tema === temaNovo && existe === 'sim' ? CLASSES.TEMA_NOVO
      : CLASSES.LEGADO;
  return { classe, modulo, tema, moduleId, existe };
}

// Os blocos do MD de uma página, na ordem, cada um com a identidade dele. dependencias = as linhas de
// pagina_modulos da página (store.modulosDaPagina).
export function identificarBlocos(blocos, dependencias, opcoes) {
  const porCaminho = new Map((dependencias ?? []).map((linha) => [linha.caminho_no_json, linha]));
  return blocos.map((bloco) => ({ bloco, ...identificarBloco(porCaminho.get(bloco.caminho_no_json), opcoes) }));
}
