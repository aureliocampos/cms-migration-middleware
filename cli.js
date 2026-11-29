// Ponto de entrada dos comandos da Fase 1 (CLI-01): node cli.js <extract | transform | report>.
// Os scripts npm passam --disable-warning=ExperimentalWarning, por causa do node:sqlite (ADR-008).
// Só o extract usa a rede e exige o token; transform e report rodam sem .env (CLI-02).
import { runCommand } from './src/core/bootstrap.js';
import { run as extract } from './src/commands/extract.js';
import { run as report } from './src/commands/report.js';
import { run as transform } from './src/commands/transform.js';

const COMANDOS = {
  extract: { run: extract, requireToken: true },
  transform: { run: transform, requireToken: false },
  report: { run: report, requireToken: false },
};
const USO = 'Uso: node cli.js <extract | transform | report>  (ou npm run extract | transform | report)';

const [nome, ...argv] = process.argv.slice(2);
const comando = Object.hasOwn(COMANDOS, nome ?? '') ? COMANDOS[nome] : undefined;
if (comando) {
  await runCommand(comando.run, { argv, root: process.cwd(), requireToken: comando.requireToken });
} else {
  process.stderr.write(`${USO}\n`);
  process.exitCode = 1;
}
