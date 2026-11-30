// Ponto de entrada dos comandos (CLI-01): node cli.js <extract | transform | report> na Fase 1 e
// <mapear | aprovar-mapas | layout> na Fase 2. Os scripts npm passam --disable-warning=ExperimentalWarning,
// por causa do node:sqlite (ADR-008).
// Só o extract e o mapear usam a HubSpot e exigem o token; os outros rodam sem .env (CLI-02, SEG-01).
// SEG-02 e E4: só o layout --agente pede ao bootstrap a chave da Claude API, para o logger mascará-la desde
// o início; sem --agente, a chave não é lida (AGT-06). E5 (P4): os argumentos vêm antes da chave, então a chave
// só é pedida com um --limite inteiro positivo; nos outros casos o layout.run mostra o uso, mesmo sem .env.
import { parseArgs } from 'node:util';
import { runCommand } from './src/core/bootstrap.js';
import { run as aprovarMapas } from './src/commands/aprovar-mapas.js';
import { run as extract } from './src/commands/extract.js';
import { run as layout } from './src/commands/layout.js';
import { run as mapear } from './src/commands/mapear.js';
import { run as report } from './src/commands/report.js';
import { run as transform } from './src/commands/transform.js';

// Mesma regra do layout.js (--limite inteiro positivo); strict: false porque quem reclama de argumento é o comando.
const INTEIRO_POSITIVO = /^[1-9]\d*$/;
function layoutPedeChave(argv) {
  const { values } = parseArgs({ args: argv, options: { agente: { type: 'boolean' }, limite: { type: 'string' } }, strict: false });
  return values.agente === true && INTEIRO_POSITIVO.test(values.limite);
}

const COMANDOS = {
  extract: { run: extract, requireToken: true },
  transform: { run: transform, requireToken: false },
  report: { run: report, requireToken: false },
  mapear: { run: mapear, requireToken: true },
  'aprovar-mapas': { run: aprovarMapas, requireToken: false },
  layout: { run: layout, requireToken: false, pedeChaveAnthropic: layoutPedeChave },
};
const USO = 'Uso: node cli.js <extract | transform | report> ou <mapear | aprovar-mapas | layout>  (ou npm run <comando>)';

const [nome, ...argv] = process.argv.slice(2);
const comando = Object.hasOwn(COMANDOS, nome ?? '') ? COMANDOS[nome] : undefined;
if (comando) {
  await runCommand(comando.run, {
    argv, root: process.cwd(), requireToken: comando.requireToken, requireAnthropicKey: comando.pedeChaveAnthropic?.(argv) ?? false,
  });
} else {
  process.stderr.write(`${USO}\n`);
  process.exitCode = 1;
}
