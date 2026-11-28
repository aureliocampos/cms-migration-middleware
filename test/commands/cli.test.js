// cli.js e scripts npm (CLI-01, CLI-02, REP-06, ADR-008). Cada execução roda numa pasta temporária
// sem .env, só com uma cópia de config/, e nenhuma chega à rede.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
