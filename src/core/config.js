// Carrega o token do .env (ADR-004) e a configuração do HubSpot de config/hubspot.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const VARIAVEL_TOKEN = 'HUBSPOT_TOKEN_SANDBOX';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

// SPEC_DEVIATION: o design previa process.loadEnvFile.
// Reason: loadEnvFile escreve em process.env (efeito global, difícil de testar); util.parseEnv é nativo e puro.
function lerEnv(envPath) {
  try {
    return parseEnv(readFileSync(envPath, 'utf8'));
  } catch (erro) {
    if (erro.code === 'ENOENT') return {};
    throw erro;
  }
}

export function loadConfig({ envPath = '.env', configDir = 'config' } = {}) {
  const token = lerEnv(envPath)[VARIAVEL_TOKEN];
  if (!token) {
    throw new ConfigError(`${VARIAVEL_TOKEN} não definido. Copie .env.example para .env e preencha o token.`);
  }
  const hubspot = JSON.parse(readFileSync(join(configDir, 'hubspot.json'), 'utf8'));
  return { token, hubspot };
}
