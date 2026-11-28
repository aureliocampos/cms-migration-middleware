# ADR-005: Versionar `data/` no repositório privado durante a migração

- **Data:** 2026-11-27
- **Status:** Aceito
- **Decisores:** aureliocampos (desenvolvedor responsável)
- **Tags:** dados, colaboração

## Contexto e problema

A extração gera JSONs brutos das páginas, relatórios e, nas fases seguintes, o SQLite de inventário e os backups de produção. A pessoa responsável da Cortex precisa acessar esses dados para revisar o inventário e a migração. O repositório é privado. As diretrizes não dizem se `data/` deve ser versionado.

## Fatores de decisão

- Dar acesso aos dados para a Cortex sem montar outra ferramenta
- Ter histórico das extrações (o git guarda cada versão)
- Os dados da cliente incluem conteúdo de páginas e podem incluir campos sensíveis, como `password` de páginas protegidas

## Opções consideradas

- Versionar `data/` no repositório privado, de forma temporária
- Deixar `data/` fora do git e compartilhar por outro meio (drive, zip)
- Versionar só os relatórios, sem os JSONs brutos

## Resultado

Escolhida: **"Versionar `data/` no repositório privado, temporariamente"**. Só `.env` e `node_modules/` ficam fora do git. Ao fim da migração, os dados devem ser removidos do repositório, e do histórico, se a Cortex pedir.

### Consequências positivas

- A Cortex acessa tudo pelo próprio repositório
- O histórico do git dá rastreabilidade entre extrações e permite escrita por sobrescrita
- O backup de produção fica com um registro durável, além do disco local

### Consequências negativas

- Os dados da cliente ficam no histórico do git. Apagar os arquivos depois não os remove do histórico
- O campo `password` das páginas protegidas vai para o git dentro do JSON bruto. O relatório mascara o valor, mas o arquivo bruto não
- Os JSONs e o SQLite aumentam o tamanho do repositório
- Se o repositório deixar de ser privado, os dados ficam expostos

## Prós e contras das opções

### Versionar no repo privado ✅ Escolhida

- ✅ Acesso simples para a Cortex, com histórico
- ❌ Dados sensíveis no histórico

### Fora do git

- ✅ Nenhum dado da cliente no repositório
- ❌ Outro canal para compartilhar e sem histórico

### Só os relatórios

- ✅ Menos exposição
- ❌ A Cortex não consegue verificar o bruto, e os backups ficam só no disco

## Links

- [ADR-004](004-segredos-em-env-mascarados-nos-logs.md)
- Design da Fase 0: Riscos e pontos de atenção
