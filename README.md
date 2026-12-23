# Lumen

Mesa virtual de RPG que funciona com qualquer sistema. O Lumen não conhece nenhum sistema: cada um entra como um **pacote JSON** que diz como é a ficha, como os dados funcionam, quais são as condições, como é o combate e o que tem no compêndio.

## Onde usar

* **Site:** https://tikadegalinha.github.io/lumen/
* **Página de apresentação:** https://tikadegalinha.github.io/lumen/apresentacao/ (fica na pasta `apresentacao/`; o endereço do jogo e os convites não mudam)
* **Windows (.exe) e Android (.apk):** baixe em [Releases > Última versão](https://github.com/tikadegalinha/lumen/releases/tag/ultima-versao). Os dois abrem o site publicado, então se atualizam sozinhos. Sem internet, usam a última versão baixada.
* **iPhone e iPad:** abra o site no Safari, toque em Compartilhar e depois em **Adicionar à Tela de Início**.

Os apps são gerados pelo GitHub Actions (workflow *Apps*). Por enquanto ele só roda pelo botão *Run workflow*. Para o APK novo instalar por cima do antigo, a assinatura precisa ser sempre a mesma: o dono do repositório guarda a chave no segredo `ANDROID_KEYSTORE_B64` (Settings › Secrets and variables › Actions). Sem ele, cada APK sai com uma assinatura diferente.

## Como usar

Na primeira visita, o menu oferece uma **mesa de demonstração**: um combate pronto com um guia de cinco passos (link direto: `?demo`). Quem é novo vê só as abas Chat, Mapa e Fichas; as outras aparecem quando são usadas, no fim do guia ou pelo botão **Mais abas**.

Abra o site, escolha o pacote na aba **Pacotes** e crie personagens na aba **Personagens**.

* **Mesa:** arraste tokens, arraste o vazio para andar, roda do mouse para zoom. Atalhos: `V` mover, `R` régua, `T` token, `Delete` remove o token selecionado, `Esc` fecha a ficha.
* **Mapas com paredes:** em **Mapa › Importar mapa com paredes**, o mestre abre um arquivo Universal VTT (`.dd2vtt`, `.uvtt` ou `.df2vtt`, até 100×100 casas) e a imagem, as paredes, as portas e as luzes entram prontas. Janelas entram como portas abertas, que deixam ver através.
* **Chat:** `/r 1d20+5`, `/r 4d6kh3`, `/r 2d6!`, `/r 6d10>=7`, `/r d%`, `/r 4dF`, `/r 2d[0,1,1,2]`. Use `#` para dar nome: `/r 1d20+3 # Ataque`. Escolhendo um personagem em "falar como", dá para usar os campos da ficha: `/r 1d20+{mod_forca}`.
* **Som:** o botão 🔊 do topo abre músicas, ambientes e efeitos. Numa mesa online, todos ouvem o que o mestre toca, e cada pessoa ajusta ou silencia o volume só para si. Os sons ficam em `sons/`; `node scripts/gerar-sons.mjs` (com o ffmpeg instalado) gera tudo de novo.
* **Rolagem secreta:** numa mesa online, o botão **🔒 Secreta** (junto dos dados) manda as rolagens só para o mestre; as do mestre ficam só com ele. Vale também para fichas, atalhos, tabelas e ataques, até desligar. `/rs 1d20+5` faz uma só. Os outros aparelhos não recebem o resultado (num ataque, a vida do alvo muda para todos).
* **Aviso de vez:** numa mesa online, quando a vez no combate chega a você, o Lumen toca um sino, vibra e avisa na tela. O mestre é avisado na vez das criaturas quando outra pessoa passa a vez. Dá para desligar e testar no botão 🔊. O iPhone não deixa sites vibrarem, e com a tela apagada ou o Lumen fechado não há aviso.
* **Dados 3D:** os dados rolam pela mesa e todos veem o mesmo resultado cair. O botão **Dados 3D**, no chat, liga e desliga só no aparelho de cada um. Quem pede menos movimento no sistema começa com eles desligados.
* **Atalhos de rolagem:** o botão **★ Atalhos** (no chat ou na ficha) guarda em botões as rolagens que cada jogador mais usa, com dano se quiser. Ficam no personagem e vão com ele para a conta e para a mesa online; os de quem fala sem personagem ficam só no aparelho.
* **Ficha em PDF:** o botão **PDF** no topo da ficha baixa um arquivo para imprimir ou guardar, em qualquer sistema. O app de Android não salva arquivos: nele, abra o site no Chrome.
* **Subir de nível:** nos sistemas que têm nível, o botão no topo da ficha abre um guia: ele mostra o que a classe ganha, pede as escolhas, mostra o antes e o depois e só então muda a ficha. **Desfazer nível** volta a ficha e mantém o que você mudou depois.
* **Tela inicial:** o Lumen abre nela, com as últimas fichas e os caminhos principais. A opção **Abrir o Lumen nesta tela inicial**, no fim dela, faz o app abrir direto na mesa; o botão **Início** traz a tela de volta.
* **Atualizar:** o botão **↻ Atualizar** fica sempre no topo e na tela inicial. Ele acende quando sai uma versão nova, e só recarrega quando alguém toca nele. Fichas, mapa e conta ficam, e quem está numa mesa online volta para ela. Vale também para os apps de Windows e Android.

## Dados aceitos

| Notação | O que faz |
|---|---|
| `1d20+5` | d20 com modificador |
| `4d6kh3` / `2d20kl1` | manter os maiores / menores (`dh`, `dl` descartam) |
| `1d6!` / `2d10!>=9` | dados que explodem |
| `6d10>=7` / `6d10>=7f1` | parada de sucessos (com falhas que tiram sucesso) |
| `d%` / `1d100` | percentual |
| `4dF` | FATE |
| `2d[0,0,1,1,2,3]` | faces personalizadas |
| `1d20r1` | rola de novo uma vez quando sai 1 |

## Formato do pacote

Veja [`packs/exemplo-d20.json`](packs/exemplo-d20.json). Resumo:

* `id`, `nome`, `versao`, `autor`, `licenca`
* `dados`: rolagem padrão e regras de crítico (`"natural == 20"`)
* `grade`: tamanho da casa, unidade e regra de diagonal (`"1"`, `"1-2-1"` ou `"euclidiana"`)
* `ficha.atributos`: campos que o jogador preenche (`numero`, `texto`, `caixa`, `lista`)
* `ficha.campos`: valores calculados por fórmula (`floor((forca-10)/2)`) e recursos com máximo (`vida`). Um recurso começa cheio; use `inicial` para outro valor (ex.: `"inicial": 0` na vida temporária)
* `ficha.rolagens`: botões de rolagem da ficha
* `condicoes`, `combate`, `compendio` (`itens`, `magias`, `monstros`)

Funções nas fórmulas: `floor`, `ceil`, `round`, `abs`, `min`, `max`, `if(cond, a, b)`.

### Subida de nível (opcional)

A chave `nivel` liga o guia de subida de nível. Sem ela, o botão não aparece. Exemplos: `exemplo-d20.json` (o mais simples), `orc-3acoes.json`, `dnd5e-srd.json` (classes) e `fabula-ultima.json` (nível por classe).

* `campo`: o atributo que guarda o nível. `maximo`: o último nível. `fonte`: crédito mostrado no fim do guia
* `experiencia`: `{ campo, custo }` desconta pontos ao subir
* `classe` e `classes`: o atributo da classe e, por nome, `dado` (de vida), `niveis` (`{ "2": [{ nome, texto, mudancas, limites }] }`), `subclasse`, `tabela` e `magia` (`{ "Fúrias": { "1": 2, "3": 3 } }` quer dizer 2 até o nível 2 e 3 do nível 3 em diante)
* `multiclasse`: para sistemas em que cada classe tem o próprio nível
* `passos`: o que o guia pergunta, em ordem. Todos aceitam `titulo`, `texto`, `niveis` (só nesses), `niveis_por` (outra lista por classe) e `so` (`{ "especie": ["Elfo"] }`)

| `tipo` | O que faz |
|---|---|
| `texto` | só explica; com `campo` e `linha`, anota na ficha |
| `caracteristicas`, `subclasse`, `numeros` | mostram e anotam o que está em `classes` |
| `somar` | distribui `pontos` entre `campos`, com `valor`, `por_campo` e `limite` (número ou fórmula com `nivel`) |
| `anotar`, `linhas` | a pessoa escolhe ou escreve, e o texto vai para `campo` |
| `vida` | valor fixo, dado rolado ou digitado, mais o campo de `soma` |
| `classe`, `poder`, `dominio` | usam `multiclasse` e o compêndio |

O que o guia muda sozinho: o nível, os campos escolhidos e os recursos, que sobem o mesmo tanto que o máximo.

## Sugestões e erros

O menu principal tem **Sugestões e erros**. O botão abre um formulário já preenchido nas [issues](https://github.com/tikadegalinha/lumen/issues) deste repositório, com a etiqueta `ideia` ou `erro`.

## Galeria de sistemas

Quem criou um pacote envia pelo Lumen (**Galeria de sistemas › Compartilhar o meu sistema**), com uma conta do GitHub. O que está aprovado fica na pasta `galeria/` e aparece para todos.

1. O envio chega como uma issue com a etiqueta `sistema`. O workflow *Galeria* confere o arquivo na hora e responde ali mesmo com nome, licença, links e defeitos.
2. **Para aprovar**, o dono do repositório põe a etiqueta `publicar` na issue. O sistema entra na galeria em alguns minutos e a issue fecha sozinha.
3. **Para recusar**, basta fechar a issue. **Para tirar da galeria** algo já publicado, ponha a etiqueta `retirar` na mesma issue.

Só o dono do repositório consegue publicar. Uma versão nova precisa vir da mesma conta, e se o arquivo mudar depois da conferência ele não é publicado. As regras do que entra estão em `js/galeria-regras.js`.

## Login e mesas online

Sem configuração, o Lumen funciona só no aparelho. Para ligar o login (Google ou e-mail) e as mesas online:

1. No [Firebase Console](https://console.firebase.google.com), crie um projeto (o plano gratuito Spark basta).
2. Em **Authentication › Sign-in method**, ative **Google** e **E-mail/senha**. Em **Settings › Authorized domains**, adicione `tikadegalinha.github.io`.
3. Em **Firestore Database**, crie o banco. Em **Regras**, cole o conteúdo de `firestore.rules` e publique. Faça isso de novo sempre que esse arquivo mudar: o site não publica as regras sozinho.
4. Em **Configurações do projeto › Seus apps**, crie um app da Web e copie o objeto `firebaseConfig` para `js/firebase-config.js`, no lugar de `null`.

Na aba **Online**, cada pessoa entra com a conta. O mestre cria a mesa e manda o código de 6 letras ou o link de convite. Na mesa ficam ao vivo o mapa, os tokens, o combate, o chat, as rolagens e os sinais. Jogadores mexem só nos próprios tokens, não veem as ferramentas de mestre nem os tokens escondidos (os dados deles e das armadilhas escondidas só chegam ao mestre), usam o sistema que o mestre escolheu, mesmo que seja um pacote importado, e levam a ficha para a mesa com o botão **Levar**. `/w Nome mensagem` manda um sussurro, e o mestre pode **Entregar** um texto com imagem só para um jogador. Fora de uma mesa, fichas, bestiário, cenas e notas ficam salvos na conta.

No app de Android, entrar com Google pode não abrir (o Google bloqueia login dentro de apps embutidos); use e-mail e senha.

## Rodar no PC

Não precisa instalar nada além do Node.js 22 para os testes.

```
npm test          # testes do motor de dados, pacotes e grade
npm start         # abre um servidor em http://localhost:8080
npm run app:abrir # abre a versão Windows (Electron) no PC
```

### Testes das telas e das mesas online

Abrem o Lumen num navegador de verdade, com várias pessoas na mesma mesa. As mesas usam os emuladores do Firebase no próprio computador (projeto `demo-lumen`), nunca o banco real. Precisam de Node.js 22 e Java 21.

```
cd tests/navegador
npm ci
npm run preparar    # baixa o navegador (só na primeira vez)
npm test            # tudo
npm run test:telas  # só as telas, sem emulador nem Java
```

Os testes marcados com `pendente(` descrevem correções que ainda não entraram. Rode-os com `PENDENTES=1 npm test` e, quando a correção entrar, troque `pendente(` por `test(`.

## Licença do conteúdo

O Lumen não traz texto de sistemas comerciais. Os pacotes de exemplo usam só conteúdo original ou de licença aberta.
