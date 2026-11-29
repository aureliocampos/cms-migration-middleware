// Geometria da grade original (A6 com a E3). Puro: sem rede e sem disco. Do JSON bruto da página sai só a
// forma de layoutSections: as seções, as linhas (rows), as colunas (chaves numéricas), as células (cells) e
// o w e o x numéricos de cada nó. Nenhuma outra chave e nenhum valor de texto do bruto passam daqui: o
// conteúdo continua vindo só do MD verificado (A1 com a E3, ADR-006).
//
// A árvore devolvida tem a mesma forma do bruto, então o caminho_no_json de um bloco (formato do
// content-parser) acha o nó dele nela: { layoutSections: { <seção>: { w?, x?, rows: [{ "0": { w, x } }] } } }.
const CHAVE_NUMERICA = /^\d+$/;
const CONTEINERES = ['rows', 'cells'];
const POSICAO = ['w', 'x'];

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);

// Um nó: o w e o x (só se forem números) e, abaixo dele, as chaves numéricas, rows e cells, como na descida
// do content-parser (PAR-02). Um item que não é objeto nem lista vira null.
function no(valor) {
  if (Array.isArray(valor)) return valor.map(no);
  if (!ehObjeto(valor)) return null;
  const saida = {};
  for (const chave of POSICAO) if (Number.isFinite(valor[chave])) saida[chave] = valor[chave];
  for (const chave of Object.keys(valor)) {
    if (CHAVE_NUMERICA.test(chave) || CONTEINERES.includes(chave)) saida[chave] = no(valor[chave]);
  }
  return saida;
}

// pagina = o JSON bruto lido. Sem layoutSections (ou num formato que não é objeto), a geometria é vazia.
export function geometriaDaPagina(pagina) {
  const secoes = pagina?.layoutSections;
  if (!ehObjeto(secoes)) return { layoutSections: {} };
  return { layoutSections: Object.fromEntries(Object.entries(secoes).map(([nome, secao]) => [nome, no(secao)])) };
}
