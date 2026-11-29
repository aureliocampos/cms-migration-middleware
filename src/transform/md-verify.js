// Verificação do MD lido de volta (VER-01, ADR-010). Confere o front matter e cada bloco
// "json bloco" em profundidade contra o esperado e devolve o motivo da primeira divergência.
// A parte legível é derivada e não é verificada: a fonte é sempre o bloco JSON.
import { isDeepStrictEqual } from 'node:util';
import { INFO_BLOCO } from './to-markdown.js';

const LINHA_FRONT_MATTER = /^([A-Za-z_][A-Za-z0-9_]*): (.*)$/;
const ABERTURA = new RegExp(`^(\`{3,})${INFO_BLOCO}$`);

const ehObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const falha = (motivo) => ({ ok: false, motivo });

function lerFrontMatter(linhas) {
  if (linhas[0] !== '---') return { motivo: 'front matter: ausente' };
  const fim = linhas.indexOf('---', 1);
  if (fim < 0) return { motivo: 'front matter: sem fechamento' };
  const valores = new Map();
  for (let i = 1; i < fim; i++) {
    const partes = LINHA_FRONT_MATTER.exec(linhas[i]);
    if (!partes) return { motivo: `front matter: linha ${i + 1} inválida` };
    const [, chave, json] = partes;
    if (valores.has(chave)) return { motivo: `front matter: chave ${chave} repetida` };
    try {
      valores.set(chave, JSON.parse(json));
    } catch {
      return { motivo: `front matter: chave ${chave} com valor inválido` };
    }
  }
  return { valores, fim };
}

function compararFrontMatter(lidos, esperado) {
  for (const [chave, valor] of Object.entries(esperado)) {
    if (!lidos.has(chave)) return `front matter: chave ${chave} ausente`;
    if (!isDeepStrictEqual(lidos.get(chave), valor)) return `front matter: chave ${chave} diferente`;
  }
  const inesperada = [...lidos.keys()].find((chave) => !Object.hasOwn(esperado, chave));
  return inesperada === undefined ? null : `front matter: chave ${inesperada} inesperada`;
}

// Os blocos cercados com o info string "json bloco", em ordem. A cerca fecha numa linha igual à de abertura.
function lerBlocos(linhas, inicio) {
  const blocos = [];
  for (let i = inicio; i < linhas.length; i++) {
    const abertura = ABERTURA.exec(linhas[i]);
    if (!abertura) continue;
    const numero = blocos.length + 1;
    const fim = linhas.indexOf(abertura[1], i + 1);
    if (fim < 0) return { motivo: `bloco ${numero}: cerca sem fechamento` };
    try {
      blocos.push(JSON.parse(linhas.slice(i + 1, fim).join('\n')));
    } catch {
      return { motivo: `bloco ${numero}: JSON inválido` };
    }
    i = fim;
  }
  return { blocos };
}

// Fase 2 (A1): os blocos "json bloco" de um MD, na ordem, sem comparar com o esperado. Devolve { blocos }
// ou { motivo } quando o front matter ou algum bloco não pode ser lido.
export function lerBlocosDoMarkdown(md) {
  const linhas = md.split('\n');
  const frontMatter = lerFrontMatter(linhas);
  if (frontMatter.motivo) return { motivo: frontMatter.motivo };
  return lerBlocos(linhas, frontMatter.fim + 1);
}

const juntar = (caminho, chave) => (caminho === '' ? chave : `${caminho}.${chave}`);

// O caminho (relativo ao bloco) da primeira diferença, na ordem das chaves do esperado.
function primeiraDiferenca(esperado, lido, caminho) {
  if (isDeepStrictEqual(esperado, lido)) return null;
  if (Array.isArray(esperado) && Array.isArray(lido)) {
    for (let i = 0; i < Math.max(esperado.length, lido.length); i++) {
      const diferenca = primeiraDiferenca(esperado[i], lido[i], `${caminho}[${i}]`);
      if (diferenca !== null) return diferenca;
    }
  } else if (ehObjeto(esperado) && ehObjeto(lido)) {
    for (const chave of new Set([...Object.keys(esperado), ...Object.keys(lido)])) {
      if (Object.hasOwn(esperado, chave) !== Object.hasOwn(lido, chave)) return juntar(caminho, chave);
      const diferenca = primeiraDiferenca(esperado[chave], lido[chave], juntar(caminho, chave));
      if (diferenca !== null) return diferenca;
    }
  }
  return caminho === '' ? '(bloco inteiro)' : caminho;
}

// VER-01. md = o texto lido do disco; blocosEsperados = saída do parseContent; frontMatterEsperado =
// montarFrontMatter da mesma página.
export function verifyMarkdown(md, { blocosEsperados, frontMatterEsperado }) {
  const linhas = md.split('\n');
  const frontMatter = lerFrontMatter(linhas);
  if (frontMatter.motivo) return falha(frontMatter.motivo);
  const divergencia = compararFrontMatter(frontMatter.valores, frontMatterEsperado);
  if (divergencia) return falha(divergencia);

  const { blocos, motivo } = lerBlocos(linhas, frontMatter.fim + 1);
  if (motivo) return falha(motivo);
  if (blocos.length !== blocosEsperados.length) {
    return falha(`blocos: esperados ${blocosEsperados.length}, encontrados ${blocos.length}`);
  }
  for (const [i, esperado] of blocosEsperados.entries()) {
    const campo = primeiraDiferenca(esperado, blocos[i], '');
    if (campo !== null) return falha(`bloco ${i + 1} (${esperado.caminho_no_json}): campo ${campo} diferente`);
  }
  return { ok: true };
}
