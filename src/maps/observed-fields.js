// Campos observados dos módulos legados (MAP-02): o que cada módulo legado guarda nas páginas do escopo,
// pelos blocos do MD (A1). Puro: sem rede e sem disco. Os blocos nativos, os só por module_id sem caminho
// e os de temaNovo ficam fora (A3), porque não são mapeados.
import { CHAVES_TECNICAS } from '../transform/to-markdown.js';
import { CLASSES, identificarBlocos } from './identidade.js';

export const TIPOS = Object.freeze({
  BOOLEANO: 'booleano', NUMERO: 'número', IMAGEM: 'imagem', LINK: 'link', LISTA: 'lista', GRUPO: 'grupo',
  HTML: 'html', COR: 'cor', CONFIG: 'config', TEXTO: 'texto',
});

const TEM_TAG = /<[a-z]/i;
const COR = /^(#[0-9a-f]{3,8}|rgba?\()/i;
const CONFIG = /^[a-z0-9_-]{1,24}$/;

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
// Um valor vazio não diz o tipo nem tem conteúdo a mapear.
const vazio = (valor) => valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '')
  || (Array.isArray(valor) ? valor.length === 0 : ehObjeto(valor) && Object.keys(valor).length === 0);

// Design (observed-fields.js): a inferência de tipo pelo valor, nesta ordem.
export function tipoDoValor(valor) {
  if (typeof valor === 'boolean') return TIPOS.BOOLEANO;
  if (typeof valor === 'number') return TIPOS.NUMERO;
  if (ehObjeto(valor) && Object.hasOwn(valor, 'src')) return TIPOS.IMAGEM;
  if (ehObjeto(valor) && (Object.hasOwn(valor, 'url') || Object.hasOwn(valor, 'href'))) return TIPOS.LINK;
  if (Array.isArray(valor)) return TIPOS.LISTA;
  if (ehObjeto(valor)) return TIPOS.GRUPO;
  const texto = String(valor);
  if (TEM_TAG.test(texto)) return TIPOS.HTML;
  if (COR.test(texto)) return TIPOS.COR;
  if (CONFIG.test(texto)) return TIPOS.CONFIG;
  return TIPOS.TEXTO;
}

// Um valor de exemplo, em texto, para a pessoa decidir no CSV (o src da imagem, a URL do link).
function exemploDe(valor, tipo) {
  if (tipo === TIPOS.IMAGEM) return String(valor.src ?? '');
  if (tipo === TIPOS.LINK) return String(typeof valor.url === 'object' && valor.url !== null ? valor.url.href ?? '' : valor.url ?? valor.href ?? '');
  if (tipo === TIPOS.LISTA || tipo === TIPOS.GRUPO) return '';
  return String(valor);
}

// Percorre os campos de um bloco. A imagem e o link não são abertos: as chaves de configuração deles
// (A4) não viram campo. As chaves técnicas da MD-03 ficam fora em qualquer nível.
function observar(valor, caminho, registrar) {
  if (vazio(valor)) return;
  const tipo = tipoDoValor(valor);
  registrar(caminho, tipo, valor);
  if (tipo === TIPOS.LISTA) for (const item of valor) observar(item, `${caminho}[]`, registrar);
  if (tipo === TIPOS.GRUPO) {
    for (const [chave, filho] of Object.entries(valor)) if (!CHAVES_TECNICAS.has(chave)) observar(filho, `${caminho}.${chave}`, registrar);
  }
}

// Os caminhos de campo de um bloco, cada um com os tipos vistos nele e os valores de cada tipo, na ordem.
function camposDoBloco(campos) {
  const vistos = new Map();
  if (!ehObjeto(campos)) return vistos;
  const registrar = (caminho, tipo, valor) => {
    if (!vistos.has(caminho)) vistos.set(caminho, new Map());
    if (!vistos.get(caminho).has(tipo)) vistos.get(caminho).set(tipo, []);
    vistos.get(caminho).get(tipo).push(valor);
  };
  for (const [chave, valor] of Object.entries(campos)) if (!CHAVES_TECNICAS.has(chave)) observar(valor, chave, registrar);
  return vistos;
}

// Os blocos legados de cada página, com a identidade (identidade.js).
function* blocosLegados(paginas, opcoes) {
  for (const [indice, { blocos, dependencias }] of paginas.entries()) {
    for (const identificado of identificarBlocos(blocos ?? [], dependencias, opcoes)) {
      if (identificado.classe === CLASSES.LEGADO) yield { indice, ...identificado };
    }
  }
}

// paginas = [{ blocos (do MD), dependencias (linhas de pagina_modulos da página) }].
// Devolve Map<modulo, Map<caminho, { tipo, blocos, outrosTipos: [{ tipo, blocos }], exemplo, valores }>>:
// - blocos: em quantos blocos o campo aparece com valor;
// - tipo: o mais frequente entre os blocos (empate: o primeiro visto); outrosTipos: os outros, para o motivo;
// - exemplo: o primeiro valor do tipo escolhido; valores: os valores distintos de um campo config (a
//   compatibilidade com choice depende deles).
// Todo módulo legado usado entra, mesmo sem nenhum campo com valor.
export function camposObservados(paginas, { temaNovo, temasNativos }) {
  const acumulado = new Map();
  for (const { modulo, bloco } of blocosLegados(paginas, { temaNovo, temasNativos })) {
    if (!acumulado.has(modulo)) acumulado.set(modulo, new Map());
    const doModulo = acumulado.get(modulo);
    for (const [caminho, tipos] of camposDoBloco(bloco.campos)) {
      if (!doModulo.has(caminho)) doModulo.set(caminho, { blocos: 0, tipos: new Map() });
      const campo = doModulo.get(caminho);
      campo.blocos += 1;
      for (const [tipo, valores] of tipos) {
        if (!campo.tipos.has(tipo)) campo.tipos.set(tipo, { blocos: 0, exemplo: exemploDe(valores[0], tipo), valores: new Set() });
        const doTipo = campo.tipos.get(tipo);
        doTipo.blocos += 1;
        if (tipo === TIPOS.CONFIG) for (const valor of valores) doTipo.valores.add(valor);
      }
    }
  }

  const resultado = new Map();
  for (const [modulo, campos] of acumulado) {
    const saida = new Map();
    for (const [caminho, { blocos, tipos }] of campos) {
      // sort é estável: no empate, fica a ordem em que os tipos foram vistos.
      const [[tipo, escolhido], ...outros] = [...tipos].sort((a, b) => b[1].blocos - a[1].blocos);
      saida.set(caminho, {
        tipo, blocos, outrosTipos: outros.map(([t, { blocos: n }]) => ({ tipo: t, blocos: n })),
        exemplo: escolhido.exemplo, valores: [...escolhido.valores].sort(),
      });
    }
    resultado.set(modulo, saida);
  }
  return resultado;
}

// MAP-03: usos (blocos) e páginas de cada módulo legado do escopo. Map<modulo, { tema, usos, paginas }>.
export function usosDosModulos(paginas, { temaNovo, temasNativos }) {
  const usos = new Map();
  for (const { modulo, tema, indice } of blocosLegados(paginas, { temaNovo, temasNativos })) {
    if (!usos.has(modulo)) usos.set(modulo, { tema, usos: 0, paginas: new Set() });
    const doModulo = usos.get(modulo);
    doModulo.usos += 1;
    doModulo.paginas.add(indice);
  }
  return new Map([...usos].map(([modulo, { tema, usos: n, paginas: p }]) => [modulo, { tema, usos: n, paginas: p.size }]));
}
