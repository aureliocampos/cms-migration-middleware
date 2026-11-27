// Monta o contexto dos comandos da Fase 0 e padroniza o código de saída.
import { join } from 'node:path';
import { ConfigError, loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createHubSpotClient } from './hubspot-client.js';
import { loadContentTypes } from '../extract/content-types.js';

// Resultados vão para o stdout e erros de uso para o stderr, uma linha por chamada.
export const stdio = {
  out: (linha) => process.stdout.write(`${linha}\n`),
  err: (linha) => process.stderr.write(`${linha}\n`),
};

export async function createContext({ root }) {
  const config = loadConfig({ envPath: join(root, '.env'), configDir: join(root, 'config') });
  const logger = createLogger({ secrets: [config.token] });
  const client = createHubSpotClient({
    ...config.hubspot.client,
    token: config.token,
    baseUrl: config.hubspot.baseUrl,
    logger,
  });
  const contentTypes = await loadContentTypes({ configPath: join(root, 'config', 'content-types.json') });
  return { ...stdio, config, logger, client, contentTypes, dataDir: join(root, 'data') };
}

// Erro de configuração (CFG-02, TIP-03) vira mensagem + código 1, sem chamada de rede.
export async function runCommand(run, { argv = process.argv.slice(2), root = process.cwd() } = {}) {
  let codigo;
  try {
    codigo = await run(argv, await createContext({ root }));
  } catch (erro) {
    if (!(erro instanceof ConfigError)) throw erro;
    process.stderr.write(`${erro.message}\n`);
    codigo = 1;
  }
  process.exitCode = codigo;
  return codigo;
}
