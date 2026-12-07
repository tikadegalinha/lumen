# Lumen

Mesa virtual de RPG que funciona com qualquer sistema. O Lumen não conhece nenhum sistema: cada um entra como um **pacote JSON** que diz como é a ficha, como os dados funcionam, quais são as condições, como é o combate e o que tem no compêndio.

## Como usar

Abra o site, escolha o pacote na aba **Pacotes** e crie personagens na aba **Personagens**.

* **Mesa:** arraste tokens, arraste o vazio para andar, roda do mouse para zoom. Atalhos: `V` mover, `R` régua, `T` token, `Delete` remove o token selecionado, `Esc` fecha a ficha.
* **Chat:** `/r 1d20+5`, `/r 4d6kh3`, `/r 2d6!`, `/r 6d10>=7`, `/r d%`, `/r 4dF`, `/r 2d[0,1,1,2]`. Use `#` para dar nome: `/r 1d20+3 # Ataque`. Escolhendo um personagem em "falar como", dá para usar os campos da ficha: `/r 1d20+{mod_forca}`.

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
* `ficha.campos`: valores calculados por fórmula (`floor((forca-10)/2)`) e recursos com máximo (`vida`)
* `ficha.rolagens`: botões de rolagem da ficha
* `condicoes`, `combate`, `compendio` (`itens`, `magias`, `monstros`)

Funções nas fórmulas: `floor`, `ceil`, `round`, `abs`, `min`, `max`, `if(cond, a, b)`.

## Rodar no PC

Não precisa instalar nada além do Node.js 22 para os testes.

```
npm test          # testes do motor de dados, pacotes e grade
npm start         # abre um servidor em http://localhost:8080
```

## Licença do conteúdo

O Lumen não traz texto de sistemas comerciais. Os pacotes de exemplo usam só conteúdo original ou de licença aberta.
