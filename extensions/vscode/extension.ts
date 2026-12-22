import * as vscode from 'vscode'
import { execFile } from 'node:child_process'
import { dirname } from 'node:path'

type Action = 'scan' | 'test' | 'verify'
interface Report {
  functions: { line: number, origin: string, cases: unknown[], model?: object, policy?: string, component?: boolean }[]
  issues: { file: string, line: number, message: string }[]
}

export function activate(context: vscode.ExtensionContext) {
  const diagnostics = vscode.languages.createDiagnosticCollection('nooa')
  const exe = context.asAbsolutePath('bin/nooa')
  const assets = vscode.Uri.joinPath(context.extensionUri, 'ui')

  function run(doc: vscode.TextDocument, action: Action, token?: vscode.CancellationToken) {
    const dir = vscode.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath ?? dirname(doc.fileName)
    return new Promise<Report>((resolve, reject) => {
      const args = [action, '--json', ...(token ? [] : ['--graph']), action === 'scan' ? '-' : doc.fileName]
      const child = execFile(exe, args, { cwd: dir, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
        cancel?.dispose()
        if (token?.isCancellationRequested) return resolve({functions: [], issues: []})
        if (error && error.code !== 1) return reject(error)
        try {
          resolve(JSON.parse(stdout))
        } catch {
          reject(Error(stderr || 'Saída inválida da CLI NOOA'))
        }
      })
      const cancel = token?.onCancellationRequested(() => child.kill())
      child.stdin?.on('error', () => child.kill())
      child.stdin?.end(action === 'scan' ? doc.getText() : '')
    })
  }

  function mark(doc: vscode.TextDocument, report: Report) {
    diagnostics.set(doc.uri, report.issues.map(issue => {
      const related = issue.file !== '-' && issue.file !== doc.fileName
      const line = related ? 0 : Math.min(doc.lineCount, Math.max(1, issue.line)) - 1
      const diagnostic = new vscode.Diagnostic(doc.lineAt(line).range, related ? issue.file + ':' + issue.line + ' · ' + issue.message : issue.message, vscode.DiagnosticSeverity.Error)
      diagnostic.source = 'nooa'
      return diagnostic
    }))
  }

  const provider = vscode.languages.registerCodeLensProvider([{ language: 'typescript', scheme: 'file' }, {language: 'typescriptreact', scheme: 'file'}], {
    async provideCodeLenses(doc, token) {
      const version = doc.version
      if (!doc.getText().includes('@nooa')) {
        diagnostics.delete(doc.uri)
        return []
      }
      const report = await run(doc, 'scan', token)
      if (token.isCancellationRequested || version !== doc.version) return []
      mark(doc, report)
      return report.functions.flatMap(f => {
        const range = doc.lineAt(f.line - 1).range
        const title = ['NOOA · Ver gráfico', f.origin, f.cases.length + (f.component ? ' cenários React' : ' casos'), ...(f.model || f.policy ? ['TLC'] : [])].join(' · ')
        const lenses = [new vscode.CodeLens(range, { title, command: 'nooa.show', arguments: [doc.uri, f.line] })]
        if (vscode.workspace.isTrusted) {
          lenses.push(new vscode.CodeLens(range, {
            title: '▶ Executar casos do arquivo', command: 'nooa.test', arguments: [doc.uri]
          }))
          if (f.model || f.policy) lenses.push(new vscode.CodeLens(range, {
            title: '▶ Verificar com TLC', command: 'nooa.verify', arguments: [doc.uri]
          }))
        }
        return lenses
      })
    }
  })

  async function show(action: Action, uri?: vscode.Uri, line?: number, current?: vscode.WebviewPanel) {
    try {
      const doc = uri ? await vscode.workspace.openTextDocument(uri) : vscode.window.activeTextEditor?.document
      if (!doc || doc.uri.scheme !== 'file' || !/\.tsx?$/.test(doc.fileName)) throw Error('Abra um arquivo .ts ou .tsx.')
      if (action !== 'scan') {
        if (!vscode.workspace.isTrusted) throw Error('Execução desativada em workspace restrito.')
        if (doc.isDirty) throw Error('Salve o arquivo antes de executar os casos.')
      }
      const version = doc.version
      const report = await vscode.window.withProgress({location: vscode.ProgressLocation.Window, title: 'NOOA · ' + action},
        async progress => {
          if (action === 'scan') return run(doc, action)
          let target = current
          const disposed = current?.onDidDispose(() => { target = undefined })
          const start = performance.now()
          const tick = () => {
            const ms = performance.now() - start
            progress.report({message: (ms / 1000).toFixed(1).replace('.', ',') + ' s'})
            void target?.webview.postMessage({type: 'progress', ms})
          }
          tick()
          const clock = setInterval(tick, 250)
          try {
            return await run(doc, action)
          } finally {
            clearInterval(clock)
            disposed?.dispose()
            void target?.webview.postMessage({type: 'progress'})
          }
        })
      if (doc.version !== version) throw Error('O documento mudou. Execute novamente.')
      mark(doc, report)
      const panel = current ?? vscode.window.createWebviewPanel('nooa', 'NOOA · ' + action, vscode.ViewColumn.Beside,
        {enableScripts: true, localResourceRoots: [assets]})
      panel.title = 'NOOA · ' + action
      const web = panel.webview
      if (!current) {
        let running = false
        // Only allow the two explicit actions on this panel's original document.
        web.onDidReceiveMessage(async message => {
          if (running || (message !== 'test' && message !== 'verify')) return
          running = true
          try {
            await show(message, doc.uri, line, panel)
          } finally {
            running = false
          }
        })
      }
      const url = (file: string) => web.asWebviewUri(vscode.Uri.joinPath(assets, file))
      const data = Buffer.from(JSON.stringify({...report, trusted: vscode.workspace.isTrusted, focusLine: line, file: doc.fileName.split('/').pop()})).toString('base64')
      web.html = `<!doctype html><html lang="pt-BR"><head>
        <meta charset="UTF-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource}; script-src ${web.cspSource};">
        <link rel="stylesheet" href="${url('ui.css')}"></head>
        <body><main data-report="${data}"></main><script src="${url('ui.js')}"></script></body></html>`
    } catch (error) {
      vscode.window.showErrorMessage('NOOA · ' + String(error))
    }
  }

  context.subscriptions.push(diagnostics, provider,
    vscode.workspace.onDidCloseTextDocument(doc => diagnostics.delete(doc.uri)),
    vscode.commands.registerCommand('nooa.show', (uri, line) => show('scan', uri, line)),
    vscode.commands.registerCommand('nooa.test', uri => show('test', uri)),
    vscode.commands.registerCommand('nooa.verify', uri => show('verify', uri)))
}
