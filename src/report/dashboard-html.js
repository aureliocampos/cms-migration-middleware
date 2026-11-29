// Painel HTML do inventário (REP-03 a REP-05, R6, R8, R10 e, na Fase 2, REP-02): um arquivo único e autocontido, sem
// recursos externos. Os totais, o uso por tema, os candidatos e os templates de mesmo nome-base saem
// pré-renderizados, com escape HTML. A tabela de páginas é montada no navegador com textContent, a
// partir de um JSON embutido.
import { createHash } from 'node:crypto';

export const AVISO_CANDIDATOS = 'Nenhuma página usa estes itens, mas blog, emails, partials globais e outros templates não foram verificados. Confira antes de excluir.';

// [chave no JSON embutido, rótulo da coluna], na ordem da tabela. Só estes campos saem das linhas do
// store, então nada fora da lista (como password ou publicAccessRules, R8) chega ao HTML.
const COLUNAS_PAGINAS = [
  ['tipo', 'Tipo'], ['id', 'ID'], ['nome', 'Nome'], ['url', 'URL'], ['idioma', 'Idioma'], ['tema', 'Tema'],
  ['template', 'Template'], ['templateExiste', 'Template existe'], ['legado', 'Depende de legado'],
  ['modulos', 'Módulos'], ['naoEncontrados', 'Módulos não encontrados'], ['arquivada', 'Arquivada'],
  ['estado', 'Estado da migração'], ['erro', 'Erro'],
];

const simNao = (valor) => (valor ? 'sim' : 'não');

function linhaDoPainel(linha) {
  return {
    tipo: linha.tipo, id: linha.id, nome: linha.nome ?? null, url: linha.url ?? null, idioma: linha.idioma ?? null,
    tema: linha.tema, template: linha.template_path ?? null, templateExiste: linha.template_existe ?? null,
    legado: simNao(linha.depende_de_legado), modulos: linha.quantidade_modulos, naoEncontrados: linha.modulos_nao_encontrados,
    arquivada: simNao(linha.arquivada), estado: linha.estado_migracao, erro: linha.erro ?? null,
  };
}

// REP-05: todo texto vindo do HubSpot passa por aqui antes de entrar no HTML.
const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (valor) => String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);

// R10: o JSON vai num <script type="application/json">. Sem <, > e &, o conteúdo não fecha a tag nem
// abre um comentário; JSON.parse devolve os textos originais.
const jsonEmbutido = (dados) => JSON.stringify(dados)
  .replace(/[<>&]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

// Roda no navegador (embutida com toString). Monta a tabela só com createElement e textContent, e
// filtra por tema, legado e estado.
export function painelCliente(doc) {
  const { colunas, linhas } = JSON.parse(doc.getElementById('dados').textContent);
  const filtros = ['tema', 'legado', 'estado'].map((campo) => ({ campo, elemento: doc.getElementById(`filtro-${campo}`) }));
  const corpo = doc.getElementById('corpo-paginas');
  const contagem = doc.getElementById('contagem-paginas');
  for (const tema of [...new Set(linhas.map((linha) => linha.tema))].sort()) {
    const opcao = doc.createElement('option');
    opcao.value = tema;
    opcao.textContent = tema;
    filtros[0].elemento.appendChild(opcao);
  }
  function desenhar() {
    const visiveis = linhas.filter((linha) => filtros.every(({ campo, elemento }) => elemento.value === '' || linha[campo] === elemento.value));
    corpo.replaceChildren();
    for (const linha of visiveis) {
      const tr = doc.createElement('tr');
      for (const coluna of colunas) {
        const td = doc.createElement('td');
        td.textContent = String(linha[coluna] ?? '');
        tr.appendChild(td);
      }
      corpo.appendChild(tr);
    }
    contagem.textContent = `${visiveis.length} de ${linhas.length} páginas`;
  }
  for (const { elemento } of filtros) elemento.addEventListener('change', desenhar);
  desenhar();
}

const ESTILO = `
body { font-family: system-ui, sans-serif; margin: 0 auto; max-width: 1200px; padding: 16px; color: #1b1b1b; background: #fff; }
h1, h2 { margin-top: 1.5em; }
dl { display: grid; grid-template-columns: max-content max-content; gap: 4px 24px; }
dd { margin: 0; font-weight: bold; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
.rolagem { overflow-x: auto; }
th, td { border: 1px solid #ccc; padding: 4px 8px; text-align: left; vertical-align: top; word-break: break-word; }
th { background: #f0f0f0; }
.aviso { border-left: 4px solid #b26a00; background: #fff4e0; padding: 8px 12px; }
.filtros { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 8px; }
@media (prefers-color-scheme: dark) {
  body { color: #e8e8e8; background: #161616; }
  th { background: #262626; }
  th, td { border-color: #444; }
  .aviso { background: #3a2a10; }
}
`;

const SCRIPT = `\n(${painelCliente.toString()})(document);\n`;

// CSP por meta: só o script e o estilo inline deste arquivo rodam (os hashes são do conteúdo exato).
const hashCsp = (texto) => `'sha256-${createHash('sha256').update(texto).digest('base64')}'`;
const CSP = `default-src 'none'; script-src ${hashCsp(SCRIPT)}; style-src ${hashCsp(ESTILO)}`;

const tabela = (cabecalho, linhas) => `<div class="rolagem"><table><thead><tr>${cabecalho.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`
  + `<tbody>${linhas.map((celulas) => `<tr>${celulas.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function secaoTotais(totais) {
  const itens = [
    ['Páginas', totais.paginas], ['Páginas que dependem de legado', totais.dependemDeLegado],
    ['Templates inexistentes', totais.templatesInexistentes], ['Módulos não encontrados', totais.modulosNaoEncontrados],
  ];
  return `<section id="totais"><h2>Totais</h2><dl>${itens.map(([rotulo, valor]) => `<dt>${rotulo}</dt><dd>${esc(valor)}</dd>`).join('')}</dl></section>`;
}

function secaoUsoPorTema(uso) {
  return '<section id="uso-por-tema"><h2>Uso por tema</h2>'
    + tabela(['Tema', 'Páginas que usam o template', 'Páginas que usam algum módulo', 'Páginas que usam alguma folha de estilo'],
      uso.map(({ tema, paginasTemplate, paginasModulo, paginasEstilo }) => [tema, paginasTemplate, paginasModulo, paginasEstilo]))
    + '</section>';
}

function secaoPaginas() {
  const select = (campo, rotulo, opcoes) => `<label>${rotulo} <select id="filtro-${campo}"><option value="">Todos</option>`
    + `${opcoes.map((opcao) => `<option value="${opcao}">${opcao}</option>`).join('')}</select></label>`;
  return '<section id="paginas"><h2>Páginas</h2><div class="filtros">'
    + select('tema', 'Tema', []) + select('legado', 'Depende de legado', ['sim', 'não'])
    + select('estado', 'Estado da migração', ['extraida', 'md_gerado', 'layout_validado'])
    + '</div><p id="contagem-paginas"></p>'
    + `<div class="rolagem"><table><thead><tr>${COLUNAS_PAGINAS.map(([, rotulo]) => `<th>${rotulo}</th>`).join('')}</tr></thead>`
    + '<tbody id="corpo-paginas"></tbody></table></div>'
    + '<noscript><p>A tabela de páginas precisa de JavaScript. Os mesmos dados estão em inventario.csv.</p></noscript></section>';
}

// REP-02 (Fase 2): as validadas por origem, as pendentes por motivo e os módulos legados sem mapa aprovado,
// pela ordem que vem do store (resumoLayout e modulosSemMapa).
const LAYOUT_VAZIO = { validadas: { mapa: 0, agente: 0 }, pendentes: [], modulosSemMapa: [] };
function secaoLayout({ validadas, pendentes, modulosSemMapa }) {
  const itens = [['Validadas pelo mapa', validadas.mapa], ['Validadas pelo agente', validadas.agente]];
  return '<section id="layout"><h2>Layout no tema novo</h2>'
    + `<dl>${itens.map(([rotulo, valor]) => `<dt>${rotulo}</dt><dd>${esc(valor)}</dd>`).join('')}</dl>`
    + '<h3>Pendentes por motivo</h3>'
    + (pendentes.length === 0 ? '<p>Nenhuma.</p>' : tabela(['Motivo', 'Páginas'], pendentes.map(({ motivo, paginas }) => [motivo, paginas])))
    + '<h3>Módulos legados sem mapa aprovado</h3>'
    + (modulosSemMapa.length === 0 ? '<p>Nenhum.</p>'
      : tabela(['Módulo legado', 'Páginas que ele bloqueia'], modulosSemMapa.map(({ modulo, paginas }) => [modulo, paginas])))
    + '</section>';
}

// REP-04: agrupado por tema, na ordem do nome do tema.
function grupos(itens, texto) {
  if (itens.length === 0) return '<p>Nenhum.</p>';
  const porTema = new Map();
  for (const item of itens) {
    if (!porTema.has(item.tema)) porTema.set(item.tema, []);
    porTema.get(item.tema).push(item);
  }
  return [...porTema.keys()].sort().map((tema) => `<h4>${esc(tema)} (${porTema.get(tema).length})</h4>`
    + `<ul>${porTema.get(tema).map((item) => `<li>${esc(texto(item))}</li>`).join('')}</ul>`).join('');
}

function secaoCandidatos({ templates, modulos, templatesDisponivel, modulosDisponivel }) {
  const textoModulo = (m) => (m.moduleId ? `${m.caminho} (module_id ${m.moduleId})` : m.caminho);
  return `<section id="candidatos"><h2>Candidatos à exclusão</h2><p class="aviso">${esc(AVISO_CANDIDATOS)}</p>`
    + `<h3>Templates (${templates.length})</h3>`
    + (templatesDisponivel ? grupos(templates, (t) => t.caminho) : '<p>Lista de templates indisponível.</p>')
    + `<h3>Módulos (${modulos.length})</h3>`
    + (modulosDisponivel ? grupos(modulos, textoModulo) : '<p>Lista de módulos indisponível.</p>')
    + '</section>';
}

// R6: só informativo; um template de mesmo nome-base pode ser o mesmo template renomeado.
function secaoMesmoNomeBase(itens) {
  return '<section id="mesmo-nome-base"><h2>Templates inexistentes e templates com o mesmo nome-base</h2>'
    + '<p>Um template inexistente pode ter sido renomeado. Os templates listados com o mesmo nome-base aparecem ao lado.</p>'
    + (itens.length === 0 ? '<p>Nenhum template inexistente.</p>' : tabela(['Template inexistente', 'Páginas', 'Mesmo nome-base'],
      itens.map(({ caminho, paginas, semelhantes }) => [caminho, paginas, semelhantes.join(', ') || '—'])))
    + '</section>';
}

// dados = { totais, usoPorTema, paginas, candidatos, mesmoNomeBase, layout }, das consultas do store; layout =
// { validadas, pendentes, modulosSemMapa } (REP-02), vazio quando não vem.
// Sem data de geração: a mesma entrada gera o mesmo arquivo (ADR-006).
export function renderDashboard({ totais, usoPorTema, paginas, candidatos, mesmoNomeBase, layout = LAYOUT_VAZIO }) {
  const embutido = jsonEmbutido({ colunas: COLUNAS_PAGINAS.map(([chave]) => chave), linhas: paginas.map(linhaDoPainel) });
  return '<!doctype html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n'
    + `<meta http-equiv="Content-Security-Policy" content="${CSP}">\n`
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + `<title>Inventário de páginas</title>\n<style>${ESTILO}</style>\n</head>\n<body>\n<h1>Inventário de páginas</h1>\n`
    + [secaoTotais(totais), secaoUsoPorTema(usoPorTema), secaoLayout(layout), secaoPaginas(), secaoCandidatos(candidatos),
      secaoMesmoNomeBase(mesmoNomeBase)].join('\n')
    + `\n<script type="application/json" id="dados">${embutido}</script>\n<script>${SCRIPT}</script>\n</body>\n</html>\n`;
}
