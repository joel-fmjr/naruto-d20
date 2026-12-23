# naruto-d20 3.0, fase 1: base, skills e investigação do kaihou

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa.

**Objetivo:** o módulo inicia no Foundry 14.371 / PF1e 12.1 com chakra, bônus, descanso, tipos de dano e skills funcionando, e sabemos por que o kaihou não migrou.
**Arquitetura:** hooks v12 no lugar dos `pf1*`; cada passo de registro roda isolado; skills viram itens de um compêndio próprio; a migração do mundo roda em `pf1.ready` e só se declara concluída se nada ficou pendente.
**Tecnologia:** ESM sem build, `node --test`, fvtt CLI.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`

## Regras gerais
- Mínimos: Foundry 14.371, PF1e 12.1. Sem compatibilidade com v13/v11.
- Trabalho na branch `feat/foundry-v14-pf1e-v12`, criada da `master`. Sem push nem PR até você pedir.
- Nunca abrir o `kaihou` original (v13) na v14. Testes só em mundo descartável ou cópia.
- Fato novo sobre a API do PF1e é conferido no código da 12.1, nunca na documentação da web.
- Cada tarefa segue: teste que falha, código, `npm test` e `npm run validate:imports` verdes, commit.

## Fora desta fase (vai continuar quebrado)
- Usar técnicas, aba Chakra, fichas, browsers, combate e os outros compêndios. São as fases 2 a 5.

## Task 1: branch e investigação do kaihou
- [ ] Criar a branch e commitar o spec e este plano (em `docs/superpowers/plans/2026-12-22-v3-phase-1-foundation.md`).
- [ ] Com o mundo fechado na v13, copiar `kaihou` (1,8 GB) para `foundrydatav14/Data/worlds/kaihou-v3-trial` e trocar `id` e `title` no `world.json`.
- [ ] Você abre a cópia como GM, módulos desligados e console aberto desde o início. Eu leio os erros da migração automática.
- [ ] Contar atores com `system._pending`. Em um personagem e um NPC que falharam, rodar `await pf1.migrations.actor.migrate(actor, { legacy: true })` e guardar o erro e o stack.
- [ ] Achar a linha do PF1e que falha e repetir em um segundo ator, para provar a causa.
- [ ] Registrar causa e solução na seção de riscos do spec. **Parada:** se for bug do PF1e, trago as opções antes de seguir para a tarefa 7. As tarefas 2 a 6 não dependem disso.

## Task 2: manifesto e inicialização isolada
- Arquivos: `module.json`; criar `scripts/core/run-steps.mjs`; mudar `scripts/main.mjs`, `scripts/lifecycle/{pf1-post-init,setup}.mjs`; teste `tests/run-steps.test.mjs`.
- [ ] `runSteps(phase: string, steps: Record<string, () => void>): string[]` executa todos em ordem, loga `naruto-d20 | <phase> | <nome>` com o erro e devolve os nomes que falharam.
- [ ] Teste: em `{ a: ok, b: throw, c: ok }`, `a` e `c` rodam e o retorno é `["b"]`.
- [ ] `module.json`: core `minimum` "14.371" e `verified` "14"; pf1 `minimum` "12.1". A versão continua 2.5.1 até o release.
- [ ] `pf1PostInit` passa a `pf1.init`. Os passos dele e os do `setup` passam por `runSteps`.
- [ ] Labels em `pf1.init` viram chaves cruas, porque a tradução ainda não carregou. O `sort` dos alvos de buff é calculado em `i18nInit`.
- [ ] `weaponGroups.ninWeapons` vira string; subtipos usam `PF1.WeaponSubtypes.{light,1h,2h,ranged}`; `itemTypes` das script calls usa `.add()`.

## Task 3: alvos de buff voltam a valer
- Arquivos: criar `scripts/core/change-targets.mjs`; mudar `scripts/lifecycle/actor-data.mjs`; teste `tests/change-targets.test.mjs`.
- [ ] `ensureChangeOverride(actor, path, bonusTypes: string[]): void` cria `actor.changeOverrides[path]` com `add` e `set`, cada tipo como `{ value: null, sources: [] }`. Não faz nada se a entrada já existe ou se `changeOverrides` é undefined.
- [ ] `onChangeTargets(target, results, { actor }): void`, no hook `pf1.change.targets`, adiciona o caminho de `BUFF_TARGETS[target]` e chama a função acima.
- [ ] Testes: `chakraPool` gera `flags.naruto-d20.chakra.pool.maxBonus`; alvo desconhecido não muda nada; a segunda chamada preserva o valor acumulado; os 30 alvos passam.
- [ ] Trocar para `pf1.actor.prepareBaseData` e `pf1.actor.prepareDerivedData`, e remover `ensureActorSkillEntries`.

## Task 4: dano, condições, resistências e ranks
- Arquivos: `scripts/main.mjs`, `scripts/features/chakra/conditions.mjs`, `scripts/features/actor-stats/derived-data.mjs`, `scripts/features/automation/ranks/rolldata.mjs`; teste `tests/v12-registries.test.mjs`.
- [ ] `registerDamageTypes(registry)` no hook `pf1.register.DamageTypes`.
- [ ] `registerChakraConditions(registry)` no hook `pf1.register.Conditions`, com nomes como chave de tradução. Esse hook roda antes de o PF1e montar os ícones de status.
- [ ] Resistência elemental: `types` agora é um Set, e `.includes` quebraria a preparação do ator. Nova entrada: `{ formula: String(n), amount: n, types: new Set([elemento]) }`. Saem os ramos de string.
- [ ] Rank: hook `pf1.rollData` com `(document, data)`, saindo cedo se `document.type !== "buff"`, pois ele também dispara para atores e ações.
- [ ] Testes: 4 tipos e 2 condições registrados; ator fire nível 10 recebe wind 5 uma única vez; ator e ação não alteram `data`.

## Task 5: descanso
- Arquivos: `scripts/features/chakra/rest-recovery.mjs`, `scripts/lifecycle/rest.mjs`; teste `tests/rest-recovery.test.mjs`.
- [ ] `buildRestUpdate(actor, options): object | null` tem as regras de hoje e nenhum efeito colateral.
- [ ] `pf1.rest.configure`: em ator comum, adiciona a `operations` um update de `Actor` com `_id`, dados expandidos e `pack: actor.pack`.
- [ ] `pf1.rest`: em token não vinculado, faz `actor.update()`, para não gravar no ator base. Depois, em todos, chama `checkAndUpdateConditions(actor)`.
- [ ] Testes: normal enche o pool; depleção dá 1/4; depleção com cuidado prolongado dá 1/2; reserve ganha 1 por HD até o máximo; temp zera; veículo devolve `null`; token não gera operação no ator base.

## Task 6: skills como itens
- Arquivos: criar `packs/_source/skills/*.json` (6) e `packs/skills`; mudar `module.json`, `package.json`, `tools/validate-compendia.mjs`, `scripts/features/actor-stats/skills.mjs`, `scripts/features/techniques/{learn,master}.mjs`; teste `tests/skill-pack.test.mjs`.
- [ ] Pacote `skills`: `ckc` (wis), `fui` (int), `gnj` (cha), `nin` (int), `tai` (str), com set `adventure`; mais `athletics` (str, com penalidade de armadura e a referência de regras do PF1e). IDs fixos.
- [ ] Scripts `pack:skills` e `unpack:skills`, incluídos em `pack:all` e `unpack:all`. Rodar `npm ci` antes e empacotar com o mundo fechado.
- [ ] `registerSkillPresets(config)`: `naruto` = `["pf1.skills-core", "naruto-d20.skills"]`; `narutoBackground` acrescenta `pf1.skills-background`, com `background: true` e `sets: true`.
- [ ] Remover `registerNarutoSkills` e `EXTRA_SKILLS`. `learn.mjs:629` e `master.mjs:224` usam o label de `NARUTO_SKILLS`.
- [ ] Testes: identificadores e abilities do JSON batem com `NARUTO_SKILLS`; `LEARN_KEYS` continua com 5; a sinergia funciona sem `system.skills[key]`.

## Task 7: migração das skills nos mundos
- Arquivos: criar `scripts/migrations/{index,skills,verify}.mjs`; mudar `scripts/lifecycle/{init,ready}.mjs`, `lang/{en,pt-BR}.json`; teste `tests/skill-migration.test.mjs`.
- [ ] `planSkillMigration(skillItems, packSkills, { hasChakra }): { create, update, delete }`, função pura.
- [ ] Regras: item com ID cru ganha nome e ícone do pacote e `custom: false`; mantém rank e ability; `ath` vira `athletics`; se houver os dois, fica o maior rank e o outro é apagado; as que faltam são criadas só em personagem ou NPC com chakra.
- [ ] `planChangeTargets(item)` troca `skill.ath` por `skill.athletics`.
- [ ] `runModuleMigrations()` em `pf1.ready`, só no GM ativo: adiciona nosso pacote a `pf1.skills` sem mexer no resto, migra atores do mundo e depois tokens não vinculados, e continua se um documento falhar. As migrações de manutenção antigas passam a rodar aqui, antes.
- [ ] `countPending(documents): { count, names }`. Se `count > 0` ou houve falha, aviso permanente ao GM, e a setting `migrationVersion` não é gravada.
- [ ] Técnicas ficam fora da contagem até a fase 2, que cria a migração delas e sobe a versão.
- [ ] Testes: `nin` rank 7 vira "Ninjutsu" rank 7; rodar duas vezes não muda nada; skill apagada depois da migração não volta; 1 falha em 3 atores migra 2 e não grava a versão.

## Task 8: prova no Foundry
- [ ] Mundo novo `naruto-v3-dev`, criado por você: só aparecem erros de `runSteps` das partes listadas como fora desta fase.
- [ ] Personagem novo tem as 6 skills; buff de `chakraPool` +5 sobe o máximo em 5; desligar o buff volta ao valor anterior.
- [ ] Descansar recupera chakra em ator comum e em token não vinculado; Earth, Water, Wind e Holy aparecem na lista de dano; as 2 condições aparecem no token.
- [ ] Cópia nova do kaihou, com o módulo ligado: ranks das 5 disciplinas e de `ath` iguais aos da v13 nos 100 atores que têm essas skills; nenhum ator pendente, se a tarefa 1 tiver solução.
- [ ] Escrever o resultado no spec e só então começar o plano da fase 2.

## Pontos de atenção na revisão
- Token não vinculado descansa: recupera o próprio chakra e não altera o ator base (tarefa 5).
- Mundo marcado como 12.1 com dados antigos: o GM é avisado (tarefa 7).
- GM recarrega no meio da migração: rodar de novo termina sem duplicar skills (tarefa 7).
- Mundo com skills consolidadas, que já têm `athletics`: não cria uma segunda (tarefa 7).
- Jogador entra antes do GM: nada é migrado nem dá erro (tarefa 7).
