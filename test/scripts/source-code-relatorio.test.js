import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as sourceCode } from '../../scripts/fase0/source-code.js';
import { run as relatorio } from '../../scripts/fase0/relatorio.js';
import { HubSpotError } from '../../src/core/hubspot-client.js';
import { buildFieldReport, collectSources } from '../../src/report/field-report.js';

const FIXTURES = fileURLToPath(new URL('../fixtures/raw/', import.meta.url));
const SCRIPT_RELATORIO = fileURLToPath(new URL('../../scripts/fase0/relatorio.js', import.meta.url));
const CONFIG = {
  hubspot: {
    sourceCode: {
      metadataPath: '/cms/source-code/2026-09/{environment}/metadata/{path}',
      environments: ['published', 'draft'],
      probePath: '@hubspot',
    },
  },
};
const HOME = 'Cortex/templates/home.html';
const VELHO = 'Cortex/modules/velho.module';
const url = (env, caminho) => `/cms/source-code/2026-09/${env}/metadata/${caminho}`;

let dataDir;
beforeEach(() => { dataDir = mkdtempSync(join(tmpdir(), 'cmd-')); });
afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

const erroHubSpot = (status, path, body) => new HubSpotError(`HubSpot respondeu ${status} em ${path}: ${body?.message}`, { status, body, path });

// rotas: caminho → corpo (200) ou Error lançado. Caminho sem rota responde 404.
function clienteFalso(rotas = {}) {
  const chamadas = [];
  return {
    chamadas,
    get: async (path) => {
      chamadas.push(path);
      const resposta = rotas[path] ?? erroHubSpot(404, path, { message: 'not found' });
      if (resposta instanceof Error) throw resposta;
      return { status: 200, headers: new Headers(), body: resposta };
    },
  };
}

async function executar(run, argv, client = clienteFalso()) {
  const saida = [];
  const erros = [];
  const codigo = await run(argv, {
    client, config: CONFIG, dataDir, out: (linha) => saida.push(linha), err: (linha) => erros.push(linha),
  });
  return { codigo, saida, erros };
}

const resultados = (saida) => saida.filter((linha) => !linha.startsWith('  '));

test('SRC-06: --env fora da config sai com 1 e lista os valores válidos, sem chamar a API', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(sourceCode, [HOME, '--env', 'producao'], client);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.deepEqual(erros, ['Ambiente inválido: producao. Valores válidos: published, draft']);
});

test('SRC-06: sem --env usa o primeiro ambiente da config, e --env draft troca o ambiente', async () => {
  const client = clienteFalso();
  await executar(sourceCode, [HOME], client);
  await executar(sourceCode, [HOME, '--env', 'draft'], client);
  assert.deepEqual(client.chamadas, [url('published', HOME), url('draft', HOME)]);
});

test('SRC-02, SRC-03 e SRC-08: EXISTE com tipo e data, NÃO EXISTE no 404, e sai com 0', async () => {
  const client = clienteFalso({ [url('published', HOME)]: { name: 'home.html', folder: false, updatedAt: 1700000000000 } });
  const { codigo, saida } = await executar(sourceCode, [HOME, VELHO], client);
  assert.deepEqual(resultados(saida), [
    `EXISTE: ${HOME} (arquivo, atualizado em 2023-11-14T22:13:20.000Z)`,
    `NÃO EXISTE (404): ${VELHO}`,
  ]);
  assert.equal(codigo, 0);
});

test('SRC-04 e SRC-08: outro erro vira INDETERMINADO sem o corpo, segue para o próximo e sai com 1', async () => {
  const falha = erroHubSpot(500, url('published', HOME), { message: 'internal error', detalhe: 'corpo-que-nao-pode-vazar' });
  const client = clienteFalso({ [url('published', HOME)]: falha });
  const { codigo, saida } = await executar(sourceCode, [HOME, VELHO], client);
  assert.deepEqual(resultados(saida), [`INDETERMINADO (500): ${HOME} — ${falha.message}`, `NÃO EXISTE (404): ${VELHO}`]);
  assert.ok(!saida.join('\n').includes('corpo-que-nao-pode-vazar'));
  assert.equal(codigo, 1);
});

test('SRC-09: caminho com .. vira INDETERMINADO sem chamar a API e sai com 1', async () => {
  const client = clienteFalso();
  const { codigo, saida } = await executar(sourceCode, ['../../oauth/v1/x'], client);
  assert.deepEqual(client.chamadas, []);
  assert.match(resultados(saida)[0], /^INDETERMINADO \(sem status\): \.\.\/\.\.\/oauth\/v1\/x — Caminho inválido/);
  assert.equal(codigo, 1);
});

test('SRC-05: cada checagem é salva em raw/source-code/<env>--<caminho>.json', async () => {
  await executar(sourceCode, [HOME, VELHO]);
  assert.deepEqual(readdirSync(join(dataDir, 'raw', 'source-code')).sort(), [
    'published--Cortex__modules__velho.module.json',
    'published--Cortex__templates__home.html.json',
  ]);
});

test('source-code: sem nenhum caminho mostra o uso e sai com 1', async () => {
  const client = clienteFalso();
  const { codigo, erros } = await executar(sourceCode, [], client);
  assert.equal(codigo, 1);
  assert.deepEqual(client.chamadas, []);
  assert.match(erros.join('\n'), /Uso: npm run fase0:source-code -- <caminho>/);
});

test('REL-10: sem páginas em data/raw/, sai com 1 com a mensagem e não grava o relatório', async () => {
  const { codigo, saida, erros } = await executar(relatorio, []);
  assert.equal(codigo, 1);
  assert.deepEqual(saida, []);
  assert.deepEqual(erros, ['Nenhuma página em data/raw/. Rode fase0:amostras ou fase0:pagina antes.']);
  assert.equal(existsSync(join(dataDir, 'raw', 'relatorio-campos.md')), false);
});

test('REL-12: grava o relatório e o stdout tem só o caminho e as contagens', async () => {
  cpSync(FIXTURES, join(dataDir, 'raw'), { recursive: true });
  const fontes = collectSources(join(dataDir, 'raw'));
  const arquivo = join(dataDir, 'raw', 'relatorio-campos.md');

  const { codigo, saida, erros } = await executar(relatorio, []);

  assert.equal(codigo, 0);
  assert.deepEqual(erros, []);
  assert.ok(fontes.pages.length > 0 && fontes.checks.length > 0 && fontes.ignored.length > 0);
  assert.deepEqual(saida, [
    `relatório: ${arquivo}`,
    `páginas: ${fontes.pages.length} · checagens de Source Code: ${fontes.checks.length} · arquivos ignorados: ${fontes.ignored.length}`,
  ]);
  assert.equal(readFileSync(arquivo, 'utf8'), buildFieldReport(fontes));
});

test('REL-01: executado direto sem .env, gera o relatório a partir de data/raw/ da pasta atual', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'rel-'));
  try {
    cpSync(FIXTURES, join(pasta, 'data', 'raw'), { recursive: true });
    const resultado = spawnSync(process.execPath, [SCRIPT_RELATORIO], { cwd: pasta, encoding: 'utf8' });
    assert.equal(resultado.status, 0, resultado.stderr);
    assert.equal(resultado.stderr, '');
    assert.equal(resultado.stdout.split('\n')[0], `relatório: ${join(pasta, 'data', 'raw', 'relatorio-campos.md')}`);
    assert.ok(existsSync(join(pasta, 'data', 'raw', 'relatorio-campos.md')));
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
