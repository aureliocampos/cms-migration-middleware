// Único ponto de saída para a Claude API (ADR-011, AGT-05, SEG-02): um POST na Messages API com o fetch
// nativo, sem SDK (ADR-001). A URL é fixa: a chave só vai para a origem da Anthropic, e um redirect vira
// erro. Repete 429 e 5xx (500, 529) com o retry-after ou com espera exponencial e jitter, até 5 tentativas
// e com teto de 60 s; 401 e 403 param a execução (AutenticacaoClaudeError); o resto falha só a página
// (ClaudeError). A chave nunca entra em mensagem de erro nem no log.
import { maskSecrets } from '../core/logger.js';

const URL_MESSAGES = 'https://api.anthropic.com/v1/messages';
const ROTULO = '/v1/messages';
const VERSAO_API = '2026-10-21';
// Design (P7): a troca de modelo na recusa (fallbacks: "default") só vale com este beta.
const BETA_FALLBACK = 'server-side-fallback-2026-07-01';
const STATUS_AUTENTICACAO = new Set([401, 403]);

export class ClaudeError extends Error {
  constructor(message, { status = null, tipo = null, tentativas = null } = {}) {
    super(message);
    this.name = 'ClaudeError';
    Object.assign(this, { status, tipo, tentativas });
  }
}

// AGT-05: a chave foi recusada. A execução inteira para e sai com 1, sem marcar as páginas restantes.
export class AutenticacaoClaudeError extends ClaudeError {
  constructor(message, dados) {
    super(message, dados);
    this.name = 'AutenticacaoClaudeError';
  }
}

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const podeRepetir = (status) => status === 429 || status >= 500;

// config = loadAgente (config/agente.json): só o fallbacks é usado aqui, para o header do beta.
export function createClaudeClient({
  apiKey,
  config,
  logger,
  fetch = globalThis.fetch,
  sleep = dormir,
  now = Date.now,
  random = Math.random,
  maxAttempts = 5,
  maxEsperaMs = 60000,
  timeoutMs = 600000,
}) {
  const mask = (texto) => maskSecrets(texto, [apiKey]);
  const log = (nivel, linha) => logger?.[nivel](mask(linha));

  function retryAfterEmMs(valor) {
    if (valor === null) return null;
    if (/^\d+$/.test(valor.trim())) return Number(valor) * 1000;
    // Como no cliente HubSpot: toda data HTTP traz letras; sem elas, o Date.parse aceitaria lixo.
    if (!/[A-Za-z]/.test(valor)) return null;
    const data = Date.parse(valor);
    return Number.isNaN(data) ? null : Math.max(0, data - now());
  }

  function esperaDoRetry(retryAfter, tentativa) {
    const ms = retryAfterEmMs(retryAfter);
    if (ms !== null) return Math.min(ms, maxEsperaMs);
    return Math.min(maxEsperaMs, 1000 * 2 ** (tentativa - 1) + Math.floor(random() * 250));
  }

  function headers() {
    const saida = { 'x-api-key': apiKey, 'anthropic-version': VERSAO_API, 'content-type': 'application/json' };
    if (config?.fallbacks !== null && config?.fallbacks !== undefined) saida['anthropic-beta'] = BETA_FALLBACK;
    return saida;
  }

  async function enviar(corpo, tentativa) {
    const inicio = now();
    let resposta;
    try {
      resposta = await fetch(URL_MESSAGES, {
        method: 'POST',
        headers: headers(),
        body: corpo,
        // Segurança: seguir um redirect levaria a chave a um destino não verificado.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      const timeout = erro?.name === 'TimeoutError';
      log('error', `POST ${ROTULO} ${timeout ? 'TIMEOUT' : 'ERRO-DE-REDE'} ${now() - inicio}ms tentativa ${tentativa}`);
      throw new ClaudeError(mask(timeout ? `timeout de ${timeoutMs} ms` : `erro de rede: ${erro?.message}`), { tentativas: tentativa });
    }
    const texto = await resposta.text();
    let body = null;
    try { body = texto === '' ? null : JSON.parse(texto); } catch { body = null; }
    const linha = `POST ${ROTULO} ${resposta.status} ${now() - inicio}ms tentativa ${tentativa}`;
    log(resposta.status >= 400 ? 'warn' : 'info', resposta.status === 429 || resposta.status >= 500
      ? `${linha} retry-after=${resposta.headers.get('retry-after') ?? 'ausente'}` : linha);
    return { status: resposta.status, headers: resposta.headers, body };
  }

  // body = o corpo da Messages API, montado pelo layout-agent. Devolve { resposta, usage }, com a resposta
  // lida como JSON (dado não confiável, SEG-03: só lido, nunca executado).
  async function criarMensagem(body) {
    const corpo = JSON.stringify(body);
    for (let tentativa = 1; ; tentativa++) {
      const { status, headers: deResposta, body: lido } = await enviar(corpo, tentativa);
      if (status >= 200 && status < 300) {
        if (lido === null || typeof lido !== 'object') throw new ClaudeError('resposta da Claude API não é JSON', { status, tentativas: tentativa });
        return { resposta: lido, usage: lido.usage ?? null };
      }
      const tipo = typeof lido?.error?.type === 'string' ? lido.error.type : null;
      const dados = { status, tipo, tentativas: tentativa };
      if (STATUS_AUTENTICACAO.has(status)) {
        throw new AutenticacaoClaudeError(mask(`Claude API recusou a chave (${status}${tipo ? `: ${tipo}` : ''}). Confira ANTHROPIC_API_KEY no .env.`), dados);
      }
      if (!podeRepetir(status)) throw new ClaudeError(mask(`Claude API respondeu ${status}${tipo ? `: ${tipo}` : ''}`), dados);
      if (tentativa >= maxAttempts) throw new ClaudeError(`API indisponível (${status})`, dados);
      await sleep(esperaDoRetry(deResposta.get('retry-after'), tentativa));
    }
  }

  return { criarMensagem };
}
