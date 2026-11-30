// Agente de layout (AGT-01, AGT-02, AGT-04, E1, SEG-03): cliente Claude falso, diretório temporário para o
// cache e um catálogo sintético. Nenhuma chamada de rede.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pedirPlano } from '../../src/agent/layout-agent.js';

const campo = (nome, tipo, extra = {}) => ({ nome, tipo, obrigatorio: false, multiplo: false, repetidor: null, opcoes: null, filhos: [], ...extra });
const CATALOGO = {
  modulos: [
    { caminho: 'cortex/modules/hero', moduleId: '501', hash: 'h1', campos: [
      campo('titulo', 'text'), campo('imagem_fundo', 'image'), campo('alinhamento', 'choice', { opcoes: ['left', 'center'] }),
      campo('cards', 'group', { repetidor: { min: 0, max: null }, filhos: [campo('titulo', 'text')] }),
    ] },
    { caminho: 'cortex/modules/cta', moduleId: '502', hash: 'h2', campos: [campo('botao', 'link'), campo('rotulo', 'text')] },
  ],
  templates: [{ caminho: 'cortex/templates/home.html', areas: ['dnd_area'], hash: 'h3' }],
};
const AGENTE = { modelo: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, fallbacks: 'default' };
const TEMPLATE = { caminho: 'cortex/templates/home.html', area: 'dnd_area' };

const identificado = (caminho, campos, classe = 'legado', modulo = 'antigo/modules/banner') => ({
  bloco: { estrutura: caminho.split('.')[0], ordem: 1, caminho_no_json: caminho, modulo: {}, campos }, classe, modulo,
});
const BLOCOS = [
  identificado('widgets.banner', { path: '/antigo/modules/banner', titulo: 'Olá', foto: { src: 'https://x/a.png', alt: 'A' },
    itens: [{ nome: 'Um' }, { nome: 'Dois' }] }),
  identificado('widgets.nativo', { html: '<p>Oi</p>' }, 'nativo', '@hubspot/rich_text'),
];
const PENDENTES = [{ origem: 'widgets.banner', motivo: 'antigo/modules/banner titulo' }];
const PLANO_OK = { blocos: [{ origem: 'widgets.banner', modulos: [{
  modulo: 'cortex/modules/hero',
  campos: [{ destino: 'titulo', origem: 'titulo' }, { destino: 'imagem_fundo', origem: 'foto' }, { destino: 'cards[].titulo', origem: 'itens[].nome' }],
  valores: [{ destino: 'alinhamento', valor_json: '"center"' }],
}] }] };
const USAGE = { input_tokens: 900, output_tokens: 120, cache_read_input_tokens: 700, cache_creation_input_tokens: 0 };
const respostaCom = (texto, stopReason = 'end_turn') => ({
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: texto }], stop_reason: stopReason, usage: USAGE,
});

// Cliente falso: devolve as respostas na ordem (a última se repete) e guarda os corpos recebidos.
function clienteFalso(respostas) {
  const corpos = [];
  return {
    corpos,
    criarMensagem: async (body) => {
      corpos.push(structuredClone(body));
      const resposta = respostas[Math.min(corpos.length - 1, respostas.length - 1)];
      return { resposta, usage: resposta.usage };
    },
  };
}

let cacheDir;
beforeEach(() => { cacheDir = join(mkdtempSync(join(tmpdir(), 'agente-')), 'respostas'); });
afterEach(() => rmSync(join(cacheDir, '..'), { recursive: true, force: true }));

const pedir = (claude, extra = {}) => pedirPlano({
  claude, cacheDir, agenteConfig: AGENTE, md: '# Página 1\n', blocos: BLOCOS, pendentes: PENDENTES, catalogo: CATALOGO,
  template: TEMPLATE, dicas: { 'antigo/modules/banner': null }, ...extra,
});

test('AGT-01 e AGT-02: o plano por referência válido volta com o uso, e o corpo segue o design', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  const resultado = await pedir(claude);
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.plano, PLANO_OK);
  assert.equal(resultado.reaproveitado, false);
  assert.deepEqual(resultado.usage, USAGE);
  assert.match(resultado.hash, /^[0-9a-f]{64}$/);

  const [body] = claude.corpos;
  assert.deepEqual(Object.keys(body).sort(), ['fallbacks', 'max_tokens', 'messages', 'model', 'output_config', 'system']);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.max_tokens, 16000);
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.system.map(({ type, cache_control: cache }) => ({ type, cache })), [{ type: 'text', cache: { type: 'ephemeral' } }]);
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.output_config.format.type, 'json_schema');
  // O enum de origem só traz os pendentes, e o de módulo, os caminhos do catálogo.
  const itemBloco = body.output_config.format.schema.properties.blocos.items;
  assert.deepEqual(itemBloco.properties.origem.enum, ['widgets.banner']);
  assert.deepEqual(itemBloco.properties.modulos.items.properties.modulo.enum, ['cortex/modules/cta', 'cortex/modules/hero']);
  // A mensagem leva o template, o motivo, os campos com conteúdo do bloco pendente e o MD.
  assert.deepEqual(body.messages.map(({ role }) => role), ['user']);
  const conteudo = body.messages[0].content;
  for (const trecho of ['cortex/templates/home.html (área dnd_area)', '- widgets.banner: antigo/modules/banner titulo',
    '- widgets.banner: titulo, foto.src, foto.alt, itens[].nome', '# Página 1']) {
    assert.ok(conteudo.includes(trecho), trecho);
  }
});

test('ADR-011: o esquema não tem recursão, todo objeto tem additionalProperties false e todo campo em required', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  await pedir(claude);
  const esquema = claude.corpos[0].output_config.format.schema;
  const objetos = [];
  const percorrer = (no, caminho) => {
    assert.ok(no && typeof no === 'object', caminho);
    for (const chave of ['$ref', '$defs', 'definitions', 'minItems', 'maxItems', 'minLength', 'maxLength', 'minimum', 'maximum']) {
      assert.equal(Object.hasOwn(no, chave), false, `${caminho} tem ${chave}`);
    }
    if (no.type === 'object') {
      objetos.push(caminho);
      assert.equal(no.additionalProperties, false, caminho);
      assert.deepEqual([...no.required].sort(), Object.keys(no.properties).sort(), caminho);
      for (const [nome, filho] of Object.entries(no.properties)) percorrer(filho, `${caminho}.${nome}`);
    }
    if (no.type === 'array') percorrer(no.items, `${caminho}[]`);
  };
  percorrer(esquema, 'plano');
  assert.deepEqual(objetos, ['plano', 'plano.blocos[]', 'plano.blocos[].modulos[]', 'plano.blocos[].modulos[].campos[]',
    'plano.blocos[].modulos[].valores[]']);
});

test('AGT-04: o system é idêntico, byte a byte, para duas páginas diferentes (o prefixo do cache)', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  await pedir(claude);
  const outraPagina = [identificado('layoutSections.dnd.rows[0].0', { rotulo: 'Fale conosco' }, 'legado', 'antigo/modules/botao')];
  await pedir(claude, { md: '# Página 2\n', blocos: outraPagina,
    pendentes: [{ origem: 'layoutSections.dnd.rows[0].0', motivo: 'antigo/modules/botao' }], dicas: {} });
  assert.equal(claude.corpos.length, 2);
  assert.notEqual(claude.corpos[0].messages[0].content, claude.corpos[1].messages[0].content);
  assert.equal(JSON.stringify(claude.corpos[0].system), JSON.stringify(claude.corpos[1].system));
});

test('AGT-02, E1 e SEG-03: refusal, max_tokens, JSON inválido, origem inexistente e literal num campo text reprovam com o motivo', async () => {
  const comModulo = (modulo) => JSON.stringify({ blocos: [{ origem: 'widgets.banner', modulos: [modulo] }] });
  const casos = [
    [respostaCom(JSON.stringify(PLANO_OK), 'refusal'), 'refusal'],
    [respostaCom('{"blocos": [', 'max_tokens'), 'max_tokens'],
    [respostaCom('isto não é JSON'), 'resposta não é JSON'],
    [respostaCom(comModulo({ modulo: 'cortex/modules/hero', campos: [{ destino: 'titulo', origem: 'subtitulo' }], valores: [] })),
      'origem inexistente: widgets.banner subtitulo'],
    [respostaCom(comModulo({ modulo: 'cortex/modules/hero', campos: [], valores: [{ destino: 'titulo', valor_json: '"Texto novo"' }] })),
      'literal fora de campo de configuração: cortex/modules/hero titulo'],
    // Decisão do orquestrador: o agente nunca descarta nem omite.
    [respostaCom(JSON.stringify({ blocos: [{ origem: 'widgets.banner', modulos: [] }] })), 'bloco sem módulo no plano: widgets.banner'],
    [respostaCom(JSON.stringify({ blocos: [] })), 'bloco sem plano: widgets.banner'],
    [respostaCom(JSON.stringify({ blocos: [{ origem: 'widgets.nativo', modulos: [] }] })), 'bloco fora dos pendentes: widgets.nativo'],
    [respostaCom(comModulo({ modulo: 'cortex/modules/hero', campos: [{ destino: 'subtitulo', origem: 'titulo' }], valores: [] })),
      'destino inexistente: cortex/modules/hero subtitulo'],
    [respostaCom(comModulo({ modulo: 'cortex/modules/hero', campos: [{ destino: 'titulo', origem: 'itens[].nome' }], valores: [] })),
      'número de [] diferente: itens[].nome → titulo'],
    [respostaCom(JSON.stringify({ blocos: 'x' })), 'plano fora do esquema'],
  ];
  for (const [resposta, motivo] of casos) {
    const resultado = await pedir(clienteFalso([resposta]), { md: `# ${motivo}\n` });
    assert.equal(resultado.ok, false, motivo);
    assert.equal(resultado.motivo, motivo);
    assert.equal(Object.hasOwn(resultado, 'plano'), false);
  }
});

test('AGT-04: a mesma requisição na segunda vez não chama o cliente e devolve reaproveitado: true, mesmo com o plano reprovado', async () => {
  for (const [resposta, ok] of [[respostaCom(JSON.stringify(PLANO_OK)), true], [respostaCom('', 'refusal'), false]]) {
    const claude = clienteFalso([resposta]);
    const md = `# ${ok}\n`;
    const primeira = await pedir(claude, { md });
    const segunda = await pedir(claude, { md });
    assert.equal(claude.corpos.length, 1);
    assert.equal(segunda.reaproveitado, true);
    assert.deepEqual({ ...segunda, reaproveitado: false }, primeira);
    assert.equal(segunda.ok, ok);
  }
  // O cache guarda a resposta lida (content, stop_reason e usage) em <hash>.json.
  const arquivos = readdirSync(cacheDir).sort();
  assert.equal(arquivos.length, 2);
  for (const arquivo of arquivos) {
    assert.match(arquivo, /^[0-9a-f]{64}\.json$/);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(cacheDir, arquivo), 'utf8'))).sort(), ['content', 'stop_reason', 'usage']);
  }
});

test('AGT-03 e AGT-04: os erros da tentativa anterior mudam a requisição, que vai de novo ao cliente', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  const primeira = await pedir(claude);
  const segunda = await pedir(claude, { errosAnteriores: ['conteúdo perdido: widgets.banner.foto.alt'] });
  assert.equal(claude.corpos.length, 2);
  assert.notEqual(segunda.hash, primeira.hash);
  assert.equal(segunda.reaproveitado, false);
  assert.ok(claude.corpos[1].messages[0].content.includes('- conteúdo perdido: widgets.banner.foto.alt'));
  assert.equal(existsSync(join(cacheDir, `${segunda.hash}.json`)), true);
});

// AGT-01 (P01): o catálogo do tema novo vai no system, por valor: os caminhos dos módulos e, de cada um, os campos
// (nome, tipo, obrigatório, repetidor, opções e filhos), em ordem de caminho.
test('AGT-01: o system leva o catálogo compacto, com os caminhos e os campos de cada módulo', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  await pedir(claude);
  const texto = claude.corpos[0].system[0].text;
  const noCatalogo = (nome, tipo, extra = {}) => ({ nome, tipo, obrigatorio: false, repetidor: false, opcoes: null, filhos: [], ...extra });
  assert.deepEqual(JSON.parse(texto.slice(texto.indexOf('[{"caminho"'))), [
    { caminho: 'cortex/modules/cta', campos: [noCatalogo('botao', 'link'), noCatalogo('rotulo', 'text')] },
    { caminho: 'cortex/modules/hero', campos: [
      noCatalogo('titulo', 'text'), noCatalogo('imagem_fundo', 'image'), noCatalogo('alinhamento', 'choice', { opcoes: ['left', 'center'] }),
      noCatalogo('cards', 'group', { repetidor: true, filhos: [noCatalogo('titulo', 'text')] }),
    ] },
  ]);
});

// AGT-01 (P02): as linhas aprovadas dos mapas dos módulos da página (dica) vão na mensagem, em JSON canônico.
test('AGT-01: a mensagem leva o JSON das linhas aprovadas dos mapas (dicas) dos módulos da página', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  const dicas = {
    'antigo/modules/banner': { destino: 'cortex/modules/hero', campos: { titulo: 'titulo', foto: 'imagem_fundo' } },
    'antigo/modules/sem-linha': null,
  };
  await pedir(claude, { dicas });
  const esperada = '{"antigo/modules/banner":{"campos":{"foto":"imagem_fundo","titulo":"titulo"},"destino":"cortex/modules/hero"},'
    + '"antigo/modules/sem-linha":null}';
  assert.ok(claude.corpos[0].messages[0].content.includes(`(dica): ${esperada}\n`), claude.corpos[0].messages[0].content);
});

// AGT-04 (C04c, C04d, C04f): a chave do cache distingue o modelo, o system (o catálogo, parte das instruções + catálogo)
// e o output_config (o esforço). Cada variação muda só um componente do corpo, dá um hash diferente e uma nova chamada.
// O esquema do output_config só muda com os pendentes e com os módulos, que entram também na mensagem e no system; por
// isso a variação isolada do output_config é o esforço.
test('AGT-04: mudar só o modelo, só o catálogo do system ou só o esforço troca o hash e chama o cliente de novo', async () => {
  const claude = clienteFalso([respostaCom(JSON.stringify(PLANO_OK))]);
  const base = await pedir(claude);
  const outroCatalogo = { ...CATALOGO, modulos: CATALOGO.modulos.map((modulo) => (modulo.caminho === 'cortex/modules/cta'
    ? { ...modulo, campos: [...modulo.campos, campo('legenda', 'text')] } : modulo)) };
  const variacoes = [
    ['modelo', { agenteConfig: { ...AGENTE, modelo: 'claude-sonnet-5-5' } }, (corpo, outro) => ({ ...corpo, model: outro.model })],
    ['system', { catalogo: outroCatalogo }, (corpo, outro) => ({ ...corpo, system: outro.system })],
    ['effort', { agenteConfig: { ...AGENTE, effort: 'high' } },
      (corpo, outro) => ({ ...corpo, output_config: { ...corpo.output_config, effort: outro.output_config.effort } })],
  ];
  const hashes = new Set([base.hash]);
  for (const [nome, extra, semAVariacao] of variacoes) {
    const chamadasAntes = claude.corpos.length;
    const resultado = await pedir(claude, extra);
    assert.equal(claude.corpos.length, chamadasAntes + 1, `${nome}: devia chamar o cliente de novo`);
    assert.equal(resultado.reaproveitado, false, nome);
    assert.notEqual(resultado.hash, base.hash, nome);
    // Só o componente da variação mudou no corpo.
    assert.notDeepEqual(claude.corpos.at(-1), claude.corpos[0], nome);
    assert.deepEqual(semAVariacao(claude.corpos.at(-1), claude.corpos[0]), claude.corpos[0], nome);
    hashes.add(resultado.hash);
  }
  assert.equal(hashes.size, 4);
  // Controle: a requisição original continua no cache.
  const repetida = await pedir(claude);
  assert.deepEqual([repetida.reaproveitado, repetida.hash, claude.corpos.length], [true, base.hash, 4]);
});
