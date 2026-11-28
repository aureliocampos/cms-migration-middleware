// Log simples, uma linha por chamada, com mascaramento de segredos (ADR-004).

const TAMANHO_MINIMO_SEGREDO = 8;

export function maskSecrets(texto, secrets = []) {
  let resultado = String(texto);
  for (const segredo of secrets) {
    if (typeof segredo !== 'string' || segredo.length < TAMANHO_MINIMO_SEGREDO) continue;
    resultado = resultado.split(segredo).join('***');
  }
  return resultado;
}

export function createLogger({ secrets = [], stream = process.stderr } = {}) {
  const mask = (texto) => maskSecrets(texto, secrets);
  const write = (nivel, mensagem) => {
    const linha = mask(mensagem).replace(/\r?\n/g, ' ');
    stream.write(`[${nivel}] ${linha}\n`);
  };
  return {
    info: (mensagem) => write('info', mensagem),
    warn: (mensagem) => write('warn', mensagem),
    error: (mensagem) => write('error', mensagem),
    mask,
  };
}
