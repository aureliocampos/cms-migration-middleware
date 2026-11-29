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
  // Versão 3 (Fase 2, EST-01 e E1). O SQLite não altera CHECK, então paginas é recriada com o estado
  // layout_validado e as colunas do layout, as linhas são copiadas e os índices, recriados. As tabelas
  // filhas apontam para paginas pelo nome e voltam a valer depois do RENAME.
  `
  CREATE TABLE paginas_nova (
    tipo TEXT NOT NULL, id TEXT NOT NULL,
    nome TEXT, slug TEXT, url TEXT, dominio TEXT, idioma TEXT, id_original TEXT,
    template_path TEXT, tema TEXT NOT NULL, tema_legado INTEGER NOT NULL,
    estado_hubspot TEXT, publicada INTEGER, arquivada INTEGER NOT NULL DEFAULT 0,
    criada_em TEXT, atualizada_em TEXT, publicada_em TEXT,
    estado_migracao TEXT NOT NULL CHECK (estado_migracao IN ('extraida','md_gerado','layout_validado')),
    depende_de_legado INTEGER NOT NULL DEFAULT 1,
    hash_raw TEXT NOT NULL, arquivo_raw TEXT NOT NULL, arquivo_md TEXT, erro TEXT,
    vista_em_execucao INTEGER NOT NULL REFERENCES execucoes(id),
    ausente_na_listagem INTEGER NOT NULL DEFAULT 0,
    origem_layout TEXT CHECK (origem_layout IN ('mapa','agente')),
    arquivo_layout TEXT,
    hash_entrada_layout TEXT,
    strings_descartadas INTEGER,
    PRIMARY KEY (tipo, id)
  );
  INSERT INTO paginas_nova (tipo, id, nome, slug, url, dominio, idioma, id_original, template_path, tema, tema_legado,
    estado_hubspot, publicada, arquivada, criada_em, atualizada_em, publicada_em, estado_migracao, depende_de_legado,
    hash_raw, arquivo_raw, arquivo_md, erro, vista_em_execucao, ausente_na_listagem)
  SELECT tipo, id, nome, slug, url, dominio, idioma, id_original, template_path, tema, tema_legado,
    estado_hubspot, publicada, arquivada, criada_em, atualizada_em, publicada_em, estado_migracao, depende_de_legado,
    hash_raw, arquivo_raw, arquivo_md, erro, vista_em_execucao, ausente_na_listagem
  FROM paginas;
  DROP TABLE paginas;
  ALTER TABLE paginas_nova RENAME TO paginas;
  CREATE INDEX idx_paginas_template ON paginas(template_path);
  CREATE TABLE catalogo_modulos (caminho TEXT PRIMARY KEY, module_id TEXT, campos TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE catalogo_templates (caminho TEXT PRIMARY KEY, areas TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE agente_chamadas (
    execucao_id INTEGER, tipo TEXT, pagina_id TEXT, tentativa INTEGER,
    hash_requisicao TEXT, reaproveitada INTEGER, input_tokens INTEGER, output_tokens INTEGER,
    cache_read_tokens INTEGER, resultado TEXT
  );
  `,
];

export const SCHEMA_VERSION = MIGRACOES.length;

// Aplica só as migrações que faltam. Um banco já na versão atual não é tocado. alvo < SCHEMA_VERSION
// só serve para os testes montarem um banco de uma versão antiga.
// Com as chaves estrangeiras ligadas, recriar uma tabela falharia no DROP (o DELETE implícito deixaria órfãs as filhas).
// Por isso, como manda a documentação do SQLite (ALTER TABLE, "outros tipos de mudança"), as chaves são
// desligadas fora da transação, conferidas com foreign_key_check antes do COMMIT e religadas no fim.
export function migrar(db, alvo = SCHEMA_VERSION) {
  const atual = db.prepare('PRAGMA user_version').get().user_version;
  if (atual >= alvo) return;
  const chavesLigadas = db.prepare('PRAGMA foreign_keys').get().foreign_keys === 1;
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    for (let versao = atual; versao < alvo; versao += 1) {
      db.exec('BEGIN');
      try {
        db.exec(MIGRACOES[versao]);
        const violacao = db.prepare('PRAGMA foreign_key_check').get();
        if (violacao) throw new Error(`Migração para a versão ${versao + 1} deixou uma chave estrangeira inválida em ${violacao.table}`);
        // PRAGMA não aceita parâmetro; o valor é um inteiro calculado aqui, nunca um dado externo.
        db.exec(`PRAGMA user_version = ${versao + 1}`);
        db.exec('COMMIT');
      } catch (erro) {
        db.exec('ROLLBACK');
        throw erro;
      }
    }
  } finally {
    if (chavesLigadas) db.exec('PRAGMA foreign_keys = ON');
  }
}
