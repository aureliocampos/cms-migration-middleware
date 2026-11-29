// Carrega o token do .env (ADR-004), a configuração do HubSpot de config/hubspot.json,
// a da migração de config/migracao.json e a do agente de config/agente.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const VARIAVEL_TOKEN = 'HUBSPOT_TOKEN_SANDBOX';
const VARIAVEL_CHAVE_ANTHROPIC = 'ANTHROPIC_API_KEY';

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
// requireAnthropicKey (SEG-02, AGT-06): a chave da Claude API só é lida quando pedida (layout --agente);
// sem o pedido, anthropicKey nem entra no resultado.
export function loadConfig({ envPath = '.env', configDir = 'config', requireToken = true, requireAnthropicKey = false } = {}) {
  const env = lerEnv(envPath);
  const token = env[VARIAVEL_TOKEN] || undefined;
  if (!token && requireToken) {
    throw new ConfigError(`${VARIAVEL_TOKEN} não definido. Copie .env.example para .env e preencha o token.`);
  }
  const hubspot = JSON.parse(readFileSync(join(configDir, 'hubspot.json'), 'utf8'));
  if (!requireAnthropicKey) return { token, hubspot };
  const anthropicKey = env[VARIAVEL_CHAVE_ANTHROPIC] || undefined;
  if (!anthropicKey) {
    throw new ConfigError(`${VARIAVEL_CHAVE_ANTHROPIC} não definida. Copie .env.example para .env e preencha a chave da Claude API.`);
  }
  return { token, hubspot, anthropicKey };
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

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// config/agente.json (ADR-011): o modelo, o esforço, o teto de tokens de saída e a troca de modelo na recusa.
export function loadAgente({ configDir = 'config' } = {}) {
  const agente = JSON.parse(readFileSync(join(configDir, 'agente.json'), 'utf8'));
  if (!textoNaoVazio(agente?.modelo)) {
    throw new ConfigError('config/agente.json: "modelo" deve ser um texto não vazio.');
  }
  if (!EFFORTS.includes(agente.effort)) {
    throw new ConfigError(`config/agente.json: "effort" deve ser um destes: ${EFFORTS.join(', ')}.`);
  }
  if (!Number.isInteger(agente.maxTokens) || agente.maxTokens <= 0) {
    throw new ConfigError('config/agente.json: "maxTokens" deve ser um inteiro positivo.');
  }
  if (agente.fallbacks !== 'default' && agente.fallbacks !== null) {
    throw new ConfigError('config/agente.json: "fallbacks" deve ser "default" ou null.');
  }
  const { modelo, effort, maxTokens, fallbacks } = agente;
  return { modelo, effort, maxTokens, fallbacks };
}
