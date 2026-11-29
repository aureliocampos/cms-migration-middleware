// Verificação de cobertura do conteúdo (VER-04, emenda E1). Toda string não vazia de layoutSections,
// widgets e widgetContainers precisa estar dentro do campos de algum bloco ou sob uma chave de layout
// permitida. Fecha o risco R4: um texto que o parser não pôs em bloco nenhum não chegaria ao MD.
import { isDeepStrictEqual } from 'node:util';

const ESTRUTURAS = ['layoutSections', 'widgets', 'widgetContainers'];
// A lista da spec, sem acréscimos. A segunda linha veio da E8: chaves técnicas do HubSpot (css_class
// das células, id dos widgets e os metadados dos widgets globais).
const CHAVES_PERMITIDAS = new Set(['cssClass', 'cssId', 'cssStyle', 'styles', 'name', 'label', 'type', 'w', 'x', 'rowMetaData',
  'css_class', 'id', 'custom_widget_display_name', 'parent_template_path', 'type_name', 'field_types']);
// Onde o parser guarda o campos de um bloco, relativo ao nó do bloco.
const CHAVES_DE_CAMPOS = new Set(['params', 'body']);
// Mesmo formato de caminho do content-parser (caminho_no_json).
const SEGMENTO_SIMPLES = /^[A-Za-z0-9_$-]+$/;

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const segmento = (chave) => (typeof chave === 'number' ? `[${chave}]`
  : SEGMENTO_SIMPLES.test(chave) ? `.${chave}` : `[${JSON.stringify(chave)}]`);

// blocos = saída do parseContent(pagina). Devolve { ok: true } ou { ok: false, caminho, motivo } com o
// caminho no JSON da primeira string descoberta.
export function verificarCobertura(pagina, blocos) {
  const camposPorCaminho = new Map();
  for (const bloco of blocos) {
    if (!camposPorCaminho.has(bloco.caminho_no_json)) camposPorCaminho.set(bloco.caminho_no_json, []);
    camposPorCaminho.get(bloco.caminho_no_json).push(bloco.campos);
  }
  // O nó é o campos de um bloco: o próprio nó do bloco (formato inesperado) ou o params/body dele.
  const ehCampos = (valor, caminhoDoBloco) => (camposPorCaminho.get(caminhoDoBloco) ?? [])
    .some((campos) => isDeepStrictEqual(campos, valor));

  // Chaves de coleção (nome da seção, do widget, do contêiner e dos itens de <contêiner>.widgets) são
  // nomes dados pelo usuário: um widget chamado "type" não está "sob a chave type".
  // E8: num widget com body e params, os params espelham o body (que é o campos do bloco). Uma string
  // dos params com o mesmo valor no mesmo caminho relativo do body já está no MD; uma diferente, não.
  function percorrer(valor, caminho, { estrutura, profundidade, colecao, espelho }) {
    if (typeof valor === 'string') return valor === '' || valor === espelho ? null : caminho;
    const entradas = Array.isArray(valor) ? valor.map((item, i) => [i, item])
      : ehObjeto(valor) ? Object.entries(valor) : [];
    for (const [chave, filho] of entradas) {
      const caminhoFilho = caminho + segmento(chave);
      if (!colecao && CHAVES_PERMITIDAS.has(chave)) continue;
      if (ehCampos(filho, caminhoFilho) || (CHAVES_DE_CAMPOS.has(chave) && ehCampos(filho, caminho))) continue;
      const espelhoFilho = espelho !== undefined ? (espelho === null || typeof espelho !== 'object' ? undefined : espelho[chave])
        : chave === 'params' && !colecao && ehObjeto(valor.body) && ehCampos(valor.body, caminho) ? valor.body : undefined;
      const descoberta = percorrer(filho, caminhoFilho, {
        estrutura, profundidade: profundidade + 1,
        colecao: estrutura === 'widgetContainers' && profundidade === 1 && chave === 'widgets',
        espelho: espelhoFilho,
      });
      if (descoberta !== null) return descoberta;
    }
    return null;
  }

  for (const estrutura of ESTRUTURAS) {
    const valor = pagina?.[estrutura];
    if (valor === undefined || valor === null || ehCampos(valor, estrutura)) continue;
    const caminho = percorrer(valor, estrutura, { estrutura, profundidade: 0, colecao: true });
    if (caminho !== null) return { ok: false, caminho, motivo: `conteúdo fora dos blocos em ${caminho}` };
  }
  return { ok: true };
}
