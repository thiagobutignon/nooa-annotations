# NOOA Annotations

Digite `nooa` em um arquivo TypeScript. Use o CodeLens **NOOA · Ver gráfico** para explorar o caminho entre entradas e saídas esperadas. A regra opcional `TLC: sum` gera o modelo automaticamente. Execute os casos somente em projetos confiáveis
com Node.js 24 no PATH. Para TLC, configure também Java e TLA2TOOLS_JAR.

[Exemplos e instruções](https://github.com/thiagobutignon/nooa-annotations)

Em arquivos TSX, digite `nooa-react` acima de um componente sem parâmetros.
Com as dependências do projeto e o Chromium instalados, clique em **E2E** para ver as etapas, falhas e linhas mapeadas pelo V8. A opção **Todos + TLC** inclui o arquivo indicado por `Policy`.

Clique em **Unitários** para executar apenas as funções comuns, em **Integração** para `Suite: integration` ou em **E2E** para os componentes. Marque **Medir cobertura** no painel antes de executar para ver linhas, funções, ramos e instruções do arquivo. A ferramenta usa `istanbul-lib-coverage`, `istanbul-lib-instrument` e `esbuild` do projeto.
