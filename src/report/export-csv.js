// CSV do inventário (REP-01 e REP-02): UTF-8 com BOM, uma linha por página e todas as células entre aspas.
// As linhas vêm de store.listarPaginas(); só as 26 colunas abaixo entram, então nenhum outro campo
// (como password ou publicAccessRules, R8) chega ao arquivo.

const simNao = (valor) => (valor === null || valor === undefined ? null : valor ? 'sim' : 'não');

// [cabeçalho, como ler o valor da linha], na ordem da REP-01 (com a coluna da E6 e, na Fase 2, as do layout
// e a das strings descartadas da E1 depois de "caminho do MD").
const COLUNAS = [
  ['ID', (l) => l.id],
  ['tipo', (l) => l.tipo],
  ['nome', (l) => l.nome],
  ['URL', (l) => l.url],
  ['slug', (l) => l.slug],
  ['idioma', (l) => l.idioma],
  ['ID da página original', (l) => l.id_original],
  ['tema', (l) => l.tema],
  ['tema legado', (l) => simNao(l.tema_legado)],
  ['template', (l) => l.template_path],
  ['template existe', (l) => l.template_existe],
  ['depende de legado', (l) => simNao(l.depende_de_legado)],
  ['quantidade de módulos', (l) => l.quantidade_modulos],
  ['módulos não encontrados', (l) => l.modulos_nao_encontrados],
  ['folhas de estilo com problema', (l) => l.folhas_estilo_com_problema],
  ['estado HubSpot', (l) => l.estado_hubspot],
  ['arquivada', (l) => simNao(l.arquivada)],
  ['criada em', (l) => l.criada_em],
  ['atualizada em', (l) => l.atualizada_em],
  ['publicada em', (l) => l.publicada_em],
  ['estado da migração', (l) => l.estado_migracao],
  ['caminho do MD', (l) => l.arquivo_md],
  ['origem do layout', (l) => l.origem_layout],
  ['caminho do layout', (l) => l.arquivo_layout],
  ['strings descartadas', (l) => l.strings_descartadas],
  ['erro', (l) => l.erro],
];

// Segurança (REP-02, injeção de fórmula): um valor que começa com um destes caracteres seria lido
// como fórmula pelo Excel ou pelo Sheets; o prefixo ' o mantém como texto.
const INICIO_DE_FORMULA = /^[=+\-@\t\r]/;

export function celula(valor) {
  const texto = valor === null || valor === undefined ? '' : String(valor);
  const seguro = INICIO_DE_FORMULA.test(texto) ? `'${texto}` : texto;
  return `"${seguro.replaceAll('"', '""')}"`;
}

// Registros separados por CRLF (RFC 4180). Uma quebra de linha dentro de um valor fica entre as aspas.
const registro = (valores) => `${valores.map(celula).join(',')}\r\n`;

export function exportCsv(linhas) {
  return '﻿' + registro(COLUNAS.map(([cabecalho]) => cabecalho))
    + linhas.map((linha) => registro(COLUNAS.map(([, ler]) => ler(linha)))).join('');
}
