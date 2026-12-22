# naruto-d20 3.0, fase 4: interface

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans, tarefa por tarefa, na mesma sessão. Um revisor novo no final, como nas fases anteriores.

**Objetivo:** a aba Chakra, a ficha da técnica, os navegadores e as janelas do módulo funcionam nas fichas novas do PF1e, também para um jogador sem direitos de GM.
**Arquitetura:** a aba Chakra vira uma parte e uma aba registradas nas classes de ficha do PF1e, no lugar do remendo em `_renderInner`. A ficha da técnica estende `ActionItemSheetPF`. As janelas nossas passam para ApplicationV2 e os diálogos para DialogV2.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, seção 7.

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`, sem push nem PR. Nunca abrir o `kaihou` original na v14.
- Cada tarefa: teste que falha, código, `npm test`, `npm run validate:imports`, `npm run validate:compendia` e `npm run lint:js` verdes, commit.
- Cada tela é conferida no Foundry na própria tarefa, como GM e como jogador. Testes com mocks não provam a tela.
- Depois de abrir um mundo, `packs/` fica regravado. Restaurar antes de cada commit.

## O que existe hoje (conferido em 2026-12-22)
| Fato | Consequência |
|---|---|
| `ActorSheetPF` e `ItemSheetPF` são ApplicationV2 | `_renderInner` e `_getHeaderButtons` não existem mais: sem aba Chakra e sem botão do Synckit |
| O hook `renderActorSheetPF` ainda dispara, mas entrega um `HTMLElement` | todo `html.find(...)` nosso quebra: 5 arquivos de ator e 2 de item |
| O modelo da ficha cria um lugar para cada aba de `tabs.primary` | basta uma entrada em `PARTS` e outra em `TABS` com o mesmo `id` |
| A ficha NPC Lite tem partes próprias | fica sem aba Chakra, como hoje *(conferir na v13)* |
| As configurações do personagem saíram da ficha para `CharacterSettingsPF` | "Has Chakra" vai para lá |
| `extended-tooltip.hbs` não existe mais | as dicas precisam de um modelo nosso |
| 15 chaves `PF1.*` que usamos não existem mais (`PF1.Use`, `PF1.Roll`, `PF1.EditItem`...) | passam para `NarutoD20.*` |
| `sheet.mjs` (826 linhas) e `technique-sheet.hbs` (907) são da v1 | é a maior parte da fase |
| A ficha antiga grava ações em lista | até a tarefa 3, não editar técnicas |

## Fora desta fase
- Automações de combate, buffs, ocupações e manutenção (fase 5), mesmo quando o diálogo delas aparece aqui.
- Mudar regra, texto ou o que cada tela mostra.

## Tarefa 1: base comum
- Arquivos: criar `templates/actor/tooltip.hbs`; mudar `learn-checks.mjs`, `lang/en.json` e quem usa as 15 chaves; teste novo que confere as chaves.
- [ ] Um teste falha se `scripts/` ou `templates/` citar uma chave `PF1.*` que não esteja na lista conferida contra o PF1e 12.1.
- [ ] Trocar as 15 chaves por `NarutoD20.*`.
- [ ] Dicas de disciplina e de chakra máximo com o nosso modelo.

## Tarefa 2: ficha do ator
- Arquivos: `scripts/ui/render-patch.mjs` (vira `chakra-tab.mjs`), `list.mjs`, `tap-reserves.mjs`, `summary-stats.mjs`, `feat-list.mjs`, `learn-checks.mjs`, `chakra-tab.hbs`.
- [ ] Parte `chakra` e aba registradas em `CharacterSheetPF` e `NPCSheetPF`, com rolagem preservada. Não alterar a definição que as outras fichas herdam.
- [ ] A aba some quando `hasChakra` é falso. Se ela estava aberta, a ficha volta para o Resumo.
- [ ] Hero Statistics entra na parte Resumo, uma vez só, também quando só essa parte é redesenhada.
- [ ] Filtro, busca, soltar técnica, usar, aprender, duplicar e apagar funcionam. Reservas e testes de aprendizado também.
- [ ] Botão do Synckit nos controles da janela. "Has Chakra" na janela de configurações do personagem.
- [ ] Ficha limitada e ficha sem permissão de edição não mostram controles de edição.

## Tarefa 3: ficha da técnica
- Arquivos: `sheet.mjs`, `weapon-attack-sheet.mjs`, `technique-sheet.hbs` (dividir por aba), `technique-sheet.css`, `technique-sidebar.css`, `technique-header.hbs`.
- [ ] Estende `ActionItemSheetPF`. Mudanças, scripts, notas, vínculos e ações são os do PF1e. Detalhes, aprendizado e automação são nossos.
- [ ] Vínculos: `prerequisites` com maestria mínima é nosso e continua editável.
- [ ] Editar cada campo grava registros, nunca listas, e mantém o ID da ação. Um teste envia o formulário e confere o resultado.
- [ ] Uma técnica vinda de ator importado, ainda sem converter, abre e aceita a primeira edição.
- [ ] Estados de aprendizado e maestria aparecem como hoje.

## Tarefa 4: janelas e diálogos
- Arquivos: `browser.mjs`, `feat-browser.mjs`, `browser-shared.mjs`, `sync-app.mjs`, `tap-reserves.mjs`; diálogos em `use.mjs`, `learn.mjs`, `list.mjs`, `weapon-attack.mjs`, `application.mjs`, `turn-maintenance.mjs`, `element-damage.mjs`.
- [ ] Synckit e Tap Reserves em ApplicationV2. Navegadores também, com os mesmos filtros *(o spec não cita os navegadores; a v1 ainda abre na v14, então são os últimos se faltar tempo)*.
- [ ] Os 8 `new Dialog` e o `Dialog.confirm` viram DialogV2. Fechar a janela continua valendo como cancelar.
- [ ] Testes: cancelar não gasta chakra nem aplica nada.

## Tarefa 5: seções dentro das fichas do PF1e
- Arquivos: `rank-grant-config.mjs`, `wealth-dc-config.mjs`.
- [ ] "Naruto Rank" na ficha de buff e "Wealth DC" nas fichas de item, com DOM puro, uma vez só por redesenho, e gravando.

## Tarefa 6: prova no Foundry, feita por mim
- [ ] Num mundo novo e numa cópia nova do `kaihou`: abrir personagem, NPC, NPC Lite e técnica, como GM e como jogador. Nenhum erro nosso no console.
- [ ] Como jogador: aprender, treinar maestria, usar, tocar as reservas e editar a própria técnica.
- [ ] Comparar as telas com a v13 lado a lado, com capturas.
- [ ] Revisão final, correções, resultado no spec e plano da fase 5.

## Pontos de atenção na revisão
- Redesenho parcial da ApplicationV2: nada duplicado, nenhum evento registrado duas vezes, aba e rolagem mantidas.
- IDs de ação de técnica não mudam ao editar a ficha.
- Fichas de outros tipos de ator (veículo, armadilha, haunt) não ganham a aba.
- Jogador sem permissão não vê botão que falharia.
