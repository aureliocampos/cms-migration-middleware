// Front matter esperado da VER-01 (Emenda E4): montado por um caminho independente do gerador do MD.
// Os campos da página vêm do JSON bruto lido do disco, com o mapeamento próprio deste módulo, e os
// campos derivados vêm direto do SQLite. Por isso este arquivo não importa nada de to-markdown.js:
// um erro no mapeamento do gerador aparece como divergência na verificação.

// MD-02: campos de página que só entram quando existem no JSON.
const OPCIONAIS = ['htmlTitle', 'metaDescription', 'featuredImage', 'featuredImageAltText'];
// E5: modulos_ausentes = existe nao ou nao_encontrado (indeterminado não entra).
const AUSENTE = new Set(['nao', 'nao_encontrado']);

const valorOuNull = (valor) => (valor === undefined ? null : valor);
const objetoSimples = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);

// Consultas fixas, só com parâmetros. Os módulos saem sem repetição (mesmo module_id, caminho e
// existe), na ordem da primeira referência da página.
function consultas(db) {
  return {
    template: db.prepare('SELECT existe FROM templates WHERE caminho = ?'),
    modulos: db.prepare(`SELECT module_id, modulo_caminho, existe, MIN(ordem) AS primeira FROM pagina_modulos
      WHERE tipo = ? AND pagina_id = ? GROUP BY module_id, modulo_caminho, existe ORDER BY primeira`),
    estilos: db.prepare(`SELECT referencia, caminho, tema, existe, motivo FROM pagina_estilos
      WHERE tipo = ? AND pagina_id = ? ORDER BY ordem`),
  };
}

// paginaRaw = o JSON bruto lido do disco; linha = a linha de paginas no SQLite; store = o inventário.
export function frontMatterEsperado({ paginaRaw, linha, store }) {
  const sql = consultas(store.db);
  const templateExiste = linha.template_path === null ? null : sql.template.get(linha.template_path)?.existe ?? null;
  const modulos = sql.modulos.all(linha.tipo, linha.id)
    .map(({ module_id: moduleId, modulo_caminho: caminho, existe }) => ({ module_id: moduleId, caminho, existe }));
  // MD-02 (E6): referencia é o item original de attachedStylesheets, gravado em JSON no SQLite.
  const folhas = sql.estilos.all(linha.tipo, linha.id)
    .map(({ referencia, caminho, tema, existe, motivo }) => ({ referencia: JSON.parse(referencia), caminho, tema, existe, motivo }));

  const esperado = {
    id: String(paginaRaw.id),
    tipo: linha.tipo,
    nome: valorOuNull(paginaRaw.name),
    url: valorOuNull(paginaRaw.url),
    slug: valorOuNull(paginaRaw.slug),
    dominio: valorOuNull(paginaRaw.domain),
    idioma: valorOuNull(paginaRaw.language),
    id_original: valorOuNull(paginaRaw.translatedFromId),
    traducoes: objetoSimples(paginaRaw.translations) ? Object.keys(paginaRaw.translations) : [],
    tema: linha.tema,
    tema_legado: linha.tema_legado === 1,
    template: valorOuNull(paginaRaw.templatePath),
    template_existe: templateExiste,
    folhas_estilo: folhas,
    modulos,
    modulos_ausentes: modulos.filter(({ existe }) => AUSENTE.has(existe)),
    criada_em: valorOuNull(paginaRaw.createdAt),
    atualizada_em: valorOuNull(paginaRaw.updatedAt),
    publicada_em: valorOuNull(paginaRaw.publishDate),
    estado_hubspot: valorOuNull(paginaRaw.state),
    arquivada: paginaRaw.archivedInDashboard === true,
  };
  for (const campo of OPCIONAIS) if (Object.hasOwn(paginaRaw, campo)) esperado[campo] = paginaRaw[campo];
  return esperado;
}
