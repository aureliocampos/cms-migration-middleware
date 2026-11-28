// Schema do inventário (EST-04, ADR-008). A versão fica em PRAGMA user_version, e cada
// migração leva o banco da versão i para i + 1, numa transação.

// Índice 0 = migração para a versão 1. DDL fixo: nenhum valor externo entra nestes textos.
const MIGRACOES = [
  `
  CREATE TABLE execucoes (
    id INTEGER PRIMARY KEY, comando TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT, resultado TEXT
  );
  CREATE TABLE paginas (
    tipo TEXT NOT NULL, id TEXT NOT NULL,
    nome TEXT, slug TEXT, url TEXT, dominio TEXT, idioma TEXT, id_original TEXT,
    template_path TEXT, tema TEXT NOT NULL, tema_legado INTEGER NOT NULL,
    estado_hubspot TEXT, publicada INTEGER, arquivada INTEGER NOT NULL DEFAULT 0,
    criada_em TEXT, atualizada_em TEXT, publicada_em TEXT,
    estado_migracao TEXT NOT NULL CHECK (estado_migracao IN ('extraida','md_gerado')),
    depende_de_legado INTEGER NOT NULL DEFAULT 1,
    hash_raw TEXT NOT NULL, arquivo_raw TEXT NOT NULL, arquivo_md TEXT, erro TEXT,
    vista_em_execucao INTEGER NOT NULL REFERENCES execucoes(id),
    ausente_na_listagem INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tipo, id)
  );
  CREATE TABLE templates (
    caminho TEXT PRIMARY KEY, tema TEXT NOT NULL,
    na_listagem INTEGER NOT NULL DEFAULT 0, deleted_na_listagem INTEGER,
    existe TEXT CHECK (existe IN ('sim','nao','indeterminado')), status INTEGER, mensagem TEXT, checado_em TEXT
  );
  CREATE TABLE modulos (
    caminho TEXT PRIMARY KEY, tema TEXT NOT NULL, module_id TEXT UNIQUE, id_sandbox TEXT,
    na_listagem INTEGER NOT NULL DEFAULT 0,
    existe TEXT CHECK (existe IN ('sim','nao','indeterminado')), status INTEGER, mensagem TEXT, checado_em TEXT
  );
  CREATE TABLE pagina_modulos (
    tipo TEXT NOT NULL, pagina_id TEXT NOT NULL, ordem INTEGER NOT NULL,
    estrutura TEXT NOT NULL, caminho_no_json TEXT NOT NULL,
    tipo_referencia TEXT NOT NULL CHECK (tipo_referencia IN ('absoluto','relativo','module_id')),
    referencia TEXT NOT NULL, module_id TEXT, modulo_caminho TEXT,
    existe TEXT NOT NULL CHECK (existe IN ('sim','nao','indeterminado','nao_encontrado')), motivo TEXT,
    PRIMARY KEY (tipo, pagina_id, ordem),
    FOREIGN KEY (tipo, pagina_id) REFERENCES paginas(tipo, id)
  );
  CREATE TABLE eventos (
    id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, pagina_id TEXT NOT NULL,
    de TEXT, para TEXT NOT NULL, quando TEXT NOT NULL, detalhe TEXT
  );
  CREATE INDEX idx_pm_modulo ON pagina_modulos(modulo_caminho);
  CREATE INDEX idx_paginas_template ON paginas(template_path);
  `,
  // Versão 2 (Emenda E6): as folhas de estilo anexadas à página (DEP-11). referencia = o item original em JSON.
  `
  CREATE TABLE pagina_estilos (
    tipo TEXT NOT NULL, pagina_id TEXT NOT NULL, ordem INTEGER NOT NULL,
    referencia TEXT NOT NULL, caminho TEXT, tema TEXT,
    existe TEXT NOT NULL CHECK (existe IN ('sim','nao','indeterminado')), motivo TEXT,
    PRIMARY KEY (tipo, pagina_id, ordem),
    FOREIGN KEY (tipo, pagina_id) REFERENCES paginas (tipo, id)
  );
  `,
];

export const SCHEMA_VERSION = MIGRACOES.length;

// Aplica só as migrações que faltam. Um banco já na versão atual não é tocado. alvo < SCHEMA_VERSION
// só serve para os testes montarem um banco de uma versão antiga.
export function migrar(db, alvo = SCHEMA_VERSION) {
  const atual = db.prepare('PRAGMA user_version').get().user_version;
  for (let versao = atual; versao < alvo; versao += 1) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRACOES[versao]);
      // PRAGMA não aceita parâmetro; o valor é um inteiro calculado aqui, nunca um dado externo.
      db.exec(`PRAGMA user_version = ${versao + 1}`);
      db.exec('COMMIT');
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }
  }
}
