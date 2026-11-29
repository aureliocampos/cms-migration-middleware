// Carrega o token do .env (ADR-004), a configuração do HubSpot de config/hubspot.json
// e a da migração de config/migracao.json.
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

// requireToken false (CLI-02): transform e report só leem arquivos locais e rodam sem o token.
export function loadConfig({ envPath = '.env', configDir = 'config', requireToken = true } = {}) {
  const token = lerEnv(envPath)[VARIAVEL_TOKEN] || undefined;
  if (!token && requireToken) {
    throw new ConfigError(`${VARIAVEL_TOKEN} não definido. Copie .env.example para .env e preencha o token.`);
  }
  const hubspot = JSON.parse(readFileSync(join(configDir, 'hubspot.json'), 'utf8'));
  return { token, hubspot };
}

const textoNaoVazio = (valor) => typeof valor === 'string' && valor.trim() !== '';

// config/migracao.json (A1, E2): o tema novo, os temas nativos e o ambiente da Source Code API.
export function loadMigracao({ configDir = 'config' } = {}) {
  const migracao = JSON.parse(readFileSync(join(configDir, 'migracao.json'), 'utf8'));
  if (!textoNaoVazio(migracao?.temaNovo)) {
    throw new ConfigError('config/migracao.json: "temaNovo" deve ser um texto não vazio.');
  }
  if (!Array.isArray(migracao.temasNativos) || !migracao.temasNativos.every(textoNaoVazio)) {
    throw new ConfigError('config/migracao.json: "temasNativos" deve ser uma lista de textos.');
  }
  if (!textoNaoVazio(migracao.ambienteSourceCode)) {
    throw new ConfigError('config/migracao.json: "ambienteSourceCode" deve ser um texto não vazio.');
  }
  const { temaNovo, temasNativos, ambienteSourceCode } = migracao;
  return { temaNovo, temasNativos, ambienteSourceCode };
}
