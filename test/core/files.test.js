import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileAtomic, writeJsonAtomic, sanitizeFileName } from '../../src/core/files.js';

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'files-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('AMO-02: grava JSON indentado com 2 espaços, \\n final, e devolve o tamanho em bytes', async () => {
  const dados = { id: '123', name: 'Página ação', layoutSections: { dnd: { rows: [] } } };
  const caminho = join(dir, 'pagina.json');
  const bytes = await writeJsonAtomic(caminho, dados);
  const esperado = JSON.stringify(dados, null, 2) + '\n';
  assert.equal(readFileSync(caminho, 'utf8'), esperado);
  assert.equal(bytes, Buffer.byteLength(esperado));
});

test('REL-01: grava texto sem alteração, sem temporário sobrando, e devolve o tamanho em bytes', async () => {
  const caminho = join(dir, 'raw', 'relatorio.md');
  const texto = '# Relatório\n\nAção | página\n';
  const bytes = await writeFileAtomic(caminho, texto);
  assert.equal(readFileSync(caminho, 'utf8'), texto);
  assert.equal(bytes, Buffer.byteLength(texto));
  assert.deepEqual(readdirSync(join(dir, 'raw')), ['relatorio.md']);
});

test('borda: cria as subpastas que não existem', async () => {
  const caminho = join(dir, 'raw', 'amostras', 'x.json');
  await writeJsonAtomic(caminho, { a: 1 });
  assert.equal(readFileSync(caminho, 'utf8'), '{\n  "a": 1\n}\n');
});

test('borda: nenhum arquivo temporário sobra e o arquivo existente é sobrescrito', async () => {
  const caminho = join(dir, 'x.json');
  writeFileSync(caminho, 'antigo');
  await writeJsonAtomic(caminho, { novo: true });
  assert.deepEqual(readdirSync(dir), ['x.json']);
  assert.equal(readFileSync(caminho, 'utf8'), '{\n  "novo": true\n}\n');
});

test('SRC-05: sanitizeFileName troca / por __ e caracteres fora de [A-Za-z0-9._-] por _', () => {
  assert.equal(sanitizeFileName('Cortex Intelligence/templates/home.html'), 'Cortex_Intelligence__templates__home.html');
  assert.equal(sanitizeFileName('@hubspot/módulo.module'), '_hubspot__m_dulo.module');
});
