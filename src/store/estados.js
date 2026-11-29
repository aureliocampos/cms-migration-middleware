// Máquina de estados da migração (EST-01). Uma página "nova" ainda não tem linha no banco: de = null.

export const ESTADOS = Object.freeze({ EXTRAIDA: 'extraida', MD_GERADO: 'md_gerado', LAYOUT_VALIDADO: 'layout_validado' });

// Para cada estado de origem, os destinos permitidos. Fase 2 (EST-01): md_gerado → layout_validado (layout
// aprovado), layout_validado → md_gerado (entrada mudou, EST-02) e layout_validado → extraida (conteúdo mudou).
const TRANSICOES = new Map([
  [null, [ESTADOS.EXTRAIDA]],
  [ESTADOS.EXTRAIDA, [ESTADOS.MD_GERADO]],
  [ESTADOS.MD_GERADO, [ESTADOS.EXTRAIDA, ESTADOS.LAYOUT_VALIDADO]],
  [ESTADOS.LAYOUT_VALIDADO, [ESTADOS.MD_GERADO, ESTADOS.EXTRAIDA]],
]);

export class TransicaoInvalidaError extends Error {
  constructor(de, para) {
    super(`Transição de estado inválida: ${de ?? 'nova'} → ${para ?? 'nova'}`);
    this.name = 'TransicaoInvalidaError';
    this.de = de;
    this.para = para;
  }
}

export function assertTransicao(de, para) {
  if (!(TRANSICOES.get(de) ?? []).includes(para)) throw new TransicaoInvalidaError(de, para);
}
