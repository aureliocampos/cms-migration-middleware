// Adaptador genérico para páginas do CMS (site pages e landing pages): o recurso tem o
// mesmo formato nos dois tipos, então só muda o basePath vindo da config (ADR-003).
export function createAdapter({ id, label, basePath }) {
  return { id, label, listPath: basePath, byIdPath: (idPagina) => `${basePath}/${idPagina}` };
}
