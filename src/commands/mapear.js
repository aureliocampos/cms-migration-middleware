// Comando mapear (MAP-01 a MAP-06, OBS-01, SEG-01): monta o catálogo do tema novo (só GET), levanta os
// campos observados nos MDs das páginas do escopo, propõe o destino de módulos, campos e templates e mescla
// a proposta com os CSVs que já existem, sem perder a revisão da pessoa (A13). Se o catálogo falhar, sai
// com 1 sem escrever nada.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { montarCatalogo } from '../catalog/catalog.js';
import { writeFileAtomic } from '../core/files.js';
import { HubSpotError, NetworkError } from '../core/hubspot-client.js';
import { ARQUIVOS, ordenarChaves } from '../maps/approve.js';
import { CsvError, escreverCsv, lerCsv, mesclarCsv } from '../maps/csv-io.js';
import { camposObservados, usosDosModulos } from '../maps/observed-fields.js';
import {
  COLUNAS_CAMPOS, COLUNAS_MODULOS, COLUNAS_TEMPLATES, proporCampos, proporModulos, proporTemplates,
} from '../maps/proposer.js';
import { openStore } from '../store/inventory-store.js';
import { lerBlocosDoMarkdown } from '../transform/md-verify.js';
import { descreverErro, lerArgumentos } from './comum.js';

const USO = 'npm run mapear';
const AVISOS_NO_RESUMO = 10;

// MAP-06: a chave de cada CSV, as colunas que a pessoa edita e as de uso (zeradas quando a linha sai do
// escopo). No de templates, a área anda junto com o destino que a pessoa escolheu.
const CSVS = [
  { nome: 'modulos', colunas: COLUNAS_MODULOS, chave: 'modulo_legado', colunasDaPessoa: ['destino', 'aprovado'], colunasDeUso: ['usos', 'paginas'] },
  { nome: 'campos', colunas: COLUNAS_CAMPOS, chave: ['modulo_legado', 'campo_legado'], colunasDaPessoa: ['destino', 'aprovado'], colunasDeUso: ['blocos'] },
  { nome: 'templates', colunas: COLUNAS_TEMPLATES, chave: 'template_legado', colunasDaPessoa: ['destino', 'area', 'aprovado'], colunasDeUso: ['paginas'] },
];

const ehErroDaApi = (erro) => erro instanceof HubSpotError || erro instanceof NetworkError;
const jsonDoCatalogo = (valor) => `${JSON.stringify(ordenarChaves(valor), null, 2)}\n`;

// Segurança: o caminho do MD vem do banco; só é lido se ficar dentro de data/markdown.
function dentroDe(pasta, caminho) {
  const rel = relative(pasta, caminho);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

// A1: os blocos do MD da página. Um MD ausente ou ilegível deixa a página fora da proposta, com o motivo.
async function blocosDaPagina(dataDir, linha) {
  if (!linha.arquivo_md) return { motivo: 'sem MD' };
  const arquivo = resolve(dirname(dataDir), linha.arquivo_md);
  if (!dentroDe(join(dataDir, 'markdown'), arquivo)) return { motivo: 'MD fora de data/markdown' };
  let texto;
  try {
    texto = await readFile(arquivo, 'utf8');
  } catch (erro) {
    if (erro.code === 'ENOENT') return { motivo: 'MD não encontrado' };
    throw erro;
  }
  const lidos = lerBlocosDoMarkdown(texto);
  return lidos.motivo ? { motivo: `MD inválido: ${lidos.motivo}` } : lidos;
}

// MAP-05: um item por templatePath das páginas do escopo, com o existe da tabela templates.
function templatesUsados(escopo, store) {
  const porCaminho = new Map();
  for (const { template_path: caminho, tipo } of escopo) {
    if (!caminho) continue;
    if (!porCaminho.has(caminho)) porCaminho.set(caminho, { caminho, existe: store.existeDoTemplate(caminho), paginas: 0, tiposPagina: new Set() });
    const usado = porCaminho.get(caminho);
    usado.paginas += 1;
    usado.tiposPagina.add(tipo);
  }
  return [...porCaminho.values()];
}

// MAP-06 e MAP-09: mescla com o CSV que já existe, mantendo o separador dele. Lê tudo antes de escrever:
// um CSV existente mal formado faz o comando sair sem mudar nenhum arquivo.
async function mesclar(pasta, { nome, colunas, chave, colunasDaPessoa, colunasDeUso }, linhas) {
  const arquivo = join(pasta, ARQUIVOS[nome]);
  const proposto = { cabecalho: colunas, linhas };
  if (!existsSync(arquivo)) return { arquivo, conteudo: escreverCsv(colunas, linhas), propostas: linhas.length, novas: linhas.length, fora: 0 };
  const existente = lerCsv(await readFile(arquivo, 'utf8'));
  const chaveDe = (linha) => JSON.stringify([chave].flat().map((coluna) => linha[coluna] ?? ''));
  const antigas = new Set(existente.linhas.map(chaveDe));
  const novas = new Set(linhas.map(chaveDe));
  const mescla = mesclarCsv(existente, proposto, { chave, colunasDaPessoa, colunasDeUso });
  return {
    arquivo, conteudo: escreverCsv(mescla.cabecalho, mescla.linhas, existente.separador), propostas: linhas.length,
    novas: [...novas].filter((k) => !antigas.has(k)).length, fora: [...antigas].filter((k) => !novas.has(k)).length,
  };
}

async function mapear(ctx, store) {
  const { temaNovo, temasNativos } = ctx.migracao;
  let catalogo;
  try {
    catalogo = await montarCatalogo({ client: ctx.client, config: ctx.config, temaNovo });
  } catch (erro) {
    if (!ehErroDaApi(erro)) throw erro;
    ctx.err(`mapear: catálogo indisponível, nada foi escrito — ${descreverErro(erro)}`);
    return 1;
  }

  const escopo = store.paginasDoEscopo();
  const paginas = [];
  const semMd = [];
  for (const linha of escopo) {
    const { blocos, motivo } = await blocosDaPagina(ctx.dataDir, linha);
    if (motivo) semMd.push(`${linha.tipo} ${linha.id}: ${motivo}`);
    else paginas.push({ blocos, dependencias: store.modulosDaPagina(linha.tipo, linha.id) });
  }

  const opcoes = { temaNovo, temasNativos };
  const observados = camposObservados(paginas, opcoes);
  const linhasModulos = proporModulos(observados, catalogo, usosDosModulos(paginas, opcoes));
  const propostas = {
    modulos: linhasModulos,
    campos: proporCampos(observados, linhasModulos, catalogo),
    templates: proporTemplates(templatesUsados(escopo, store), catalogo, opcoes),
  };
  const pastaMapas = join(ctx.dataDir, 'mapas');
  const csvs = [];
  for (const csv of CSVS) {
    try {
      csvs.push(await mesclar(pastaMapas, csv, propostas[csv.nome]));
    } catch (erro) {
      if (!(erro instanceof CsvError)) throw erro;
      ctx.err(`mapear: ${relative(dirname(ctx.dataDir), join(pastaMapas, ARQUIVOS[csv.nome]))} ${erro.message}; nada foi escrito`);
      return 1;
    }
  }

  const pastaCatalogo = join(ctx.dataDir, 'catalogo');
  const arquivosCatalogo = [join(pastaCatalogo, 'modulos.json'), join(pastaCatalogo, 'templates.json')];
  await writeFileAtomic(arquivosCatalogo[0], jsonDoCatalogo(catalogo.modulos));
  await writeFileAtomic(arquivosCatalogo[1], jsonDoCatalogo(catalogo.templates));
  store.substituirCatalogo({ modulos: catalogo.modulos, templates: catalogo.templates });
  for (const { arquivo, conteudo } of csvs) await writeFileAtomic(arquivo, conteudo);

  // OBS-01: as contagens por CSV, os avisos do catálogo e as páginas sem MD.
  const raiz = dirname(ctx.dataDir);
  ctx.out(`mapear: catálogo com ${catalogo.modulos.length} módulos e ${catalogo.templates.length} templates de ${temaNovo}, `
    + `${catalogo.avisos.length} avisos`);
  for (const aviso of catalogo.avisos.slice(0, AVISOS_NO_RESUMO)) ctx.out(`  ${aviso}`);
  if (catalogo.avisos.length > AVISOS_NO_RESUMO) ctx.out(`  … e mais ${catalogo.avisos.length - AVISOS_NO_RESUMO}`);
  ctx.out(`escopo: ${escopo.length} páginas, ${paginas.length} com MD lido, ${semMd.length} sem MD`);
  for (const falha of semMd.slice(0, AVISOS_NO_RESUMO)) ctx.out(`  ${falha}`);
  if (semMd.length > AVISOS_NO_RESUMO) ctx.out(`  … e mais ${semMd.length - AVISOS_NO_RESUMO}`);
  for (const { arquivo, propostas: n, novas, fora } of csvs) {
    ctx.out(`${relative(raiz, arquivo)}: ${n} linhas propostas, ${novas} novas, ${fora} fora do escopo`);
  }
  ctx.out(`catálogo: ${arquivosCatalogo.map((arquivo) => relative(raiz, arquivo)).join(', ')}`);
  return 0;
}

// ctx.client vem do bootstrap (o mapear exige o token). ctx.store é opcional (testes); sem ele, o banco
// fica em data/migracao.db.
export async function run(argv, ctx) {
  if (!lerArgumentos(argv, { uso: USO }, ctx.err)) return 1;
  const store = ctx.store ?? openStore(join(ctx.dataDir, 'migracao.db'));
  try {
    return await mapear(ctx, store);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
