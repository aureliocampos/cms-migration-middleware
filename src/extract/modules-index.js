// Índice de módulos da API legada v4 (DEP-04, ADR-009): o mapa moduleId → caminho.

// Percorre uma listagem legada por offset até receber objects vazio ou até ler o total.
// Erros do cliente sobem para quem chama, que decide como seguir.
export async function listarPorOffset({ client, path, pageSize = 100 }, mapear) {
  const itens = [];
  for (let offset = 0; ; offset += pageSize) {
    const { objects, total } = (await client.get(path, { limit: pageSize, offset })).body ?? {};
    if (!Array.isArray(objects) || objects.length === 0) return itens;
    itens.push(...objects.map(mapear));
    if (typeof total === 'number' && offset + objects.length >= total) return itens;
  }
}

const textoOuNull = (valor) => (valor === undefined || valor === null ? null : String(valor));

// Segurança: só os campos do inventário. O source, o css, o js e o body do módulo não são guardados.
export function listModules({ client, path, pageSize }) {
  return listarPorOffset({ client, path, pageSize }, (objeto) => ({
    moduleId: textoOuNull(objeto?.moduleId),
    idSandbox: textoOuNull(objeto?.id),
    caminho: objeto?.path,
    deleted: objeto?.deleted === true,
  }));
}
