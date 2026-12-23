# naruto-d20 3.0, fase 2: modelo e uso das técnicas

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans, tarefa por tarefa, na mesma sessão. Um revisor novo no final, como na fase 1.

**Objetivo:** as técnicas dos mundos antigos chegam à v14 com as mesmas ações, e usar, aprender e masterizar funcionam. Inclui dois consertos que o teste do kaihou mostrou.
**Arquitetura:** `TechniqueDataModel` passa a herdar do modelo de item com ações do PF1e. Nós convertemos as listas antigas antes do PF1e, para manter os IDs. O uso vira um método do próprio modelo.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, seções 3, 4 e 5.

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`, sem push nem PR. Nunca abrir o `kaihou` original na v14.
- Cada tarefa: teste que falha, código, `npm test` e `npm run validate:imports` verdes, commit.
- A API pública (`scripts/core/public-api.mjs`) não muda.

## Fora desta fase
- Aba Chakra e ficha da técnica (fase 4). Até lá, testo pelo console e pelo chat.
- Técnicas de ataque com arma (119 no kaihou), buffs automáticos e demais automações (fase 5).
- Converter compêndios e dar `identifier` às classes (fase 3).

## Tarefa 1: abas de skills e descanso do token
- Arquivos: `scripts/migrations/index.mjs`, `scripts/lifecycle/rest.mjs`, `scripts/core/pf1-workarounds.mjs`; testes `skill-migration`, `rest-recovery`.
- [ ] Causa da aba Background vazia: ao migrar, o PF1e liga `background` e esquece `sets`. Na primeira migração (versão 0), se `background` está ligado, ligar `sets` e incluir `pf1.skills-background`. Depois disso, a escolha do GM vale.
- [ ] `takeTokenActorUpdates(actor, operations): object`: tira de `operations` os updates de `Actor` com o ID do ator base e devolve tudo junto.
- [ ] Em token não vinculado, somar a isso o chakra, gravar com `actor.update()` e recalcular as condições. Isso também resolve o descanso parcial que não recuperava chakra.
- [ ] Testes: background desligado não muda nada; a cura vai para o token e o ator base fica igual; descanso sem outra operação ainda recupera chakra; ator comum continua como hoje.

## Tarefa 2: conversão dos dados
- Arquivos: criar `scripts/features/techniques/source-conversion.mjs` e `tests/fixtures/v11/` (3 técnicas reais copiadas de `packs/_source/techniques`: simples, com pré-requisito de maestria e com ataque de arma).
- [ ] `convertTechniqueSource(source): source` troca `actions`, `changes` e `scriptCalls` de lista para registro. A chave é o `_id` de cada linha, a ordem vira `sort`, e `_pending` é marcado como o PF1e faz.
- [ ] `flags.boolean` passa de objeto para lista de chaves.
- [ ] Testes: IDs e ordem iguais aos da v11; ID inválido ou repetido ganha um novo; rodar duas vezes não muda nada; dados já em v12 ficam intactos.

## Tarefa 3: modelo nativo
- Arquivos: `scripts/features/techniques/{model,defaults}.mjs`, `scripts/ui/render-patch.mjs`; teste `technique-model`.
- [ ] Herdar de `pf1.models.item.abstract.ActionItemModel` e remover do schema o que ele já define. Todos os campos Naruto mantêm o nome, inclusive `subtype`.
- [ ] `links.prerequisites` continua com `minimumMastery`; `active` continua ligando os bônus.
- [ ] `migrateData` chama `convertTechniqueSource` antes do PF1e. Técnica nova criada de dados antigos é salva sem `_pending`.
- [ ] `getDescription` e `getChatData` viram métodos do modelo, e saem os patches.

## Tarefa 4: nível, CD e alcance
- Arquivos: `scripts/features/techniques/{rolldata,save-dc,range}.mjs`.
- [ ] `@cl` e o rank de força entram pelo hook `pf1.rollData` no item, e as ações herdam.
- [ ] CD e alcance continuam como patches, agora em `pf1.models.components.Action`.
- [ ] Testes: maestria 5 soma 5 ao `@cl`; CD com bônus de buff; alcances close, medium e long iguais aos atuais.

## Tarefa 5: usar, aprender e masterizar
- Arquivos: `scripts/features/techniques/{use,learn,master,skill-check,defensive-perform}.mjs`, `scripts/features/chakra/tap-reserves.mjs`; remover `use-routing.mjs`.
- [ ] `use(options)` no modelo chama `performTechnique`, que executa `action.use({ event, ... })` direto. Nunca `item.use()`, que voltaria ao modelo sem fim.
- [ ] Rolagens são lidas como `{ roll, message }`. Rolagem fechada é cancelamento, não total 0.
- [ ] Ação recusada pelo PF1e (`error`) não gasta chakra.
- [ ] `pf1PreActorRollSkill` vira `pf1.roll.skill.configure`, com a nova ordem `(actor, skillId, options)`; `pf1CreateActionUse` vira `pf1.action.configure`.
- [ ] `attemptLearnTechnique` e `attemptMasterTechnique` continuam devolvendo `message` como ChatMessage, porque o kaihou usa.
- [ ] Testes: sucesso, falha, cancelamento e recusa, conferindo o chakra em cada um.

## Tarefa 6: migração dos mundos
- Arquivos: criar `scripts/migrations/techniques.mjs`; mudar `scripts/migrations/{index,verify}.mjs`, `scripts/data/maintenance-migration.mjs`.
- [ ] Gravar o `system` convertido por inteiro, em atores, tokens, itens do mundo e compêndios destrancados. Subir `MIGRATION_VERSION` para 2.
- [ ] Técnicas entram na contagem de pendentes. As chaves `-=` antigas viram `_del`.
- [ ] Testes: uma falha não para as outras nem grava a versão; mundo na versão 1 migra só o que falta.

## Tarefa 7: prova no Foundry, feita por mim
- [ ] Nova cópia da v13, `kaihou-v3-trial5`, entrando com a senha que você passou.
- [ ] Comparar com a v13: 1.382 técnicas em atores, 30 em tokens e 8 no mundo, com os mesmos IDs de ação, aprendizado, maestria e pré-requisitos. Zero pendentes.
- [ ] Usar uma técnica com sucesso, falha, cancelamento e recusa; aprender e masterizar uma; conferir a capacidade de carga com pesos de treino.
- [ ] Skills nas duas abas; token ferido descansa e cura a si mesmo.
- [ ] Revisão final, correções, resultado no spec e plano da fase 3.

## Pontos de atenção na revisão
- Macro ou card antigo que aponta para uma ação ainda a encontra (tarefa 2).
- Token não vinculado com técnica própria e herdada mantém as duas (tarefa 6).
- Técnica sem ação (3 no kaihou) não quebra a ficha nem o uso (tarefas 3 e 5).
- GM recarrega no meio da migração: rodar de novo termina o serviço (tarefa 6).
- Jogador sem permissão de GM usa a própria técnica (tarefa 5).
