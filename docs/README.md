# Documentação para contribuidores

Esta pasta reúne o material de referência útil para quem desenvolve ou faz QA do módulo.
Para uma visão de produto/funcionalidades, veja o [`README.md`](../README.md) na raiz; para
as convenções de contribuição, veja [`AGENTS.md`](../AGENTS.md) e [`CLAUDE.md`](../CLAUDE.md).

| Documento | Para quê |
|---|---|
| [`manual-qa.md`](manual-qa.md) | Checklist de QA manual por feature — rode antes de um release ou PR grande. |
| [`world-migration-v3.md`](world-migration-v3.md) | Roteiro para levar um mundo do Foundry 13 / PF1e 11 para o Foundry 14 / PF1e 12.1. |
| [`compendium-source-packing.md`](compendium-source-packing.md) | Fluxo de empacotamento dos compêndios: source JSON ↔ LevelDB (`npm run pack` / `unpack`). |
| [`class-implementation.md`](class-implementation.md) | Criação de classes PF1e: progressões, skills, changes, features, packing e QA. |
| [`pf1-buff-changes-reference.md`](pf1-buff-changes-reference.md) | Referência dos buff *changes* do PF1e ao escrever automações de técnica. |
| [`learning-mastery-chat-cards.md`](learning-mastery-chat-cards.md) | Como os testes de learn/mastery montam o card único (rolagem + progresso) e os fluxos de reroll / Action Point. |
| [`technique-model-reference.md`](technique-model-reference.md) | O que a técnica salva, o que é calculado e onde aparece na ficha e no browser. |
| [`technique-weapon-attacks.md`](technique-weapon-attacks.md) | Técnicas que rolam pela arma ou pelo ataque desarmado do ator. |
| [`weapon-attack-damage-type-selector.md`](weapon-attack-damage-type-selector.md) | Tipos de dano nas linhas de bônus dessas técnicas. |
| [`speed-rank-penalties.md`](speed-rank-penalties.md) | Como armadura e condições reduzem o Speed Rank. |
| [`compendium-weapons.md`](compendium-weapons.md) | Como acrescentar armas ao compêndio de equipamentos. |
| [`converted-class-classification.md`](converted-class-classification.md) | Classificação das classes convertidas. |
| [`technique-prerequisites-audit.md`](technique-prerequisites-audit.md) | Auditoria dos pré-requisitos das técnicas. |
| [`public-api.md`](public-api.md) | Superfície pública estável para módulos downstream consumirem learn/mastery sem importar ESM interno. |

## Históricos

Planos e revisões antigos. Descrevem o código de quando foram escritos, na maior parte para o PF1e 11.11, e
não valem como referência: [`speed-rank-penalties-plan.md`](speed-rank-penalties-plan.md),
[`speed-rank-penalties-review.md`](speed-rank-penalties-review.md),
[`rank-grants-plan.md`](rank-grants-plan.md),
[`pr-140-occupation-fixes-plan.md`](pr-140-occupation-fixes-plan.md),
[`weaponattack-extraattacks.md`](weaponattack-extraattacks.md) e tudo em `superpowers/`.

As notas históricas de implementação (como cada feature/refactor foi construído) ficam em
`dev-notes/` na raiz, que é **local e fora do versionamento** (`.gitignore`) — não aparecem em
clones novos.
