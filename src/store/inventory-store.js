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
  ['criada_em', 'created'], ['atualizada_em', 'updated'], ['publicada_em', 'publishDate'],
];
const COLUNAS_META = [...CAMPOS_HUBSPOT.map(([coluna]) => coluna), 'tema', 'tema_legado', 'publicada', 'arquivada'];

// Colunas que mudarEstado aceita em extras. Nomes de coluna não podem ir como parâmetro (?),
// então só entram os desta lista fixa.
const EXTRAS_PERMITIDOS = new Set(['arquivo_md', 'erro']);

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

  function paginasEm(estado) {
    return sql.paginasEm.all(estado).map((linha) => ({ ...linha }));
  }

  return {
    db,
    transacao,
    iniciarExecucao,
    finalizarExecucao,
    registrarPagina,
    mudarEstado,
    marcarAusentes,
    paginasEm,
    fechar: () => db.close(),
  };
}
