# naruto-d20 3.0, fase 5: combate e automações

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Um revisor novo no final, como nas fases anteriores.

**Objetivo:** cada automação do módulo dá na v14 o mesmo resultado que na v13, também para um jogador sem direitos de GM.
**Arquitetura:** o dano que acrescentamos a uma ação passa a ser `DamagePartModel` do PF1e, criado em um só lugar. Buffs e ocupações passam a ler e gravar o formato da v12. As regras não mudam.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, seção 8.

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`, sem push nem PR. Nunca abrir o `kaihou` original na v14.
- Cada tarefa: teste que falha, código, `npm test`, `npm run validate:imports`, `npm run validate:compendia` e `npm run lint:js` verdes, commit.
- Cada automação é conferida no Foundry na própria tarefa. Os mocks de hoje aceitam o formato antigo e não provam a v12: os testes novos usam dados no formato da v12.
- Depois de abrir um mundo, `packs/` fica regravado. Restaurar antes de cada commit.

## O que existe hoje (conferido em 2026-12-22)
| Fato | Consequência |
|---|---|
| O PF1e 12 lê `part.parsed.all` em cada parte de dano | nossas partes `{formula, types}` derrubam o ataque: visto na tela com JIKI-UCHI e uma Shortsword |
| `weapon-attack.mjs` e `use.mjs` (Empower) acrescentam essas partes | os dois precisam do mesmo conserto |
| `types` de uma parte é um `Set` | código que o trata como lista precisa mudar |
| O item não tem mais `getChatData`; ele está em `item.system` | o cartão da técnica com arma falha *(lido no código, não visto na tela)* |
| `system.changes` é um registro por ID | `extractTemporaryChakraGrant` usa `.reduce` e quebra: buffs de grau e de postura não entram |
| `classSkills` é um `Set` e as ocupações gravam um objeto | perícias de classe das ocupações *(conferir)* |
| Os dados das ocupações usam chaves de perícia da v11 | converter com o mesmo mapa da fase 1 |
| `pf1CreateActionUse` e `pf1.components.ItemAction` ainda funcionam, com aviso | trocar por `pf1.action.init` e `pf1.models.components.Action` |
| DR e ER não têm mais `operator` | conferir resistência elemental em `derived-data.mjs` |

## Fora desta fase
- Mudar regra, texto ou valor de alguma automação.
- Os críticos ×3/×4 das 8 armas do `kaihou` (fase 6) e a documentação (fase 7).

## Tarefa 1: dano acrescentado a uma ação
- Arquivos: `weapon-attack.mjs`, `use.mjs`, `element-damage.mjs`, `damage-transform.mjs`, `scripts/automation/technique-empower.mjs`.
- [ ] Uma função única cria partes de dano da v12. Um teste falha se uma parte acrescentada não tiver `parsed`.
- [ ] Técnica com arma: dano somado e substituído, tipos herdados, dano fora do crítico, ataques extras, supressões e carga.
- [ ] O cartão mostra a técnica, não a arma. Trocar `technique.getChatData`.
- [ ] Depois do ataque, a arma volta ao estado original, também quando o ataque falha.
- [ ] Empower e elemento, em técnica com e sem arma.
- [ ] No Foundry, como jogador: arma corpo a corpo, à distância, arremessada e desarmado; chakra gasto uma vez só.

## Tarefa 2: buffs das técnicas
- Arquivos: `buffs/application.mjs`, `ranks/*`, `maintenance/buffs.mjs`.
- [ ] `extractTemporaryChakraGrant` lê o registro de `changes`.
- [ ] Aplicar, renovar, alvo próprio e alvos selecionados, duração copiada da ação.
- [ ] Buffs de grau: nível, bônus permanentes e temporários, dados de rolagem pelo documento do item.
- [ ] Trocar de postura só remove o buff antigo depois que o novo entra.
- [ ] Editar um buff comum não grava `maintenanceBuff` vazio nele *(a v13 grava; corrigir, porque a ficha nova mostra os seletores também em buffs de manutenção)*.

## Tarefa 3: manutenção por turno
- Arquivos: `turn-maintenance.mjs`, `condition-benefits.mjs`, `lang/pt-BR.json`.
- [ ] Custo em chakra, PV e dano de chakra; isenção por maestria; uso livre diário; cura e condições removidas.
- [ ] No Foundry, em combate, como jogador: pagar, encerrar e fechar o aviso. Só um usuário recebe o aviso.
- [ ] As 4 mensagens que faltam em português: `ChakraDamageFlavor`, `ChakraDamageOverflow`, `FastHealingFlavor`, `UpkeepExpired`.

## Tarefa 4: combate e ocupações
- Arquivos: `combat/*`, `occupations/grants.mjs`, `weight-carry.mjs`, `dispel-check.mjs`, `derived-data.mjs`.
- [ ] Penalidade de carga, grau de velocidade e de força no ataque e no dano, tamanho efetivo, ataque sem manobra.
- [ ] Resistência elemental sem `operator`.
- [ ] Ocupações: chaves de perícia da v12, `classSkills` no formato certo, aplicar e reverter.
- [ ] Dissipar e teste de perícia após o uso.
- [ ] Trocar o hook e a classe obsoletos. O console não mostra aviso nosso.
- [ ] `performTechnique` recusa quem não é dono da técnica.

## Tarefa 5: prova no Foundry
- [ ] Atualizar `docs/manual-qa.md` para a v14 e passar o roteiro inteiro num mundo novo.
- [ ] Repetir os casos de dano e buff numa cópia nova do `kaihou`, com os mesmos dados na v13, e comparar os números.
- [ ] O que a fase 4 não conferiu: imagem e fonte da técnica, fórmula digitada no editor de mudanças.
- [ ] Revisão final, correções, resultado no spec e plano da fase 6.

## Pontos de atenção na revisão
- Nenhuma alteração temporária fica gravada na arma ou na ação do jogador.
- Um teste com mock no formato antigo não conta como prova.
- Chakra e PV são cobrados uma vez, e só quando a técnica acontece.
