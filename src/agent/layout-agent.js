// Agente de layout (AGT-01, AGT-02, AGT-04, E1, SEG-03, ADR-011): pede à Claude API o plano por referência
// dos blocos que o mapa não resolveu. O agente não escreve conteúdo: para cada bloco pendente, ele diz
// que módulos do catálogo usar e, para cada campo de destino, o caminho do campo de origem no bloco. Um
// literal só vale em campo de configuração (E1). O agente nunca descarta nem omite (decisão do orquestrador):
// cada bloco pendente recebe pelo menos um módulo.
//
// A resposta é dado não confiável (SEG-03): só lida com JSON.parse e conferida aqui; o layout é montado pelo
// mesmo montador do mapa e passa pelo mesmo validador, com a VAL-07 (no comando layout).
//
// Cache (AGT-04): a chave é o sha256 do corpo canônico da requisição, e a resposta lida (content,
// stop_reason e usage) fica em <cacheDir>/<hash>.json, gravada depois de toda resposta HTTP 200, mesmo
// que o plano seja reprovado depois. A mesma requisição na segunda vez não chama a API.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../core/files.js';
import { caminhoAbstrato, stringsDeConteudo } from '../layout/content-strings.js';
import { lerValores, partesDoCaminho } from '../layout/plan.js';
import { jsonCanonico } from '../maps/approve.js';

// E1: os tipos de campo do catálogo que aceitam um literal (valores do plano).
export const TIPOS_DE_CONFIGURACAO = new Set([
  'choice', 'boolean', 'number', 'color', 'alignment', 'textalignment', 'spacing', 'border', 'gradient', 'font',
]);

const INSTRUCOES = `Você monta o plano de layout de uma página do HubSpot CMS que está migrando para o tema novo.
O conteúdo da página nunca pode ser perdido nem inventado. Por isso, você não escreve conteúdo: você só diz de onde cada valor vem.

Regras do plano:
1. Devolva só o JSON do esquema pedido, com um item em "blocos" para cada bloco pendente listado na mensagem, e nenhum outro.
2. "origem" é o caminho_no_json do bloco pendente. "modulos" traz um ou mais módulos do catálogo abaixo, na ordem em que aparecem na página. Nunca deixe "modulos" vazio: você não pode descartar nem omitir um bloco.
3. Em cada módulo, "campos" liga um campo de destino do módulo ("destino") a um campo do bloco de origem ("origem"). Os caminhos usam "." para grupos e "[]" para os itens de uma lista (itens[].titulo); o número de "[]" tem de ser o mesmo dos dois lados. O destino precisa existir no catálogo, e a origem precisa existir nos campos do bloco no MD.
4. Todo campo com conteúdo do bloco (texto, HTML, imagem com src e alt, link) precisa ir para algum campo de destino de tipo compatível.
5. "valores" só serve para campos de configuração (choice, boolean, number, color, alignment, textalignment, spacing, border, gradient, font). "valor_json" é o valor em JSON (por exemplo "\\"left\\"", "true" ou "12"). Nunca use "valores" para texto, HTML, imagem ou link.
6. Preencha os campos obrigatórios do módulo de destino.
7. As linhas aprovadas dos mapas são uma dica de como a equipe mapeou módulos parecidos.

Catálogo do tema novo (JSON; cada módulo com o caminho e os campos: nome, tipo, obrigatorio, repetidor, opcoes e filhos):
`;

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const listasNoCaminho = (caminho) => partesDoCaminho(caminho).filter((parte) => parte === '[]').length;

// SPEC_DEVIATION: o design lista nome, tipo, obrigatorio, opcoes e filhos no catálogo compacto; aqui entra
// também repetidor (verdadeiro ou falso).
// Reason: sem saber quais campos são listas, o agente não consegue escrever os caminhos com "[]".
const compactar = (campos) => (campos ?? []).map((campo) => ({
  nome: campo.nome, tipo: campo.tipo, obrigatorio: campo.obrigatorio === true, repetidor: Boolean(campo.repetidor),
  opcoes: campo.opcoes ?? null, filhos: compactar(campo.filhos),
}));

// O system: as instruções fixas mais o catálogo compacto em JSON canônico, igual byte a byte para todas as
// páginas (é o prefixo do cache de prompt).
function textoDoSystem(catalogo) {
  const modulos = [...catalogo.modulos].sort((a, b) => (a.caminho < b.caminho ? -1 : a.caminho > b.caminho ? 1 : 0))
    .map(({ caminho, campos }) => ({ caminho, campos: compactar(campos) }));
  return INSTRUCOES + jsonCanonico(modulos);
}

// O esquema fixo da saída estruturada (sem recursão, additionalProperties: false e todo campo em required).
// origens = os caminho_no_json dos blocos pendentes; modulos = os caminhos do catálogo.
export function esquemaDoPlano({ origens, modulos }) {
  const objeto = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
  const par = (outra) => objeto({ destino: { type: 'string' }, [outra]: { type: 'string' } });
  return objeto({
    blocos: { type: 'array', items: objeto({
      origem: { type: 'string', enum: origens },
      modulos: { type: 'array', items: objeto({
        modulo: { type: 'string', enum: modulos },
        campos: { type: 'array', items: par('origem') },
        valores: { type: 'array', items: par('valor_json') },
      }) },
    }) },
  });
}

// A mensagem do usuário: o template escolhido (LAY-02), os blocos pendentes com o motivo, os campos com
// conteúdo de cada um, as linhas aprovadas dos mapas (dica, com os descartar), os erros da tentativa anterior
// (AGT-03) e o MD inteiro da página (A9).
function textoDoUsuario({ md, template, pendentes, camposComConteudo, dicas, errosAnteriores }) {
  const partes = [
    `Template escolhido: ${template.caminho} (área ${template.area})`,
    'Blocos pendentes (origem: motivo):', ...pendentes.map(({ origem, motivo }) => `- ${origem}: ${motivo}`),
    'Campos com conteúdo de cada bloco pendente (todos precisam ir para algum destino):',
    ...pendentes.map(({ origem }) => `- ${origem}: ${(camposComConteudo.get(origem) ?? []).join(', ') || '(nenhum)'}`),
    `Linhas aprovadas dos mapas para os módulos da página (dica): ${jsonCanonico(dicas ?? {})}`,
  ];
  if (errosAnteriores?.length) partes.push('A tentativa anterior foi reprovada por:', ...errosAnteriores.map((erro) => `- ${erro}`));
  partes.push('MD da página:', md);
  return partes.join('\n');
}

// O campo do catálogo num caminho de destino (com "[]" só logo depois de um repetidor), ou null.
function campoDoDestino(campos, caminho) {
  let atuais = campos;
  let campo = null;
  let esperaLista = false;
  for (const parte of partesDoCaminho(caminho)) {
    if (parte === '[]') {
      if (!esperaLista) return null;
      esperaLista = false;
      continue;
    }
    if (esperaLista || (campo && campo.tipo !== 'group')) return null;
    campo = (atuais ?? []).find((candidato) => candidato.nome === parte) ?? null;
    if (!campo) return null;
    atuais = campo.filhos;
    esperaLista = Boolean(campo.repetidor);
  }
  return campo;
}

const ehListaDe = (valor, confere) => Array.isArray(valor) && valor.every(confere);
const parDe = (outra) => (item) => ehObjeto(item) && typeof item.destino === 'string' && typeof item[outra] === 'string';
const forma = (plano) => ehObjeto(plano) && ehListaDe(plano.blocos, (bloco) => ehObjeto(bloco) && typeof bloco.origem === 'string'
  && ehListaDe(bloco.modulos, (modulo) => ehObjeto(modulo) && typeof modulo.modulo === 'string'
    && ehListaDe(modulo.campos, parDe('origem')) && ehListaDe(modulo.valores, parDe('valor_json'))));

// AGT-02 e E1: confere o plano do agente. Devolve o motivo da reprovação ou null.
function conferirPlano(plano, { pendentes, blocos, catalogo }) {
  if (!forma(plano)) return 'plano fora do esquema';
  const camposDe = new Map(blocos.map(({ bloco }) => [bloco.caminho_no_json, ehObjeto(bloco.campos) ? bloco.campos : {}]));
  const doCatalogo = new Map(catalogo.modulos.map((modulo) => [modulo.caminho, modulo]));
  const pendentesPorOrigem = new Set(pendentes.map(({ origem }) => origem));
  const vistos = new Set();
  for (const { origem, modulos } of plano.blocos) {
    if (!pendentesPorOrigem.has(origem)) return `bloco fora dos pendentes: ${origem}`;
    if (vistos.has(origem)) return `bloco repetido no plano: ${origem}`;
    vistos.add(origem);
    // Decisão do orquestrador: o agente nunca descarta nem omite.
    if (modulos.length === 0) return `bloco sem módulo no plano: ${origem}`;
    for (const { modulo, campos, valores } of modulos) {
      const doModulo = doCatalogo.get(modulo);
      if (!doModulo) return `módulo fora do catálogo: ${modulo}`;
      for (const { destino, origem: deOrigem } of campos) {
        if (!campoDoDestino(doModulo.campos, destino)) return `destino inexistente: ${modulo} ${destino}`;
        if (lerValores(camposDe.get(origem), deOrigem).length === 0) return `origem inexistente: ${origem} ${deOrigem}`;
        if (listasNoCaminho(deOrigem) !== listasNoCaminho(destino)) return `número de [] diferente: ${deOrigem} → ${destino}`;
      }
      for (const { destino, valor_json: valorJson } of valores) {
        const campo = campoDoDestino(doModulo.campos, destino);
        if (!campo) return `destino inexistente: ${modulo} ${destino}`;
        if (!TIPOS_DE_CONFIGURACAO.has(campo.tipo)) return `literal fora de campo de configuração: ${modulo} ${destino}`;
        // O montador grava o literal sem índice de item: um destino dentro de lista não tem onde cair.
        if (listasNoCaminho(destino) > 0) return `literal em item de lista: ${modulo} ${destino}`;
        try { JSON.parse(valorJson); } catch { return `valor_json inválido: ${modulo} ${destino}`; }
      }
    }
  }
  const semPlano = pendentes.find(({ origem }) => !vistos.has(origem));
  return semPlano ? `bloco sem plano: ${semPlano.origem}` : null;
}

// SEG-03: o JSON do plano está no primeiro bloco text (os blocos thinking vêm antes). Só JSON.parse.
function lerPlano(registro) {
  if (registro.stop_reason !== 'end_turn') return { motivo: String(registro.stop_reason) };
  const texto = Array.isArray(registro.content) ? registro.content.find((bloco) => bloco?.type === 'text')?.text : undefined;
  if (typeof texto !== 'string') return { motivo: 'resposta sem texto' };
  try {
    return { plano: JSON.parse(texto) };
  } catch {
    return { motivo: 'resposta não é JSON' };
  }
}

async function lerCache(arquivo) {
  try {
    return JSON.parse(await readFile(arquivo, 'utf8'));
  } catch (erro) {
    if (erro.code === 'ENOENT') return null;
    throw erro;
  }
}

// claude = createClaudeClient (ou um falso, nos testes); cacheDir = <dataDir>/agente/respostas;
// agenteConfig = loadAgente; md = o texto do MD; blocos = saída de identificarBlocos da página; pendentes =
// os pendentes do planoParcial; catalogo = store.lerCatalogo(); template = { caminho, area }; dicas = as linhas
// do module-map dos módulos legados da página; errosAnteriores = os motivos da tentativa anterior (AGT-03).
// Devolve { ok: true, plano } ou { ok: false, motivo }, sempre com hash, reaproveitado, usage e resposta (o
// registro lido: content, stop_reason e usage). Um erro da API (ClaudeError) sobe para o comando.
export async function pedirPlano({
  claude, cacheDir, agenteConfig, md, blocos, pendentes, catalogo, template, dicas, errosAnteriores = [],
}) {
  const origens = pendentes.map(({ origem }) => origem);
  // Os campos com conteúdo (A4) de cada bloco pendente, em caminho abstrato: o que a VAL-04 vai cobrar.
  const camposComConteudo = new Map(origens.map((origem) => [origem, []]));
  const { strings } = stringsDeConteudo(blocos.filter(({ bloco }) => camposComConteudo.has(bloco.caminho_no_json)), null);
  for (const { bloco, campo } of strings) {
    const lista = camposComConteudo.get(bloco);
    if (!lista.includes(caminhoAbstrato(campo))) lista.push(caminhoAbstrato(campo));
  }
  const body = {
    model: agenteConfig.modelo,
    max_tokens: agenteConfig.maxTokens,
    system: [{ type: 'text', text: textoDoSystem(catalogo), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: textoDoUsuario({ md, template, pendentes, camposComConteudo, dicas, errosAnteriores }) }],
    output_config: {
      effort: agenteConfig.effort,
      format: { type: 'json_schema', schema: esquemaDoPlano({ origens, modulos: catalogo.modulos.map(({ caminho }) => caminho).sort() }) },
    },
    ...(agenteConfig.fallbacks === null ? {} : { fallbacks: agenteConfig.fallbacks }),
  };
  const hash = sha256(jsonCanonico(body));
  const arquivo = join(cacheDir, `${hash}.json`);

  let resposta = await lerCache(arquivo);
  const reaproveitado = resposta !== null;
  if (!reaproveitado) {
    const { resposta: lida } = await claude.criarMensagem(body);
    resposta = { content: lida.content ?? null, stop_reason: lida.stop_reason ?? null, usage: lida.usage ?? null };
    await writeFileAtomic(arquivo, `${JSON.stringify(resposta, null, 2)}\n`);
  }

  const comum = { hash, reaproveitado, usage: resposta.usage, resposta };
  const lido = lerPlano(resposta);
  if (lido.motivo) return { ok: false, motivo: lido.motivo, ...comum };
  const motivo = conferirPlano(lido.plano, { pendentes, blocos, catalogo });
  if (motivo) return { ok: false, motivo, ...comum };
  return { ok: true, plano: { blocos: lido.plano.blocos }, ...comum };
}
