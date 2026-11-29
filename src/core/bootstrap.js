// Monta o contexto dos comandos e padroniza o código de saída.
import { join } from 'node:path';
import { ConfigError, loadConfig, loadMigracao } from './config.js';
import { createLogger } from './logger.js';
import { createHubSpotClient } from './hubspot-client.js';
import { loadContentTypes } from '../extract/content-types.js';

// Resultados vão para o stdout e erros de uso para o stderr, uma linha por chamada.
export const stdio = {
  out: (linha) => process.stdout.write(`${linha}\n`),
  err: (linha) => process.stderr.write(`${linha}\n`),
};

// requireToken false (CLI-02): sem token não há cliente, e nenhum comando sem token chama a rede.
// requireAnthropicKey (AGT-06): só o layout --agente pede a chave da Claude API. O logger mascara as duas (SEG-02).
export async function createContext({ root, requireToken = true, requireAnthropicKey = false }) {
  const configDir = join(root, 'config');
  const config = loadConfig({ envPath: join(root, '.env'), configDir, requireToken, requireAnthropicKey });
  const logger = createLogger({ secrets: [config.token, config.anthropicKey] });
  const client = config.token
    ? createHubSpotClient({ ...config.hubspot.client, token: config.token, baseUrl: config.hubspot.baseUrl, logger })
    : null;
  const contentTypes = await loadContentTypes({ configPath: join(configDir, 'content-types.json') });
  let migracao;
  // SPEC_DEVIATION: o design pede que createContext devolva migracao; aqui ela é lida na primeira leitura de ctx.migracao.
  // Reason: os comandos da Fase 0 não usam migracao.json, e o teste da Fase 0 monta uma raiz sem esse arquivo.
  // Um ConfigError na leitura acontece dentro do run, e o runCommand o trata igual (mensagem e código 1).
  return {
    ...stdio, config, logger, client, contentTypes, configDir, dataDir: join(root, 'data'),
    get migracao() {
      migracao ??= loadMigracao({ configDir });
      return migracao;
    },
  };
}

// Erro de configuração (CFG-02, TIP-03) vira mensagem + código 1, sem chamada de rede.
export async function runCommand(run, {
  argv = process.argv.slice(2), root = process.cwd(), requireToken = true, requireAnthropicKey = false,
} = {}) {
  let codigo;
  try {
    codigo = await run(argv, await createContext({ root, requireToken, requireAnthropicKey }));
  } catch (erro) {
    if (!(erro instanceof ConfigError)) throw erro;
    process.stderr.write(`${erro.message}\n`);
    codigo = 1;
  }
  process.exitCode = codigo;
  return codigo;
}
