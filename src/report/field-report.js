// Relatório de campos (REL, ADR-006): lê os JSONs de data/raw/ e gera Markdown de forma
// determinística (sem data, ordem estável), para que só o relatório precise ser lido.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PASTAS_PAGINAS = ['amostras', 'paginas'];
const PASTA_CHECAGENS = 'source-code';
const NOME_ARQUIVO = /^(.+)-(lista|\d+)\.json$/;
const ESTRUTURAS = ['layoutSections', 'widgets', 'widgetContainers'];
const CHAVES_MODULO = ['path', 'module_id', 'type'];
const SENSIVEL = /password|token|secret/i;
const IDIOMA = /lang|locale|transl/i;
const TEMA = /theme|template|layout/i;
const JA_MOSTRADO_IDIOMA = /^(language|translatedFromId|translations)([.[]|$)/;
const JA_MOSTRADO_TEMA = /^(templatePath|layoutSections|widgets|widgetContainers)$/;
const MAX_PROFUNDIDADE = 8;
const MAX_CAMINHOS = 200;
const MAX_EXEMPLO = 60;
const EXISTE = new Map([[true, 'sim'], [false, 'não'], [null, 'indeterminado']]);

// Comparação por code point: não depende do locale da máquina (REL-11).
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const compararId = (a, b) => a.length - b.length || comparar(a, b);
const ordemPagina = (a, b) => comparar(a.type, b.type) || compararId(a.id, b.id);

// ---------- Coleta ----------

function listarJson(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).filter((nome) => nome.endsWith('.json')).sort(comparar);
}

// O motivo é genérico de propósito: a mensagem do SyntaxError traz trechos do conteúdo.
function lerJson(caminho) {
  try {
    return { dados: JSON.parse(readFileSync(caminho, 'utf8')) };
  } catch (erro) {
    if (erro instanceof SyntaxError) return null;
    throw erro;
  }
}

const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function collectSources(rawDir) {
  const paginas = new Map();
  const checks = [];
  const ignored = [];
  // A página buscada pelo ID prevalece sobre o mesmo item vindo de uma listagem.
  const adicionar = (fonte) => {
    const chave = `${fonte.type}:${fonte.id}`;
    const atual = paginas.get(chave);
    if (!atual || (atual.daLista && !fonte.daLista)) paginas.set(chave, fonte);
  };

  for (const pasta of PASTAS_PAGINAS) {
    for (const nome of listarJson(join(rawDir, pasta))) {
      const file = `${pasta}/${nome}`;
      const partes = NOME_ARQUIVO.exec(nome);
      if (!partes) {
        ignored.push({ file, motivo: 'nome fora do padrão tipo-id.json ou tipo-lista.json' });
        continue;
      }
      const lido = lerJson(join(rawDir, pasta, nome));
      if (!lido) {
        ignored.push({ file, motivo: 'JSON inválido' });
        continue;
      }
      const [, type, id] = partes;
      if (id === 'lista') {
        const itens = Array.isArray(lido.dados?.results) ? lido.dados.results.filter(objeto) : [];
        for (const item of itens) adicionar({ file, type, id: String(item.id), name: item.name, page: item, daLista: true });
      } else if (!objeto(lido.dados)) {
        // Uma resposta 200 com corpo vazio é gravada como null e derrubaria as seções do relatório.
        ignored.push({ file, motivo: 'conteúdo não é um objeto JSON' });
      } else {
        adicionar({ file, type, id, name: lido.dados.name, page: lido.dados, daLista: false });
      }
    }
  }

  for (const nome of listarJson(join(rawDir, PASTA_CHECAGENS))) {
    const file = `${PASTA_CHECAGENS}/${nome}`;
    const lido = lerJson(join(rawDir, PASTA_CHECAGENS, nome));
    if (!lido) {
      ignored.push({ file, motivo: 'JSON inválido' });
      continue;
    }
    const { caminho, environment, status, existe } = lido.dados;
    checks.push({ file, caminho, environment, status, existe });
  }

  const pages = [...paginas.values()].map(({ daLista, ...fonte }) => fonte).sort(ordemPagina);
  return { pages, checks, ignored };
}

// ---------- Renderização ----------

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const vazio = (v) => v == null || v === '' || (typeof v === 'object' && Object.keys(v).length === 0);
const tipoJs = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function celula(texto) {
  return String(texto).replace(/\r\n|\r|\n/g, ' ').replaceAll('|', '\\|').replaceAll('<', '&lt;');
}
const codigo = (texto) => `\`${celula(texto)}\``;

function renderizar(valor) {
  if (valor === null) return 'null';
  if (Array.isArray(valor)) return `[${plural(valor.length, 'item', 'itens')}]`;
  if (typeof valor === 'object') return `{${plural(Object.keys(valor).length, 'chave', 'chaves')}}`;
  const chars = Array.from(String(valor));
  return celula(chars.length > MAX_EXEMPLO ? chars.slice(0, MAX_EXEMPLO).join('') + '…' : chars.join(''));
}

// REL-13: campo sensível nunca mostra o valor, em nenhuma seção.
function valorSeguro(campo, valor) {
  if (SENSIVEL.test(campo)) return vazio(valor) ? '(vazio)' : '*** (preenchido)';
  return renderizar(valor);
}

const linhaTabela = (celulas) => `| ${celulas.join(' | ')} |`;
function tabela(cabecalho, linhas, seVazia) {
  if (linhas.length === 0) return [seVazia];
  return [linhaTabela(cabecalho), linhaTabela(cabecalho.map(() => '---')), ...linhas.map(linhaTabela)];
}

// ---------- Análise ----------

// Campos de 1º e 2º nível, sem descer nas estruturas de conteúdo (REL-04).
function camposDaPagina(page) {
  const campos = new Map();
  const add = (campo, valor) => {
    if (!campos.has(campo)) campos.set(campo, []);
    campos.get(campo).push(valor);
  };
  for (const [chave, valor] of Object.entries(page)) {
    add(chave, valor);
    if (ESTRUTURAS.includes(chave) || valor === null || typeof valor !== 'object') continue;
    if (Array.isArray(valor)) {
      for (const item of valor) {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          for (const [k, v] of Object.entries(item)) add(`${chave}[].${k}`, v);
        }
      }
    } else {
      for (const [k, v] of Object.entries(valor)) add(`${chave}.${k}`, v);
    }
  }
  return campos;
}

function agruparPorTipo(pages) {
  const grupos = new Map();
  for (const p of pages) {
    if (!grupos.has(p.type)) grupos.set(p.type, []);
    grupos.get(p.type).push(p);
  }
  return grupos;
}

// Caminhos de uma estrutura (REL-05) e valores de módulo (REL-14), percorrendo todas as páginas.
function analisarEstrutura(nome, pages, modulos) {
  const contagem = new Map();
  let cortes = 0;
  const contar = (caminho) => contagem.set(caminho, (contagem.get(caminho) ?? 0) + 1);
  const visitar = (valor, caminho, nivel) => {
    if (valor === null || typeof valor !== 'object' || vazio(valor)) return contar(caminho);
    if (nivel >= MAX_PROFUNDIDADE) {
      cortes += 1;
      return contar(caminho);
    }
    if (Array.isArray(valor)) {
      for (const item of valor) visitar(item, `${caminho}[]`, nivel + 1);
      return;
    }
    for (const [chave, filho] of Object.entries(valor)) {
      // Spec-precision (REL-14): "valores (strings)" lido como valor exibido em texto. O
      // module_id costuma vir como número, então números entram convertidos.
      if (CHAVES_MODULO.includes(chave) && (typeof filho === 'string' || typeof filho === 'number')) {
        const porValor = modulos.get(chave);
        porValor.set(String(filho), (porValor.get(String(filho)) ?? 0) + 1);
      }
      const segmento = nivel === 0 ? '{nome}' : /^\d+$/.test(chave) ? '{n}' : chave;
      visitar(filho, `${caminho}.${segmento}`, nivel + 1);
    }
  };
  for (const { page } of pages) {
    if (!vazio(page[nome]) && typeof page[nome] === 'object') visitar(page[nome], nome, 0);
  }
  return { contagem, cortes };
}

function estadoEstrutura(valor) {
  if (valor === undefined) return 'ausente';
  if (vazio(valor)) return 'vazio';
  return `sim (${Array.isArray(valor) ? valor.length : Object.keys(valor).length})`;
}

function outrosCampos(page, padrao, jaMostrado) {
  const itens = [...camposDaPagina(page)]
    .filter(([campo]) => !jaMostrado.test(campo) && padrao.test(campo.split('.').at(-1)))
    .sort(([a], [b]) => comparar(a, b))
    .map(([campo, valores]) => `${codigo(campo)}: ${valorSeguro(campo, valores[0])}`);
  return itens.length ? itens.join('; ') : '—';
}

const campoOuAusente = (page, campo) => (campo in page ? valorSeguro(campo, page[campo]) : 'ausente');

function chavesTraducao(page) {
  if (!('translations' in page)) return 'ausente';
  const { translations } = page;
  if (translations === null || typeof translations !== 'object') return renderizar(translations);
  const chaves = Object.keys(translations).sort(comparar);
  return chaves.length ? chaves.map(celula).join(', ') : '(nenhuma)';
}

function temaInferido({ templatePath }) {
  const semBarra = typeof templatePath === 'string' ? templatePath.replace(/^\/+/, '') : '';
  return semBarra ? `${celula(semBarra.split('/')[0])} (inferido)` : '—';
}

// ---------- Seções ----------

function secaoFontes(pages) {
  const linhas = pages.map((p) => [celula(p.file), celula(p.type), celula(p.id), typeof p.name === 'string' ? renderizar(p.name) : '—']);
  return ['## Fontes', '', ...tabela(['Arquivo', 'Tipo', 'ID', 'Nome'], linhas, 'Nenhuma página.')];
}

function secaoCampos(pages) {
  const linhas = ['## Campos por tipo de página'];
  for (const [type, doTipo] of agruparPorTipo(pages)) {
    const agregados = new Map();
    for (const { page } of doTipo) {
      for (const [campo, valores] of camposDaPagina(page)) {
        if (!agregados.has(campo)) agregados.set(campo, { tipos: new Set(), presenca: 0, valores: [] });
        const agregado = agregados.get(campo);
        agregado.presenca += 1;
        for (const v of valores) {
          agregado.tipos.add(tipoJs(v));
          agregado.valores.push(v);
        }
      }
    }
    const corpo = [...agregados.keys()].sort(comparar).map((campo) => {
      const { tipos, presenca, valores } = agregados.get(campo);
      const exemplo = valores.find((v) => !vazio(v)) ?? valores[0];
      return [codigo(campo), [...tipos].sort(comparar).join(', '), `${presenca}/${doTipo.length}`, valorSeguro(campo, exemplo)];
    });
    linhas.push('', `### ${celula(type)} (${plural(doTipo.length, 'página', 'páginas')})`, '',
      ...tabela(['Campo', 'Tipos', 'Presença', 'Exemplo'], corpo, 'Nenhum campo.'));
  }
  return linhas;
}

function secaoConteudo(pages) {
  const porPagina = pages.map((p) => [celula(p.type), celula(p.id), ...ESTRUTURAS.map((e) => estadoEstrutura(p.page[e]))]);
  const linhas = ['## Onde está o conteúdo', '', '### Por página', '',
    ...tabela(['Tipo', 'ID', ...ESTRUTURAS], porPagina, 'Nenhuma página.')];
  const semEstrutura = pages.filter((p) => ESTRUTURAS.every((e) => p.page[e] === undefined));
  if (semEstrutura.length) {
    linhas.push('', `Nenhuma estrutura de conteúdo em: ${semEstrutura.map((p) => codigo(`${p.type} ${p.id}`)).join(', ')}.`);
  }

  const modulos = new Map(CHAVES_MODULO.map((chave) => [chave, new Map()]));
  for (const nome of ESTRUTURAS) {
    const { contagem, cortes } = analisarEstrutura(nome, pages, modulos);
    const caminhos = [...contagem.keys()].sort(comparar);
    linhas.push('', `### ${nome}`, '');
    if (caminhos.length > MAX_CAMINHOS) {
      linhas.push(`> Aviso: ${caminhos.length} caminhos distintos; mostrando os primeiros ${MAX_CAMINHOS} em ordem alfabética.`, '');
    }
    if (cortes > 0) {
      linhas.push(`> Aviso: corte na profundidade ${MAX_PROFUNDIDADE} em ${plural(cortes, 'trecho', 'trechos')}.`, '');
    }
    const corpo = caminhos.slice(0, MAX_CAMINHOS).map((c) => [codigo(c), String(contagem.get(c))]);
    linhas.push(...tabela(['Caminho', 'Ocorrências'], corpo, 'Nenhum caminho: a estrutura está ausente ou vazia em todas as páginas.'));
  }

  const corpoModulos = CHAVES_MODULO.flatMap((chave) => [...modulos.get(chave)]
    .sort(([va, na], [vb, nb]) => nb - na || comparar(va, vb))
    .map(([valor, n]) => [chave, codigo(valor), String(n)]));
  linhas.push('', '### Módulos referenciados', '',
    ...tabela(['Chave', 'Valor', 'Ocorrências'], corpoModulos, 'Nenhum módulo referenciado.'));
  return linhas;
}

function secaoIdioma(pages) {
  const corpo = pages.map(({ type, id, page }) => [celula(type), celula(id),
    campoOuAusente(page, 'language'), campoOuAusente(page, 'translatedFromId'), chavesTraducao(page),
    outrosCampos(page, IDIOMA, JA_MOSTRADO_IDIOMA)]);
  return ['## Idioma e tradução', '',
    ...tabela(['Tipo', 'ID', 'language', 'translatedFromId', 'translations (chaves)', 'Outros campos'], corpo, 'Nenhuma página.')];
}

function secaoTema(pages) {
  const corpo = pages.map(({ type, id, page }) => [celula(type), celula(id),
    campoOuAusente(page, 'templatePath'), temaInferido(page), outrosCampos(page, TEMA, JA_MOSTRADO_TEMA)]);
  return ['## Tema e template', '',
    ...tabela(['Tipo', 'ID', 'templatePath', 'Tema', 'Outros campos'], corpo, 'Nenhuma página.')];
}

function secaoChecagens(checks) {
  const corpo = [...checks]
    .sort((a, b) => comparar(String(a.caminho), String(b.caminho)) || comparar(String(a.environment), String(b.environment)))
    .map((c) => [codigo(c.caminho), celula(c.environment), c.status == null ? '—' : celula(c.status), EXISTE.get(c.existe) ?? celula(c.existe)]);
  return ['## Checagens de Source Code', '', ...tabela(['Caminho', 'Ambiente', 'Status', 'Existe'], corpo, 'Nenhuma checagem.')];
}

function secaoIgnorados(ignored) {
  const corpo = [...ignored].sort((a, b) => comparar(a.file, b.file)).map((i) => [celula(i.file), celula(i.motivo)]);
  return ['## Arquivos ignorados', '', ...tabela(['Arquivo', 'Motivo'], corpo, 'Nenhum.')];
}

export function buildFieldReport({ pages, checks, ignored }) {
  const paginas = [...pages].sort(ordemPagina);
  const linhas = [
    '# Relatório de campos (Fase 0)', '',
    'Gerado por `npm run fase0:relatorio` a partir de `data/raw/`. Não edite à mão: rode o comando de novo.', '',
    `Páginas: ${paginas.length} · Checagens de Source Code: ${checks.length} · Arquivos ignorados: ${ignored.length}`, '',
    ...secaoFontes(paginas), '',
    ...secaoCampos(paginas), '',
    ...secaoConteudo(paginas), '',
    ...secaoIdioma(paginas), '',
    ...secaoTema(paginas), '',
    ...secaoChecagens(checks), '',
    ...secaoIgnorados(ignored),
  ];
  return linhas.join('\n') + '\n';
}
