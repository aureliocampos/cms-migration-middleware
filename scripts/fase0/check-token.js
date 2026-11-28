// fase0:check-token: confirma se o token funciona e quais escopos ele tem (TOK-01 a TOK-05).
import { runCommand } from '../../src/core/bootstrap.js';
import { HubSpotError, NetworkError } from '../../src/core/hubspot-client.js';
import { buildMetadataPath } from '../../src/extract/assets-check.js';
import { descreverErro, lerArgumentos } from '../../src/commands/comum.js';
import { chamadoDireto } from './comum.js';

const USO = 'npm run fase0:check-token';

function imprimirToken(body, out) {
  out('Token (access-token-info): OK');
  out(`  portal (hub): ${body?.hubId ?? 'não informado'}`);
  if (body?.appId != null) out(`  app: ${body.appId}`);
  const escopos = Array.isArray(body?.scopes) ? body.scopes.map(String).sort() : [];
  out(`  escopos (${escopos.length}):`);
  for (const escopo of escopos) out(`    - ${escopo}`);
}

async function sondar(chamada, statusAceitos = []) {
  try {
    return { ok: true, status: (await chamada()).status };
  } catch (erro) {
    if (erro instanceof HubSpotError && statusAceitos.includes(erro.status)) return { ok: true, status: erro.status };
    if (erro instanceof HubSpotError || erro instanceof NetworkError) return { ok: false, erro };
    throw erro;
  }
}

export async function run(argv, { client, contentTypes, config, out, err }) {
  if (!lerArgumentos(argv, { uso: USO }, err)) return 1;

  try {
    imprimirToken((await client.inspectToken()).body, out);
  } catch (erro) {
    if (!(erro instanceof HubSpotError || erro instanceof NetworkError)) throw erro;
    // TOK-03: o endpoint pode não aceitar o tipo de token. As sondagens ainda mostram o que ele lê.
    out(`Token (access-token-info): ${descreverErro(erro)}`);
  }

  const { metadataPath, environments, probePath } = config.hubspot.sourceCode;
  const sondagens = [
    ...contentTypes.map((tipo) => [tipo.id, () => client.get(tipo.listPath, { limit: 1 })]),
    // E5: 200 ou 404 provam que o token tem acesso à Source Code API.
    [`source-code (${environments[0]}, ${probePath})`,
      () => client.get(buildMetadataPath(metadataPath, probePath, environments[0])), [404]],
  ];

  out('Sondagens:');
  let todasOk = true;
  for (const [rotulo, chamada, statusAceitos] of sondagens) {
    const resultado = await sondar(chamada, statusAceitos);
    out(`  ${rotulo}: ${resultado.ok ? `OK (${resultado.status})` : descreverErro(resultado.erro)}`);
    todasOk &&= resultado.ok;
  }
  return todasOk ? 0 : 1;
}

if (chamadoDireto(import.meta.url)) await runCommand(run);
