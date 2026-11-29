// Catálogo do tema novo (MAP-01, ADR-009). Lê as listagens v4 (módulos, com o fields completo) e v2
// (templates, com o source) só com GET (SEG-01), e guarda só o que a Fase 2 usa: os campos normalizados
// de cada módulo e o nome das áreas drag and drop de cada template de página.
// Segurança: o source, o css, o js e o body das listagens não são guardados nem logados. O source do
// template é lido na hora, só para o cabeçalho e as áreas, e descartado.
import { normalizarCaminho, normalizarCaminhoModulo, temaDe } from '../extract/dependencies.js';
import { listarPorOffset } from '../extract/modules-index.js';

// Design (catalog.js): {% dnd_area "nome" %}, com aspas simples ou duplas e com o {%- que tira o espaço.
const AREA_DND = /\{%-?\s*dnd_area\s+["']([^"']+)["']/g;
// O cabeçalho HubL do template: um comentário HTML no início, com uma linha "chave: valor" por campo.
const CABECALHO = /^\s*<!--([\s\S]*?)-->/;
const LINHA_DO_CABECALHO = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*?)\s*$/;
// template_type da listagem v2 para template de página (P3), usado quando o cabeçalho não diz o tipo.
const TEMPLATE_TYPE_PAGINA = 4;

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);

export function areasDnd(source) {
  if (typeof source !== 'string') return [];
  const areas = [];
  for (const [, nome] of source.matchAll(AREA_DND)) if (!areas.includes(nome)) areas.push(nome);
  return areas;
}

// Campo = { nome, tipo, obrigatorio, multiplo, repetidor: {min,max}|null, opcoes: string[]|null, filhos: Campo[] }.
// opcoes são os valores de um choice (o primeiro item de cada par [valor, rótulo]).
export function normalizarCampos(fields) {
  if (!Array.isArray(fields)) return [];
  return fields.filter((campo) => ehObjeto(campo) && typeof campo.name === 'string' && campo.name !== '').map((campo) => ({
    nome: campo.name,
    tipo: String(campo.type ?? ''),
    obrigatorio: campo.required === true,
    multiplo: campo.multiple === true,
    repetidor: ehObjeto(campo.occurrence)
      ? { min: campo.occurrence.min ?? null, max: campo.occurrence.max ?? null }
      : null,
    opcoes: Array.isArray(campo.choices)
      ? campo.choices.map((opcao) => String(Array.isArray(opcao) ? opcao[0] : ehObjeto(opcao) ? opcao.value : opcao))
      : null,
    filhos: normalizarCampos(campo.children),
  }));
}

function lerCabecalho(source) {
  const valores = {};
  const comentario = typeof source === 'string' ? CABECALHO.exec(source) : null;
  if (!comentario) return valores;
  for (const linha of comentario[1].split('\n')) {
    const partes = LINHA_DO_CABECALHO.exec(linha);
    if (partes) valores[partes[1]] = partes[2];
  }
  return valores;
}

// O fields da v4 vem em lista; um texto é lido como JSON (o fields.json salvo como string).
function camposDoModulo(fields) {
  if (Array.isArray(fields)) return { campos: fields };
  if (typeof fields !== 'string') return { motivo: 'sem fields' };
  try {
    const lidos = JSON.parse(fields);
    return Array.isArray(lidos) ? { campos: lidos } : { motivo: 'fields não é uma lista' };
  } catch {
    return { motivo: 'fields não é um JSON válido' };
  }
}

// Só os módulos de temaNovo entram no catálogo. Os de outros temas são ignorados sem aviso; os de
// temaNovo que ficam de fora vão para os avisos com o motivo.
function modulosDoCatalogo(itens, temaNovo, avisos) {
  const modulos = [];
  for (const item of itens) {
    const caminho = normalizarCaminhoModulo(item?.path);
    if (caminho === null || temaDe(caminho) !== temaNovo) continue;
    if (item.deleted === true) {
      avisos.push(`módulo ${caminho}: excluído`);
      continue;
    }
    const { campos, motivo } = camposDoModulo(item.fields);
    if (motivo) {
      avisos.push(`módulo ${caminho}: ${motivo}`);
      continue;
    }
    const moduleId = item.moduleId === undefined || item.moduleId === null ? null : String(item.moduleId);
    modulos.push({ caminho, moduleId, campos: normalizarCampos(campos) });
  }
  return modulos;
}

const ehPartial = (caminho, prefixo) => caminho.slice(prefixo.length).split('/').includes('partials');

// Design: template em <temaNovo>/templates/, fora de partials/, de página, disponível para conteúdo novo e
// com pelo menos uma área drag and drop. O cabeçalho do source vale primeiro; sem a chave, vale a listagem.
function motivoDeFora(item, cabecalho, areas) {
  if (item.deleted === true) return 'excluído';
  const tipo = cabecalho.templateType ?? (item.template_type === TEMPLATE_TYPE_PAGINA ? 'page' : item.template_type);
  if (tipo !== 'page') return `não é template de página (${tipo ?? 'sem tipo'})`;
  const disponivel = cabecalho.isAvailableForNewContent !== undefined
    ? cabecalho.isAvailableForNewContent === 'true'
    : item.is_available_for_new_content === true;
  if (!disponivel) return 'indisponível para conteúdo novo';
  if (areas.length === 0) return 'sem área drag and drop';
  return null;
}

function templatesDoCatalogo(itens, temaNovo, avisos) {
  const prefixo = `${temaNovo}/templates/`;
  const templates = [];
  for (const item of itens) {
    const caminho = normalizarCaminho(item?.path);
    if (caminho === null || !caminho.startsWith(prefixo)) continue;
    if (ehPartial(caminho, prefixo)) {
      avisos.push(`template ${caminho}: partial`);
      continue;
    }
    const areas = areasDnd(item.source);
    const motivo = motivoDeFora(item, lerCabecalho(item.source), areas);
    if (motivo) avisos.push(`template ${caminho}: ${motivo}`);
    else templates.push({ caminho, areas });
  }
  return templates;
}

const porCaminho = (a, b) => (a.caminho < b.caminho ? -1 : a.caminho > b.caminho ? 1 : 0);

// MAP-01. config = a config da HubSpot (config.hubspot: modulesListPath, templatesListPath e pageSize).
// Um erro de listagem sobe para quem chama: o mapear sai com 1 sem escrever nada.
export async function montarCatalogo({ client, config, temaNovo }) {
  const { modulesListPath, templatesListPath, pageSize } = config.hubspot;
  // O mapear de listarPorOffset devolve o próprio objeto, que só é lido aqui e não sai desta função.
  const itensModulos = await listarPorOffset({ client, path: modulesListPath, pageSize }, (objeto) => objeto);
  const itensTemplates = await listarPorOffset({ client, path: templatesListPath, pageSize }, (objeto) => objeto);
  const avisos = [];
  const modulos = modulosDoCatalogo(itensModulos, temaNovo, avisos).sort(porCaminho);
  const templates = templatesDoCatalogo(itensTemplates, temaNovo, avisos).sort(porCaminho);
  return { modulos, templates, avisos: avisos.sort() };
}
