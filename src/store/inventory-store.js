// Repositório do inventário em SQLite (EST-03, EST-04, ADR-008). Todo o uso de node:sqlite fica
// em src/store/. Segurança: os valores entram só como parâmetros (?), nunca concatenados no SQL.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from './schema.js';

const EM_MEMORIA = ':memory:';

export function openStore(caminho) {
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

  return {
    db,
    transacao,
    fechar: () => db.close(),
  };
}
