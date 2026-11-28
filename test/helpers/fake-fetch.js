// Dublês para testar o cliente HubSpot sem rede e sem espera real.

export function fakeResponse(status, body, headers = {}) {
  const ehTexto = typeof body === 'string';
  const conteudo = body === undefined ? null : ehTexto ? body : JSON.stringify(body);
  return new Response(conteudo, {
    status,
    headers: { 'content-type': ehTexto ? 'text/plain' : 'application/json', ...headers },
  });
}

// Cada handler é uma função (url, options) => Response; o último se repete.
export function createFakeFetch(handlers) {
  const calls = [];
  let indice = 0;
  const fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    const handler = handlers[Math.min(indice++, handlers.length - 1)];
    return handler(url, options);
  };
  return { fetch, calls };
}

export function createFakeClock(inicio = 1_700_000_000_000) {
  let agora = inicio;
  const sleeps = [];
  return {
    sleeps,
    now: () => agora,
    advance: (ms) => { agora += ms; },
    sleep: async (ms) => { sleeps.push(ms); agora += ms; },
  };
}

export function fakeStream() {
  const writes = [];
  return { writes, write: (chunk) => { writes.push(chunk); return true; } };
}
