const statusLine = document.querySelector('#status')
const go = new Go()
const ready = WebAssembly.instantiateStreaming(fetch('nooa.wasm'), go.importObject)
  .then(({instance}) => { go.run(instance) })

let revision = 0
async function review(manual = false) {
  const current = ++revision
  document.querySelector('main').replaceChildren()
  statusLine.textContent = 'Lendo alterações…'
  try {
    await ready
    let diff, title, checks
    if (manual) {
      title = 'Diff local'
      diff = document.querySelector('textarea').value
    } else {
      const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
      const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#]|$)/.exec(tab?.url || '')
      if (!match) throw Error('Abra um pull request no GitHub ou cole o diff.')
      const [, owner, repo, number] = match
      title = owner + '/' + repo + ' #' + number
      checks = 'https://github.com/' + owner + '/' + repo + '/pull/' + number + '/checks'
      const response = await fetch('https://github.com/' + owner + '/' + repo + '/pull/' + number + '.diff', {
        credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) throw Error('GitHub HTTP ' + response.status + '. Cole o diff manualmente.')
      diff = await response.text()
    }
    if (current !== revision) return
    if (!/^diff --git |^--- /m.test(diff)) throw Error('Diff indisponível. Tente colar a saída de git diff -U30.')
    if (diff.length > 8000000) throw Error('Diff grande demais. Cole apenas os arquivos desejados.')
    const report = JSON.parse(nooaReview(diff))
    statusLine.textContent = 'Somente blocos completos nos trechos do diff. Para ampliar o contexto, cole git diff -U30.'
    if (checks) {
      const link = document.createElement('a')
      link.href = checks
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = ' Ver execução no GitHub'
      statusLine.append(link)
    }
    render(report, title)
  } catch (error) {
    if (current === revision) statusLine.textContent = error.message
  }
}
document.querySelector('#refresh').onclick = () => review()
document.querySelector('#paste').onclick = () => review(true)
chrome.tabs.onActivated.addListener(() => review())
chrome.tabs.onUpdated.addListener((_, change, tab) => {
  if (tab.active && change.url) review()
})
review()

// A user-selected report stays separate from the diff. Its provenance is
// self-declared, so it must never grant trust or mark the active PR as tested.
const input = document.querySelector('#report')
document.querySelector('#import').onclick = () => input.click()
input.onchange = async () => {
  const file = input.files[0]
  if (!file) return
  input.value = ''
  const current = ++revision
  const main = document.querySelector('main')
  main.replaceChildren()
  try {
    if (file.size > 8000000) throw Error()
    const report = JSON.parse(await file.text())
    if (current !== revision) return
    if (!['test','verify'].includes(report.command) || !Array.isArray(report.functions) ||
        !report.functions.every(f => f.graph && Array.isArray(f.cases))) throw Error()
    const source = [report.repository, report.revision].filter(Boolean).join(' · ')
    statusLine.textContent = 'Relatório importado · sem vínculo verificado com o PR ativo. ' + source
    render({...report, trusted:false}, file.name)
  } catch {
    if (current !== revision) return
    main.replaceChildren()
    statusLine.textContent = 'Use um relatório NOOA de até 8 MB gerado com test ou verify --json --graph.'
  }
}
