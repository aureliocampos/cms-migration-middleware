// Comando layout (LAY-01 a LAY-06, VAL-06, EST-02, EST-03, CLI-01, CLI-02, OBS-01, AGT-06): roda offline,
// sem o token da HubSpot e sem a Claude API (SEG-01). Para cada página do escopo (A2), em ordem de tipo e
// de id: lê o MD (A1), pula a página se as entradas não mudaram (EST-02), resolve o template (LAY-02), faz
// o plano pelo mapa, monta e valida o layout e grava o arquivo e o estado, ou deixa a página pendente com
// o motivo (VAL-06). Cada página tem a sua transação (EST-03): uma execução interrompida é retomada só
// rodando de novo.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { writeFileAtomic } from '../core/files.js';
import { montarLayout, serializarLayout } from '../layout/builder.js';
import { stringsDeConteudo } from '../layout/content-strings.js';
import { planoPorMapa } from '../layout/plan.js';
import { validarLayout } from '../layout/validator.js';
import { jsonCanonico } from '../maps/approve.js';
import { CLASSES, identificarBlocos } from '../maps/identidade.js';
import { DESCARTAR } from '../maps/proposer.js';
import { ESTADOS } from '../store/estados.js';
import { openStore } from '../store/inventory-store.js';
import { lerBlocosDoMarkdown } from '../transform/md-verify.js';
import { caminhoDoMarkdown } from '../transform/to-markdown.js';
import { ARQUIVOS_JSON } from './aprovar-mapas.js';
import { lerArgumentos } from './comum.js';

const USO = 'npm run layout [-- --agente] [--limite <n>]';
export const RODE_APROVAR = 'Rode npm run aprovar-mapas antes.';
const MOTIVOS_NO_RESUMO = 10;
const ORIGEM_MAPA = 'mapa';
const INTEIRO_POSITIVO = /^[1-9]\d*$/;

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

// Segurança: o caminho do MD vem do banco; só é lido se ficar dentro de data/markdown.
function dentroDe(pasta, caminho) {
  const rel = relative(pasta, caminho);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

// CLI-01: --agente e --limite <n>. --limite só com --agente, e só inteiro positivo. Devolve as opções ou null.
function lerOpcoes(argv, err) {
  const lidos = lerArgumentos(argv, { options: { agente: { type: 'boolean' }, limite: { type: 'string' } }, uso: USO }, err);
  if (!lidos) return null;
  const { agente = false, limite } = lidos.values;
  if (limite !== undefined && (!agente || !INTEIRO_POSITIVO.test(limite))) {
    err(agente ? `--limite precisa ser um inteiro positivo: ${limite}` : '--limite só vale com --agente');
    err(`Uso: ${USO}`);
    return null;
  }
  return { agente, limite: limite === undefined ? null : Number(limite) };
}

// Caso de borda (MD inválido, decisão do orquestrador): o MD não existe ou os blocos não podem ser lidos.
// O JSON bruto não é relido (A1).
async function lerMd(dataDir, linha) {
  if (!linha.arquivo_md) return { motivo: 'MD inválido: sem MD' };
  const arquivo = resolve(dirname(dataDir), linha.arquivo_md);
  if (!dentroDe(join(dataDir, 'markdown'), arquivo)) return { motivo: 'MD inválido: fora de data/markdown' };
  let texto;
  try {
    texto = await readFile(arquivo, 'utf8');
  } catch (erro) {
    if (erro.code === 'ENOENT') return { motivo: 'MD inválido: arquivo não encontrado' };
    throw erro;
  }
  const lidos = lerBlocosDoMarkdown(texto);
  return lidos.motivo ? { motivo: `MD inválido: ${lidos.motivo}` } : { texto, blocos: lidos.blocos };
}

// EST-02 (decisão do orquestrador): o sha256 do JSON canônico com o texto do MD, as linhas do module-map
// dos módulos legados da página (null quando não há linha), a linha do template-map e os hashes do
// catálogo dos módulos e do template usados.
function hashDeEntrada({ texto, identificados, moduleMap, linhaTemplate, catalogo }) {
  const doCatalogo = new Map(catalogo.modulos.map(({ caminho, hash }) => [caminho, hash]));
  const modulos = {};
  const usados = {};
  for (const { classe, modulo } of identificados) {
    if (classe === CLASSES.LEGADO) {
      const linha = moduleMap.modulos[modulo] ?? null;
      modulos[modulo] = linha;
      if (linha && linha.destino !== DESCARTAR) usados[linha.destino] = doCatalogo.get(linha.destino) ?? null;
    } else if (classe === CLASSES.TEMA_NOVO) usados[modulo] = doCatalogo.get(modulo) ?? null;
  }
  const template = linhaTemplate ? catalogo.templates.find(({ caminho }) => caminho === linhaTemplate.destino)?.hash ?? null : null;
  return sha256(jsonCanonico({ md: texto, modulos, template: linhaTemplate, catalogo: { modulos: usados, template } }));
}

// LAY-06: data/layouts/<idioma>/<tipo>-<id>.json, com o idioma como na MD-01 (a mesma validação do nome).
function caminhoDoLayout(dataDir, linha) {
  const md = caminhoDoMarkdown(dataDir, linha);
  return join(dataDir, 'layouts', basename(dirname(md)), `${basename(md, '.md')}.json`);
}

// Uma página. Devolve { validada: origem } ou { motivo } (a página fica pendente com layout: <motivo>), ou
// { semMudanca: origem } quando a entrada não mudou (EST-02).
async function processarPagina(linha, contexto) {
  const { ctx, store, moduleMap, templateMap, catalogo } = contexto;
  const md = await lerMd(ctx.dataDir, linha);
  if (md.motivo) return { motivo: md.motivo };
  const identificados = identificarBlocos(md.blocos, store.modulosDaPagina(linha.tipo, linha.id), ctx.migracao);
  const linhaTemplate = templateMap.templates[linha.template_path] ?? null;
  const hash = hashDeEntrada({ texto: md.texto, identificados, moduleMap, linhaTemplate, catalogo });
  if (linha.estado_migracao === ESTADOS.LAYOUT_VALIDADO && linha.hash_entrada_layout === hash) {
    return { semMudanca: linha.origem_layout };
  }

  // LAY-02: sem template no mapa, a página fica pendente, e o agente não é chamado para ela.
  if (!linhaTemplate) return { motivo: `template sem mapa: ${linha.template_path}` };
  const resultado = planoPorMapa({ blocos: identificados, moduleMap });
  // A7 e AGT-06: sem a T20, a página que precisaria do agente fica pendente com ou sem --agente, e a Claude
  // API nunca é chamada. T20: com --agente (e dentro do --limite), é aqui que o agente pede o plano.
  if (resultado.requerAgente) return { motivo: `requer agente: ${resultado.requerAgente}` };
  if (resultado.erro) return { motivo: resultado.erro };

  const template = { caminho: linhaTemplate.destino, area: linhaTemplate.area };
  const layout = montarLayout({ pagina: linha, blocos: identificados, plano: resultado.plano, template });
  const validacao = validarLayout({ layout, blocos: identificados, catalogo, moduleMap, origem: ORIGEM_MAPA, mdTexto: md.texto });
  if (!validacao.ok) return { motivo: validacao.motivo };

  // LAY-06: o arquivo só é gravado depois de validado, de forma atômica; o estado muda depois do arquivo.
  const arquivo = caminhoDoLayout(ctx.dataDir, linha);
  await writeFileAtomic(arquivo, serializarLayout({ ...layout, origem: ORIGEM_MAPA, hashes: { entrada: hash, md: sha256(md.texto) } }));
  const { descartadas } = stringsDeConteudo(identificados, moduleMap);
  store.transacao(() => {
    // EST-01: layout_validado → layout_validado não existe; a página volta antes para md_gerado (EST-02).
    if (linha.estado_migracao === ESTADOS.LAYOUT_VALIDADO) {
      store.mudarEstado(linha.tipo, linha.id, ESTADOS.MD_GERADO, 'entrada do layout mudou');
    }
    store.registrarLayout(linha.tipo, linha.id, {
      origem: ORIGEM_MAPA, arquivo: relative(dirname(ctx.dataDir), arquivo), hash, stringsDescartadas: descartadas,
    });
  });
  return { validada: ORIGEM_MAPA };
}

// CLI-02: os dois mapas aprovados. Devolve { moduleMap, templateMap } ou null (com a mensagem).
async function lerMapas(ctx) {
  const arquivos = [join(ctx.configDir, ARQUIVOS_JSON.moduleMap), join(ctx.configDir, ARQUIVOS_JSON.templateMap)];
  const faltando = arquivos.filter((arquivo) => !existsSync(arquivo));
  if (faltando.length) {
    const raiz = dirname(ctx.dataDir);
    ctx.err(`layout: não encontrado: ${faltando.map((arquivo) => relative(raiz, arquivo)).join(', ')}. ${RODE_APROVAR}`);
    return null;
  }
  const [moduleMap, templateMap] = await Promise.all(arquivos.map(async (arquivo) => JSON.parse(await readFile(arquivo, 'utf8'))));
  return { moduleMap, templateMap };
}

async function gerarLayouts(ctx, store, mapas) {
  const execucaoId = store.iniciarExecucao('layout');
  const contexto = { ctx, store, catalogo: store.lerCatalogo(), ...mapas };
  const escopo = store.paginasDoEscopo();
  const validadas = { mapa: 0, agente: 0 };
  let semMudanca = 0;
  const motivos = new Map();
  for (const linha of escopo) {
    const resultado = await processarPagina(linha, contexto);
    if (resultado.motivo) {
      // VAL-06: a página fica (ou volta) em md_gerado com erro = layout: <motivo>; as outras seguem (EST-03).
      store.reprovarLayout(linha.tipo, linha.id, resultado.motivo);
      motivos.set(resultado.motivo, (motivos.get(resultado.motivo) ?? 0) + 1);
      continue;
    }
    if (resultado.semMudanca !== undefined) semMudanca += 1;
    const origem = resultado.validada ?? resultado.semMudanca;
    validadas[origem] = (validadas[origem] ?? 0) + 1;
  }

  // OBS-01: os totais e os 10 motivos de pendência mais frequentes.
  const pendentes = escopo.length - validadas.mapa - validadas.agente;
  ctx.out(`layout: ${escopo.length} páginas no escopo, ${validadas.mapa} validadas pelo mapa, `
    + `${validadas.agente} validadas pelo agente, ${pendentes} pendentes (${semMudanca} sem mudança desde a última execução)`);
  const ranking = [...motivos].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MOTIVOS_NO_RESUMO);
  if (ranking.length) ctx.out('motivos de pendência mais frequentes:');
  for (const [motivo, n] of ranking) ctx.out(`  ${n} × ${motivo}`);
  store.finalizarExecucao(execucaoId, JSON.stringify({ escopo: escopo.length, ...validadas, pendentes, semMudanca }));
  return 0;
}

// SEG-01 e AGT-06: não usa ctx.client nem a chave da Claude API. ctx.configDir vem do bootstrap (config/);
// ctx.store é opcional (testes); sem ele, o banco fica em data/migracao.db.
export async function run(argv, ctx) {
  const opcoes = lerOpcoes(argv, ctx.err);
  if (!opcoes) return 1;
  const mapas = await lerMapas(ctx);
  if (!mapas) return 1;
  const store = ctx.store ?? openStore(join(ctx.dataDir, 'migracao.db'));
  try {
    return await gerarLayouts(ctx, store, mapas);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
