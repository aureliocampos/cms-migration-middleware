// cli.js e scripts npm (CLI-01, CLI-02, REP-06, ADR-008). Cada execução roda numa pasta temporária
// sem .env, só com uma cópia de config/, e nenhuma chega à rede.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = join(import.meta.dirname, '..', '..');
const CLI = join(RAIZ, 'cli.js');
const SCRIPTS = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).scripts;
const CFG02 = 'HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.\n';
const REP06 = 'Nenhuma página no inventário. Rode extract antes.\n';

let pasta;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'cli-'));
  cpSync(join(RAIZ, 'config'), join(pasta, 'config'), { recursive: true });
});
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

// Roda o comando do script npm como está no package.json (mesmas flags), trocando cli.js pelo caminho absoluto.
function npmRun(script, extra = []) {
  const [node, ...args] = SCRIPTS[script].split(' ');
  assert.equal(node, 'node');
  return spawnSync(process.execPath, [...args.map((a) => (a === 'cli.js' ? CLI : a)), ...extra], { cwd: pasta, encoding: 'utf8' });
}
// node cli.js <args> com as flags dos scripts.
const cli = (args) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', CLI, ...args], { cwd: pasta, encoding: 'utf8' });

test('CLI-01: npm run extract, transform e report chamam node cli.js <comando>, com o aviso do node:sqlite desligado', () => {
  for (const comando of ['extract', 'transform', 'report']) {
    assert.equal(SCRIPTS[comando], `node --disable-warning=ExperimentalWarning cli.js ${comando}`);
  }
});

test('CLI-01: um comando desconhecido ou ausente mostra o uso e sai com 1', () => {
  for (const args of [['foo'], [], ['__proto__']]) {
    const resultado = cli(args);
    assert.equal(resultado.status, 1, `args: ${args}`);
    assert.equal(resultado.stdout, '');
    assert.match(resultado.stderr, /^Uso: node cli\.js <extract \| transform \| report>/);
  }
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('CLI-02: sem .env, npm run extract sai com a mensagem da CFG-02 e código 1, sem ExperimentalWarning', () => {
  const resultado = npmRun('extract');
  assert.equal(resultado.status, 1);
  assert.equal(resultado.stdout, '');
  assert.equal(resultado.stderr, CFG02);
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('CLI-02 e REP-06: sem .env e sem banco, npm run report sai com a mensagem da REP-06 sem cobrar o token', () => {
  const resultado = npmRun('report');
  assert.equal(resultado.status, 1);
  assert.equal(resultado.stdout, '');
  assert.equal(resultado.stderr, REP06);
  assert.ok(!resultado.stderr.includes('ExperimentalWarning'));
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('CLI-02: sem .env, npm run transform roda sem token e sai com 0 quando não há páginas em extraida', () => {
  const resultado = npmRun('transform');
  assert.equal(resultado.stderr, '');
  assert.equal(resultado.stdout, 'transform: 0 em extraida, 0 com md_gerado, 0 com erro\n');
  assert.equal(resultado.status, 0);
});

test('CLI-01: argumento inválido de um comando mostra o uso dele e sai com 1', () => {
  const resultado = npmRun('report', ['--foo']);
  assert.equal(resultado.status, 1);
  assert.match(resultado.stderr, /Uso: npm run report\n$/);
  assert.ok(!resultado.stderr.includes('ExperimentalWarning'));
});

// --- T22: comandos da Fase 2 (CLI-01, CLI-02, SEG-01, SEG-02, AGT-06 e E4) ------------------------------------
const USO_LAYOUT = 'Uso: npm run layout [-- --agente] [--limite <n>]\n';
const CHAVE = 'sk-ant-sintetica-0123456789';
const escreverEnv = () => writeFileSync(join(pasta, '.env'), `ANTHROPIC_API_KEY=${CHAVE}\n`);

test('CLI-01: npm run mapear, aprovar-mapas e layout chamam node cli.js <comando>, com o aviso do node:sqlite desligado', () => {
  for (const comando of ['mapear', 'aprovar-mapas', 'layout']) {
    assert.equal(SCRIPTS[comando], `node --disable-warning=ExperimentalWarning cli.js ${comando}`);
  }
});

test('SEG-01 e CLI-02: sem .env, só o mapear cobra o token; aprovar-mapas e layout rodam sem ele e saem com 1 pela falta dos arquivos', () => {
  const mapear = npmRun('mapear');
  assert.deepEqual([mapear.status, mapear.stdout, mapear.stderr], [1, '', CFG02]);

  const aprovar = npmRun('aprovar-mapas');
  assert.deepEqual([aprovar.status, aprovar.stdout], [1, '']);
  assert.equal(aprovar.stderr, 'aprovar-mapas: não encontrado: data/mapas/mapa-modulos.csv, data/mapas/mapa-campos.csv, '
    + 'data/mapas/mapa-templates.csv, data/migracao.db. Rode npm run mapear antes.\n');

  const layout = npmRun('layout');
  assert.deepEqual([layout.status, layout.stdout], [1, '']);
  assert.equal(layout.stderr, 'layout: não encontrado: config/module-map.json, config/template-map.json. Rode npm run aprovar-mapas antes.\n');
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('CLI-01: layout --limite 2 sem --agente sai com 1 e o uso, sem cobrar o token nem a chave', () => {
  const resultado = npmRun('layout', ['--limite', '2']);
  assert.equal(resultado.status, 1);
  assert.equal(resultado.stderr, `--limite só vale com --agente\n${USO_LAYOUT}`);
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('E4: layout --agente sem --limite sai com 1 e o uso', () => {
  escreverEnv();
  const resultado = npmRun('layout', ['--agente']);
  assert.equal(resultado.status, 1);
  assert.equal(resultado.stdout, '');
  assert.equal(resultado.stderr, `--agente exige --limite <n>\n${USO_LAYOUT}`);
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('SEG-02 e E4: com --agente e sem .env, o bootstrap cobra a ANTHROPIC_API_KEY antes de qualquer página', () => {
  const resultado = npmRun('layout', ['--agente', '--limite', '1']);
  assert.equal(resultado.status, 1);
  assert.equal(resultado.stderr, 'ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.\n');
  assert.equal(existsSync(join(pasta, 'data')), false);
});

// Um hook de carga troca só o src/commands/layout.js por um comando que escreve a chave no log do ctx; o cli.js,
// o bootstrap e o logger são os de verdade, e nada chega à rede.
function layoutQueLogaAChave(extra) {
  const preload = join(pasta, 'troca-layout.mjs');
  const stub = 'export async function run(argv, ctx) { ctx.logger.error(`chave no log: ${ctx.config.anthropicKey}`); return 0; }';
  writeFileSync(preload, `import { registerHooks } from 'node:module';
registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('/src/commands/layout.js')) return { format: 'module', source: ${JSON.stringify(stub)}, shortCircuit: true };
  return nextLoad(url, context);
} });
`);
  return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', pathToFileURL(preload).href, CLI, 'layout', ...extra],
    { cwd: pasta, encoding: 'utf8' });
}

test('SEG-02 e E4: com --agente e uma chave sintética no .env, a mensagem de log com a chave sai mascarada; sem --agente, a chave não é lida', () => {
  escreverEnv();
  const comAgente = layoutQueLogaAChave(['--agente', '--limite', '1']);
  assert.equal(comAgente.status, 0, comAgente.stderr);
  assert.equal(comAgente.stderr, '[error] chave no log: ***\n');
  assert.ok(!`${comAgente.stdout}${comAgente.stderr}`.includes(CHAVE));

  const semAgente = layoutQueLogaAChave([]);
  assert.equal(semAgente.status, 0, semAgente.stderr);
  assert.equal(semAgente.stderr, '[error] chave no log: undefined\n');
});

// E5 (P4): os argumentos são validados antes da chave da Claude API. Sem .env, o uso aparece e o código é 1; só com
// os argumentos corretos o bootstrap cobra a chave.
test('E5 (P4): sem .env, layout --agente sem --limite, ou com --limite inválido, mostra o uso e sai com 1, sem cobrar a chave', () => {
  const casos = [
    [['--agente'], '--agente exige --limite <n>'],
    [['--agente', '--limite', '0'], '--limite precisa ser um inteiro positivo: 0'],
    [['--agente', '--limite', 'abc'], '--limite precisa ser um inteiro positivo: abc'],
    [['--agente', '--limite=-3'], '--limite precisa ser um inteiro positivo: -3'],
    [['--agente', '--limite', '1.5'], '--limite precisa ser um inteiro positivo: 1.5'],
    [['--agente', '--limite=0'], '--limite precisa ser um inteiro positivo: 0'],
  ];
  assert.equal(existsSync(join(pasta, '.env')), false);
  for (const [args, mensagem] of casos) {
    const resultado = npmRun('layout', args);
    assert.equal(resultado.status, 1, args.join(' '));
    assert.equal(resultado.stdout, '', args.join(' '));
    assert.equal(resultado.stderr, `${mensagem}\n${USO_LAYOUT}`, args.join(' '));
  }
  // --limite -3 (com espaço): o parseArgs do Node recusa o valor com um traço; a mensagem é dele, o uso e o código 1 são nossos.
  const negativo = npmRun('layout', ['--agente', '--limite', '-3']);
  assert.equal(negativo.status, 1);
  assert.equal(negativo.stdout, '');
  assert.ok(negativo.stderr.endsWith(`\n${USO_LAYOUT}`), negativo.stderr);
  assert.ok(!negativo.stderr.includes('ANTHROPIC_API_KEY'), negativo.stderr);
  assert.equal(existsSync(join(pasta, 'data')), false);
});

test('E5 (P4): sem .env, layout --agente com um --limite inteiro positivo (também como --limite=n) cobra a ANTHROPIC_API_KEY', () => {
  for (const args of [['--agente', '--limite', '3'], ['--agente', '--limite=3']]) {
    const resultado = npmRun('layout', args);
    assert.equal(resultado.status, 1, args.join(' '));
    assert.equal(resultado.stderr, 'ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave da Claude API.\n', args.join(' '));
  }
});
