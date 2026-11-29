// Painel HTML do inventário (REP-03, REP-04, REP-05, R6, R8, R10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AVISO_CANDIDATOS, painelCliente, renderDashboard } from '../../src/report/dashboard-html.js';

const AVISO = 'Nenhuma página usa estes itens, mas blog, emails, partials globais e outros templates não foram verificados. Confira antes de excluir.';
const XSS = '</script><script>alert(1)</script>';
const ATRIBUTO = '"><img src=x onerror=alert(2)>\'&';

const pagina = (extra = {}) => ({
  tipo: 'site-page', id: '1', nome: 'Home', url: 'https://x.com/', slug: 'home', idioma: 'pt-br', id_original: null,
  tema: 'antigo', tema_legado: 1, template_path: 'antigo/templates/home.html', template_existe: 'sim', depende_de_legado: 1,
  quantidade_modulos: 2, modulos_nao_encontrados: 0, estado_hubspot: 'PUBLISHED', arquivada: 0,
  criada_em: null, atualizada_em: null, publicada_em: null, estado_migracao: 'extraida', arquivo_md: null, erro: null, ...extra,
});

// texto entra em todo campo vindo do HubSpot; com texto benigno e malicioso, a estrutura do HTML deve ser a mesma.
function dados(texto = 'benigno') {
  return {
    totais: { paginas: 3, dependemDeLegado: 2, templatesInexistentes: 1, modulosNaoEncontrados: 4 },
    usoPorTema: [
      { tema: `tema-${texto}`, paginasTemplate: 2, paginasModulo: 1, paginasEstilo: 5 },
      { tema: 'cortex', paginasTemplate: 1, paginasModulo: 3, paginasEstilo: 0 },
    ],
    paginas: [
      pagina({ id: '1', nome: texto, tema: 'antigo', depende_de_legado: 1, estado_migracao: 'extraida', erro: texto }),
      pagina({ id: '2', nome: 'Dois', tema: 'cortex', tema_legado: 0, depende_de_legado: 0, estado_migracao: 'md_gerado' }),
      pagina({ id: '3', nome: 'Três', tema: 'cortex', tema_legado: 0, depende_de_legado: 1, estado_migracao: 'extraida' }),
    ],
    candidatos: {
      templates: [{ caminho: `antigo/templates/${texto}.html`, tema: 'antigo' }, { caminho: 'cortex/templates/sobra.html', tema: 'cortex' }],
      modulos: [{ caminho: `antigo/modules/${texto}`, tema: 'antigo', moduleId: '300' }],
      templatesDisponivel: true, modulosDisponivel: true,
    },
    mesmoNomeBase: [{ caminho: `tema/templates/${texto}.html`, tema: 'tema', paginas: 2, semelhantes: [`tema/templates/${texto}__excluido.html`] }],
  };
}

const conteudoJson = (html) => /<script type="application\/json" id="dados">([\s\S]*?)<\/script>/.exec(html)[1];
const tags = (html) => [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)/g)].map((m) => m[0].toLowerCase());
const secao = (html, id) => {
  const inicio = html.indexOf(`<section id="${id}">`);
  assert.notEqual(inicio, -1, `seção ausente: ${id}`);
  return html.slice(inicio, html.indexOf('</section>', inicio));
};

// DOM mínimo para rodar painelCliente: só os métodos que ele usa.
function domFalso(html) {
  const elementos = new Map();
  const criar = (tag) => ({
    tag, filhos: [], textContent: '', value: '', ouvintes: {},
    appendChild(filho) { this.filhos.push(filho); return filho; },
    replaceChildren(...filhos) { this.filhos = filhos; },
    addEventListener(tipo, fn) { this.ouvintes[tipo] = fn; },
  });
  const doc = {
    createElement: criar,
    getElementById(id) {
      if (!elementos.has(id)) elementos.set(id, Object.assign(criar(`#${id}`), id === 'dados' ? { textContent: conteudoJson(html) } : {}));
      return elementos.get(id);
    },
  };
  return doc;
}
const textosDasLinhas = (corpo) => corpo.filhos.map((tr) => tr.filhos.map((td) => td.textContent));

test('REP-05 e R10: um nome </script><script>... não gera tag nova, nem no JSON embutido nem nas seções pré-renderizadas', () => {
  const benigno = renderDashboard(dados());
  const malicioso = renderDashboard(dados(XSS));
  assert.deepEqual(tags(malicioso), tags(benigno));
  assert.equal(malicioso.match(/<script/g).length, 2);
  assert.ok(!conteudoJson(malicioso).includes('<'));
  assert.ok(!conteudoJson(malicioso).includes('>'));
  assert.ok(malicioso.includes('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('REP-05: &, <, >, " e \' vindos do HubSpot saem escapados, inclusive em contexto de atributo', () => {
  const html = renderDashboard(dados(ATRIBUTO));
  assert.deepEqual(tags(html), tags(renderDashboard(dados())));
  assert.ok(secao(html, 'uso-por-tema').includes('tema-&quot;&gt;&lt;img src=x onerror=alert(2)&gt;&#39;&amp;'));
  assert.ok(!html.includes('<img'));
  // Fora do JSON e do script, todo & é o início de uma entidade (nenhum & cru vindo dos dados).
  assert.ok(!/&(?![a-z]+;|#\d+;)/.test(html.replace(conteudoJson(html), '').replace(/<script>[\s\S]*?<\/script>/, '')));
});

test('REP-03 e R10: o JSON embutido tem < > & escapados e devolve exatamente os textos originais', () => {
  const html = renderDashboard(dados(`${XSS}&${ATRIBUTO}`));
  const embutido = JSON.parse(conteudoJson(html));
  assert.equal(embutido.linhas[0].nome, `${XSS}&${ATRIBUTO}`);
  assert.equal(embutido.linhas[0].erro, `${XSS}&${ATRIBUTO}`);
  assert.ok(!/[<>&]/.test(conteudoJson(html)));
});

test('R10: sem src= nem href= em nenhuma tag, sem innerHTML e afins no JS, e o CSP libera só o script e o estilo inline', () => {
  const html = renderDashboard(dados());
  const tagsComAtributos = [...html.matchAll(/<[a-zA-Z][^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(tagsComAtributos.filter((tag) => /\s(src|href|action)\s*=/i.test(tag)), []);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(html));
  assert.ok(!/<link|<iframe|<img|<object|<embed/i.test(html));

  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const estilo = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
  const hash = (texto) => `'sha256-${createHash('sha256').update(texto).digest('base64')}'`;
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(script)}; style-src ${hash(estilo)}">`));
  assert.ok(script.includes(painelCliente.toString()));
});

test('REP-04: os candidatos abrem com o aviso fixo, com o texto exato, e vêm agrupados por tema', () => {
  assert.equal(AVISO_CANDIDATOS, AVISO);
  const candidatos = secao(renderDashboard(dados()), 'candidatos');
  assert.ok(candidatos.includes(`<p class="aviso">${AVISO}</p>`));
  assert.ok(candidatos.indexOf(AVISO) < candidatos.indexOf('antigo/templates/'));
  assert.ok(candidatos.includes('<h4>antigo (1)</h4>'));
  assert.ok(candidatos.includes('<h4>cortex (1)</h4>'));
  assert.ok(candidatos.includes('<li>antigo/templates/benigno.html</li>'));
  assert.ok(candidatos.includes('<li>cortex/templates/sobra.html</li>'));
  assert.ok(candidatos.includes('<li>antigo/modules/benigno (module_id 300)</li>'));
});

test('REP-04 e design (erros): uma listagem indisponível aparece como tal, no lugar da lista', () => {
  const entrada = dados();
  entrada.candidatos = { templates: [], modulos: [], templatesDisponivel: false, modulosDisponivel: false };
  const candidatos = secao(renderDashboard(entrada), 'candidatos');
  assert.ok(candidatos.includes('Lista de templates indisponível.'));
  assert.ok(candidatos.includes('Lista de módulos indisponível.'));
  assert.ok(candidatos.includes(AVISO));
});

test('REP-03: os totais e o uso por tema saem pré-renderizados', () => {
  const html = renderDashboard(dados());
  const totais = secao(html, 'totais');
  for (const [rotulo, valor] of [['Páginas', 3], ['Páginas que dependem de legado', 2], ['Templates inexistentes', 1], ['Módulos não encontrados', 4]]) {
    assert.ok(totais.includes(`<dt>${rotulo}</dt><dd>${valor}</dd>`), rotulo);
  }
  const uso = secao(html, 'uso-por-tema');
  assert.ok(uso.includes('<tr><td>tema-benigno</td><td>2</td><td>1</td><td>5</td></tr>'));
  assert.ok(uso.includes('<tr><td>cortex</td><td>1</td><td>3</td><td>0</td></tr>'));
});

test('R6: cada template inexistente aparece com os templates de mesmo nome-base', () => {
  const secaoR6 = secao(renderDashboard(dados()), 'mesmo-nome-base');
  assert.ok(secaoR6.includes('<tr><td>tema/templates/benigno.html</td><td>2</td><td>tema/templates/benigno__excluido.html</td></tr>'));
});

test('REP-03: a tabela de páginas é montada pelo JS com textContent e filtra por tema, legado e estado', () => {
  const html = renderDashboard(dados(XSS));
  const doc = domFalso(html);
  painelCliente(doc);
  const corpo = doc.getElementById('corpo-paginas');
  const linhas = textosDasLinhas(corpo);
  assert.equal(linhas.length, 3);
  assert.ok(linhas[0].includes(XSS), 'o texto malicioso entra como texto, sem virar HTML');
  assert.equal(doc.getElementById('contagem-paginas').textContent, '3 de 3 páginas');
  assert.deepEqual(doc.getElementById('filtro-tema').filhos.map((o) => [o.value, o.textContent]), [['antigo', 'antigo'], ['cortex', 'cortex']]);

  const filtrar = (id, valor) => { doc.getElementById(id).value = valor; doc.getElementById(id).ouvintes.change(); };
  const ids = () => textosDasLinhas(corpo).map((celulas) => celulas[1]);
  filtrar('filtro-tema', 'cortex');
  assert.deepEqual(ids(), ['2', '3']);
  filtrar('filtro-legado', 'sim');
  assert.deepEqual(ids(), ['3']);
  filtrar('filtro-tema', '');
  assert.deepEqual(ids(), ['1', '3']);
  filtrar('filtro-estado', 'md_gerado');
  assert.deepEqual(ids(), []);
  filtrar('filtro-legado', '');
  assert.deepEqual(ids(), ['2']);
  assert.equal(doc.getElementById('contagem-paginas').textContent, '1 de 3 páginas');
});

test('REP-03: o cabeçalho da tabela de páginas tem uma coluna por campo do JSON, na mesma ordem', () => {
  const html = renderDashboard(dados());
  const { colunas } = JSON.parse(conteudoJson(html));
  const cabecalho = [...secao(html, 'paginas').matchAll(/<th>([^<]*)<\/th>/g)].map((m) => m[1]);
  assert.equal(cabecalho.length, colunas.length);
  const doc = domFalso(html);
  painelCliente(doc);
  assert.equal(textosDasLinhas(doc.getElementById('corpo-paginas'))[0].length, colunas.length);
});

test('R8: password e publicAccessRules não aparecem no HTML', () => {
  const entrada = dados();
  entrada.paginas[0] = { ...entrada.paginas[0], password: 'segredo-123', publicAccessRules: [{ type: 'x' }] };
  const html = renderDashboard(entrada);
  assert.ok(!html.includes('segredo-123'));
  assert.ok(!/password|publicAccessRules/.test(html));
});

test('ADR-006: a mesma entrada gera o mesmo HTML', () => {
  assert.equal(renderDashboard(dados()), renderDashboard(dados()));
});

test('REP-03 (E6): o uso por tema tem a coluna das folhas de estilo, separada de template e de módulo, com o valor escapado', () => {
  const base = dados();
  const uso = secao(renderDashboard(base), 'uso-por-tema');
  assert.ok(uso.includes('<tr><th>Tema</th><th>Páginas que usam o template</th><th>Páginas que usam algum módulo</th>'
    + '<th>Páginas que usam alguma folha de estilo</th></tr>'));
  const malicioso = { ...base, usoPorTema: [{ tema: 'x', paginasTemplate: 0, paginasModulo: 0, paginasEstilo: '<b>7</b>' }] };
  assert.ok(secao(renderDashboard(malicioso), 'uso-por-tema').includes('<tr><td>x</td><td>0</td><td>0</td><td>&lt;b&gt;7&lt;/b&gt;</td></tr>'));
});

test('REP-02: a seção do layout mostra as validadas por origem, as pendentes por motivo e os módulos sem mapa, com o nome malicioso escapado', () => {
  const comLayout = (texto) => ({ ...dados(), layout: {
    validadas: { mapa: 5, agente: 2 },
    pendentes: [{ motivo: `requer agente ${texto}`, paginas: 3 }, { motivo: 'template sem mapa', paginas: 1 }],
    modulosSemMapa: [{ modulo: `antigo/modules/${texto}`, paginas: 4 }, { modulo: 'antigo/modules/b', paginas: 1 }],
  } });
  const html = renderDashboard(comLayout(XSS));
  assert.deepEqual(tags(html), tags(renderDashboard(comLayout('benigno'))));
  assert.equal(html.match(/<script/g).length, 2);
  const layout = secao(html, 'layout');
  assert.ok(layout.includes('<dt>Validadas pelo mapa</dt><dd>5</dd><dt>Validadas pelo agente</dt><dd>2</dd>'));
  assert.ok(layout.includes('<tr><td>requer agente &lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;</td><td>3</td></tr>'
    + '<tr><td>template sem mapa</td><td>1</td></tr>'));
  assert.ok(layout.includes('<tr><th>Módulo legado</th><th>Páginas que ele bloqueia</th></tr>'));
  assert.ok(layout.includes('<tr><td>antigo/modules/&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;</td><td>4</td></tr>'
    + '<tr><td>antigo/modules/b</td><td>1</td></tr>'));
});

test('REP-02: sem dados de layout, a seção mostra zero validadas e nenhuma pendência nem módulo sem mapa', () => {
  const layout = secao(renderDashboard(dados()), 'layout');
  assert.ok(layout.includes('<dt>Validadas pelo mapa</dt><dd>0</dd><dt>Validadas pelo agente</dt><dd>0</dd>'));
  assert.ok(layout.includes('<h3>Pendentes por motivo</h3><p>Nenhuma.</p>'));
  assert.ok(layout.includes('<h3>Módulos legados sem mapa aprovado</h3><p>Nenhum.</p>'));
});
