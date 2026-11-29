# scripts/arquivo — script que já cumpriu o papel

Aqui ficam os scripts de **um caso só**: nasceram de um incidente, consertaram
aquilo e não servem para mais nada.

Exemplos do que mora aqui: `consertar-<pessoa>-<valor>`, `fechar-<pessoa>-<n>`,
`diagnostico-<assunto>`, `perdoar-<pessoa>`, `teste-<coisa>`.

## Regra

- **Script de caso único vai para cá** quando o caso fecha. Não fica em `scripts/`
  fazendo volume — quem chega depois não sabe qual é ferramenta e qual é cicatriz.
- **Script que se repete todo mês fica em `scripts/`**: `conferir-*`, `qa-*`,
  `conferencia-caixa.mjs`, `conferir-conta-do-dono.mjs`, `conferir-placar.mjs`.
- Antes de mover, confira que ninguém o referencia:

```
grep -r "nome-do-script" --include=*.md --include=*.ts --include=*.mjs .
```

- Mover é `git mv` (preserva histórico). **Não apagar**: o script é a prova de como
  um conserto foi feito naquele dia.

## O que não muda

Mover arquivo **não** altera comportamento nenhum — nenhum script daqui é chamado
pelo app, por cron ou por teste. São ferramentas de operação manual.

Arquivado em 29/11/2026: 30 scripts de caso único que passaram por essa checagem.
