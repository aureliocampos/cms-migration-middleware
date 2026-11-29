# Decisões de arquitetura (ADRs)

Registro das decisões que explicam por que a ferramenta é como é. Os ADRs não são editados depois de aceitos. Quando uma decisão muda, um ADR novo a substitui e o antigo passa a "Substituído por ADR-NNN".

Formato: [MADR](https://adr.github.io/madr/), em português. Nome dos arquivos: `NNN-titulo-em-kebab-case.md`.

| ADR | Decisão | Status |
| --- | --- | --- |
| [001](001-node-24-esm-sem-dependencias.md) | Node.js 24 em ESM, sem dependências externas | Aceito |
| [002](002-cliente-hubspot-somente-leitura.md) | Cliente HubSpot somente leitura, com exceção única para inspecionar o token | Aceito |
| [003](003-adaptador-por-tipo-de-conteudo.md) | Adaptador por tipo de conteúdo registrado em `config/content-types.json` | Aceito |
| [004](004-segredos-em-env-mascarados-nos-logs.md) | Segredos só em `.env` e mascarados nos logs | Aceito |
| [005](005-versionar-data-no-repositorio-privado.md) | Versionar `data/` no repositório privado durante a migração | Aceito |
| [006](006-inventario-e-relatorios-deterministicos.md) | Inventário e relatórios determinísticos, sem LLM lendo JSON bruto | Aceito |
| [007](007-api-hubspot-versao-2026-09.md) | Usar a versão datada 2026-09 da API do HubSpot | Aceito |
| [008](008-sqlite-embutido-node.md) | Usar o `node:sqlite` embutido como inventário e controle de estado | Aceito |
| [009](009-apis-legadas-para-modulos-e-templates.md) | Usar as APIs legadas de módulos (v4) e templates (v2) só para leitura do inventário | Aceito |
| [010](010-markdown-verificavel-como-formato-de-conteudo.md) | Markdown verificável como formato do conteúdo das páginas | Aceito |
| [011](011-agente-de-layout-pela-claude-api.md) | Agente de layout pela Claude API, chamado com `fetch` e devolvendo um plano por referência | Aceito |
| [012](012-mapas-revisados-por-pessoa-em-csv.md) | Mapas de migração propostos por script e aprovados por pessoa em CSV, com descarte só por aprovação explícita | Aceito |
