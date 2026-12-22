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
| [Login.tsx](examples/login/Login.tsx) | 26 cenários do componente no Chromium e quatro casos da função que interpreta o status HTTP |
| [policy.ts](examples/login/policy.ts) | Oito casos e a regra `TLC: login` que compara 5 estados × 4 eventos com o modelo |
| [scenarios.ts](examples/login/scenarios.ts) | Oito cenários das rotas Hono, com credenciais aleatórias e relógio controlado |

### Suítes e cobertura

Em um workspace confiável, abra `Login.tsx` no VS Code. Clique em **▶ Unitários** sobre `loginView` ou **▶ E2E** sobre `Login`. No painel, marque **Medir cobertura** e escolha a suíte. O comando **NOOA: Medir cobertura de todos os casos do arquivo** executa todas as suítes daquele arquivo. Para incluir a API e a política no mesmo relatório, passe a pasta à CLI.

| Comando | Casos em `examples/login` | Execução |
| --- | ---: | --- |
| `./dist/nooa test examples/login` | 12 | Unitários em Node, sem abrir o Chromium |
| `./dist/nooa test --integration examples/login` | 8 | Rotas da API Hono em memória |
| `./dist/nooa test --e2e examples/login` | 26 | React no Chromium com API local isolada e simulações de falhas |
| `./dist/nooa test --all examples/login` | 46 | Todas as suítes |
| `./dist/nooa verify examples/login` | 46 | Todas as suítes e 20 transições de `loginStep` no TLC |

A partir da versão 0.6, `test` usa `--unit` por padrão. Use `--all` para manter o comportamento anterior. Cada `Function` pertence à suíte unitária, salvo quando declara `Suite: integration`, como em [scenarios.ts](examples/login/scenarios.ts). Cada `Component` pertence à suíte E2E. A seleção ocorre antes de importar os módulos. Uma suíte vazia gera erro. `verify` aceita os mesmos filtros e segue `Policy` ao executar todas as suítes.

```sh
./dist/nooa test --unit --coverage examples/login
./dist/nooa test --all --coverage --json --graph examples/login > dist/login-coverage.json
```

Com `--coverage`, o Istanbul instrumenta os arquivos `.ts` e `.tsx` selecionados antes da compilação. O projeto precisa de `istanbul-lib-instrument`, `istanbul-lib-coverage`, `esbuild` e Node.js 24. A leitura de um diretório inclui arquivos sem anotações, inclusive os auxiliares de teste, e contabiliza arquivos nunca carregados com zero execuções. Declarações `.d.ts`, dependências e pastas de saída são ignoradas. Ao selecionar apenas um arquivo, a cobertura fica restrita a ele.

O JSON retorna `coverage.lines`, `coverage.functions`, `coverage.branches` e `coverage.statements` com `covered`, `total` e `percent`. Uma métrica sem itens tem porcentagem nula. Abra cada arquivo no painel para ver as linhas ausentes (`coverage.files[].missed`). A coleta inclui casos com falha e termina antes das amostras extras do TLC. O percentual mede código exercitado e a contagem de aprovações mede as expectativas satisfeitas.

Os cenários E2E montam o componente com uma fixture, sem iniciar a demonstração. O teste adicional do aplicativo compilado usa `npm run login` e, em outro terminal, `node scripts/login.mjs`. Esse teste externo não entra no relatório das anotações.

Na CI, as etapas de unidade, integração e E2E geram relatórios separados. O resumo combinado usa a união dos contadores, sem somar porcentagens. No Chrome, use **Abrir relatório** com `nooa-unit.json`, `nooa-integration.json`, `nooa-e2e.json` ou `nooa-report.json` extraído do artefato da execução. O resumo do GitHub Actions mede também a cobertura de instruções da CLI Go com `go build -cover` e os contadores gerados ao executar o binário.

Após `npm ci --ignore-scripts`, use `npm run test:unit`, `npm run test:integration`, `npm run test:e2e` ou `npm run test:coverage` para os exemplos. `npm test` continua validando a ferramenta completa, incluindo a integração com o navegador.

### Tempo de execução

No VS Code, acompanhe o cronômetro na barra de status. Ao executar pelo painel, o tempo também aparece ao lado dos botões. O resumo mostra o total da CLI. O gráfico React destaca os três cenários mais demorados e abre cada um pelo número. O Chrome exibe os mesmos dados ao importar um relatório. A leitura estática de um diff não tem tempos de teste.

A CLI escreve tempos em cada caso e no fim de `test` e `verify`. No JSON, `durationMs` mede tempo decorrido em milissegundos com relógio monotônico. A duração do relatório inclui leitura, Node, navegador e, em `verify`, o TLC, até a preparação da saída. Cada contrato inclui sua preparação e seus casos. A execução do Java fica separada em `model.durationMs`. O campo `setupMs` no componente mede a preparação até abrir o Chromium. As durações individuais incluem abrir e fechar a página, API, interações e coleta de cobertura. O relógio virtual de `advance` não altera as medições.

Os cenários de cada componente usam até quatro contextos simultâneos por padrão, limitados pela disponibilidade de CPUs e pelo número de cenários. O relatório conserva a ordem das anotações. Como os tempos se sobrepõem, somar os casos pode exceder o total. O navegador é compartilhado dentro do componente. Cada cenário recebe seu próprio contexto, porta, relógio e fixture. Evite estado global na fixture. As funções comuns continuam sequenciais.

```sh
NOOA_WORKERS=1 ./dist/nooa test --e2e examples/login/Login.tsx
NOOA_WORKERS=4 ./dist/nooa test --e2e examples/login/Login.tsx
./dist/nooa verify --json --graph examples > dist/nooa-report.json
```

`NOOA_WORKERS` aceita de 1 a 16. Compare as execuções na mesma máquina com os mesmos casos e resultados. Uma expectativa de tela ausente pode esperar até quatro segundos. O teste de 1.000 somas em `scripts/cli.test.mjs` mede um lote aritmético com inicialização da CLI e leitura do JSON. Cenários com Chromium, sessões HTTP e TLC têm custos próprios.

O resumo do GitHub Actions lista as durações por contrato e os cinco casos mais demorados. Os testes da ferramenta reutilizam os relatórios das suítes na mesma execução da CI. Instalação, compilação e testes da ferramenta também contam no tempo total do job.

### Cenários no próprio componente

Digite `nooa-react` no VS Code ou use um bloco como este acima de um componente exportado por nome, sem props obrigatórias.

```tsx
/**
 * @nooa
 * Component: Greeting
 * Description: Mostra uma saudação ao clicar.
 * Tests:
 *   render().expectEnabled("Olá")
 *   click("Olá").expectVisible("Boas-vindas!")
 * Origin: ai
 * Alternatives: Teste separado com Playwright.
 * Reason: O comportamento fica junto do componente.
 */
export function Greeting() {
  const [open, setOpen] = React.useState(false)
  return <button onClick={() => setOpen(true)}>{open ? 'Boas-vindas!' : 'Olá'}</button>
}
```

Importe React no arquivo. A CLI usa as dependências do projeto. Para usar em outro app React com `react-dom`, instale `esbuild`, `@testing-library/react`, `@testing-library/dom`, `playwright-core`, `@jridgewell/trace-mapping` e, para acessibilidade, `axe-core`. Instale o Chromium com `npx playwright-core install chromium --only-shell` ou aponte `CHROME_BIN` para seu executável.

Cada linha de `Tests` define um cenário isolado com até 32 passos e uma expectativa final. A CLI compila o componente com esbuild. O React Testing Library monta a árvore em um Chromium controlado pelo Playwright. Cada cenário recebe um contexto de navegador, uma porta local e uma instância nova da API. Use apenas dados fictícios.

| Passos | Comportamento |
| --- | --- |
| `render()`, `click("Entrar")`, `reload()` | A montagem inicial é automática. O clique usa o nome acessível exato de um botão. A recarga mantém o contexto |
| `submit("invalidUser").repeat(3)` | Envia o perfil definido pela fixture três vezes no total. A repetição aceita de 2 a 10 envios |
| `expectVisible("Texto")`, `expectEnabled("Entrar")`, `expectDisabled("Entrar")` | Verifica texto exato ou estado do botão |
| `expectValidation("email")`, `expectType("password", "text")` | Verifica o campo pelo ID, incluindo foco e validade nativa no primeiro caso |
| `mock("/api/login", 500)`, `offline("/api/login")`, `hold("/api/login")`, `release()` | Simula resposta com JSON vazio, falha de rede ou pausa uma requisição até a liberação |
| `expectStatus("/api/login", 401)`, `expectCalls("/api/login", 1)` | Confere o último status ou conta requisições do navegador pelo caminho |
| `expectCookie("nooa_session")`, `advance(31000)` | Confere presença, HttpOnly e SameSite Strict. Avança o relógio do navegador e da fixture em milissegundos |
| `mobile().expectNoOverflow()` | Testa largura de 375 px e ausência de rolagem horizontal |
| `expectAccessible()`, `expectSnapshot("Entrar", "- button \"Entrar\"")` | Executa axe no estado atual ou compara a representação ARIA do botão |

Para testar uma API, use `Fixture: ./fixture.ts`. A [fixture do login](examples/login/fixture.ts) exporta o caminho opcional `style` e `setup(origin)`, que devolve os métodos opcionais `handle(req, res)`, `ready(page)`, `advance(ms)` e `submit(page, perfil)`. Este último prepara dados efêmeros sem colocar senhas ou tokens nos comentários. `Policy: ./policy.ts` associa uma função com regra TLC ao comando `verify`.

Sem `--coverage`, o campo `functions[].coverage` de cada componente mostra quantas linhas do TSX receberam ao menos uma execução em posições mapeadas do V8 e lista as linhas ausentes em `missed`. Uma linha pode conter vários caminhos. Mesmo com todas as linhas exercitadas, uma asserção pode falhar. Essa medição rápida do V8 usa posições do mapa de código do navegador. A medição do Istanbul usa as instruções do TypeScript original, com outra contagem de linhas. A CLI cobre estes cenários sem precisar de Jest. Mantenha os testes existentes de outros comportamentos até demonstrar cobertura equivalente.

O servidor escuta apenas em loopback. Contas, bloqueios e sessões ficam em memória e são descartados ao reiniciar. A senha é processada com [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt) e sal aleatório. A sessão usa um identificador opaco em [cookie HttpOnly e SameSite Strict](https://hono.dev/docs/helpers/cookie), por HTTP local. O exemplo é para desenvolvimento, com dados fictícios. Mantenha senhas e tokens fora dos comentários, que aparecem na CLI e nos diffs.

## Gráfico interativo

O Go monta o grafo a partir dos casos. No VS Code, clique em **NOOA · Ver gráfico** sobre a função. No Chrome, abra o painel da extensão no PR. Selecione uma entrada no gráfico ou uma linha na tabela para destacar o caminho até a saída esperada. A legenda mostra o valor completo. O gráfico funciona sem Java e sem executar TypeScript.

<img src="docs/sum.png" alt="Gráfico da função sum com a entrada -3, 3 selecionada e saída esperada 0" width="420">

O número no nó TLC indica quantos pares o domínio contém. Em um projeto confiável, use os botões **Unitários** e **Todos + TLC** no painel do VS Code. O resultado da verificação aparece no resumo e abaixo da tabela. Uma divergência no modelo gera `model.status = "failed"`. Se faltar o JAR ou o TLC não conseguir concluir, o estado é `"error"` e os resultados dos casos continuam visíveis. No Chrome a leitura do diff é estática.

## Primeiro uso

Em macOS ou Linux com Go 1.24+, Node.js 24, npm e Make, rode na raiz do projeto.

```sh
npm ci --ignore-scripts
npx playwright-core install chromium --only-shell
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
| `test` | Executa unitários por padrão. Aceita `--integration`, `--e2e`, `--all` e `--coverage` |
| `verify` | Executa os casos e compara as funções com modelo ao operador TLA+ |

Para economizar tokens, o JSON padrão omite o grafo. Adicione `--graph` a `scan --json`, `diff --json`, `test --json` ou `verify --json` para receber `graph.inputs`, `graph.outputs` e `graph.routes`. A posição de cada entrada segue a ordem dos casos e sua rota aponta para o índice da saída esperada, a partir de zero.

Os relatórios de análise usam `functions`, `issues`, `command` e `ok`. Verifique `cases[].status` e `model.status` para saber o que foi executado. Sem execução, esses campos ficam ausentes. A CLI retorna 0 em caso de sucesso, 1 em falha de análise ou execução e 2 para comando desconhecido ou falha de saída. Logs dos módulos vão para stderr.

### Antes de criar uma regex

Peça ao agente que procure alternativas com `nooa search` antes de implementar. Somente esse comando envia termos de busca ao npm. Use termos públicos. A ordem dos resultados vem do registro. O agente precisa consultar a documentação, considerar as dependências existentes e justificar a decisão. A CLI não instala bibliotecas nem chama um modelo de IA.

Em [phone.ts](examples/phone.ts), um telefone canadense e um americano começam com `+1`. O exemplo usa [libphonenumber-js/max](https://github.com/catamphetamine/libphonenumber-js#strictness) com `extract: false`, `country === 'US'` e `isValid()`. A biblioteca classifica faixas de numeração. [Só uma verificação adicional confirma que uma linha está ativa](https://github.com/google/libphonenumber/blob/master/FAQ.md#what-does-it-mean-for-a-phone-number-to-be-valid).

- `Origin` aceita `ai`, `human` ou `library <import>`. Use `library` quando a biblioteca fornece a lógica principal, inclusive se a IA escreveu o código de integração.
- `Alternatives` e `Reason` são obrigatórios. Para bibliotecas, inclua `Source` com HTTPS. O campo `importVisible` indica se a leitura textual encontrou um import direto com aquele caminho no arquivo ou trecho. A autoria é declarada. Encontrar o import também não garante que a função o utiliza.
- Use um bloco JSDoc com `@nooa` em linha própria acima de `export const nome = (...)` ou `export function nome(...)`. Os casos aceitam escalares JSON dos tipos `int`, `number`, `string` e `boolean`. `int` corresponde a um inteiro seguro do JavaScript. Para casos em linhas diferentes, dispense a vírgula.
- O leitor reconhece um subconjunto textual de TypeScript. Prefira parâmetros simples e exports nomeados. Strings com exemplos de JSDoc podem gerar falsos positivos. Não há verificação geral de tipos. Para `.ts`, use sintaxe TypeScript que o Node consiga carregar diretamente. Funções anotadas em `.tsx` usam o pacote `tsx` instalado no projeto e precisam ser importáveis em Node. Componentes usam o navegador.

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

### Windows

Baixe o artefato `nooa-windows` de uma execução de **Windows extensions** na aba **Actions** e extraia o ZIP. No VS Code, consulte a arquitetura em **Ajuda → Sobre**. Em **Extensões → … → Instalar do VSIX**, escolha `nooa-win32-x64.vsix` para x64 ou `nooa-win32-arm64.vsix` para ARM64. Recarregue a janela se solicitado. Para executar os casos, instale Node.js 24 e reabra o VS Code.

Para o Chrome, extraia também `nooa-chrome.zip` em uma pasta permanente. Em `chrome://extensions`, ative **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta que contém `manifest.json`. O mesmo pacote funciona em x64 e ARM64.

Para gerar esses arquivos no macOS ou Linux, rode `npm ci --ignore-scripts` e `make package-windows`. Os dois VSIX, o ZIP do Chrome e `SHA256SUMS` ficam em `dist/windows/`.

### VS Code

Instale o arquivo `.vsix` da [versão publicada](https://github.com/thiagobutignon/nooa-annotations/releases/latest) em **Extensions → Install from VSIX**. Para gerar o pacote na arquitetura local, rode `make package`. O VSIX inclui o binário Go.

Abra [sum.ts](examples/sum.ts) e clique no CodeLens **NOOA · Ver gráfico** para ver o contrato ou em **Unitários**. Também há comandos na paleta e o snippet `nooa`. A análise lê o buffer atual. A execução exige o arquivo salvo, um workspace confiável e Node no PATH do editor. Para verificar modelos, disponibilize Java e o JAR em `.tools/tla2tools.jar`. A CLI procura as ferramentas na pasta de execução e na raiz do repositório do arquivo, inclusive ao abrir um `.ts` avulso. O caminho explícito em `TLA2TOOLS_JAR` tem prioridade.

### Chrome e GitHub

Extraia `nooa-chrome.zip`. Em `chrome://extensions`, ative o modo do desenvolvedor e use **Carregar sem compactação**. Se compilou com `make build`, selecione diretamente `extensions/chrome`. Abra um PR em github.com e clique no ícone do NOOA.

O [painel lateral](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) lê o `.diff` usando a sessão do GitHub e executa o parser Go em WebAssembly localmente. A extensão pede acesso ao GitHub e ao host de redirecionamento do diff. O código do PR nunca é importado. A comparação cobre blocos completos visíveis nos trechos recebidos. Se faltar contexto, o diff for privado ou a sessão impedir a leitura, cole a saída de `git diff -U30 origin/main...HEAD`. Na aba **Checks** do PR, abra o resumo da execução e baixe o artefato `nooa-report`. Extraia o JSON e clique em **Abrir relatório** na extensão. O painel mostra o resultado importado em separado, sem atestar que pertence à revisão ativa. Compare a revisão informada com a execução do GitHub. Para voltar ao diff, clique em **Ler PR ativo**.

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
