# NOOA Annotations

Escreva os exemplos junto da função TypeScript. A CLI em Go lê o contrato, executa os casos e gera diagramas Mermaid. Agentes recebem JSON. No VS Code, você pode executar os casos do arquivo. No Chrome, o painel mostra o que mudou no pull request e por que o autor escolheu aquela implementação.

[Baixar a versão para macOS Apple Silicon e a extensão do Chrome](https://github.com/thiagobutignon/nooa-annotations/releases/latest) · [Exemplo de telefone](examples/phone.ts) · [Guia para agentes](cmd/nooa/guide.md)

```ts
/**
 * @nooa
 * Function: sum(a: int, b: int): int
 * Description: Soma dois inteiros.
 * Tests: case(1, 1).expect(2), case(-3, 3).expect(0)
 * TLC: sum
 * Origin: ai
 * Alternatives: Operador nativo ou uma biblioteca de precisão arbitrária.
 * Reason: O operador + é suficiente para os pequenos inteiros deste domínio.
 */
export const sum = (a: number, b: number): number => a + b
```

## Login em React

Com Node.js 24, rode `npm ci --ignore-scripts` e `npm run login`. Abra [a tela local](http://127.0.0.1:4173) e clique em **Entrar com conta de teste**. Para testar tentativas inválidas, crie uma conta com dados fictícios, saia e informe uma senha incorreta três vezes. O bloqueio dura 30 segundos. A sessão expira após 15 minutos.

![Tela de login em React com fluxo de autenticação](docs/login.png)

| Arquivo | O que o NOOA executa |
| --- | --- |
| [Login.tsx](examples/login/Login.tsx) | Quatro casos da função usada pelo formulário para interpretar o status HTTP |
| [policy.ts](examples/login/policy.ts) | Oito casos e a regra `TLC: login` que compara 5 estados × 4 eventos com o modelo |
| [scenarios.ts](examples/login/scenarios.ts) | Oito cenários das rotas Hono, com credenciais aleatórias e relógio controlado |

Use `./dist/nooa verify examples/login` após instalar as ferramentas. O TLC verifica as transições abstratas de `loginStep`. As rotas, cookies e tempos são exercitados separadamente. Para testar a interface de ponta a ponta com o servidor rodando, configure `CHROME_BIN` para o Chromium ou Chrome for Testing e rode `node scripts/login.mjs`.

O servidor escuta apenas em loopback. Contas, bloqueios e sessões ficam em memória e são descartados ao reiniciar. A senha é processada com [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt) e sal aleatório. A sessão usa um identificador opaco em [cookie HttpOnly e SameSite Strict](https://hono.dev/docs/helpers/cookie), por HTTP local. O exemplo é para desenvolvimento, com dados fictícios. Mantenha senhas e tokens fora dos comentários, que aparecem na CLI e nos diffs.

## Gráfico interativo

O Go monta o grafo a partir dos casos. No VS Code, clique em **NOOA · Ver gráfico** sobre a função. No Chrome, abra o painel da extensão no PR. Selecione uma entrada no gráfico ou uma linha na tabela para destacar o caminho até a saída esperada. A legenda mostra o valor completo. O gráfico funciona sem Java e sem executar TypeScript.

<img src="docs/sum.png" alt="Gráfico da função sum com a entrada -3, 3 selecionada e saída esperada 0" width="420">

O número no nó TLC indica quantos pares o domínio contém. Em um projeto confiável, use os botões **Executar casos** e **Verificar com TLC** no painel do VS Code. O resultado da verificação aparece no resumo e abaixo da tabela. Uma divergência no modelo gera `model.status = "failed"`. Se faltar o JAR ou o TLC não conseguir concluir, o estado é `"error"` e os resultados dos casos continuam visíveis. No Chrome a leitura é estática.

## Primeiro uso

Em macOS ou Linux com Go 1.24+, Node.js 24, npm e Make, rode na raiz do projeto.

```sh
npm ci --ignore-scripts
make build
./dist/nooa scan examples
./dist/nooa test examples
./dist/nooa diagram examples
```

Para incluir o TLC, instale Java 21 e execute os dois comandos abaixo. O primeiro baixa o JAR oficial e confere seu SHA-256. Se já tiver o JAR, defina `TLA2TOOLS_JAR` com o caminho absoluto e pule o download.

```sh
make tlc
make verify
```

**Execute `test` e `verify` apenas em projetos confiáveis.** O Node importa os módulos e executa também o código no nível do arquivo. As ferramentas rodam com as permissões do usuário. Para inspecionar código desconhecido, use `scan`, `diff` ou `diagram`.

## CLI para agentes

```sh
./dist/nooa guide --json
./dist/nooa search --json "libphonenumber"
./dist/nooa scan --json examples
./dist/nooa verify --json examples
git diff -U30 | ./dist/nooa diff --json -
```

| Comando | Resultado |
| --- | --- |
| `guide` | Instruções para pesquisar, anotar e verificar uma implementação |
| `search` | Até dez candidatos com descrição, versão, data, licença e links da [API pública do npm](https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md#get-v1search) |
| `scan` | Lê os arquivos `.ts`, `.tsx` ou a entrada padrão com `-`. Confere campos, argumentos e exportação |
| `diff` | Lê um diff unificado pela entrada padrão e separa os lados `before` e `after` |
| `diagram` | Emite um grafo Mermaid das funções, casos, origens e modelos |
| `test` | Executa os casos em lote com um único processo Node |
| `verify` | Executa os casos e compara as funções com modelo ao operador TLA+ |

Para economizar tokens, o JSON padrão omite o grafo. Adicione `--graph` a `scan --json`, `diff --json`, `test --json` ou `verify --json` para receber `graph.inputs`, `graph.outputs` e `graph.routes`. A posição de cada entrada segue a ordem dos casos e sua rota aponta para o índice da saída esperada, a partir de zero.

Os relatórios de análise usam `functions`, `issues`, `command` e `ok`. Verifique `cases[].status` e `model.status` para saber o que foi executado. Sem execução, esses campos ficam ausentes. A CLI retorna 0 em caso de sucesso, 1 em falha de análise ou execução e 2 para comando desconhecido ou falha de saída. Logs dos módulos vão para stderr.

### Antes de criar uma regex

Peça ao agente que procure alternativas com `nooa search` antes de implementar. Somente esse comando envia termos de busca ao npm. Use termos públicos. A ordem dos resultados vem do registro. O agente precisa consultar a documentação, considerar as dependências existentes e justificar a decisão. A CLI não instala bibliotecas nem chama um modelo de IA.

Em [phone.ts](examples/phone.ts), um telefone canadense e um americano começam com `+1`. O exemplo usa [libphonenumber-js/max](https://github.com/catamphetamine/libphonenumber-js#strictness) com `extract: false`, `country === 'US'` e `isValid()`. A biblioteca classifica faixas de numeração. [Só uma verificação adicional confirma que uma linha está ativa](https://github.com/google/libphonenumber/blob/master/FAQ.md#what-does-it-mean-for-a-phone-number-to-be-valid).

- `Origin` aceita `ai`, `human` ou `library <import>`. Use `library` quando a biblioteca fornece a lógica principal, inclusive se a IA escreveu o código de integração.
- `Alternatives` e `Reason` são obrigatórios. Para bibliotecas, inclua `Source` com HTTPS. O campo `importVisible` indica se a leitura textual encontrou um import direto com aquele caminho no arquivo ou trecho. A autoria é declarada. Encontrar o import também não garante que a função o utiliza.
- Use um bloco JSDoc com `@nooa` em linha própria acima de `export const nome = (...)` ou `export function nome(...)`. Os casos aceitam escalares JSON dos tipos `int`, `number`, `string` e `boolean`. `int` corresponde a um inteiro seguro do JavaScript. Para casos em linhas diferentes, dispense a vírgula.
- O leitor reconhece um subconjunto textual de TypeScript. Prefira parâmetros simples e exports nomeados. Strings com exemplos de JSDoc podem gerar falsos positivos. Não há verificação geral de tipos. Para `.ts`, use sintaxe TypeScript que o Node consiga carregar diretamente. A execução de `.tsx` usa o pacote `tsx` instalado no projeto. Separe componentes React do ponto de entrada que acessa o DOM, pois os casos rodam em Node.

## O que o TLC verifica

A linha opcional `TLC: sum` seleciona uma [regra independente em Go](internal/contract/model.go) que gera `Expected(a, b) == a + b` em TLA+. As regras disponíveis são `sum`, `distance`, `difference`, `product`, `min` e `max`. O intervalo padrão é `[-3..3]`. Para mudar o domínio, use por exemplo `TLC: distance [-4..4]` como em [review.ts](examples/review.ts). Sem a linha, os casos e o gráfico continuam disponíveis.

Para `[-3..3]`, o Node executa a função nas 49 combinações. Go escreve um módulo temporário com uma tripla por observação, uma configuração `.cfg` e inicia o [TLC](https://github.com/tlaplus/tlaplus/releases). Este é o modelo gerado, aqui reduzido a duas observações para facilitar a leitura.

```tla
---- MODULE NooaCheck ----
EXTENDS Integers
Expected(a, b) == a + b
VARIABLE sample
Samples == {<<1, 1, 2>>, <<-3, 3, 0>>}
Init == sample \in Samples
Next == UNCHANGED sample
Conforms == sample[3] = Expected(sample[1], sample[2])
====
```

```text
INIT Init
NEXT Next
INVARIANT Conforms
```

Cada tripla é um estado inicial. A transição mantém o estado. O invariante compara o resultado observado à especificação em todos esses estados. Se a implementação retornar zero quando `a === 2`, os três casos de [sum.ts](examples/sum.ts) ainda passam. O TLC aponta, por exemplo, `<<2, -3, 0>>`, pois o resultado deveria ser −1.

A garantia cobre as observações do domínio finito escolhido. Ela não prova correção para todos os números, pureza ou efeitos colaterais. Veja [Model Checking TLA+ Specifications](https://lamport.azurewebsites.net/pubs/yuanyu-model-checking.pdf) e o [exemplo DieHard](https://github.com/tlaplus/Examples/tree/master/specifications/DieHard).

Para as regras aritméticas, o modelo aceita duas entradas `int`, resultado inteiro entre −2147483647 e 2147483647 e até 64 valores por eixo entre −10000 e 10000. Os arquivos gerados são removidos ao final da execução. Para especificações próprias, a sintaxe antiga `TLA+/TLC: models/Custom.tla [-3..3]` continua aceita com um módulo autônomo relativo ao arquivo TypeScript, que define `Expected(a,b)`. Os exemplos anotados substituem a escrita de testes individuais nesses casos. Integrações, efeitos e cenários complexos ainda precisam de cobertura própria.

## Extensões

### VS Code

Instale o arquivo `.vsix` da [versão publicada](https://github.com/thiagobutignon/nooa-annotations/releases/latest) em **Extensions → Install from VSIX**. Para gerar o pacote na arquitetura local, rode `make package`. O VSIX inclui o binário Go.

Abra [sum.ts](examples/sum.ts) e clique no CodeLens **NOOA · Ver gráfico** para ver o contrato ou em **Executar casos do arquivo**. Também há comandos na paleta e o snippet `nooa`. A análise lê o buffer atual. A execução exige o arquivo salvo, um workspace confiável e Node no PATH do editor. Para verificar modelos, disponibilize Java e o JAR em `.tools/tla2tools.jar`. A CLI procura as ferramentas na pasta de execução e na raiz do repositório do arquivo, inclusive ao abrir um `.ts` avulso. O caminho explícito em `TLA2TOOLS_JAR` tem prioridade.

### Chrome e GitHub

Extraia `nooa-chrome.zip`. Em `chrome://extensions`, ative o modo do desenvolvedor e use **Carregar sem compactação**. Se compilou com `make build`, selecione diretamente `extensions/chrome`. Abra um PR em github.com e clique no ícone do NOOA.

O [painel lateral](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) lê o `.diff` usando a sessão do GitHub e executa o parser Go em WebAssembly localmente. A extensão pede acesso ao GitHub e ao host de redirecionamento do diff. O código do PR nunca é importado. A comparação cobre blocos completos visíveis nos trechos recebidos. Se faltar contexto, o diff for privado ou a sessão impedir a leitura, cole a saída de `git diff -U30 origin/main...HEAD`. Confira os resultados da execução na aba **Checks** do PR.

<img src="docs/chrome.png" alt="Painel NOOA mostrando os cinco casos de telefone e a biblioteca escolhida em um PR simulado" width="360">

## Desenvolvimento e desempenho

```sh
make test
TEST_TLC=1 make test
go test -bench=. -benchmem ./internal/contract
make package
```

Os testes de integração da ferramenta cobrem erros de anotação, resultados incorretos, exceções, diffs e o contraexemplo do TLC. Para testar o Chrome com uma resposta simulada, configure `CHROME_BIN` para o executável do Chromium ou Chrome for Testing e rode `node scripts/chrome.mjs`. Para o VS Code, use `code --extensionDevelopmentPath="$PWD/extensions/vscode" --extensionTestsPath="$PWD/scripts/vscode.cjs" "$PWD"` em um workspace confiável.

Na versão 0.1.0 em um Apple M4 Pro, com os dois exemplos originais, a mediana de oito execuções de `./dist/nooa <comando> --json examples` foi 4,1 ms para `scan`, 3,7 ms para `diagram`, 74 ms para `test` e 319 ms para `verify`. Os tempos incluem a inicialização dos processos. Estes números medem apenas esta pequena amostra local.
