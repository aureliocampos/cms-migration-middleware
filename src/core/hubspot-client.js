// Único ponto de saída para o HubSpot (ADR-002): somente leitura, uma requisição por vez,
// pausa mínima entre chamadas e retry com backoff no 429.
import { maskSecrets } from './logger.js';

export const TOKEN_INFO_PATH = '/oauth/v2/private-apps/get/access-token-info';

export class MethodNotAllowedError extends Error {
  constructor(method, path) {
    super(`Método ${method} não permitido em ${path}: o cliente HubSpot é somente leitura (ADR-002)`);
    this.name = 'MethodNotAllowedError';
  }
}

export class OriginNotAllowedError extends Error {
  constructor(path, origem) {
    super(`Destino não permitido (${path}): o cliente só chama ${origem}`);
    this.name = 'OriginNotAllowedError';
  }
}

export class HubSpotError extends Error {
  constructor(message, { status, category, correlationId, body, path }) {
    super(message);
    this.name = 'HubSpotError';
    Object.assign(this, { status, category, correlationId, body, path });
  }
}

export class RateLimitError extends HubSpotError {
  constructor(message, { attempts, policyName, ...dados }) {
    super(message, dados);
    this.name = 'RateLimitError';
    Object.assign(this, { attempts, policyName });
  }
}

// O design previa o campo `cause`; usamos `kind` para não conflitar com Error.cause.
export class NetworkError extends Error {
  constructor(message, { kind, path }) {
    super(message);
    this.name = 'NetworkError';
    Object.assign(this, { kind, path });
  }
}

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createHubSpotClient({
  token,
  baseUrl = 'https://api.hubapi.com',
  logger,
  fetch = globalThis.fetch,
  sleep = dormir,
  now = Date.now,
  random = Math.random,
  minIntervalMs = 300,
  maxAttempts = 5,
  maxBackoffMs = 30000,
  maxRetryAfterMs = 60000,
  timeoutMs = 30000,
}) {
  const mask = (texto) => maskSecrets(texto, [token]);
  let fila = Promise.resolve();
  let fimUltimaResposta = null;

  function verificarPolitica(method, path) {
    if (method === 'GET') return;
    if (method === 'POST' && path === TOKEN_INFO_PATH) return;
    throw new MethodNotAllowedError(method, path);
  }

  async function aguardarIntervalo() {
    if (fimUltimaResposta === null) return;
    const espera = minIntervalMs - (now() - fimUltimaResposta);
    if (espera > 0) await sleep(espera);
  }

  function retryAfterEmMs(valor) {
    if (valor === null) return null;
    if (/^\d+$/.test(valor.trim())) return Number(valor) * 1000;
    // Toda data HTTP traz nome de dia ou mês; sem letras ("-1", "1.5"), o Date.parse aceitaria lixo.
    if (!/[A-Za-z]/.test(valor)) return null;
    const data = Date.parse(valor);
    return Number.isNaN(data) ? null : Math.max(0, data - now());
  }

  function esperaDoRetry(retryAfter, tentativa) {
    const ms = retryAfterEmMs(retryAfter);
    if (ms !== null && ms <= maxRetryAfterMs) return ms;
    return Math.min(maxBackoffMs, 1000 * 2 ** (tentativa - 1)) + Math.floor(random() * 250);
  }

  async function lerCorpo(resposta) {
    const texto = await resposta.text();
    if (texto === '') return null;
    if ((resposta.headers.get('content-type') ?? '').includes('json')) {
      try { return JSON.parse(texto); } catch { return texto; }
    }
    return texto;
  }

  function detalhes429(headers) {
    const limites = [...headers.entries()]
      .filter(([nome]) => nome.startsWith('x-hubspot-ratelimit-'))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([nome, valor]) => ` ${nome}=${valor}`)
      .join('');
    return ` retry-after=${headers.get('retry-after') ?? 'ausente'}${limites}`;
  }

  async function enviar(method, url, rotulo, corpo, tentativa) {
    await aguardarIntervalo();
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
    if (corpo !== undefined) headers['Content-Type'] = 'application/json';
    const inicio = now();
    let resposta;
    try {
      resposta = await fetch(url, {
        method,
        headers,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        // Segurança (S2): a API do HubSpot não redireciona; seguir um redirect levaria
        // a requisição (e possivelmente o token) a um destino não verificado.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      fimUltimaResposta = now();
      const kind = erro?.name === 'TimeoutError' ? 'timeout' : 'network';
      logger.error(`${method} ${rotulo} ${kind === 'timeout' ? 'TIMEOUT' : 'ERRO-DE-REDE'} ${now() - inicio}ms tentativa ${tentativa}`);
      const descricao = kind === 'timeout' ? `timeout de ${timeoutMs} ms` : `erro de rede: ${erro?.message}`;
      throw new NetworkError(mask(`${method} ${rotulo} falhou (${descricao})`), { kind, path: rotulo });
    }
    const body = await lerCorpo(resposta);
    fimUltimaResposta = now();
    const linha = `${method} ${rotulo} ${resposta.status} ${fimUltimaResposta - inicio}ms tentativa ${tentativa}`;
    if (resposta.status === 429) logger.warn(linha + detalhes429(resposta.headers));
    else if (resposta.status >= 400) logger.warn(linha);
    else logger.info(linha);
    return { status: resposta.status, headers: resposta.headers, body };
  }

  // Segurança (S1): o token só pode ir para a origem configurada. Um path absoluto ou
  // iniciado por // (ou \, que o WHATWG URL trata como /) trocaria o host no new URL
  // e enviaria o header Authorization para outro servidor.
  const origem = new URL(baseUrl).origin;
  function montarUrl(path, query) {
    if (typeof path !== 'string' || !path.startsWith('/')) throw new OriginNotAllowedError(path, origem);
    const url = new URL(path, baseUrl);
    if (url.origin !== origem) throw new OriginNotAllowedError(path, origem);
    for (const [chave, valor] of Object.entries(query ?? {})) {
      if (valor !== undefined) url.searchParams.set(chave, String(valor));
    }
    return url;
  }

  async function executar(method, url, { body } = {}) {
    const rotulo = url.pathname + url.search;

    for (let tentativa = 1; ; tentativa++) {
      const resposta = await enviar(method, url, rotulo, body, tentativa);
      if (resposta.status >= 200 && resposta.status < 300) return resposta;

      const dados = {
        status: resposta.status,
        category: resposta.body?.category,
        correlationId: resposta.body?.correlationId,
        body: resposta.body,
        path: rotulo,
      };
      const mensagemHubSpot = resposta.body?.message ?? `HTTP ${resposta.status}`;

      if (resposta.status !== 429) {
        throw new HubSpotError(mask(`HubSpot respondeu ${resposta.status} em ${rotulo}: ${mensagemHubSpot}`), dados);
      }
      const policyName = resposta.body?.policyName;
      if (policyName === 'DAILY') {
        throw new RateLimitError(mask(`Limite diário da API do HubSpot atingido em ${rotulo}: ${mensagemHubSpot}`),
          { ...dados, attempts: tentativa, policyName });
      }
      if (tentativa >= maxAttempts) {
        throw new RateLimitError(mask(`429 persistente em ${rotulo} após ${tentativa} tentativas`),
          { ...dados, attempts: tentativa, policyName });
      }
      await sleep(esperaDoRetry(resposta.headers.get('retry-after'), tentativa));
    }
  }

  function request(method, path, opcoes = {}) {
    const metodo = String(method).toUpperCase();
    let url;
    try {
      verificarPolitica(metodo, path);
      url = montarUrl(path, opcoes.query);
    } catch (erro) {
      return Promise.reject(erro);
    }
    const tarefa = fila.then(() => executar(metodo, url, opcoes));
    fila = tarefa.catch(() => {});
    return tarefa;
  }

  return {
    request,
    get: (path, query) => request('GET', path, { query }),
    inspectToken: () => request('POST', TOKEN_INFO_PATH, { body: { tokenKey: token } }),
  };
}
