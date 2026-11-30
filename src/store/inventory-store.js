// Repositório do inventário em SQLite (EST-03, EST-04, ADR-008). Todo o uso de node:sqlite fica
// em src/store/. Segurança: os valores entram só como parâmetros (?), nunca concatenados no SQL.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CLASSES, identificarBloco } from '../maps/identidade.js';
import { migrar } from './schema.js';
import { ESTADOS, assertTransicao } from './estados.js';

const EM_MEMORIA = ':memory:';

// Colunas de paginas que vêm do JSON da página no HubSpot. Os nomes created, updated, slug, url,
// Os nomes seguem o relatório de campos da Fase 0 (API 2026-09): published, não currentlyPublished.
const CAMPOS_HUBSPOT = [
  ['nome', 'name'], ['slug', 'slug'], ['url', 'url'], ['dominio', 'domain'], ['idioma', 'language'],
  ['id_original', 'translatedFromId'], ['template_path', 'templatePath'], ['estado_hubspot', 'state'],
  ['criada_em', 'createdAt'], ['atualizada_em', 'updatedAt'], ['publicada_em', 'publishDate'],
];
const COLUNAS_META = [...CAMPOS_HUBSPOT.map(([coluna]) => coluna), 'tema', 'tema_legado', 'publicada', 'arquivada'];

// Colunas que mudarEstado aceita em extras. Nomes de coluna não podem ir como parâmetro (?),
// então só entram os desta lista fixa. Fase 2: as colunas do layout (schema v3).
const EXTRAS_PERMITIDOS = new Set(['arquivo_md', 'erro', 'origem_layout', 'arquivo_layout', 'hash_entrada_layout', 'strings_descartadas']);

// Fase 2: as colunas do layout voltam a vazio quando o layout é reprovado.
const LAYOUT_VAZIO = { origem_layout: null, arquivo_layout: null, hash_entrada_layout: null, strings_descartadas: null };

// JSON com as chaves ordenadas: o mesmo conteúdo dá sempre o mesmo texto e o mesmo hash (EST-02).
const ordenarChaves = (valor) => {
  if (Array.isArray(valor)) return valor.map(ordenarChaves);
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.keys(valor).sort().map((chave) => [chave, ordenarChaves(valor[chave])]));
};
const jsonCanonico = (valor) => JSON.stringify(ordenarChaves(valor));
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

// gravarChecagem: tipo do ativo → tabela. Nome de tabela não vai como parâmetro, então só estes.
const TABELAS_CHECAGEM = { template: 'templates', modulo: 'modulos' };

// Relatório: SQL fixo, sem valor externo. "Não encontrado" segue o modulos_ausentes do MD (nao ou nao_encontrado),
// e uma referência usa um módulo pelo caminho resolvido ou, sem ele, pelo module_id (REP-04).
const EXISTE_AUSENTE = "('nao', 'nao_encontrado')";
const MODULO_DA_REFERENCIA = `(pm.modulo_caminho = m.caminho
  OR (pm.modulo_caminho IS NULL AND m.module_id IS NOT NULL AND pm.module_id = m.module_id))`;

// DEP-09 (E2 e E6): um módulo ou folha de estilo está em ordem se é nativo, ou se está em temaNovo e existe.
const emOrdem = (tema, existe, temaNovo, temasNativos) => temasNativos.includes(tema) || (tema === temaNovo && existe === 'sim');

// REP-02: o motivo de uma pendência do layout é o texto do erro até o primeiro ":" depois de "layout: "
// (layout: requer agente: antigo/modules/x titulo → requer agente). Sem ":", é o resto inteiro.
const PREFIXO_LAYOUT = 'layout: ';
export function motivoDaPendencia(erro) {
  const resto = erro.slice(PREFIXO_LAYOUT.length);
  const fim = resto.indexOf(':');
  return fim === -1 ? resto : resto.slice(0, fim);
}

// A2: as páginas do escopo da Fase 2 (não arquivadas, vistas na listagem e que dependem de legado).
const ESCOPO = 'p.arquivada = 0 AND p.ausente_na_listagem = 0 AND p.depende_de_legado = 1';

// R6: nome do arquivo sem a extensão e sem o sufixo a partir de "__" (levantada-de-mao__excluido.html).
const nomeBase = (caminho) => basename(caminho).replace(/\.[^.]*$/, '').split('__')[0].toLowerCase();

const texto = (valor) => (valor === undefined || valor === null ? null : String(valor));
const flag = (valor) => (valor === undefined || valor === null ? null : Number(valor === true));

// meta = os campos da página no HubSpot, mais tema e temaLegado (calculados por quem chama, DEP-01).
function colunasDaPagina(meta) {
  return [
    ...CAMPOS_HUBSPOT.map(([, campo]) => texto(meta[campo])),
    String(meta.tema), Number(meta.temaLegado === true),
    flag(meta.published), Number(meta.archivedInDashboard === true), // INV-03
  ];
}

// agora é injetável para os testes; fora deles, ISO 8601 em UTC.
export function openStore(caminho, { agora = () => new Date().toISOString() } = {}) {
  if (caminho !== EM_MEMORIA) mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA foreign_keys = ON');
  migrar(db);

  // BEGIN, fn e COMMIT, ou ROLLBACK se fn lançar. Dentro de outra transação, fn roda nela:
  // a externa decide o commit ou o rollback de tudo.
  function transacao(fn) {
    if (db.isTransaction) return fn();
    db.exec('BEGIN');
    try {
      const resultado = fn();
      db.exec('COMMIT');
      return resultado;
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }
  }

  const sql = {
    novaExecucao: db.prepare('INSERT INTO execucoes (comando, inicio) VALUES (?, ?)'),
    fimExecucao: db.prepare('UPDATE execucoes SET fim = ?, resultado = ? WHERE id = ?'),
    pagina: db.prepare('SELECT estado_migracao, hash_raw FROM paginas WHERE tipo = ? AND id = ?'),
    inserirPagina: db.prepare(`INSERT INTO paginas (tipo, id, ${COLUNAS_META.join(', ')},
      estado_migracao, hash_raw, arquivo_raw, vista_em_execucao)
      VALUES (?, ?, ${COLUNAS_META.map(() => '?').join(', ')}, ?, ?, ?, ?)`),
    atualizarPagina: db.prepare(`UPDATE paginas SET ${COLUNAS_META.map((c) => `${c} = ?`).join(', ')},
      estado_migracao = ?, hash_raw = ?, arquivo_raw = ?, vista_em_execucao = ?, ausente_na_listagem = 0,
      origem_layout = NULL, arquivo_layout = NULL, hash_entrada_layout = NULL, strings_descartadas = NULL, erro = NULL
      WHERE tipo = ? AND id = ?`),
    paginaVista: db.prepare('UPDATE paginas SET vista_em_execucao = ?, ausente_na_listagem = 0 WHERE tipo = ? AND id = ?'),
    evento: db.prepare('INSERT INTO eventos (tipo, pagina_id, de, para, quando, detalhe) VALUES (?, ?, ?, ?, ?, ?)'),
    ausentes: db.prepare('UPDATE paginas SET ausente_na_listagem = 1 WHERE tipo = ? AND vista_em_execucao <> ?'),
    paginasEm: db.prepare('SELECT * FROM paginas WHERE estado_migracao = ? ORDER BY tipo, id'),
    erro: db.prepare('UPDATE paginas SET erro = ? WHERE tipo = ? AND id = ?'),
    upsertModulo: db.prepare(`INSERT INTO modulos (caminho, tema, module_id, id_sandbox, na_listagem) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT (caminho) DO UPDATE SET tema = excluded.tema, module_id = excluded.module_id,
      id_sandbox = excluded.id_sandbox, na_listagem = 1`),
    upsertTemplate: db.prepare(`INSERT INTO templates (caminho, tema, na_listagem, deleted_na_listagem) VALUES (?, ?, 1, ?)
      ON CONFLICT (caminho) DO UPDATE SET tema = excluded.tema, na_listagem = 1, deleted_na_listagem = excluded.deleted_na_listagem`),
    removerDependencias: db.prepare('DELETE FROM pagina_modulos WHERE tipo = ? AND pagina_id = ?'),
    removerEstilos: db.prepare('DELETE FROM pagina_estilos WHERE tipo = ? AND pagina_id = ?'),
    inserirEstilo: db.prepare(`INSERT INTO pagina_estilos (tipo, pagina_id, ordem, referencia, caminho, tema, existe, motivo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    estilosDasPaginas: db.prepare('SELECT tipo, pagina_id, tema, existe FROM pagina_estilos'),
    inserirDependencia: db.prepare(`INSERT INTO pagina_modulos (tipo, pagina_id, ordem, estrutura, caminho_no_json,
      tipo_referencia, referencia, module_id, modulo_caminho, existe, motivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    checagem: Object.fromEntries(Object.entries(TABELAS_CHECAGEM).map(([tipo, tabela]) => [tipo, db.prepare(
      `INSERT INTO ${tabela} (caminho, tema, existe, status, mensagem, checado_em) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (caminho) DO UPDATE SET existe = excluded.existe, status = excluded.status,
      mensagem = excluded.mensagem, checado_em = excluded.checado_em`,
    )])),
    paginasComTemplate: db.prepare(`SELECT p.tipo, p.id, p.tema, t.existe AS template_existe
      FROM paginas p LEFT JOIN templates t ON t.caminho = p.template_path`),
    modulosDasPaginas: db.prepare(`SELECT pm.tipo, pm.pagina_id, pm.existe AS existe_referencia,
      m.tema, m.existe AS existe_modulo FROM pagina_modulos pm LEFT JOIN modulos m ON m.caminho = pm.modulo_caminho`),
    legado: db.prepare('UPDATE paginas SET depende_de_legado = ? WHERE tipo = ? AND id = ?'),
    listarPaginas: db.prepare(`SELECT p.tipo, p.id, p.nome, p.url, p.slug, p.idioma, p.id_original, p.tema, p.tema_legado,
      p.template_path, t.existe AS template_existe, p.depende_de_legado,
      (SELECT COUNT(*) FROM pagina_modulos pm WHERE pm.tipo = p.tipo AND pm.pagina_id = p.id) AS quantidade_modulos,
      (SELECT COUNT(*) FROM pagina_modulos pm WHERE pm.tipo = p.tipo AND pm.pagina_id = p.id
        AND pm.existe IN ${EXISTE_AUSENTE}) AS modulos_nao_encontrados,
      p.estado_hubspot, p.arquivada, p.criada_em, p.atualizada_em, p.publicada_em, p.estado_migracao, p.arquivo_md,
      p.origem_layout, p.arquivo_layout, p.strings_descartadas, p.erro
      FROM paginas p LEFT JOIN templates t ON t.caminho = p.template_path
      ORDER BY p.tipo, length(p.id), p.id`),
    totalPaginas: db.prepare('SELECT COUNT(*) AS paginas, SUM(depende_de_legado) AS dependem FROM paginas'),
    totalTemplatesInexistentes: db.prepare(`SELECT COUNT(DISTINCT p.template_path) AS n
      FROM paginas p JOIN templates t ON t.caminho = p.template_path WHERE t.existe = 'nao'`),
    totalModulosNaoEncontrados: db.prepare(`SELECT COUNT(DISTINCT COALESCE(modulo_caminho, referencia)) AS n
      FROM pagina_modulos WHERE existe IN ${EXISTE_AUSENTE}`),
    usoPorTema: db.prepare(`WITH temas AS (SELECT tema FROM paginas UNION SELECT tema FROM templates UNION SELECT tema FROM modulos
        UNION SELECT tema FROM pagina_estilos WHERE tema IS NOT NULL)
      SELECT temas.tema,
      (SELECT COUNT(*) FROM paginas p WHERE p.tema = temas.tema) AS paginas_template,
      (SELECT COUNT(*) FROM paginas p WHERE EXISTS (SELECT 1 FROM pagina_modulos pm JOIN modulos m ON ${MODULO_DA_REFERENCIA}
        WHERE pm.tipo = p.tipo AND pm.pagina_id = p.id AND m.tema = temas.tema)) AS paginas_modulo,
      (SELECT COUNT(*) FROM paginas p WHERE EXISTS (SELECT 1 FROM pagina_estilos pe
        WHERE pe.tipo = p.tipo AND pe.pagina_id = p.id AND pe.tema = temas.tema)) AS paginas_estilo
      FROM temas ORDER BY temas.tema`),
    ultimaExtracao: db.prepare(`SELECT resultado FROM execucoes WHERE comando = 'extract' AND resultado IS NOT NULL
      ORDER BY id DESC LIMIT 1`),
    templatesOrfaos: db.prepare(`SELECT caminho, tema FROM templates t WHERE na_listagem = 1 AND deleted_na_listagem = 0
      AND NOT EXISTS (SELECT 1 FROM paginas p WHERE p.template_path = t.caminho) ORDER BY tema, caminho`),
    modulosOrfaos: db.prepare(`SELECT caminho, tema, module_id FROM modulos m WHERE na_listagem = 1
      AND NOT EXISTS (SELECT 1 FROM pagina_modulos pm WHERE ${MODULO_DA_REFERENCIA}) ORDER BY tema, caminho`),
    templatesListados: db.prepare('SELECT caminho FROM templates WHERE na_listagem = 1 AND deleted_na_listagem = 0 ORDER BY caminho'),
    templatesInexistentes: db.prepare(`SELECT t.caminho, t.tema, COUNT(*) AS paginas
      FROM paginas p JOIN templates t ON t.caminho = p.template_path WHERE t.existe = 'nao'
      GROUP BY t.caminho, t.tema ORDER BY t.caminho`),
    // Fase 2. A2: o escopo são as páginas não arquivadas, vistas na listagem e que dependem de legado.
    // LAY-01: só as em md_gerado ou layout_validado, em ordem de tipo e de id numérico.
    paginasDoEscopo: db.prepare(`SELECT * FROM paginas WHERE arquivada = 0 AND ausente_na_listagem = 0
      AND depende_de_legado = 1 AND estado_migracao IN ('md_gerado', 'layout_validado')
      ORDER BY tipo, length(id), id`),
    // REP-02: as validadas do escopo por origem e os erros de layout das pendentes do escopo.
    validadasPorOrigem: db.prepare(`SELECT p.origem_layout AS origem, COUNT(*) AS paginas FROM paginas p
      WHERE ${ESCOPO} AND p.estado_migracao = 'layout_validado' GROUP BY p.origem_layout`),
    errosDeLayout: db.prepare(`SELECT p.erro FROM paginas p WHERE ${ESCOPO} AND p.erro LIKE 'layout: %'`),
    // REP-02: as referências de módulo das páginas do escopo que ainda não estão em layout_validado.
    modulosDasPendentes: db.prepare(`SELECT pm.tipo, pm.pagina_id, pm.module_id, pm.modulo_caminho, pm.referencia, pm.existe,
      m.tema, m.existe AS existe_modulo FROM pagina_modulos pm JOIN paginas p ON p.tipo = pm.tipo AND p.id = pm.pagina_id
      LEFT JOIN modulos m ON m.caminho = pm.modulo_caminho
      WHERE ${ESCOPO} AND p.estado_migracao <> 'layout_validado'`),
    // A3: a referência resolvida de cada bloco da página, com o tema e o existe da tabela modulos (só leitura).
    modulosDaPagina: db.prepare(`SELECT pm.ordem, pm.caminho_no_json, pm.module_id, pm.modulo_caminho, pm.referencia, pm.existe,
      m.tema, m.existe AS existe_modulo FROM pagina_modulos pm LEFT JOIN modulos m ON m.caminho = pm.modulo_caminho
      WHERE pm.tipo = ? AND pm.pagina_id = ? ORDER BY pm.ordem`),
    existeDoTemplate: db.prepare('SELECT existe FROM templates WHERE caminho = ?'),
    limparCatalogoModulos: db.prepare('DELETE FROM catalogo_modulos'),
    limparCatalogoTemplates: db.prepare('DELETE FROM catalogo_templates'),
    inserirCatalogoModulo: db.prepare('INSERT INTO catalogo_modulos (caminho, module_id, campos, hash) VALUES (?, ?, ?, ?)'),
    inserirCatalogoTemplate: db.prepare('INSERT INTO catalogo_templates (caminho, areas, hash) VALUES (?, ?, ?)'),
    catalogoModulos: db.prepare('SELECT caminho, module_id, campos, hash FROM catalogo_modulos ORDER BY caminho'),
    catalogoTemplates: db.prepare('SELECT caminho, areas, hash FROM catalogo_templates ORDER BY caminho'),
    inserirChamadaAgente: db.prepare(`INSERT INTO agente_chamadas (execucao_id, tipo, pagina_id, tentativa, hash_requisicao,
      reaproveitada, input_tokens, output_tokens, cache_read_tokens, resultado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    // OBS-01: os tokens somados são só os das chamadas feitas; a resposta reaproveitada não gasta nada.
    totaisAgente: db.prepare(`SELECT COALESCE(SUM(reaproveitada = 0), 0) AS chamadas,
      COALESCE(SUM(reaproveitada = 1), 0) AS reaproveitadas,
      COALESCE(SUM(CASE WHEN reaproveitada = 0 THEN input_tokens END), 0) AS input_tokens,
      COALESCE(SUM(CASE WHEN reaproveitada = 0 THEN output_tokens END), 0) AS output_tokens,
      COALESCE(SUM(CASE WHEN reaproveitada = 0 THEN cache_read_tokens END), 0) AS cache_read_tokens
      FROM agente_chamadas WHERE execucao_id = ?`),
  };

  const gravarEvento = (tipo, id, de, para, detalhe) => sql.evento.run(tipo, id, de, para, agora(), detalhe ?? null);

  function iniciarExecucao(comando) {
    return Number(sql.novaExecucao.run(comando, agora()).lastInsertRowid);
  }

  function finalizarExecucao(id, resultado) {
    sql.fimExecucao.run(agora(), texto(resultado), id);
  }

  // INV-04 (mesmo hash: nada muda além da execução em que foi vista), INV-05 (hash novo: volta
  // para extraida, com o evento conteudo_alterado) e a transição nova → extraida (EST-01, EST-02).
  function registrarPagina({ tipo, id, hash, meta, arquivoRaw, execucaoId }) {
    return transacao(() => {
      const atual = sql.pagina.get(tipo, id);
      if (!atual) {
        assertTransicao(null, ESTADOS.EXTRAIDA);
        sql.inserirPagina.run(tipo, id, ...colunasDaPagina(meta), ESTADOS.EXTRAIDA, hash, arquivoRaw, execucaoId);
        gravarEvento(tipo, id, null, ESTADOS.EXTRAIDA, 'nova');
        return 'nova';
      }
      if (atual.hash_raw === hash) {
        sql.paginaVista.run(execucaoId, tipo, id);
        return 'inalterada';
      }
      // Em extraida, a página já está no destino: não há transição, só o registro da alteração. O conteúdo mudou:
      // o layout, as strings descartadas e o erro da etapa anterior já não valem (E5), e o UPDATE os limpa.
      if (atual.estado_migracao !== ESTADOS.EXTRAIDA) assertTransicao(atual.estado_migracao, ESTADOS.EXTRAIDA);
      sql.atualizarPagina.run(...colunasDaPagina(meta), ESTADOS.EXTRAIDA, hash, arquivoRaw, execucaoId, tipo, id);
      gravarEvento(tipo, id, atual.estado_migracao, ESTADOS.EXTRAIDA, 'conteudo_alterado');
      return 'alterada';
    });
  }

  // EST-01 e EST-02: valida a transição e grava o estado, os extras e o evento numa transação.
  function mudarEstado(tipo, id, para, detalhe, extras = {}) {
    const colunas = Object.keys(extras);
    const proibida = colunas.find((coluna) => !EXTRAS_PERMITIDOS.has(coluna));
    if (proibida !== undefined) throw new Error(`Campo não permitido em mudarEstado: ${proibida}`);
    return transacao(() => {
      const atual = sql.pagina.get(tipo, id);
      if (!atual) throw new Error(`Página não encontrada no inventário: ${tipo} ${id}`);
      assertTransicao(atual.estado_migracao, para);
      const sets = ['estado_migracao = ?', ...colunas.map((coluna) => `${coluna} = ?`)].join(', ');
      db.prepare(`UPDATE paginas SET ${sets} WHERE tipo = ? AND id = ?`)
        .run(para, ...colunas.map((coluna) => texto(extras[coluna])), tipo, id);
      gravarEvento(tipo, id, atual.estado_migracao, para, detalhe);
    });
  }

  // INV-06: marca, sem apagar, as páginas do tipo que não foram vistas nesta execução. Devolve quantas.
  function marcarAusentes(tipo, execucaoId) {
    return Number(sql.ausentes.run(tipo, execucaoId).changes);
  }

  // VER-02: grava (ou limpa, com null) o erro da página sem mudar o estado nem gravar evento.
  function registrarErro(tipo, id, mensagem) {
    if (sql.erro.run(texto(mensagem), tipo, id).changes === 0) throw new Error(`Página não encontrada no inventário: ${tipo} ${id}`);
  }

  function paginasEm(estado) {
    return sql.paginasEm.all(estado).map((linha) => ({ ...linha }));
  }

  // DEP-04: módulo da listagem v4. Atualizar não apaga a checagem de existência já gravada.
  function upsertModulo({ moduleId, idSandbox, caminho, tema }) {
    sql.upsertModulo.run(caminho, tema, texto(moduleId), texto(idSandbox));
  }

  // E3: template da listagem v2, com o deleted dela.
  function upsertTemplateListado({ caminho, tema, deleted }) {
    sql.upsertTemplate.run(caminho, tema, Number(deleted === true));
  }

  // DEP-05: troca todas as referências da página de uma vez. refs[] = { ordem, estrutura, caminhoNoJson,
  // tipoReferencia, referencia, moduleId, caminhoResolvido, existe, motivo }.
  function substituirDependencias(tipo, id, refs) {
    transacao(() => {
      sql.removerDependencias.run(tipo, id);
      for (const ref of refs) {
        sql.inserirDependencia.run(tipo, id, ref.ordem, ref.estrutura, ref.caminhoNoJson, ref.tipoReferencia,
          String(ref.referencia), texto(ref.moduleId), texto(ref.caminhoResolvido), ref.existe, texto(ref.motivo));
      }
    });
  }

  // DEP-11 (E6): troca todas as folhas de estilo da página de uma vez. estilos[] = { ordem, referencia
  // (o item original em JSON), caminho, tema, existe, motivo }.
  function substituirEstilos(tipo, id, estilos) {
    transacao(() => {
      sql.removerEstilos.run(tipo, id);
      for (const estilo of estilos) {
        sql.inserirEstilo.run(tipo, id, estilo.ordem, String(estilo.referencia), texto(estilo.caminho), texto(estilo.tema),
          estilo.existe, texto(estilo.motivo));
      }
    });
  }

  // DEP-02 e DEP-07: resultado da Source Code API. O tema só é usado quando a linha ainda não existe
  // (template ou módulo fora das listagens).
  function gravarChecagem(tipoAtivo, caminho, { existe, status = null, mensagem = null, tema }) {
    const comando = Object.hasOwn(sql.checagem, tipoAtivo) ? sql.checagem[tipoAtivo] : undefined;
    if (!comando) throw new Error(`Tipo de checagem desconhecido: ${tipoAtivo}`);
    comando.run(caminho, String(tema), existe, status, texto(mensagem), agora());
  }

  // DEP-09 com a E2 e a E6: 0 só se o template e todos os módulos e folhas de estilo não nativos estão em
  // temaNovo com existe = sim. Um módulo com caminho resolvido usa o tema e o existe da tabela modulos;
  // sem caminho, o existe da referência. A folha de estilo usa o tema e o existe da própria linha.
  function recalcularLegado(temaNovo, temasNativos) {
    const porPagina = (linhas) => {
      const mapa = new Map();
      for (const linha of linhas) {
        const chave = `${linha.tipo}\u0000${linha.pagina_id}`;
        if (!mapa.has(chave)) mapa.set(chave, []);
        mapa.get(chave).push(linha);
      }
      return mapa;
    };
    const modulosPorPagina = porPagina(sql.modulosDasPaginas.all());
    const estilosPorPagina = porPagina(sql.estilosDasPaginas.all());
    const moduloEmOrdem = (modulo) => emOrdem(modulo.tema, modulo.existe_modulo ?? modulo.existe_referencia, temaNovo, temasNativos);
    const estiloEmOrdem = (estilo) => emOrdem(estilo.tema, estilo.existe, temaNovo, temasNativos);
    return transacao(() => {
      let dependentes = 0;
      for (const pagina of sql.paginasComTemplate.all()) {
        const chave = `${pagina.tipo}\u0000${pagina.id}`;
        const modulos = modulosPorPagina.get(chave) ?? [];
        const estilos = estilosPorPagina.get(chave) ?? [];
        const depende = !(pagina.tema === temaNovo && pagina.template_existe === 'sim'
          && modulos.every(moduloEmOrdem) && estilos.every(estiloEmOrdem));
        sql.legado.run(Number(depende), pagina.tipo, pagina.id);
        dependentes += Number(depende);
      }
      return dependentes;
    });
  }

  // REP-01: uma linha por página, com os dados das colunas do CSV. A ordem é por tipo e id numérico.
  // E6: folhas_estilo_com_problema conta as folhas fora de ordem pela regra da DEP-09 (tema legado, fora
  // de temasNativos, ou existe diferente de sim).
  function listarPaginas(temaNovo, temasNativos = []) {
    const problemas = new Map();
    for (const estilo of sql.estilosDasPaginas.all()) {
      if (emOrdem(estilo.tema, estilo.existe, temaNovo, temasNativos)) continue;
      const chave = `${estilo.tipo}\u0000${estilo.pagina_id}`;
      problemas.set(chave, (problemas.get(chave) ?? 0) + 1);
    }
    return sql.listarPaginas.all().map((linha) => ({
      ...linha, folhas_estilo_com_problema: problemas.get(`${linha.tipo}\u0000${linha.id}`) ?? 0,
    }));
  }

  // REP-03: totais do painel. Templates inexistentes = caminhos distintos usados por páginas com
  // existe = nao; módulos não encontrados = referências distintas com existe nao ou nao_encontrado.
  function totais() {
    const { paginas, dependem } = sql.totalPaginas.get();
    return {
      paginas, dependemDeLegado: dependem ?? 0,
      templatesInexistentes: sql.totalTemplatesInexistentes.get().n,
      modulosNaoEncontrados: sql.totalModulosNaoEncontrados.get().n,
    };
  }

  // REP-03 (com a E6): para cada tema conhecido, as páginas que usam o template dele, as que usam algum
  // módulo dele e as que usam alguma folha de estilo dele, cada contagem em separado.
  function usoPorTema() {
    return sql.usoPorTema.all().map(({
      tema, paginas_template: paginasTemplate, paginas_modulo: paginasModulo, paginas_estilo: paginasEstilo,
    }) => ({ tema, paginasTemplate, paginasModulo, paginasEstilo }));
  }

  // Design (tratamento de erros): a última extração diz se as listagens v2 e v4 estavam disponíveis.
  function listagensDisponiveis() {
    const ultima = sql.ultimaExtracao.get();
    const resultado = ultima ? JSON.parse(ultima.resultado) : {};
    return { templatesDisponivel: resultado.listagemTemplates !== false, modulosDisponivel: resultado.listagemModulos !== false };
  }

  // REP-04 com a E3: templates da listagem v2 com deleted = 0 que nenhuma página usa, e módulos da
  // listagem v4 que nenhuma página referencia (por caminho resolvido ou por module_id). E9: os dois
  // ficam sem os itens do temaNovo e de temasNativos, que não são para excluir.
  function candidatosExclusao(temaNovo, temasNativos) {
    const excluivel = ({ tema }) => tema !== temaNovo && !temasNativos.includes(tema);
    return {
      templates: sql.templatesOrfaos.all().filter(excluivel).map(({ caminho, tema }) => ({ caminho, tema })),
      modulos: sql.modulosOrfaos.all().filter(excluivel)
        .map(({ caminho, tema, module_id: moduleId }) => ({ caminho, tema, moduleId })),
      ...listagensDisponiveis(),
    };
  }

  // R6: cada template inexistente usado por páginas, com os templates listados (e não excluídos) de
  // mesmo nome-base. Só informativo: não muda o existe.
  function templatesComMesmoNomeBase() {
    const listados = sql.templatesListados.all().map(({ caminho }) => caminho);
    return sql.templatesInexistentes.all().map(({ caminho, tema, paginas }) => ({
      caminho, tema, paginas,
      semelhantes: listados.filter((outro) => outro !== caminho && nomeBase(outro) === nomeBase(caminho)),
    }));
  }

  // A2 e LAY-01: as páginas que o layout processa, em ordem de tipo e de id.
  function paginasDoEscopo() {
    return sql.paginasDoEscopo.all().map((linha) => ({ ...linha }));
  }

  // A3 e MAP-02: as linhas de pagina_modulos da página, na ordem dos blocos, com tema e existe_modulo da
  // tabela modulos (null quando o caminho resolvido não está nela). É a entrada de identificarBlocos.
  function modulosDaPagina(tipo, id) {
    return sql.modulosDaPagina.all(tipo, id).map((linha) => ({ ...linha }));
  }

  // MAP-05: o existe do template (sim, nao ou indeterminado), ou null se ele não está na tabela.
  function existeDoTemplate(caminho) {
    return sql.existeDoTemplate.get(caminho)?.existe ?? null;
  }

  // MAP-01: troca o catálogo inteiro de uma vez. modulos[] = { caminho, moduleId, campos }, templates[] =
  // { caminho, areas }. campos e areas vão em JSON canônico, e o hash é o sha256 desse texto (EST-02).
  function substituirCatalogo({ modulos, templates }) {
    transacao(() => {
      sql.limparCatalogoModulos.run();
      sql.limparCatalogoTemplates.run();
      for (const { caminho, moduleId, campos } of modulos) {
        const json = jsonCanonico(campos);
        sql.inserirCatalogoModulo.run(caminho, texto(moduleId), json, sha256(json));
      }
      for (const { caminho, areas } of templates) {
        const json = jsonCanonico(areas);
        sql.inserirCatalogoTemplate.run(caminho, json, sha256(json));
      }
    });
  }

  function lerCatalogo() {
    return {
      modulos: sql.catalogoModulos.all().map(({ caminho, module_id: moduleId, campos, hash }) => ({
        caminho, moduleId, campos: JSON.parse(campos), hash,
      })),
      templates: sql.catalogoTemplates.all().map(({ caminho, areas, hash }) => ({ caminho, areas: JSON.parse(areas), hash })),
    };
  }

  // VAL-06: o layout passou. A página vai de md_gerado para layout_validado, com a origem (mapa ou agente),
  // o arquivo, o hash das entradas e as strings descartadas (E1), e o erro é limpo. Uma página que já está
  // em layout_validado precisa voltar antes para md_gerado (EST-01 não permite layout_validado → layout_validado).
  function registrarLayout(tipo, id, { origem, arquivo, hash, stringsDescartadas }) {
    mudarEstado(tipo, id, ESTADOS.LAYOUT_VALIDADO, `layout: ${origem}`, {
      origem_layout: origem, arquivo_layout: arquivo, hash_entrada_layout: hash, strings_descartadas: stringsDescartadas, erro: null,
    });
  }

  // VAL-06: o layout não passou. A página fica (ou volta, com evento) em md_gerado, com erro = 'layout: <motivo>'
  // e sem os dados do layout anterior.
  function reprovarLayout(tipo, id, motivo) {
    const erro = `layout: ${motivo}`;
    transacao(() => {
      const atual = sql.pagina.get(tipo, id);
      if (!atual) throw new Error(`Página não encontrada no inventário: ${tipo} ${id}`);
      if (atual.estado_migracao === ESTADOS.LAYOUT_VALIDADO) {
        mudarEstado(tipo, id, ESTADOS.MD_GERADO, 'layout reprovado', { ...LAYOUT_VAZIO, erro });
        return;
      }
      if (atual.estado_migracao !== ESTADOS.MD_GERADO) {
        throw new Error(`Página fora da etapa de layout: ${tipo} ${id} está em ${atual.estado_migracao}`);
      }
      registrarErro(tipo, id, erro);
    });
  }

  // REP-02: as páginas do escopo em layout_validado, por origem, e as pendentes por motivo (motivoDaPendencia),
  // da mais frequente para a menos frequente e depois pelo motivo.
  function resumoLayout() {
    const validadas = { mapa: 0, agente: 0 };
    for (const { origem, paginas } of sql.validadasPorOrigem.all()) validadas[origem] = paginas;
    const contagem = new Map();
    for (const { erro } of sql.errosDeLayout.all()) {
      const motivo = motivoDaPendencia(erro);
      contagem.set(motivo, (contagem.get(motivo) ?? 0) + 1);
    }
    const pendentes = [...contagem].map(([motivo, paginas]) => ({ motivo, paginas }))
      .sort((a, b) => b.paginas - a.paginas || (a.motivo < b.motivo ? -1 : a.motivo > b.motivo ? 1 : 0));
    return { validadas, pendentes };
  }

  // REP-02: os módulos legados (identidade da A3, a mesma chave dos mapas) sem linha aprovada no module-map,
  // com as páginas do escopo fora de layout_validado que os usam, da que mais bloqueia para a que menos
  // bloqueia e depois pelo módulo. aprovados = as chaves de modulos do module-map.json (vazio sem o arquivo).
  function modulosSemMapa({ aprovados, temaNovo, temasNativos }) {
    const comMapa = new Set(aprovados);
    const paginasDe = new Map();
    for (const linha of sql.modulosDasPendentes.all()) {
      const { classe, modulo } = identificarBloco(linha, { temaNovo, temasNativos });
      if (classe !== CLASSES.LEGADO || comMapa.has(modulo)) continue;
      if (!paginasDe.has(modulo)) paginasDe.set(modulo, new Set());
      paginasDe.get(modulo).add(`${linha.tipo}\u0000${linha.pagina_id}`);
    }
    return [...paginasDe].map(([modulo, paginas]) => ({ modulo, paginas: paginas.size }))
      .sort((a, b) => b.paginas - a.paginas || (a.modulo < b.modulo ? -1 : a.modulo > b.modulo ? 1 : 0));
  }

  // OBS-01: uma linha por chamada ao agente (ou resposta reaproveitada do cache, AGT-04).
  function registrarChamadaAgente({
    execucaoId, tipo, paginaId, tentativa, hashRequisicao, reaproveitada, inputTokens = 0, outputTokens = 0,
    cacheReadTokens = 0, resultado,
  }) {
    sql.inserirChamadaAgente.run(execucaoId, tipo, paginaId, tentativa, hashRequisicao, Number(reaproveitada === true),
      inputTokens, outputTokens, cacheReadTokens, texto(resultado));
  }

  function totaisAgente(execucaoId) {
    const linha = sql.totaisAgente.get(execucaoId);
    return {
      chamadas: linha.chamadas, reaproveitadas: linha.reaproveitadas,
      inputTokens: linha.input_tokens, outputTokens: linha.output_tokens, cacheReadTokens: linha.cache_read_tokens,
    };
  }

  return {
    db,
    transacao,
    iniciarExecucao,
    finalizarExecucao,
    registrarPagina,
    mudarEstado,
    registrarErro,
    marcarAusentes,
    paginasEm,
    upsertModulo,
    upsertTemplateListado,
    substituirDependencias,
    substituirEstilos,
    gravarChecagem,
    recalcularLegado,
    listarPaginas,
    totais,
    usoPorTema,
    candidatosExclusao,
    templatesComMesmoNomeBase,
    paginasDoEscopo,
    modulosDaPagina,
    existeDoTemplate,
    substituirCatalogo,
    lerCatalogo,
    registrarLayout,
    reprovarLayout,
    registrarChamadaAgente,
    totaisAgente,
    resumoLayout,
    modulosSemMapa,
    fechar: () => db.close(),
  };
}
