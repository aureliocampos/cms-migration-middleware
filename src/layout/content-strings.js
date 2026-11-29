// Strings de conteúdo de uma página (A4 com a E1): o que a VAL-04 cobra no layout. Puro: sem rede e sem
// disco. É também a régua da LAY-04: um campo com alguma destas strings precisa de destino aprovado.
import { CHAVES_TECNICAS } from '../transform/to-markdown.js';
import { CLASSES } from '../maps/identidade.js';
import { DESCARTAR } from '../maps/proposer.js';

// A4: as chaves de configuração dentro de imagens e links. Fora de uma imagem ou de um link, a string é
// conteúdo como qualquer outra.
export const CHAVES_DE_CONFIGURACAO = new Set([
  'loading', 'size_type', 'width', 'height', 'max_width', 'max_height', 'open_in_new_tab', 'no_follow', 'rel', 'target',
]);

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
// Imagem e link como na inferência de tipo dos mapas (observed-fields.js): objeto com src, ou com url ou href.
const ehImagemOuLink = (valor) => ehObjeto(valor) && ['src', 'url', 'href'].some((chave) => Object.hasOwn(valor, chave));

// O caminho de campo do mapa: o índice do item de lista vira "[]" (itens[2].titulo → itens[].titulo).
export const caminhoAbstrato = (campo) => campo.replace(/\[\d+\]/g, '[]');

// O próprio caminho e os ancestrais, do mais específico ao mais geral: itens[].titulo → itens[].titulo,
// itens[], itens. Uma imagem ou um link é mapeado inteiro (imagem → imagem_fundo), então imagem.src
// segue o mapa de imagem.
export function ancestrais(campo) {
  const partes = campo.match(/\[\]|[^.[\]]+/g) ?? [];
  const saida = [];
  for (let fim = partes.length; fim > 0; fim--) {
    saida.push(partes.slice(0, fim).reduce((caminho, parte) => (parte === '[]' ? `${caminho}[]`
      : caminho === '' ? parte : `${caminho}.${parte}`), ''));
  }
  return saida;
}

// O destino aprovado de um campo (caminho abstrato) no module-map: o do caminho mais específico que tem
// linha aprovada (o próprio campo ou um ancestral). undefined se nenhum tem.
export function destinoDoCampo(camposDoMapa, campo) {
  const chave = ancestrais(campo).find((caminho) => Object.hasOwn(camposDoMapa ?? {}, caminho));
  return chave === undefined ? undefined : camposDoMapa[chave];
}

// As strings não vazias de um valor, com o caminho de campo concreto (itens[0].titulo). As chaves
// técnicas da MD-03 saem em qualquer nível; as de configuração, só dentro de imagem e link (A4).
function coletar(valor, campo, dentroDeImagemOuLink, saida) {
  if (typeof valor === 'string') {
    if (valor.trim() !== '') saida.push({ campo, valor });
    return;
  }
  if (Array.isArray(valor)) {
    valor.forEach((item, i) => coletar(item, `${campo}[${i}]`, dentroDeImagemOuLink, saida));
    return;
  }
  if (!ehObjeto(valor)) return;
  const configuracao = dentroDeImagemOuLink || ehImagemOuLink(valor);
  for (const [chave, filho] of Object.entries(valor)) {
    if (CHAVES_TECNICAS.has(chave) || (configuracao && CHAVES_DE_CONFIGURACAO.has(chave))) continue;
    coletar(filho, campo === '' ? chave : `${campo}.${chave}`, configuracao, saida);
  }
}

// E1: a string sai da cobrança quando o módulo legado do bloco tem destino descartar aprovado, ou quando o
// campo (ou um ancestral dele) tem descartar aprovado. Só os blocos legados consultam o mapa.
function descartada(identificado, campo, moduleMap) {
  if (identificado.classe !== CLASSES.LEGADO) return false;
  const doModulo = moduleMap?.modulos?.[identificado.modulo];
  if (!doModulo) return false;
  return doModulo.destino === DESCARTAR || destinoDoCampo(doModulo.campos, caminhoAbstrato(campo)) === DESCARTAR;
}

// blocos = saída de identificarBlocos (cada item com { bloco, classe, modulo }), na ordem do MD.
// Devolve { strings: [{ bloco, campo, caminho, valor }], descartadas }, com caminho = <caminho_no_json>.<campo>
// na ordem do MD e das chaves, e descartadas = quantas strings saíram por descarte aprovado (E1).
export function stringsDeConteudo(blocos, moduleMap) {
  const strings = [];
  let descartadas = 0;
  for (const identificado of blocos) {
    const { caminho_no_json: caminhoBloco, campos } = identificado.bloco;
    const doBloco = [];
    coletar(campos, '', false, doBloco);
    for (const { campo, valor } of doBloco) {
      if (descartada(identificado, campo, moduleMap)) descartadas += 1;
      else strings.push({ bloco: caminhoBloco, campo, caminho: campo === '' ? caminhoBloco : `${caminhoBloco}.${campo}`, valor });
    }
  }
  return { strings, descartadas };
}
