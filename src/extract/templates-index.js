// Lista de templates da API legada v2 (E3, ADR-009): a fonte dos templates órfãos.
import { listarPorOffset } from './modules-index.js';

// Segurança: só o caminho e o deleted. O source e o body (HubL) do template não são guardados.
export function listTemplates({ client, path, pageSize }) {
  return listarPorOffset({ client, path, pageSize }, (objeto) => ({
    caminho: objeto?.path,
    deleted: objeto?.deleted === true,
  }));
}
