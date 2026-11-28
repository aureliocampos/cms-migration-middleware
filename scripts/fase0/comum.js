// Utilitários compartilhados pelos comandos da Fase 0. lerArgumentos e descreverErro passaram
// para src/commands/comum.js e continuam reexportados aqui.
import { pathToFileURL } from 'node:url';

export { descreverErro, lerArgumentos } from '../../src/commands/comum.js';

// Verdadeiro só quando o arquivo é executado direto (node scripts/fase0/x.js), não quando os testes o importam.
export function chamadoDireto(url) {
  return process.argv[1] !== undefined && url === pathToFileURL(process.argv[1]).href;
}
