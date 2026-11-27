// CFG-02 na execução direta: cada comando que chama a API sai com 1 sem .env, antes de qualquer rede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MENSAGEM = 'HUBSPOT_TOKEN_SANDBOX não definido. Copie .env.example para .env e preencha o token.\n';

for (const [script, argv] of [['amostras.js', []], ['pagina.js', ['123']], ['source-code.js', ['Cortex/templates/home.html']]]) {
  test(`CFG-02: ${script} executado direto sem .env imprime a mensagem e sai com 1`, () => {
    const pasta = mkdtempSync(join(tmpdir(), 'cfg-'));
    try {
      const caminho = fileURLToPath(new URL(`../../scripts/fase0/${script}`, import.meta.url));
      const resultado = spawnSync(process.execPath, [caminho, ...argv], { cwd: pasta, encoding: 'utf8' });
      assert.equal(resultado.status, 1);
      assert.equal(resultado.stdout, '');
      assert.equal(resultado.stderr, MENSAGEM);
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
}
