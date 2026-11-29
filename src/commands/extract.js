// Comando extract: a única etapa que usa a rede (INV-01 a INV-08, DEP-01 a DEP-11, OBS-01).
// Ordem: índices de módulos e templates → listagem das páginas (JSON bruto e linha no banco) →
// checagens únicas na Source Code → dependências → ausentes → legado → resumo.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { writeFileAtomic } from '../core/files.js';
import { HubSpotError, NetworkError } from '../core/hubspot-client.js';
import { createAssetsChecker } from '../extract/assets-check.js';
import { parseContent } from '../extract/content-parser.js';
import {
  caminhoSourceModulo, extrairEstilos, normalizarCaminho, normalizarCaminhoModulo, resolverReferencia, temaDe,
} from '../extract/dependencies.js';
import { listModules } from '../extract/modules-index.js';
import { ListagemError, listAllPages } from '../extract/pages.js';
import { listTemplates } from '../extract/templates-index.js';
import { openStore } from '../store/inventory-store.js';
import { descreverErro, lerArgumentos } from './comum.js';

const USO = 'npm run extract';
// Segurança (S3): o ID vira nome de arquivo; só dígitos impede sair de data/raw/paginas/.
const ID_VALIDO = /^\d+$/;
// Resultado do assets-check → valor de existe no banco (DEP-02).
const EXISTE = new Map([[true, 'sim'], [false, 'nao'], [null, 'indeterminado']]);

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const ehErroDaApi = (erro) => erro instanceof HubSpotError || erro instanceof NetworkError;
const sha256 = (dados) => createHash('sha256').update(dados).digest('hex');

async function hashDoArquivo(caminho) {
  try {
    return sha256(await readFile(caminho));
  } catch (erro) {
    if (erro.code === 'ENOENT') return null;
    throw erro;
  }
}

// DEP-04. Devolve o mapa moduleId → caminho canônico, ou null se a listagem falhou.
async function indexarModulos({ client, config, store, out }) {
  let modulos;
  try {
    modulos = await listModules({ client, path: config.hubspot.modulesListPath, pageSize: config.hubspot.pageSize });
  } catch (erro) {
    if (!ehErroDaApi(erro)) throw erro;
    out(`módulos: listagem indisponível, referências só por module_id ficam indeterminado — ${descreverErro(erro)}`);
    return null;
  }
  const mapa = new Map();
  store.transacao(() => {
    for (const { moduleId, idSandbox, caminho: bruto } of modulos) {
      const caminho = normalizarCaminhoModulo(bruto);
      if (caminho === null) continue;
      store.upsertModulo({ moduleId, idSandbox, caminho, tema: temaDe(caminho) });
      if (moduleId !== null) mapa.set(moduleId, caminho);
    }
  });
  return mapa;
}

// E3. Uma falha aqui só vira aviso: o inventário de páginas não depende dela.
async function indexarTemplates({ client, config, store, out }) {
  let templates;
  try {
    templates = await listTemplates({ client, path: config.hubspot.templatesListPath, pageSize: config.hubspot.pageSize });
  } catch (erro) {
    if (!ehErroDaApi(erro)) throw erro;
    out(`templates: lista de templates indisponível — ${descreverErro(erro)}`);
    return false;
  }
  store.transacao(() => {
    for (const { caminho: bruto, deleted } of templates) {
      const caminho = normalizarCaminho(bruto);
      if (caminho !== null) store.upsertTemplateListado({ caminho, tema: temaDe(caminho), deleted });
    }
  });
  return true;
}

// INV-02 a INV-05. O arquivo é escrito antes do estado (EST-03) e só quando o conteúdo mudou (INV-04).
async function gravarPagina({ pagina, tipo, id, dataDir, store, execucaoId, temaNovo }) {
  const conteudo = JSON.stringify(pagina, null, 2) + '\n';
  const hash = sha256(conteudo);
  const arquivo = join(dataDir, 'raw', 'paginas', `${tipo}-${id}.json`);
  if (await hashDoArquivo(arquivo) !== hash) await writeFileAtomic(arquivo, conteudo);
  const templatePath = normalizarCaminho(pagina.templatePath);
  const tema = temaDe(templatePath);
  const resultado = store.registrarPagina({
    tipo, id, hash, execucaoId, arquivoRaw: relative(dirname(dataDir), arquivo),
    meta: { ...pagina, templatePath, tema, temaLegado: tema !== temaNovo },
  });
  return { resultado, templatePath };
}

function motivoIgnorada(pagina) {
  if (!ehObjeto(pagina)) return 'não é um objeto JSON';
  return `id inválido ${JSON.stringify(String(pagina.id)).slice(0, 40)}`;
}

// INV-01 e INV-07 para um tipo: lista, deduplica por id e grava. Uma falha na listagem não apaga o
// que já foi gravado e deixa o tipo como incompleto (sem marcar ausentes).
async function listarTipo({ tipo, ctx, store, execucaoId, mapa, vistas }) {
  const { client, config, dataDir, out, migracao } = ctx;
  const contagem = { listadas: 0, nova: 0, alterada: 0, inalterada: 0, ignoradas: 0, completa: true };
  const ids = new Set();
  try {
    for await (const { pagina, numeroPagina } of listAllPages({ client, type: tipo, pageSize: config.hubspot.pageSize })) {
      const id = ehObjeto(pagina) ? String(pagina.id) : '';
      if (!ID_VALIDO.test(id)) {
        contagem.ignoradas++;
        out(`${tipo.id}: item ignorado na página ${numeroPagina} da listagem (${motivoIgnorada(pagina)})`);
        continue;
      }
      if (ids.has(id)) continue;
      ids.add(id);
      const { resultado, templatePath } = await gravarPagina({
        pagina, tipo: tipo.id, id, dataDir, store, execucaoId, temaNovo: migracao.temaNovo,
      });
      contagem.listadas++;
      contagem[resultado]++;
      const refs = parseContent(pagina).map((bloco) => resolverReferencia(bloco, templatePath, mapa)).filter(Boolean);
      vistas.push({ tipo: tipo.id, id, templatePath, refs, estilos: extrairEstilos(pagina) });
    }
  } catch (erro) {
    if (!(erro instanceof ListagemError)) throw erro;
    contagem.completa = false;
    out(`${tipo.id}: listagem interrompida na página ${erro.numeroPagina} — ${descreverErro(erro.cause)}`);
  }
  return contagem;
}

// DEP-02, DEP-07 e DEP-11: uma consulta por caminho único, gravada antes das referências que dependem dela.
// As folhas de estilo (tipoAtivo null) não têm tabela própria: o resultado vai para pagina_estilos.
async function checar({ checker, ambiente, store, tipoAtivo, caminhos, paraSourceCode }) {
  const resultadoPorCaminho = new Map();
  const contagem = { sim: 0, nao: 0, indeterminado: 0 };
  for (const caminho of [...caminhos].sort()) {
    const { existe: bruto, status, mensagem } = await checker.check(paraSourceCode(caminho), ambiente);
    const existe = EXISTE.get(bruto);
    if (tipoAtivo !== null) store.gravarChecagem(tipoAtivo, caminho, { existe, status, mensagem: mensagem ?? null, tema: temaDe(caminho) });
    resultadoPorCaminho.set(caminho, { existe, mensagem: mensagem ?? null });
    contagem[existe]++;
  }
  return { resultadoPorCaminho, contagem };
}

const linhaChecagem = (rotulo, { sim, nao, indeterminado }, { checados = 'checados', indeterminados = 'indeterminados' } = {}) =>
  `${rotulo} ${checados}: ${sim + nao + indeterminado} (${sim} existem, ${nao} não existem, ${indeterminado} ${indeterminados})`;

function linhaTipo(tipo, { listadas, nova, alterada, inalterada, ignoradas, completa }, ausentes) {
  const fimAusentes = completa ? `${ausentes} ausentes` : 'ausentes não marcados (listagem incompleta)';
  const fimIgnoradas = ignoradas ? `, ${ignoradas} ignoradas` : '';
  return `${tipo}: ${listadas} listadas, ${nova} novas, ${alterada} alteradas, ${inalterada} inalteradas, ${fimAusentes}${fimIgnoradas}`;
}

async function extrair(ctx, store) {
  const { client, config, contentTypes, out, migracao } = ctx;
  const { temaNovo, temasNativos, ambienteSourceCode } = migracao;
  const execucaoId = store.iniciarExecucao('extract');

  const mapa = await indexarModulos({ client, config, store, out });
  const templatesOk = await indexarTemplates({ client, config, store, out });

  const vistas = [];
  const porTipo = [];
  for (const tipo of contentTypes) {
    porTipo.push({ tipo: tipo.id, contagem: await listarTipo({ tipo, ctx, store, execucaoId, mapa, vistas }) });
  }

  const checker = createAssetsChecker({ client, metadataPath: config.hubspot.sourceCode.metadataPath });
  const ambiente = ambienteSourceCode;
  const templates = await checar({
    checker, ambiente, store, tipoAtivo: 'template', paraSourceCode: (caminho) => caminho,
    caminhos: new Set(vistas.map((pagina) => pagina.templatePath).filter((caminho) => caminho !== null)),
  });
  const pendentes = vistas.flatMap((pagina) => pagina.refs).filter((ref) => ref.existe === undefined);
  const modulos = await checar({
    checker, ambiente, store, tipoAtivo: 'modulo', paraSourceCode: caminhoSourceModulo,
    caminhos: new Set(pendentes.map((ref) => ref.caminhoResolvido)),
  });
  // DEP-11: as folhas já decididas (URL absoluta, sem caminho, caminho inválido) não chamam a API.
  const estilos = await checar({
    checker, ambiente, store, tipoAtivo: null, paraSourceCode: (caminho) => caminho,
    caminhos: new Set(vistas.flatMap((pagina) => pagina.estilos).filter((folha) => folha.existe === undefined).map((folha) => folha.caminho)),
  });

  store.transacao(() => {
    for (const { tipo, id, refs, estilos: folhas } of vistas) {
      store.substituirDependencias(tipo, id, refs.map((ref) => (ref.existe === undefined
        ? { ...ref, existe: modulos.resultadoPorCaminho.get(ref.caminhoResolvido).existe, motivo: null }
        : ref)));
      // Como na DEP-02, um indeterminado da Source Code guarda a mensagem (no motivo).
      store.substituirEstilos(tipo, id, folhas.map((folha) => {
        if (folha.existe !== undefined) return folha;
        const { existe, mensagem } = estilos.resultadoPorCaminho.get(folha.caminho);
        return { ...folha, existe, motivo: existe === 'indeterminado' ? mensagem : null };
      }));
    }
  });

  for (const item of porTipo) item.ausentes = item.contagem.completa ? store.marcarAusentes(item.tipo, execucaoId) : null;
  const dependentes = store.recalcularLegado(temaNovo, temasNativos);

  for (const { tipo, contagem, ausentes } of porTipo) out(linhaTipo(tipo, contagem, ausentes));
  out(linhaChecagem('templates', templates.contagem));
  out(linhaChecagem('módulos', modulos.contagem));
  out(linhaChecagem('folhas de estilo', estilos.contagem, { checados: 'checadas', indeterminados: 'indeterminadas' }));
  out(`páginas que dependem de legado: ${dependentes}`);

  const incompletos = porTipo.filter((item) => !item.contagem.completa).map((item) => item.tipo);
  const indeterminados = templates.contagem.indeterminado + modulos.contagem.indeterminado + estilos.contagem.indeterminado;
  const codigo = incompletos.length || mapa === null || indeterminados ? 1 : 0;
  store.finalizarExecucao(execucaoId, JSON.stringify({
    codigo, tiposIncompletos: incompletos, listagemModulos: mapa !== null, listagemTemplates: templatesOk,
  }));
  return codigo;
}

// ctx.store é opcional (testes); sem ele, o banco fica em data/migracao.db (EST-04).
export async function run(argv, ctx) {
  if (!lerArgumentos(argv, { uso: USO }, ctx.err)) return 1;
  const store = ctx.store ?? openStore(join(ctx.dataDir, 'migracao.db'));
  try {
    return await extrair(ctx, store);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
