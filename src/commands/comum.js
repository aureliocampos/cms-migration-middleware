// Utilitários compartilhados pelos comandos (Fase 1) e pelos scripts da Fase 0.
import { parseArgs } from 'node:util';
import { HubSpotError, NetworkError } from '../core/hubspot-client.js';

// parseArgs estrito: opção desconhecida, valor faltando ou posicional inesperado viram mensagem de uso (devolve null).
export function lerArgumentos(argv, { options = {}, allowPositionals = false, uso }, err) {
  try {
    return parseArgs({ args: argv, options, allowPositionals, strict: true });
  } catch (erro) {
    if (!String(erro?.code).startsWith('ERR_PARSE_ARGS')) throw erro;
    err(erro.message);
    err(`Uso: ${uso}`);
    return null;
  }
}

// O formato do 403 de escopo não tem confirmação oficial: aceita qualquer chave de errors[].context com "scopes".
function escoposExigidos(body) {
  const escopos = new Set();
  for (const item of Array.isArray(body?.errors) ? body.errors : []) {
    for (const [chave, valor] of Object.entries(item?.context ?? {})) {
      if (/scopes/i.test(chave) && Array.isArray(valor)) valor.forEach((escopo) => escopos.add(String(escopo)));
    }
  }
  return [...escopos].sort();
}

// Segurança (S5): só status, mensagem (já mascarada pelo cliente) e escopos. O corpo do erro
// pode conter dados das páginas e nunca é impresso.
export function descreverErro(erro) {
  if (erro instanceof HubSpotError) {
    const escopos = escoposExigidos(erro.body);
    const sufixo = escopos.length ? ` (escopos exigidos: ${escopos.join(', ')})` : '';
    const motivo = erro.status === 401 ? `Token inválido ou expirado (401) — ${erro.message}` : erro.message;
    return `FALHOU (${erro.status}): ${motivo}${sufixo}`;
  }
  if (erro instanceof NetworkError) return `FALHOU (${erro.kind === 'timeout' ? 'timeout' : 'rede'}): ${erro.message}`;
  return `FALHOU: ${erro.message}`;
}
