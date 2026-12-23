# naruto-d20 3.0, fase 7: documentação e release

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans, tarefa por tarefa. Um revisor novo no final, como nas fases anteriores.

**Objetivo:** a documentação descreve o Foundry 14 / PF1e 12.1, e a 3.0 fica pronta para o usuário publicar.
**Arquitetura:** nenhum comportamento do módulo muda nesta fase. Cada afirmação nova sobre o PF1e é conferida no código-fonte da 12.1. Um defeito encontrado vira correção separada, com teste.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, linha 7 da tabela "Order and proof" e os resultados das fases 1 a 6.

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`. Push, PR, merge, tag e release só com autorização do usuário, um pedido para cada.
- `npm test`, `npm run validate:imports`, `npm run validate:compendia`, `npm run validate:manifest`, `npm run lint:js` e `npm run lint:css` verdes antes de cada commit.
- `packs/` fica regravado depois de abrir um mundo. Restaurar com o mundo fechado antes de cada commit.
- Nada do mundo `kaihou` entra no repositório.

## O que já se sabe
| Fato | Consequência |
|---|---|
| `CLAUDE.md` manda conferir a API na fonte da 11.11 e usar janelas V1 | quem seguir o arquivo hoje escreve código errado para a v14 |
| `README.md` diz Foundry 13, "mínimo 11" e PF1e 11.11+ | o jogador instala na versão errada |
| `.github/workflows/release.yml` não põe `tools/` no `module.zip` | `compare-worlds` só existe em um clone do repositório; `docs/world-migration-v3.md` precisa dizer isso |
| O manifesto aponta para `releases/latest` | depois da 3.0, uma instalação nova na v13 pelo manifesto padrão não funciona; ela precisa do link da 2.5.1 |
| O workflow lê as notas da versão em `CHANGELOG.md` | sem a seção `3.0.0`, o release sai sem notas |

## Fora desta fase
- Abrir ou converter o `kaihou` original. O usuário decide quando, com `docs/world-migration-v3.md`.
- Passar os dois browsers de compêndio para a janela nova do Foundry (3.1).

## Tarefa 1: arquivos para quem programa
- [ ] `CLAUDE.md` e `AGENTS.md`: versões, fonte de verdade da API (12.1), regra de janelas V1/V2, ordem dos hooks, árvore de `scripts/`, schema das flags, perícias como itens, migração e ciclo de desenvolvimento, conferidos arquivo por arquivo com o código atual.
- [ ] `.claude/skills/pf1e-api-check/`: caminhos e referência verificada para a 12.1. Apagar os fatos que só valem na 11.11.
- [ ] Todo caminho, comando e nome de função citado existe. Conferir com um script temporário.

## Tarefa 2: documentos em `docs/`
- [ ] Rever os que citam v11, v13 ou 11.11. Atualizar os de referência; nos planos antigos, só marcar que são históricos.
- [ ] `docs/world-migration-v3.md`: explicar de onde vem a ferramenta de comparação para quem instalou pelo Foundry.

## Tarefa 3: README e changelog
- [ ] `README.md`: requisitos, instalação na v14, link da 2.5.1 para quem fica na v13, e link do roteiro de migração.
- [ ] `CHANGELOG.md`: seção `3.0.0`, com o que o jogador percebe, o que muda por causa do PF1e e o que é preciso fazer antes de atualizar.

## Tarefa 4: preparar o release
- [ ] `module.json` e `package.json` em 3.0.0. `verified` e `minimum` conferidos.
- [ ] Montar o `module.zip` com os mesmos comandos do workflow, em uma pasta temporária, e conferir o conteúdo.
- [ ] Instalar esse zip em um mundo descartável, sem o repositório: abrir ficha, usar técnica, arrastar um item de cada compêndio.
- [ ] Revisão final, correções e resultado no spec.
- [ ] Parar e perguntar ao usuário sobre push e PR para `master` (squash). Tag e release vêm depois do merge, também com autorização.

## Pontos de atenção na revisão
- Nenhum documento manda usar uma API que não existe na 12.1.
- Quem está na v13 continua conseguindo instalar a 2.5.1.
- O zip tem tudo que o módulo carrega e nada do ambiente de desenvolvimento.
