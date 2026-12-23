# Levar um mundo do Foundry 13 para o 14 (naruto-d20 3.0)

Roteiro para levar um mundo do Foundry 13 / PF1e 11.11 / naruto-d20 2.x para o Foundry 14 / PF1e 12.1 /
naruto-d20 3.0. O mundo antigo não é alterado: a v14 abre uma cópia. Se algo der errado, apague a cópia
e recomece do passo 2.

Os comandos usam estes nomes. Ajuste as três linhas e rode tudo no mesmo terminal:

```bash
V13=~/foundrydata/Data       # pasta Data do Foundry 13
V14=~/foundrydatav14/Data    # pasta Data do Foundry 14
MUNDO=meu-mundo              # nome da pasta do mundo
```

Eles são para macOS e Linux. No Windows, copie as pastas pelo Explorador de Arquivos e guarde o backup em um
`.zip`: o que importa é o que cada passo copia e para onde.

## 1. Preparar

1. No Foundry 13, volte para a tela de setup e feche o servidor. Não jogue mais nesse mundo na v13: o
   que mudar lá depois da cópia não vai para a v14.
2. Feche também o servidor do Foundry 14.
3. Guarde um backup fora das pastas do Foundry:

   ```bash
   mkdir -p ~/backup-foundry && tar -czf ~/backup-foundry/$MUNDO-v13.tgz -C "$V13/worlds" "$MUNDO"
   ```

4. Instale na v14 o PF1e 12.1 e o naruto-d20 3.0, pela tela de setup, como diz o
   [README](../README.md#instalação). **O naruto-d20 precisa estar instalado antes da
   primeira abertura, e ligado no mundo da v13.** Ele contorna falhas da migração do PF1e 12.1. Sem ele, a maioria dos atores
   não é convertida, armas com crítico 20 deixam de dar crítico e algumas perícias personalizadas somem.

## 2. Copiar

1. **Mantenha o nome da pasta do mundo.** Mapas e retratos guardam o caminho `worlds/<nome>/...` e
   quebram se ela mudar.
2. Se a v14 já tem uma pasta com esse nome, de um teste antigo, tire-a do lugar. Não copie por cima.

   ```bash
   [ -e "$V14/worlds/$MUNDO" ] && mv "$V14/worlds/$MUNDO" ~/backup-foundry/$MUNDO-v14-$(date +%Y%m%d-%H%M%S)
   ```

3. Copie o mundo. Se o comando avisar que a pasta já existe, volte ao item anterior.

   ```bash
   [ -e "$V14/worlds/$MUNDO" ] && echo "A pasta já existe" || cp -R "$V13/worlds/$MUNDO" "$V14/worlds/$MUNDO"
   ```

4. Copie as imagens que o mundo usa e que ficam fora da pasta dele. Se você as guarda em pastas suas dentro
   de `Data`, copie essas pastas para o mesmo lugar na v14. Um mundo também pode usar imagens de um módulo
   ou de um sistema que não está na v14: elas aparecem quebradas, e o caminho no console (F12) diz qual
   pasta falta. Nesse caso copie só as imagens, sem instalar o módulo ou o sistema. Exemplo com um módulo:

   ```bash
   mkdir -p "$V14/modules/NOME-DO-MODULO"
   cp -R "$V13/modules/NOME-DO-MODULO/assets" "$V14/modules/NOME-DO-MODULO/"
   ```

## 3. Abrir pela primeira vez

1. Ligue o servidor do Foundry 14. Um mundo copiado com o servidor ligado pode não aparecer na lista.
2. Abra o mundo. No aviso **World Data Migration**, pode desmarcar o backup, que já foi feito, e clique
   em **Begin Migration**.
3. Entre como Gamemaster, sozinho. Os jogadores só entram depois do passo 4.
4. Espere. O PF1e mostra uma janela de progresso e, quando ela termina, o naruto-d20 ainda converte
   técnicas e perícias. Um mundo grande leva de dois a três minutos.
5. A migração acabou quando este comando, no console do navegador (F12), responder `2`:

   ```js
   game.settings.get("naruto-d20", "migrationVersion")
   ```

Se a página fechar ou recarregar no meio, abra o mundo de novo: a migração continua de onde parou. Se
aparecer um aviso permanente de que há documentos pendentes, recarregue a página uma vez. Se ele voltar,
não jogue nesse mundo e guarde o texto do aviso e do console.

Um aviso sobre **compêndios trancados** não impede o jogo: só os itens daquele compêndio do mundo ficaram
no formato antigo. Não arraste nada dele para uma ficha. Para convertê-lo, recomece do passo 2 com o
compêndio destrancado no mundo da v13.

## 4. Conferir

1. Antes de mudar qualquer coisa, volte para a tela de setup e compare os dois mundos.
   A ferramenta não vem na instalação pelo Foundry. Baixe o repositório em uma pasta fora do Foundry, com
   Git e Node 22 ou mais novo instalados:

   ```bash
   git clone https://github.com/joel-fmjr/naruto-d20.git ~/naruto-d20-ferramentas
   cd ~/naruto-d20-ferramentas && npm install
   node tools/compare-worlds.mjs "$V13/worlds/$MUNDO" "$V14/worlds/$MUNDO"
   ```

   O fim esperado é `Unexplained differences: 0`. A ferramenta só lê os dois mundos. Com `--explain` ela
   lista também as diferenças esperadas. Antes do resultado ela mostra o que não confere, como cenas,
   macros e os compêndios do próprio mundo: desses, abra alguns e olhe.
2. Abra o mundo e confira a ficha de cada jogador: PV, chakra, perícias, técnicas e armas.
3. Entre como jogador e use uma técnica, faça um ataque e descanse.
4. Abra uma cena com tokens e a ficha de um token.

## 5. Módulos de terceiros

Na primeira abertura o Foundry desliga os módulos que não declaram suporte à v14. Os dados que eles
gravaram continuam no mundo.

1. Instale as versões para v14 pela tela de setup.
2. Ligue um por vez em **Manage Modules**, com o passo 4 já feito, e recarregue a página.
3. Se algo quebrar, desligue o último que ligou. Um módulo sem versão para v14 fica desligado.

Páginas de diário criadas por um módulo que não está instalado, como o Calendaria, dão erro no console e
não abrem. Elas continuam gravadas no mundo.

## 6. O que muda e o que refazer

Se a comparação terminou em zero, nada do que ela confere em atores, itens e efeitos precisa ser recriado
à mão. O que aparece diferente:

- As perícias viraram itens na ficha. Graus e nomes são os mesmos.
- Atletismo passou a sofrer a penalidade de armadura.
- O multiplicador de carga do rank de força conta uma vez só. Quem tinha dois buffs de rank de força
  ativos carrega menos.
- Indefeso, Morrendo e Inconsciente não zeram mais a Destreza.

Fórmulas que já davam erro na v13 continuam dando na v14, como `a > b ? x : y` e `Roll(1,6)`. Escreva
`max(a - b, 0)` e `1d6`.

Fórmulas de ações, notas e macros que citam `@skills.ath` perdem esse bônus sem aviso: troque por
`@skills.athletics`. O mesmo vale para uma perícia personalizada cujo ID tinha espaço ou letra maiúscula. Os
IDs antigos do próprio PF1e, como `@skills.per`, continuam funcionando.

## Se precisar voltar

O mundo da v13 continua como estava. Feche a v14, abra a v13 e siga jogando. Nunca copie um mundo da v14
de volta para a v13.
