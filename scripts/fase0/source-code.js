// fase0:source-code: checa se templates e módulos existem na Source Code API (SRC-01 a SRC-09).
import { join } from 'node:path';
import { runCommand } from '../../src/core/bootstrap.js';
import { createAssetsChecker, saveCheck } from '../../src/extract/assets-check.js';
import { lerArgumentos } from '../../src/commands/comum.js';
import { chamadoDireto } from './comum.js';

const USO = 'npm run fase0:source-code -- <caminho> [<caminho>...] [--env <ambiente>]';

function dataIso(valor) {
  if (valor == null) return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data.toISOString();
}

// SRC-02: o tipo e a data só aparecem quando vêm na resposta.
function detalhes(resposta) {
  const partes = [];
  if (typeof resposta?.folder === 'boolean') partes.push(resposta.folder ? 'pasta' : 'arquivo');
  const atualizado = dataIso(resposta?.updatedAt);
  if (atualizado) partes.push(`atualizado em ${atualizado}`);
  return partes.length ? ` (${partes.join(', ')})` : '';
}

// Segurança (S5): a mensagem já vem mascarada pelo cliente. O corpo vai só para o arquivo (SRC-05).
function linhaResultado({ caminho, status, existe, resposta, mensagem }) {
  if (existe === true) return `EXISTE: ${caminho}${detalhes(resposta)}`;
  if (existe === false) return `NÃO EXISTE (404): ${caminho}`;
  return `INDETERMINADO (${status ?? 'sem status'}): ${caminho} — ${mensagem}`;
}

export async function run(argv, { client, config, dataDir, out, err }) {
  const argumentos = lerArgumentos(argv, { options: { env: { type: 'string' } }, allowPositionals: true, uso: USO }, err);
  if (!argumentos) return 1;
  const { positionals: caminhos, values } = argumentos;
  if (caminhos.length === 0) {
    err('Informe ao menos um caminho de template ou módulo.');
    err(`Uso: ${USO}`);
    return 1;
  }
  const { metadataPath, environments } = config.hubspot.sourceCode;
  const environment = values.env ?? environments[0];
  if (!environments.includes(environment)) {
    err(`Ambiente inválido: ${environment}. Valores válidos: ${environments.join(', ')}`);
    return 1;
  }

  const checker = createAssetsChecker({ client, metadataPath });
  const outDir = join(dataDir, 'raw', 'source-code');
  let indeterminados = 0;
  for (const caminho of caminhos) {
    const resultado = await checker.check(caminho, environment);
    const { file } = await saveCheck(resultado, outDir);
    out(linhaResultado(resultado));
    out(`  salvo em ${file}`);
    if (resultado.existe === null) indeterminados++;
  }
  // SRC-08: um 404 é resposta válida ("não existe"); só o indeterminado é falha do comando.
  return indeterminados ? 1 : 0;
}

if (chamadoDireto(import.meta.url)) await runCommand(run);
