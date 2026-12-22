# naruto-d20 3.0, fase 6: ensaio com o mundo real

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Um revisor novo no final, como nas fases anteriores.

**Objetivo:** migrar uma cópia nova do `kaihou` da v13 para a v14 sem perder nada, com um roteiro que o usuário possa repetir no mundo de verdade.
**Arquitetura:** a comparação lê os dois bancos com os mundos fechados e lista toda diferença. O que o PF1e perde e nós conseguimos recuperar é consertado pelo módulo na primeira abertura. O resto entra no roteiro como passo manual.
**Spec:** `docs/superpowers/specs/2026-12-22-foundry-v14-pf1e-v12-migration-design.md`, linha 6 da tabela "Order and proof" e os resultados das fases 1 a 5.

## Regras gerais
- Branch `feat/foundry-v14-pf1e-v12`, sem push nem PR. Nunca abrir o `kaihou` original na v14.
- A cópia sai sempre do original da v13, que só é lido.
- Cada tarefa de código: teste que falha, código, `npm test`, `npm run validate:imports`, `npm run validate:compendia` e `npm run lint:js` verdes, commit.
- Depois de abrir um mundo, `packs/` fica regravado. Restaurar com o mundo fechado, antes de cada commit.
- Dados do `kaihou` não entram no repositório. Apagar as cópias no fim.

## O que já se sabe
| Fato | Consequência |
|---|---|
| O PF1e 12.1 apaga `critMult` quando a ação não tem `critRange` (`pruneData`, `models/components/action.mjs:2797`) | 8 armas de personagens perdem o crítico: sete ×3 e uma ×4 |
| Subskills próprias com ID que começa em maiúscula somem na migração | "Ninja" de Kaguya Haiiro (1 grau) e "Profession (Ninja)" de Ishimaru Kubo (6 graus) |
| O PF1e marca o mundo como migrado mesmo quando atores falham | conferir pela comparação, não pela versão gravada |
| Técnica dentro de um ator importado só é convertida na primeira edição | não conta como pendência; confirmar que lê certo |
| Um mundo com o módulo desligado na primeira abertura não tem o `guardSkillCache` | o roteiro exige o módulo ligado |

## Fora desta fase
- Abrir ou converter o `kaihou` original. Isso é decisão do usuário, depois do release.
- Documentação do repositório e release (fase 7).

## Tarefa 1: comparação dos bancos
- Arquivo novo em `tools/`, só de leitura, que recebe os dois mundos por argumento.
- [ ] Contar atores, itens, tokens e efeitos por tipo.
- [ ] Comparar graus de perícia, chakra, técnicas (ações, aprendizado, maestria), buffs ativos, flags, críticos e perícias de classe.
- [ ] Listar o que está nos dois, o que falta e o que mudou, sem nada do mundo dentro do código. Testes com dados inventados.

## Tarefa 2: críticos das armas
- [ ] Descobrir se o valor antigo ainda pode ser lido na primeira abertura, antes que o PF1e grave.
- [ ] Se puder, o módulo grava `critRange: 20` junto do multiplicador antigo, uma vez só, também em tokens. Teste com dado real da v11.
- [ ] Se não puder, o roteiro lista as armas e o valor de cada uma.
- [ ] Uma arma ×2, uma com `critRange` próprio e uma já corrigida não mudam.

## Tarefa 3: ensaio completo
- [ ] Cópia nova do `kaihou`, módulo ligado, primeira abertura na v14.
- [ ] Nada pendente depois da migração. A comparação não lista diferença sem explicação.
- [ ] Interromper uma migração no meio, em outra cópia, e abrir de novo.
- [ ] Como jogador: abrir a própria ficha, usar uma técnica, atacar, descansar.
- [ ] Abrir as cenas com tokens e conferir as fichas dos tokens sem vínculo.

## Tarefa 4: roteiro para o usuário
- [ ] Um passo a passo curto: backup, módulos de terceiros, primeira abertura, o que conferir e o que recriar à mão.
- [ ] Seguir o roteiro ao pé da letra em mais uma cópia.
- [ ] Revisão final, correções, resultado no spec e plano da fase 7.

## Pontos de atenção na revisão
- Nenhuma ferramenta escreve no mundo original.
- Uma correção de dados roda uma vez, só pelo GM, e pode ser interrompida.
- Um valor que o usuário mudou depois da migração nunca é sobrescrito.
