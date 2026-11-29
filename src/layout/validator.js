// Validador do layout (VAL-01 a VAL-05 e VAL-07, A4, A11). Puro: sem rede e sem disco. O mesmo validador
// confere o layout do mapa e o do agente; a VAL-07 só roda para o agente. As regras rodam na ordem da
// spec e param na primeira falha, com o motivo que vai para o erro da página ("layout: <motivo>").
import { isDeepStrictEqual } from 'node:util';
import { normalizarCaminhoModulo } from '../extract/dependencies.js';
import { CLASSES } from '../maps/identidade.js';
import { CHAVES_TECNICAS } from '../transform/to-markdown.js';
import { segmento, valorNoCaminho } from './builder.js';
import { stringsDeConteudo } from './content-strings.js';

const LARGURA = 12;
// Design (riscos): uma string de até 3 caracteres só conta como coberta se for o valor inteiro de um campo.
const TAMANHO_CURTO = 3;
// VAL-07 (A11): as chaves de URL e os marcadores de HTML ativo.
const CHAVES_DE_URL = new Set(['src', 'href', 'url']);
const HTML_ATIVO = /<script|<iframe|<style|[\s"'/]on[a-z]+\s*=|javascript:/gi;

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const falha = (motivo) => ({ ok: false, motivo });
const presente = (valor) => valor !== undefined && valor !== null;
const vazio = (valor) => !presente(valor) || (typeof valor === 'string' && valor.trim() === '')
  || (Array.isArray(valor) && valor.length === 0);
// O nó de módulo, como no content-parser (PAR-01, E8): params objeto e type diferente de cell, ou params com
// path ou module_id.
const ehModulo = (no) => ehObjeto(no?.params) && (no.type !== 'cell' || presente(no.params.path) || presente(no.params.module_id));

// Os nós de módulo do layout, na ordem, com o caminho de cada um (o mesmo formato do content-parser).
function nosDeModulo(layoutSections) {
  const saida = [];
  const percorrer = (valor, caminho) => {
    if (valor === null || typeof valor !== 'object') return;
    if (!Array.isArray(valor) && ehModulo(valor)) saida.push({ no: valor, caminho });
    const entradas = Array.isArray(valor) ? valor.map((item, i) => [i, item]) : Object.entries(valor);
    for (const [chave, item] of entradas) if (chave !== 'params') percorrer(item, caminho + segmento(chave));
  };
  percorrer(layoutSections, 'layoutSections');
  return saida;
}

// As strings de um valor, com o caminho de cada uma.
function stringsDe(valor, caminho, saida = []) {
  if (typeof valor === 'string') saida.push({ caminho, valor });
  else if (valor !== null && typeof valor === 'object') {
    const entradas = Array.isArray(valor) ? valor.map((item, i) => [i, item]) : Object.entries(valor);
    for (const [chave, item] of entradas) stringsDe(item, caminho + segmento(chave), saida);
  }
  return saida;
}

// O bloco de origem de cada nó de módulo, pelas origens que o montador gravou no layout.
function origensDosNos(layout, blocos) {
  const porCaminho = new Map(blocos.map((identificado) => [identificado.bloco.caminho_no_json, identificado]));
  const origemDe = new Map();
  for (const [caminhoBloco, caminhos] of Object.entries(layout.origens ?? {})) {
    for (const caminho of caminhos) {
      const no = valorNoCaminho(layout, caminho);
      if (ehObjeto(no) && porCaminho.has(caminhoBloco)) origemDe.set(no, porCaminho.get(caminhoBloco));
    }
  }
  return origemDe;
}

// LAY-03: o nó é o bloco copiado sem mudança (os mesmos campos; o path, se há, é o original do bloco).
function copiadoSemMudanca(no, { bloco }) {
  const semPath = ({ path, ...resto }) => resto;
  const campos = ehObjeto(bloco.campos) ? bloco.campos : {};
  const pathOriginal = no.params.path === undefined || no.params.path === campos.path || no.params.path === bloco.modulo?.path;
  return pathOriginal && isDeepStrictEqual(semPath(no.params), semPath(campos));
}

// VAL-03: a tabela de tipos do design. Devolve o motivo ou null.
function conferirValor(valor, campo, contexto, caminho) {
  const erro = (rotulo) => `${rotulo}: ${contexto.modulo} ${caminho}`;
  if (campo.repetidor) {
    if (!Array.isArray(valor)) return erro('tipo incompatível');
    for (const [i, item] of valor.entries()) {
      const motivo = conferirValor(item, { ...campo, repetidor: null }, contexto, `${caminho}[${i}]`);
      if (motivo) return motivo;
    }
    return null;
  }
  const opcoes = campo.opcoes ?? null;
  const naOpcao = (item) => typeof item === 'string' && (opcoes === null || opcoes.includes(item));
  switch (campo.tipo) {
    case 'text': case 'richtext': case 'html': case 'email':
      return typeof valor === 'string' ? null : erro('tipo incompatível');
    case 'image': case 'backgroundimage':
      return ehObjeto(valor) && typeof valor.src === 'string' ? null : erro('tipo incompatível');
    case 'link':
      return ehObjeto(valor) && ehObjeto(valor.url) ? null : erro('tipo incompatível');
    case 'url':
      return typeof valor === 'string' || (ehObjeto(valor) && typeof valor.href === 'string') ? null : erro('tipo incompatível');
    case 'boolean':
      return typeof valor === 'boolean' ? null : erro('tipo incompatível');
    case 'number':
      return typeof valor === 'number' ? null : erro('tipo incompatível');
    case 'choice':
      if (campo.multiplo ? !Array.isArray(valor) || !valor.every((item) => typeof item === 'string') : typeof valor !== 'string') {
        return erro('tipo incompatível');
      }
      return [valor].flat().every(naOpcao) ? null : erro('opção inválida');
    case 'color':
      return typeof valor === 'string' || (ehObjeto(valor) && typeof valor.color === 'string') ? null : erro('tipo incompatível');
    case 'group':
      return ehObjeto(valor) ? conferirCampos(valor, campo.filhos ?? [], contexto, caminho) : erro('tipo incompatível');
    default:
      // Os tipos raros (form, cta, menu…): só não pode ser null (incerto, ver Achados do design).
      return presente(valor) ? null : erro('tipo incompatível');
  }
}

// VAL-03: cada chave existe no fields.json, com valor compatível, e todo obrigatório está presente e não
// vazio. Na raiz, as chaves técnicas da MD-03 (path, module_id, css…) não são campos do módulo.
function conferirCampos(valores, campos, contexto, prefixo) {
  const porNome = new Map(campos.map((campo) => [campo.nome, campo]));
  const caminhoDe = (chave) => (prefixo === '' ? chave : `${prefixo}.${chave}`);
  for (const [chave, valor] of Object.entries(valores)) {
    const campo = porNome.get(chave);
    if (!campo) {
      if (prefixo === '' && CHAVES_TECNICAS.has(chave)) continue;
      return `campo inexistente: ${contexto.modulo} ${caminhoDe(chave)}`;
    }
    const motivo = conferirValor(valor, campo, contexto, caminhoDe(chave));
    if (motivo) return motivo;
  }
  const faltando = campos.find((campo) => campo.obrigatorio && vazio(valores[campo.nome]));
  return faltando ? `campo obrigatório vazio: ${contexto.modulo} ${caminhoDe(faltando.nome)}` : null;
}

// VAL-02 e VAL-03, por nó de módulo. O nó copiado sem mudança de um bloco de temaNovo usa a referência que
// a Fase 1 resolveu (o path original pode ser relativo).
function conferirModulos(modulos, origemDe, catalogo) {
  const porCaminho = new Map(catalogo.modulos.map((modulo) => [modulo.caminho, modulo]));
  for (const { no } of modulos) {
    const origem = origemDe.get(no);
    const copia = origem && copiadoSemMudanca(no, origem);
    if (copia && origem.classe === CLASSES.NATIVO) continue;
    const chave = copia && origem.classe === CLASSES.TEMA_NOVO ? origem.modulo
      : typeof no.params.path === 'string' ? normalizarCaminhoModulo(no.params.path) : null;
    const doCatalogo = porCaminho.get(chave);
    if (!doCatalogo) return `módulo fora do catálogo: ${no.params.path ?? no.params.module_id ?? '(sem referência)'}`;
    const motivo = conferirCampos(no.params, doCatalogo.campos, { modulo: doCatalogo.caminho }, '');
    if (motivo) return motivo;
  }
  return null;
}

// VAL-04: cada string de conteúdo do bloco precisa estar (includes) numa string dos módulos que vieram do
// mesmo bloco; até 3 caracteres, igual ao valor inteiro. A primeira que falta, na ordem do MD, é o motivo.
function conferirConteudo(blocos, moduleMap, modulos, origemDe) {
  const doBloco = new Map();
  for (const { no } of modulos) {
    const origem = origemDe.get(no);
    if (!origem) continue;
    const caminho = origem.bloco.caminho_no_json;
    if (!doBloco.has(caminho)) doBloco.set(caminho, []);
    doBloco.get(caminho).push(...stringsDe(no.params, '').map(({ valor }) => valor));
  }
  const { strings } = stringsDeConteudo(blocos, moduleMap);
  const perdida = strings.find(({ bloco, valor }) => {
    const doLayout = doBloco.get(bloco) ?? [];
    return valor.length <= TAMANHO_CURTO ? !doLayout.includes(valor) : !doLayout.some((texto) => texto.includes(valor));
  });
  return perdida ? `conteúdo perdido: ${perdida.caminho}` : null;
}

// VAL-05: a forma de layoutSections (decisão do orquestrador). Cada seção e cada nó cell (que não é módulo)
// têm rows em lista de objetos; cada nó tem type, e w inteiro de 1 a 12 e x inteiro ≥ 0 quando presentes;
// a soma de w numa linha é ≤ 12; todo nó de módulo tem params.path em texto.
function conferirNo(no, caminho) {
  const invalida = (detalhe) => `estrutura inválida: ${caminho}: ${detalhe}`;
  if (!ehObjeto(no)) return invalida('não é um nó');
  if (typeof no.type !== 'string' || no.type === '') return invalida('sem type');
  if (presente(no.w) && !(Number.isInteger(no.w) && no.w >= 1 && no.w <= LARGURA)) return invalida('w fora de 1 a 12');
  if (presente(no.x) && !(Number.isInteger(no.x) && no.x >= 0)) return invalida('x negativo ou não inteiro');
  const modulo = ehModulo(no);
  // SPEC_DEVIATION: o nativo só por module_id (A3) não tem path; ele passa com o module_id.
  // Reason: a A3 manda copiar a mesma referência, e esse bloco não tem caminho resolvido.
  if ((modulo || no.type !== 'cell') && typeof no.params?.path !== 'string' && !presente(no.params?.module_id)) {
    return invalida('módulo sem params.path');
  }
  if (no.type === 'cell' && !modulo && !Array.isArray(no.rows)) return invalida('rows não é uma lista');
  if (presente(no.rows)) {
    if (!Array.isArray(no.rows)) return invalida('rows não é uma lista');
    for (const [i, linha] of no.rows.entries()) {
      const caminhoLinha = `${caminho}.rows[${i}]`;
      if (!ehObjeto(linha)) return `estrutura inválida: ${caminhoLinha}: linha não é um objeto`;
      let soma = 0;
      for (const [chave, coluna] of Object.entries(linha)) {
        const motivo = conferirNo(coluna, caminhoLinha + segmento(chave));
        if (motivo) return motivo;
        soma += coluna.w ?? 0;
      }
      if (soma > LARGURA) return `estrutura inválida: ${caminhoLinha}: soma de w maior que 12`;
    }
  }
  if (presente(no.cells)) {
    if (!Array.isArray(no.cells)) return invalida('cells não é uma lista');
    for (const [i, celula] of no.cells.entries()) {
      const motivo = conferirNo(celula, `${caminho}.cells[${i}]`);
      if (motivo) return motivo;
    }
  }
  return null;
}

function conferirEstrutura(layoutSections, template) {
  if (!ehObjeto(layoutSections) || Object.keys(layoutSections).length !== 1) {
    return 'estrutura inválida: layoutSections precisa de uma área só';
  }
  const [area] = Object.keys(layoutSections);
  if (!template.areas.includes(area)) return `área inexistente: ${area} em ${template.caminho}`;
  return conferirNo(layoutSections[area], `layoutSections${segmento(area)}`);
}

// VAL-07 (A11): no layout do agente, toda URL (src, href, url) e todo marcador de HTML ativo precisa estar
// no MD da página. O texto novo não é barrado.
function conferirNovidades(layoutSections, mdTexto) {
  const md = mdTexto.toLowerCase();
  const mdSemEspacos = md.replace(/\s+/g, '');
  const noMd = (texto) => mdTexto.includes(texto) || mdTexto.includes(JSON.stringify(texto).slice(1, -1));
  for (const { caminho, valor } of stringsDe(layoutSections, 'layoutSections')) {
    const chave = caminho.slice(caminho.lastIndexOf('.') + 1);
    if (CHAVES_DE_URL.has(chave) && valor !== '' && !noMd(valor)) return `conteúdo novo do agente: ${caminho}`;
    for (const [marcador] of valor.matchAll(HTML_ATIVO)) {
      const normalizado = marcador.toLowerCase().replace(/^[\s"'/]/, '').replace(/\s+/g, '');
      if (!mdSemEspacos.includes(normalizado)) return `conteúdo novo do agente: ${caminho}`;
    }
  }
  return null;
}

// layout = montarLayout (builder.js); blocos = saída de identificarBlocos; catalogo = store.lerCatalogo();
// moduleMap = config/module-map.json; origem = 'mapa' ou 'agente'; mdTexto = o texto do MD (VAL-07).
// Devolve { ok: true } ou { ok: false, motivo }.
export function validarLayout({ layout, blocos, catalogo, moduleMap, origem, mdTexto = '' }) {
  // VAL-01: o catálogo só tem templates de temaNovo (MAP-01).
  const template = catalogo.templates.find((candidato) => candidato.caminho === layout.templatePath);
  if (!template) return falha(`template fora do catálogo: ${layout.templatePath}`);

  const modulos = nosDeModulo(layout.layoutSections);
  const origemDe = origensDosNos(layout, blocos);
  const motivo = conferirModulos(modulos, origemDe, catalogo)
    ?? conferirConteudo(blocos, moduleMap, modulos, origemDe)
    ?? conferirEstrutura(layout.layoutSections, template)
    ?? (origem === 'agente' ? conferirNovidades(layout.layoutSections, mdTexto) : null);
  return motivo ? falha(motivo) : { ok: true };
}
