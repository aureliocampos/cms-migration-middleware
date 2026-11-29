// Comando transform: roda offline e sem token (CLI-02). Para cada página em extraida (VER-03):
// confere o hash do JSON bruto, faz o parse, verifica a cobertura (VER-04), renderiza, grava num
// temporário, lê de volta e verifica (VER-01), promove o arquivo e só então muda o estado (MD-01,
// VER-02, EST-03). Uma falha deixa a página em extraida, com o motivo em erro, e sem MD novo.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parseContent } from '../extract/content-parser.js';
import { ESTADOS } from '../store/estados.js';
import { openStore } from '../store/inventory-store.js';
import { verificarCobertura } from '../transform/coverage.js';
import { frontMatterEsperado } from '../transform/front-matter-esperado.js';
import { verifyMarkdown } from '../transform/md-verify.js';
import { caminhoDoMarkdown, renderMarkdown } from '../transform/to-markdown.js';
import { lerArgumentos } from './comum.js';

const USO = 'npm run transform';
const FALHAS_NO_RESUMO = 10;
export const ERROS = Object.freeze({
  HASH: 'JSON bruto difere do hash; rode extract',
  SEM_RAW: 'JSON bruto não encontrado; rode extract',
  RAW_FORA: 'caminho do JSON bruto fora de data/raw',
});

const sha256 = (dados) => createHash('sha256').update(dados).digest('hex');

// Segurança: os caminhos vêm do banco; só são lidos ou apagados se ficarem dentro da pasta esperada.
function dentroDe(pasta, caminho) {
  const rel = relative(pasta, caminho);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function consultasDeDependencias(store) {
  const template = store.db.prepare('SELECT existe FROM templates WHERE caminho = ?');
  const modulos = store.db.prepare(`SELECT module_id, modulo_caminho AS caminho, existe FROM pagina_modulos
    WHERE tipo = ? AND pagina_id = ? ORDER BY ordem`);
  const estilos = store.db.prepare(`SELECT referencia, caminho, tema, existe, motivo FROM pagina_estilos
    WHERE tipo = ? AND pagina_id = ? ORDER BY ordem`);
  return (linha) => ({
    templateExiste: linha.template_path === null ? null : template.get(linha.template_path)?.existe ?? null,
    // MD-02 (E6): a referência vai para o MD como o item original, não como o texto JSON gravado.
    estilos: estilos.all(linha.tipo, linha.id).map((estilo) => ({ ...estilo, referencia: JSON.parse(estilo.referencia) })),
    modulos: modulos.all(linha.tipo, linha.id).map((modulo) => ({ ...modulo })),
  });
}

async function lerRaw(raiz, dataDir, linha) {
  const arquivo = resolve(raiz, linha.arquivo_raw);
  if (!dentroDe(join(dataDir, 'raw'), arquivo)) return { erro: ERROS.RAW_FORA };
  try {
    return { bytes: await readFile(arquivo) };
  } catch (erro) {
    if (erro.code === 'ENOENT') return { erro: ERROS.SEM_RAW };
    throw erro;
  }
}

// Grava o MD num temporário, lê de volta e verifica (VER-01). Só promove o arquivo se passar; o
// temporário nunca sobra.
async function gravarVerificado(destino, md, esperado) {
  const temporario = join(dirname(destino), `.${basename(destino)}.tmp-${process.pid}`);
  await mkdir(dirname(destino), { recursive: true });
  try {
    await writeFile(temporario, md, 'utf8');
    const verificacao = verifyMarkdown(await readFile(temporario, 'utf8'), esperado);
    if (!verificacao.ok) return verificacao.motivo;
    await rename(temporario, destino);
    return null;
  } finally {
    await rm(temporario, { force: true });
  }
}

// Devolve null quando a página chegou a md_gerado, ou o motivo da falha. Um erro inesperado sobe:
// o estado só muda depois do arquivo, então a próxima execução retoma a página (EST-03).
async function transformarPagina({ linha, dataDir, store, dependenciasDe, gerar }) {
  const raiz = dirname(dataDir);
  const { bytes, erro } = await lerRaw(raiz, dataDir, linha);
  if (erro) return erro;
  if (sha256(bytes) !== linha.hash_raw) return ERROS.HASH;

  const pagina = JSON.parse(bytes.toString('utf8'));
  const blocos = parseContent(pagina);
  const cobertura = verificarCobertura(pagina, blocos);
  if (!cobertura.ok) return cobertura.motivo;

  const dependencias = dependenciasDe(linha);
  const destino = caminhoDoMarkdown(dataDir, linha);
  // E4: o front matter esperado sai do JSON bruto e do SQLite por um caminho próprio, não do gerador.
  const falha = await gravarVerificado(destino, gerar({ pagina, linha, dependencias, blocos }), {
    blocosEsperados: blocos, frontMatterEsperado: frontMatterEsperado({ paginaRaw: pagina, linha, store }),
  });
  if (falha) return falha;

  // O idioma mudou: o MD antigo da mesma página sai antes do estado novo ser gravado.
  const arquivoMd = relative(raiz, destino);
  if (linha.arquivo_md && linha.arquivo_md !== arquivoMd) {
    const antigo = resolve(raiz, linha.arquivo_md);
    if (dentroDe(join(dataDir, 'markdown'), antigo) && antigo.endsWith('.md')) await rm(antigo, { force: true });
  }
  store.mudarEstado(linha.tipo, linha.id, ESTADOS.MD_GERADO, 'md verificado', { arquivo_md: arquivoMd, erro: null });
  return null;
}

async function transformar(ctx, store) {
  const execucaoId = store.iniciarExecucao('transform');
  const dependenciasDe = consultasDeDependencias(store);
  // O gerador é injetável só para os testes provarem que a VER-01 pega um erro de mapeamento (E4).
  const gerar = ctx.renderMarkdown ?? renderMarkdown;
  const pendentes = store.paginasEm(ESTADOS.EXTRAIDA);
  const falhas = [];
  for (const linha of pendentes) {
    const motivo = await transformarPagina({ linha, dataDir: ctx.dataDir, store, dependenciasDe, gerar });
    if (motivo === null) continue;
    store.registrarErro(linha.tipo, linha.id, motivo);
    falhas.push(`${linha.tipo} ${linha.id}: ${motivo}`);
  }

  // OBS-01: o resumo, com as primeiras falhas.
  ctx.out(`transform: ${pendentes.length} em extraida, ${pendentes.length - falhas.length} com md_gerado, ${falhas.length} com erro`);
  for (const falha of falhas.slice(0, FALHAS_NO_RESUMO)) ctx.out(`  ${falha}`);
  if (falhas.length > FALHAS_NO_RESUMO) ctx.out(`  … e mais ${falhas.length - FALHAS_NO_RESUMO}`);

  const codigo = falhas.length ? 1 : 0;
  store.finalizarExecucao(execucaoId, JSON.stringify({ codigo, processadas: pendentes.length, falhas: falhas.length }));
  return codigo;
}

// ctx.store é opcional (testes); sem ele, o banco fica em data/migracao.db (EST-04). Não usa ctx.client.
export async function run(argv, ctx) {
  if (!lerArgumentos(argv, { uso: USO }, ctx.err)) return 1;
  const store = ctx.store ?? openStore(join(ctx.dataDir, 'migracao.db'));
  try {
    return await transformar(ctx, store);
  } finally {
    if (!ctx.store) store.fechar();
  }
}
