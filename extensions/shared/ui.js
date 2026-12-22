// All annotation text is untrusted, including project paths and sources.
function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

function field(label, value) {
  const row = el('div', 'field')
  row.append(el('span', 'label', label), el('div', '', value))
  return row
}

function card(f) {
  const box = el('article')
  const top = el('div', 'row')
  const file = f.file === '-' ? '' : f.file.split('/').pop()
  const loc = el('span', 'path', file + ' · L' + f.line)
  loc.title = f.file
  top.append(loc)
  if (f.change) top.append(el('b', 'pill ' + f.change, f.change === 'before' ? 'Antes' : 'Depois'))
  box.append(top, el('h2', '', f.name), el('code', 'sig', f.signature), el('p', '', f.description))

  const origin = f.origin === 'ai' ? 'IA' : f.origin === 'human' ? 'Pessoa' : f.origin.slice(8)
  const flow = el('div', 'flow')
  flow.append(el('b', '', origin), el('span', '', '→'), el('b', '', f.cases.length + ' casos'))
  if (f.model) flow.append(el('span', '', '→'), el('b', '', 'TLC'))
  box.append(flow)

  const cases = el('table')
  const head = cases.createTHead().insertRow()
  const ran = f.cases.some(c => c.status)
  for (const title of ['Entrada', 'Esperado', ran ? 'Obtido' : '']) head.append(el('th', '', title))
  const body = cases.createTBody()
  for (const c of f.cases) {
    const row = body.insertRow()
    row.append(el('td', '', c.args.map(x => JSON.stringify(x)).join(', ')),
               el('td', '', JSON.stringify(c.expected)))
    const actual = c.error || JSON.stringify(c.actual)
    row.append(el('td', c.status, c.status ? (c.status === 'passed' ? '✓ ' : '✕ ') + actual : ''))
  }
  box.append(cases)
  const m = f.model
  if (m) {
    const status = m.status === 'passed' ? '✓ ' + m.samples + ' pares' : m.status === 'failed' ? '✕ falhou' : 'sem execução'
    box.append(field('TLA+ / TLC', m.path + '  [' + m.min + '..' + m.max + '] · ' + status))
    if (m.log) {
      const log = el('details')
      log.append(el('summary', '', 'Registro do TLC'), el('pre', '', m.log))
      box.append(log)
    }
  }
  box.append(field('Origem declarada', f.origin))
  if (typeof f.importVisible === 'boolean') {
    const where = f.change ? 'no trecho' : 'no arquivo'
    box.append(field('Importação', (f.importVisible ? 'Detectada ' : 'Não encontrada ') + where))
  }
  box.append(field('Decisão', f.reason), field('Alternativas', f.alternatives))
  if (f.source) box.append(field('Fonte', f.source))
  return box
}

function render(report, subtitle) {
  const root = document.querySelector('main')
  const items = report.functions || []
  const issues = report.issues || []
  const header = el('header')
  const brand = el('div', 'brand')
  brand.append(el('span', 'mark', 'N'), el('strong', '', 'nooa'), el('span', 'sub', subtitle))
  header.append(brand)
  root.replaceChildren(header)
  const ran = report.command === 'test' || report.command === 'verify'
  const count = items.reduce((n, f) => n + f.cases.length, 0)
  const passed = items.flatMap(f => f.cases).filter(c => c.status === 'passed').length
  const message = ran ? passed + '/' + count + ' casos aprovados' : 'Leitura estática · sem execução'
  root.append(el('div', 'summary', message))
  for (const e of issues) root.append(el('div', 'issue', e.file + ':' + e.line + ' · ' + e.message))
  if (!items.length && !issues.length) root.append(el('p', 'empty', 'Nenhuma anotação @nooa completa encontrada.'))
  for (const f of items) root.append(card(f))
}

const payload = document.querySelector('main').dataset.report
if (payload) {
  const report = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0))))
  render(report, 'TypeScript')
}
