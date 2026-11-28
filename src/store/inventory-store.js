// Repositório do inventário em SQLite (EST-03, EST-04, ADR-008). Todo o uso de node:sqlite fica
// em src/store/. Segurança: os valores entram só como parâmetros (?), nunca concatenados no SQL.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from './schema.js';
import { ESTADOS, assertTransicao } from './estados.js';

const EM_MEMORIA = ':memory:';

// Colunas de paginas que vêm do JSON da página no HubSpot. Os nomes created, updated, slug, url,
// domain, state, currentlyPublished e publishDate seguem a API CMS Pages; os outros foram vistos na Fase 0.
const CAMPOS_HUBSPOT = [
  ['nome', 'name'], ['slug', 'slug'], ['url', 'url'], ['dominio', 'domain'], ['idioma', 'language'],
  ['id_original', 'translatedFromId'], ['template_path', 'templatePath'], ['estado_hubspot', 'state'],
  ['criada_em', 'createdAt'], ['atualizada_em', 'updatedAt'], ['publicada_em', 'publishDate'],
];
const COLUNAS_META = [...CAMPOS_HUBSPOT.map(([coluna]) => coluna), 'tema', 'tema_legado', 'publicada', 'arquivada'];

// Colunas que mudarEstado aceita em extras. Nomes de coluna não podem ir como parâmetro (?),
// então só entram os desta lista fixa.
const EXTRAS_PERMITIDOS = new Set(['arquivo_md', 'erro']);

// gravarChecagem: tipo do ativo → tabela. Nome de tabela não vai como parâmetro, então só estes.
const TABELAS_CHECAGEM = { template: 'templates', modulo: 'modulos' };

const texto = (valor) => (valor === undefined || valor === null ? null : String(valor));
const flag = (valor) => (valor === undefined || valor === null ? null : Number(valor === true));

// meta = os campos da página no HubSpot, mais tema e temaLegado (calculados por quem chama, DEP-01).
function colunasDaPagina(meta) {
  return [
    ...CAMPOS_HUBSPOT.map(([, campo]) => texto(meta[campo])),
    String(meta.tema), Number(meta.temaLegado === true),
    flag(meta.currentlyPublished), Number(meta.archivedInDashboard === true), // INV-03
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
      estado_migracao = ?, hash_raw = ?, arquivo_raw = ?, vista_em_execucao = ?, ausente_na_listagem = 0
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
      // Em extraida, a página já está no destino: não há transição, só o registro da alteração.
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

  // DEP-02 e DEP-07: resultado da Source Code API. O tema só é usado quando a linha ainda não existe
  // (template ou módulo fora das listagens).
  function gravarChecagem(tipoAtivo, caminho, { existe, status = null, mensagem = null, tema }) {
    const comando = Object.hasOwn(sql.checagem, tipoAtivo) ? sql.checagem[tipoAtivo] : undefined;
    if (!comando) throw new Error(`Tipo de checagem desconhecido: ${tipoAtivo}`);
    comando.run(caminho, String(tema), existe, status, texto(mensagem), agora());
  }

  // DEP-09 com a E2: 0 só se o template e todos os módulos não nativos estão em temaNovo com existe = sim.
  // Um módulo com caminho resolvido usa o tema e o existe da tabela modulos; sem caminho, o existe da referência.
  function recalcularLegado(temaNovo, temasNativos) {
    const modulosPorPagina = new Map();
    for (const modulo of sql.modulosDasPaginas.all()) {
      const chave = `${modulo.tipo}\u0000${modulo.pagina_id}`;
      if (!modulosPorPagina.has(chave)) modulosPorPagina.set(chave, []);
      modulosPorPagina.get(chave).push(modulo);
    }
    const emOrdem = (modulo) => temasNativos.includes(modulo.tema)
      || (modulo.tema === temaNovo && (modulo.existe_modulo ?? modulo.existe_referencia) === 'sim');
    return transacao(() => {
      let dependentes = 0;
      for (const pagina of sql.paginasComTemplate.all()) {
        const modulos = modulosPorPagina.get(`${pagina.tipo}\u0000${pagina.id}`) ?? [];
        const depende = !(pagina.tema === temaNovo && pagina.template_existe === 'sim' && modulos.every(emOrdem));
        sql.legado.run(Number(depende), pagina.tipo, pagina.id);
        dependentes += Number(depende);
      }
      return dependentes;
    });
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
    gravarChecagem,
    recalcularLegado,
    fechar: () => db.close(),
  };
}
