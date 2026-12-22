# naruto-d20 3.0, fase 3: compêndios

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans, tarefa por tarefa, na mesma sessão. Um revisor novo no final, como nas fases 1 e 2.

**Objetivo:** os compêndios do módulo ficam gravados no formato da v12, com os mesmos documentos e IDs, e um item arrastado para uma ficha não traz nada pendente.
**Arquitetura:** o próprio PF1e converte os pacotes de tipos dele, num mundo de desenvolvimento. As técnicas usam a nossa migração da fase 2. Depois tudo é desempacotado para `packs/_source`. Um script compara o antes e o depois.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, seção 6 e "Phase 2 results".

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`, sem push nem PR. Nunca abrir o `kaihou` original na v14.
- Cada tarefa: teste que falha, código, `npm test`, `npm run validate:imports` e, a partir da tarefa 4, `npm run validate:compendia` verdes, commit.
- Fonte e pacote vão no mesmo commit. O Foundry fica parado enquanto o `fvtt` lê ou grava os pacotes.

## O que existe hoje (conferido em 2026-12-22)
| Pacote | Documentos (sem pastas) | A converter |
|---|---|---|
| techniques | 1.298 | `actions` em lista em todas |
| feats | 525 | 105 com `changes` em lista; 4 com `sav.*` |
| classes | 105 | 104 com `changes` e 7 com `scriptCalls` em lista; perícias da v11; 103 sem `system.tag` |
| equipments | 74 | 51 com `actions` em lista |
| technique-buffs | 65 | 53 com `changes` e 9 com `contextNotes` em lista; 12 citam `ath` |
| occupations e occupations-community | 22 e 26 | dados mínimos, sem listas; gravar a versão atual |
| symbiote-swarms | 8 atores, 69 itens dentro deles | atores inteiros |
| skills | 6 | nada, já está em 12.1 |

Fonte e pacote têm os mesmos documentos. Só as ocupações diferem, porque a fonte omite valores padrão.

## Fora desta fase
- Fichas, navegadores de compêndio e aba Chakra (fase 4). Automações dos buffs (fase 5).
- Mudar regra, texto ou balanceamento de qualquer item.

## Tarefa 1: foto do antes e comparador
- Arquivos: criar `tools/compare-compendia.mjs`; teste `tests/compare-compendia.test.mjs`.
- [ ] `compareCompendia(before, after): string[]` recebe os documentos de um pacote e devolve as diferenças que não são esperadas.
- [ ] Tem que ser igual: quantidade, `_id`, `_key`, nome, pasta, `img`, descrição, flags do módulo, UUIDs citados e IDs das ações das técnicas.
- [ ] Listas que viram registro: mesma quantidade, mesma ordem, mesmas fórmulas e alvos. Alvos renomeados passam por uma tabela explícita (`ath`, `sav.*`, perícias da v11).
- [ ] Testes: documento sumido, ID de ação trocado, fórmula perdida e descrição alterada são apontados; lista convertida em registro não é.
- [ ] O antes é o commit atual, lido com `git show`. Não guardar cópia no repositório.

## Tarefa 2: conversor
- Arquivos: criar `scripts/dev/convert-packs.mjs`, que só roda pelo console e não é importado pelo `main.mjs`; teste `tests/convert-packs.test.mjs`.
- [ ] `convertModulePacks(): Promise<{ pack, count, pending }[]>` destranca cada pacote, converte, tranca de novo e conta os pendentes.
- [ ] Tipos do PF1e: `pf1.migrations.pack.migrate(pack, { unlock: true, legacy: true })`. O `legacy` troca as perícias da v11.
- [ ] Técnicas: `planTechniqueUpdate` da fase 2, que mantém os IDs.
- [ ] Classes: gravar `system.tag` com `pf1.utils.createTag(nome)`, o valor que o PF1e já calcula. As duas que têm `tag` ficam como estão. Os 105 nomes dão valores diferentes.
- [ ] Great Fortitude, Iron Will, Lightning Reflexes e Headstrong: `sav.fort/will/ref` viram `fort/will/ref`. Os 12 buffs trocam `ath` por `athletics`, também nas fórmulas.
- [ ] Testes: rodar duas vezes não muda nada; uma falha num pacote é informada e o pacote volta a ficar trancado.

## Tarefa 3: converter e desempacotar
- [ ] Abrir `naruto-v3-dev`, só com este módulo ligado, e rodar o conversor. Zero pendentes nos nove pacotes.
- [ ] Voltar à tela inicial para o Foundry soltar os pacotes, rodar os comandos `unpack` e depois `pack:all`.
- [ ] Rodar o comparador. Cada diferença é explicada pela tabela ou corrigida.
- [ ] Ler à mão um exemplo de cada pacote, e os 4 talentos e 12 buffs inteiros.

## Tarefa 4: validador e ferramentas
- Arquivos: `tools/validate-compendia.mjs` e as ferramentas que leem `system.actions` ou `system.changes`: `add-actions`, `add-weapon-attack-flags`, `analyze-technique-buffs`, `fix-action-ids`, `fix-spell-attacks`, `sync-technique-activation-from-db`; `docs/compendium-source-packing.md`.
- [ ] O validador recusa `actions`, `changes` ou `scriptCalls` em lista, `_pending`, perícia da v11, `sav.*` e classe sem `system.tag`. Também passa a cobrir `classes` e `symbiote-swarms`.
- [ ] Ferramenta de uso único que já cumpriu o papel é apagada, com o comando no `package.json`. As outras passam a ler registros.
- [ ] Ajustar os testes que leem `packs/_source` esperando listas.
- [ ] Testes: um exemplo ruim de cada tipo é recusado; a fonte real passa sem erro.

## Tarefa 5: prova no Foundry, feita por mim
- [ ] Mundo novo: arrastar um item de cada pacote para um personagem e um enxame para a cena. Nada pendente, e as edições são aceitas.
- [ ] O console não mostra mais "lacks an identifier" para as nossas classes nem "Failed data migration" vindo dos nossos pacotes.
- [ ] Um personagem com classe nossa mostra as perícias de classe certas; os 4 talentos somam no save certo; um buff com Athletics soma na perícia.
- [ ] Na `kaihou-v3-trial5`: técnicas do ator continuam ligadas à origem no compêndio, e o Synckit não aponta mudança só por causa do formato.
- [ ] Revisão final, correções, resultado no spec e plano da fase 4.

## Pontos de atenção na revisão
- UUIDs entre pacotes (nas técnicas, 347 citações a técnicas e 180 a talentos) continuam resolvendo (tarefas 1 e 3).
- Personagens antigos têm classes sem `system.tag` gravado: 233 de 266 no kaihou. O PF1e calcula o mesmo valor pelo nome, então a classe do ator e a do compêndio têm que casar (tarefa 2).
- Buffs são achados pelo nome e pelo UUID de origem; nenhum dos dois pode mudar (tarefa 1).
- O Foundry aberto regrava os arquivos de `packs/`. O commit só pode levar o resultado do `pack:all` (tarefa 3).
