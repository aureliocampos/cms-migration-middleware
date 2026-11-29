// Geração do MD verificável de uma página (MD-01 a MD-04, ADR-010). Puro: sem rede e sem disco,
// e a mesma entrada dá sempre os mesmos bytes (MD-04).
//
// Formato:
// - front matter entre "---" e "---", uma linha por chave, na ordem da MD-02, com o valor em JSON
//   numa linha só (o YAML 1.2 aceita JSON; o md-verify lê com JSON.parse);
// - para cada bloco, "## <ordem>. <name || type || 'bloco'>", a parte legível (derivada, não
//   verificada) e o bloco inteiro (PAR-01) numa cerca "json bloco".
// Segurança (R8): o front matter só leva os campos da lista fixa; password e publicAccessRules
// nunca entram.
import { join } from 'node:path';

export const INFO_BLOCO = 'json bloco';
export const SEM_BLOCOS = 'Nenhum bloco de conteúdo.';
export const PASTA_SEM_IDIOMA = 'sem-idioma';

// MD-02: campos de página que só entram quando existem no JSON.
const CAMPOS_OPCIONAIS = ['htmlTitle', 'metaDescription', 'featuredImage', 'featuredImageAltText'];
// Existe, mas não existe mais: módulos "ausentes". indeterminado não entra (a existência é desconhecida).
const EXISTE_AUSENTE = new Set(['nao', 'nao_encontrado']);

// Parte legível: chaves técnicas que não viram texto (design, to-markdown). Exportada para a Fase 2 (A4).
export const CHAVES_TECNICAS = new Set([
  'css', 'css_class', 'schema_version', 'path', 'module_id', 'id', 'type', 'styles', 'child_css', 'order', 'id_secao',
]);
const TEM_TAG = /<[a-z][\s\S]*>/i;
const CHAVE_TITULO = /title|titulo|heading/i;
const CHAVES_TEXTO_LINK = ['text', 'texto', 'link_text', 'label'];
// Uma linha da parte legível que começa como cerca seria confundida com um bloco na leitura de volta.
const LINHA_CERCA = /^( {0,3})(`{3}|~{3})/;
// Caracteres que o YAML não aceita crus num escalar (JSON.stringify já escapa U+0000 a U+001F).
const NAO_IMPRIMIVEIS = /[\u007f-\u009f\u2028\u2029]/g;
const CONTROLE_E_QUEBRAS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

// Segurança: tipo e id viram nome de arquivo. O extract só grava id com dígitos, e os tipos vêm da config.
const TIPO_VALIDO = /^[a-z0-9-]+$/;
const ID_VALIDO = /^\d+$/;

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const umaLinha = (texto) => String(texto).replace(CONTROLE_E_QUEBRAS, ' ').trim();
const ouNull = (valor) => (valor === undefined ? null : valor);

// A6: language em minúsculas, fora de [a-z0-9-] vira "_". Sem "." nem "/", a pasta nunca sai de data/markdown/.
export function pastaDoIdioma(idioma) {
  if (idioma === undefined || idioma === null || String(idioma) === '') return PASTA_SEM_IDIOMA;
  return String(idioma).toLowerCase().replace(/[^a-z0-9-]/g, '_');
}

// MD-01 com A6 e A7: <dataDir>/markdown/<idioma>/<tipo>-<id>.md.
export function caminhoDoMarkdown(dataDir, { tipo, id, idioma }) {
  if (!TIPO_VALIDO.test(String(tipo)) || !ID_VALIDO.test(String(id))) {
    throw new Error(`Tipo ou id inválido para o nome do MD: ${JSON.stringify(String(tipo))} ${JSON.stringify(String(id))}`);
  }
  return join(dataDir, 'markdown', pastaDoIdioma(idioma), `${tipo}-${id}.md`);
}

// MD-02, na ordem fixa. pagina = JSON bruto; linha = linha de paginas; dependencias = { templateExiste,
// estilos: [{ referencia, caminho, tema, existe, motivo }] (de pagina_estilos, na ordem de attachedStylesheets),
// modulos: [{ module_id, caminho, existe }] } (da tabela pagina_modulos, na ordem dos blocos).
export function montarFrontMatter({ pagina, linha, dependencias = {} }) {
  const vistos = new Set();
  const modulos = [];
  for (const { module_id: moduleId, caminho, existe } of dependencias.modulos ?? []) {
    const modulo = { module_id: ouNull(moduleId), caminho: ouNull(caminho), existe: ouNull(existe) };
    const chave = JSON.stringify(modulo);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    modulos.push(modulo);
  }
  const frontMatter = {
    id: String(linha.id),
    tipo: linha.tipo,
    nome: ouNull(pagina.name),
    url: ouNull(pagina.url),
    slug: ouNull(pagina.slug),
    dominio: ouNull(pagina.domain),
    idioma: ouNull(pagina.language),
    id_original: ouNull(pagina.translatedFromId),
    traducoes: ehObjeto(pagina.translations) ? Object.keys(pagina.translations) : [],
    tema: linha.tema,
    tema_legado: Number(linha.tema_legado) === 1,
    template: ouNull(pagina.templatePath),
    template_existe: ouNull(dependencias.templateExiste),
    folhas_estilo: (dependencias.estilos ?? []).map(({ referencia, caminho, tema, existe, motivo }) => ({
      referencia: ouNull(referencia), caminho: ouNull(caminho), tema: ouNull(tema), existe: ouNull(existe), motivo: ouNull(motivo),
    })),
    modulos,
    modulos_ausentes: modulos.filter((modulo) => EXISTE_AUSENTE.has(modulo.existe)),
    criada_em: ouNull(pagina.createdAt),
    atualizada_em: ouNull(pagina.updatedAt),
    publicada_em: ouNull(pagina.publishDate),
    estado_hubspot: ouNull(pagina.state),
    arquivada: pagina.archivedInDashboard === true,
  };
  for (const campo of CAMPOS_OPCIONAIS) {
    if (Object.hasOwn(pagina, campo) && pagina[campo] !== undefined) frontMatter[campo] = pagina[campo];
  }
  return frontMatter;
}

// Um valor JSON numa linha, que um leitor YAML devolve igual: os caracteres não imprimíveis viram \uXXXX.
const valorEmLinha = (valor) => JSON.stringify(valor)
  .replace(NAO_IMPRIMIVEIS, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

function linkDe(objeto) {
  if (typeof objeto.href === 'string') return objeto.href;
  if (typeof objeto.url === 'string') return objeto.url;
  if (ehObjeto(objeto.url) && typeof objeto.url.href === 'string') return objeto.url.href;
  return null;
}

// MD-03, parte legível: percorre os campos na ordem das chaves.
function legivel(valor, chave, saida) {
  if (typeof valor === 'string') {
    if (valor.trim() === '') return;
    if (TEM_TAG.test(valor)) saida.push(valor); // A5: o HTML original, sem conversão
    else if (chave !== null && CHAVE_TITULO.test(chave)) saida.push(`### ${umaLinha(valor)}`);
    else saida.push(valor);
    return;
  }
  if (Array.isArray(valor)) {
    for (const item of valor) legivel(item, null, saida);
    return;
  }
  if (!ehObjeto(valor)) return;
  if (typeof valor.src === 'string' && valor.src !== '') {
    saida.push(`![${umaLinha(valor.alt ?? '')}](${umaLinha(valor.src)})`);
    return;
  }
  const url = linkDe(valor);
  if (url !== null && url !== '') {
    const texto = CHAVES_TEXTO_LINK.map((k) => valor[k]).find((t) => typeof t === 'string' && t.trim() !== '') ?? url;
    saida.push(`[${umaLinha(texto)}](${umaLinha(url)})`);
    return;
  }
  for (const [filha, item] of Object.entries(valor)) if (!CHAVES_TECNICAS.has(filha)) legivel(item, filha, saida);
}

function parteLegivel(campos) {
  const saida = [];
  legivel(campos, null, saida);
  return saida.join('\n\n').split('\n').map((linha) => linha.replace(LINHA_CERCA, '$1\\$2')).join('\n');
}

// Caso de borda: a cerca tem uma crase a mais que a maior sequência de crases do conteúdo (mínimo 3).
export function cercaPara(conteudo) {
  const maior = Math.max(0, ...(conteudo.match(/`+/g) ?? []).map((seq) => seq.length));
  return '`'.repeat(Math.max(3, maior + 1));
}

function secaoDoBloco(bloco) {
  const titulo = umaLinha(bloco.modulo?.name || bloco.modulo?.type || 'bloco') || 'bloco';
  const json = JSON.stringify(bloco, null, 2);
  const cerca = cercaPara(json);
  const partes = [`## ${bloco.ordem}. ${titulo}`];
  const texto = parteLegivel(bloco.campos);
  if (texto !== '') partes.push(texto);
  partes.push(`${cerca}${INFO_BLOCO}\n${json}\n${cerca}`);
  return partes.join('\n\n');
}

// MD-01 a MD-04. blocos = saída do parseContent(pagina).
export function renderMarkdown({ pagina, linha, dependencias, blocos }) {
  const frontMatter = montarFrontMatter({ pagina, linha, dependencias });
  const cabecalho = ['---', ...Object.entries(frontMatter).map(([chave, valor]) => `${chave}: ${valorEmLinha(valor)}`), '---'];
  const corpo = blocos.length === 0 ? SEM_BLOCOS : blocos.map(secaoDoBloco).join('\n\n');
  return `${cabecalho.join('\n')}\n\n${corpo}\n`;
}
