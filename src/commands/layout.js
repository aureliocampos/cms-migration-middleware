// Comando layout (LAY-01 a LAY-06, VAL-06, VAL-07, EST-02, EST-03, CLI-01, CLI-02, OBS-01, AGT-01, AGT-03,
// AGT-05, AGT-06): roda sem o token da HubSpot (SEG-01) e só chama a Claude API com --agente. Para cada
// página do escopo (A2), em ordem de tipo e de id: lê o MD (A1), pula a página se as entradas não mudaram
// (EST-02), resolve o template (LAY-02), lê do JSON bruto só a geometria da grade (E3), faz o plano pelo
// mapa (ou, com --agente, pede ao agente o plano dos blocos que o mapa não resolveu), monta e valida o
// layout e grava o arquivo e o estado, ou deixa a página pendente com o motivo (VAL-06). Cada página tem a sua transação (EST-03): uma execução interrompida é
// retomada só rodando de novo.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { loadAgente, loadConfig } from '../core/config.js';
import { writeFileAtomic } from '../core/files.js';
import { AutenticacaoClaudeError, ClaudeError, createClaudeClient } from '../agent/claude-client.js';
import { pedirPlano } from '../agent/layout-agent.js';
import { montarLayout, serializarLayout } from '../layout/builder.js';
import { stringsDeConteudo } from '../layout/content-strings.js';
import { geometriaDaPagina } from '../layout/geometria.js';
import { planoParcial, planoPorMapa } from '../layout/plan.js';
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
const ORIGEM_AGENTE = 'agente';
// A8: até 2 tentativas por página; a segunda recebe os motivos da primeira (AGT-03).
const TENTATIVAS_DO_AGENTE = 2;
const INTEIRO_POSITIVO = /^[1-9]\d*$/;

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

// Segurança: o caminho do MD e o do JSON bruto vêm do banco; só são lidos dentro de data/markdown e data/raw.
function dentroDe(pasta, caminho) {
  const rel = relative(pasta, caminho);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

// CLI-01 com a E4: --agente e --limite <n>. --limite só com --agente, e só inteiro positivo; com --agente, o
// --limite é obrigatório (A7: o agente é pago). Devolve as opções ou null.
function lerOpcoes(argv, err) {
  const lidos = lerArgumentos(argv, { options: { agente: { type: 'boolean' }, limite: { type: 'string' } }, uso: USO }, err);
  if (!lidos) return null;
  const { agente = false, limite } = lidos.values;
  if (agente && limite === undefined) {
    err('--agente exige --limite <n>');
    err(`Uso: ${USO}`);
    return null;
  }
  if (limite !== undefined && (!agente || !INTEIRO_POSITIVO.test(limite))) {
    err(agente ? `--limite precisa ser um inteiro positivo: ${limite}` : '--limite só vale com --agente');
    err(`Uso: ${USO}`);
    return null;
  }
  return { agente, limite: agente ? Number(limite) : null };
}

// Caso de borda (MD inválido, decisão do orquestrador): o MD não existe ou os blocos não podem ser lidos.
// O conteúdo do layout vem só daqui (A1 com a E3).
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

// E3: do JSON bruto sai só a geometria de layoutSections (geometria.js). O arquivo precisa estar em data/raw
// e ter o hash_raw do inventário, para a grade ser a da mesma versão da página que gerou o MD. Ausente,
// ilegível ou com outro hash, a página fica pendente com JSON bruto inválido: <motivo>.
async function lerGeometria(dataDir, linha) {
  const arquivo = resolve(dirname(dataDir), linha.arquivo_raw);
  if (!dentroDe(join(dataDir, 'raw'), arquivo)) return { motivo: 'JSON bruto inválido: fora de data/raw' };
  let bytes;
  try {
    bytes = await readFile(arquivo);
  } catch (erro) {
    return { motivo: `JSON bruto inválido: ${erro.code === 'ENOENT' ? 'arquivo não encontrado' : `não foi possível ler (${erro.code})`}` };
  }
  if (sha256(bytes) !== linha.hash_raw) return { motivo: 'JSON bruto inválido: hash diferente do inventário' };
  try {
    return { geometria: geometriaDaPagina(JSON.parse(bytes.toString('utf8'))) };
  } catch {
    return { motivo: 'JSON bruto inválido: JSON inválido' };
  }
}

// EST-02 (decisão do orquestrador): o sha256 do JSON canônico com o texto do MD, o hash_raw da página (E3),
// as linhas do module-map dos módulos legados da página (null quando não há linha), a linha do template-map
// e os hashes do catálogo dos módulos e do template usados.
function hashDeEntrada({ texto, hashRaw, identificados, moduleMap, linhaTemplate, catalogo }) {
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
  return sha256(jsonCanonico({ md: texto, raw: hashRaw, modulos, template: linhaTemplate, catalogo: { modulos: usados, template } }));
}

// LAY-06: data/layouts/<idioma>/<tipo>-<id>.json, com o idioma como na MD-01 (a mesma validação do nome).
function caminhoDoLayout(dataDir, linha) {
  const md = caminhoDoMarkdown(dataDir, linha);
  return join(dataDir, 'layouts', basename(dirname(md)), `${basename(md, '.md')}.json`);
}

// Fase D (decisão do orquestrador): o plano final, na ordem dos blocos do MD, com o plano do mapa para os
// blocos que ele resolve e o do agente para os pendentes.
function juntarPlanos(identificados, doMapa, doAgente) {
  const porOrigem = new Map([...doMapa.blocos, ...doAgente.blocos].map((bloco) => [bloco.origem, bloco]));
  return { blocos: identificados.map(({ bloco }) => porOrigem.get(bloco.caminho_no_json)).filter(Boolean) };
}

// AGT-01, AGT-03 e VAL-07: o agente planeja só os blocos pendentes, em até 2 tentativas; o layout passa
// pelo mesmo montador e pelo mesmo validador, com origem = agente. Cada tentativa vai para agente_chamadas
// (OBS-01). Reprovada nas duas, as respostas vão para data/layouts/_reprovados/<tipo>-<id>.json. Devolve
// { layout } ou { motivo }. AutenticacaoClaudeError sobe e para a execução (AGT-05); outro ClaudeError deixa
// só esta página pendente.
async function layoutPeloAgente({ linha, contexto, md, identificados, template, geometria }) {
  const { ctx, store, moduleMap, catalogo, agente, execucaoId } = contexto;
  const parcial = planoParcial({ blocos: identificados, moduleMap });
  if (parcial.erro) return { motivo: parcial.erro };
  const dicas = Object.fromEntries(identificados.filter(({ classe }) => classe === CLASSES.LEGADO)
    .map(({ modulo }) => [modulo, moduleMap.modulos[modulo] ?? null]));
  const reprovadas = [];
  for (let tentativa = 1; tentativa <= TENTATIVAS_DO_AGENTE; tentativa++) {
    let pedido;
    try {
      pedido = await pedirPlano({
        claude: agente.claude, cacheDir: join(ctx.dataDir, 'agente', 'respostas'), agenteConfig: agente.config, md: md.texto,
        blocos: identificados, pendentes: parcial.pendentes, catalogo, template, dicas,
        errosAnteriores: reprovadas.length ? [reprovadas.at(-1).motivo] : [],
      });
    } catch (erro) {
      if (erro instanceof AutenticacaoClaudeError || !(erro instanceof ClaudeError)) throw erro;
      return { motivo: `agente: ${erro.message}` };
    }
    let motivo = pedido.ok ? null : pedido.motivo;
    let layout = null;
    if (pedido.ok) {
      layout = montarLayout({
        pagina: linha, blocos: identificados, plano: juntarPlanos(identificados, parcial.plano, pedido.plano), template, geometria,
      });
      const validacao = validarLayout({ layout, blocos: identificados, catalogo, moduleMap, origem: ORIGEM_AGENTE, mdTexto: md.texto });
      if (!validacao.ok) motivo = validacao.motivo;
    }
    store.registrarChamadaAgente({
      execucaoId, tipo: linha.tipo, paginaId: linha.id, tentativa, hashRequisicao: pedido.hash, reaproveitada: pedido.reaproveitado,
      inputTokens: pedido.usage?.input_tokens ?? 0, outputTokens: pedido.usage?.output_tokens ?? 0,
      cacheReadTokens: pedido.usage?.cache_read_input_tokens ?? 0, resultado: motivo ?? 'validado',
    });
    if (!motivo) return { layout };
    reprovadas.push({ tentativa, motivo, hash: pedido.hash, resposta: pedido.resposta });
  }
  const arquivo = join(ctx.dataDir, 'layouts', '_reprovados', basename(caminhoDoLayout(ctx.dataDir, linha)));
  await writeFileAtomic(arquivo, `${JSON.stringify({ pagina: { tipo: linha.tipo, id: String(linha.id) }, tentativas: reprovadas }, null, 2)}\n`);
  return { motivo: `agente: ${reprovadas.at(-1).motivo}` };
}

// Uma página. Devolve { validada: origem } ou { motivo } (a página fica pendente com layout: <motivo>), ou
// { semMudanca: origem } quando a entrada não mudou (EST-02).
async function processarPagina(linha, contexto) {
  const { ctx, store, moduleMap, templateMap, catalogo, agente } = contexto;
  const md = await lerMd(ctx.dataDir, linha);
  if (md.motivo) return { motivo: md.motivo };
  const identificados = identificarBlocos(md.blocos, store.modulosDaPagina(linha.tipo, linha.id), ctx.migracao);
  const linhaTemplate = templateMap.templates[linha.template_path] ?? null;
  const hash = hashDeEntrada({ texto: md.texto, hashRaw: linha.hash_raw, identificados, moduleMap, linhaTemplate, catalogo });
  if (linha.estado_migracao === ESTADOS.LAYOUT_VALIDADO && linha.hash_entrada_layout === hash) {
    return { semMudanca: linha.origem_layout };
  }

  // LAY-02: sem template no mapa, a página fica pendente, e o agente não é chamado para ela.
  if (!linhaTemplate) return { motivo: `template sem mapa: ${linha.template_path}` };
  const template = { caminho: linhaTemplate.destino, area: linhaTemplate.area };
  const bruto = await lerGeometria(ctx.dataDir, linha);
  if (bruto.motivo) return { motivo: bruto.motivo };
  const { geometria } = bruto;
  const resultado = planoPorMapa({ blocos: identificados, moduleMap });
  let layout;
  let origem = ORIGEM_MAPA;
  if (resultado.requerAgente) {
    // A7 e AGT-06: sem --agente, ou depois de --limite páginas no agente, a página fica pendente.
    if (!agente || agente.restantes <= 0) return { motivo: `requer agente: ${resultado.requerAgente}` };
    agente.restantes -= 1;
    const doAgente = await layoutPeloAgente({ linha, contexto, md, identificados, template, geometria });
    if (doAgente.motivo) return { motivo: doAgente.motivo };
    ({ layout } = doAgente);
    origem = ORIGEM_AGENTE;
  } else {
    if (resultado.erro) return { motivo: resultado.erro };
    layout = montarLayout({ pagina: linha, blocos: identificados, plano: resultado.plano, template, geometria });
    const validacao = validarLayout({ layout, blocos: identificados, catalogo, moduleMap, origem: ORIGEM_MAPA, mdTexto: md.texto });
    if (!validacao.ok) return { motivo: validacao.motivo };
  }

  // LAY-06: o arquivo só é gravado depois de validado, de forma atômica; o estado muda depois do arquivo.
  const arquivo = caminhoDoLayout(ctx.dataDir, linha);
  await writeFileAtomic(arquivo, serializarLayout({ ...layout, origem, hashes: { entrada: hash, md: sha256(md.texto) } }));
  const { descartadas } = stringsDeConteudo(identificados, moduleMap);
  store.transacao(() => {
    // EST-01: layout_validado → layout_validado não existe; a página volta antes para md_gerado (EST-02).
    if (linha.estado_migracao === ESTADOS.LAYOUT_VALIDADO) {
      store.mudarEstado(linha.tipo, linha.id, ESTADOS.MD_GERADO, 'entrada do layout mudou');
    }
    store.registrarLayout(linha.tipo, linha.id, {
      origem, arquivo: relative(dirname(ctx.dataDir), arquivo), hash, stringsDescartadas: descartadas,
    });
  });
  return { validada: origem };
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

async function gerarLayouts(ctx, store, mapas, agente) {
  const execucaoId = store.iniciarExecucao('layout');
  const contexto = { ctx, store, catalogo: store.lerCatalogo(), ...mapas, agente, execucaoId };
  const escopo = store.paginasDoEscopo();
  const validadas = { mapa: 0, agente: 0 };
  let semMudanca = 0;
  const motivos = new Map();
  for (const linha of escopo) {
    let resultado;
    try {
      resultado = await processarPagina(linha, contexto);
    } catch (erro) {
      // AGT-05: a chave foi recusada (401 ou 403). A execução para e sai com 1, sem marcar esta página
      // nem as restantes.
      if (!(erro instanceof AutenticacaoClaudeError)) throw erro;
      ctx.err(`layout: ${erro.message}`);
      store.finalizarExecucao(execucaoId, JSON.stringify({ interrompida: erro.message }));
      return 1;
    }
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
  if (agente) {
    const totais = store.totaisAgente(execucaoId);
    ctx.out(`agente: ${totais.chamadas} chamadas, ${totais.reaproveitadas} respostas reaproveitadas, `
      + `${totais.inputTokens} tokens de entrada, ${totais.outputTokens} tokens de saída`);
  }
  store.finalizarExecucao(execucaoId, JSON.stringify({ escopo: escopo.length, ...validadas, pendentes, semMudanca }));
  return 0;
}

// AGT-06 e SEG-02: só com --agente lê config/agente.json e a chave da Claude API. Como o ctx.client da
// HubSpot, o cliente pode vir pronto no ctx (ctx.claude, nos testes); senão é criado com a chave de
// ctx.config.anthropicKey (bootstrap com requireAnthropicKey) ou do .env, e com ctx.fetch quando há um.
// O teto de páginas no agente é o --limite, obrigatório com --agente (E4).
function criarAgente(ctx, limite) {
  const config = loadAgente({ configDir: ctx.configDir });
  const chave = () => ctx.config?.anthropicKey ?? loadConfig({
    envPath: join(dirname(ctx.dataDir), '.env'), configDir: ctx.configDir, requireToken: false, requireAnthropicKey: true,
  }).anthropicKey;
  const claude = ctx.claude ?? createClaudeClient({ apiKey: chave(), config, logger: ctx.logger, fetch: ctx.fetch });
  return { config, claude, restantes: limite };
}

// SEG-01: não usa ctx.client. ctx.configDir vem do bootstrap (config/); ctx.store é opcional (testes); sem
// ele, o banco fica em data/migracao.db.
export async function run(argv, ctx) {
  const opcoes = lerOpcoes(argv, ctx.err);
  if (!opcoes) return 1;
  const mapas = await lerMapas(ctx);
  if (!mapas) return 1;
  const agente = opcoes.agente ? criarAgente(ctx, opcoes.limite) : null;
  const store = ctx.store ?? openStore(join(ctx.dataDir, 'migracao.db'));
  try {
    return await gerarLayouts(ctx, store, mapas, agente);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
