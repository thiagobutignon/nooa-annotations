// All annotation text is untrusted, including project paths and sources.
function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

function duration(ms) {
  if (ms >= 1000) return (ms / 1000).toFixed(2).replace('.', ',') + ' s'
  if (ms < 0.01) return '< 0,01 ms'
  return ms.toFixed(ms < 1 ? 2 : 0).replace('.', ',') + ' ms'
}

function field(label, value) {
  const row = el('div', 'field')
  row.append(el('span', 'label', label), el('div', '', value))
  return row
}

// SVG uses only local elements and text nodes. Never interpolate source into HTML.
function svgNode(tag, attrs, label) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  if (label != null) node.textContent = label
  return node
}

function caseGraph(f, rows) {
  const { inputs, outputs, routes } = f.graph
  const figure = el('figure', 'graph')
  const caption = el('figcaption')
  caption.append(el('strong', '', 'Fluxo dos casos'), el('span', '', inputs.length + (inputs.length === 1 ? ' entrada' : ' entradas')))
  const height = Math.max(150, inputs.length * 36)
  const mid = 26 + height / 2
  const y = (index, count) => 26 + height * (index + 0.5) / count
  const svg = svgNode('svg', {
    viewBox: '0 0 360 ' + (height + 36), role: 'group',
    'aria-label': 'Entradas e saídas esperadas de ' + f.name
  })
  const readout = el('output')
  const edges = svgNode('g', {})
  svg.append(edges)
  for (const [x, text] of [[56, 'ENTRADA'], [180, 'FUNÇÃO'], [304, 'ESPERADO']]) {
    svg.append(svgNode('text', {x, y: 16, class: 'heading'}, text))
  }
  function connect(x1, y1, x2, y2) {
    const half = (x1 + x2) / 2
    const path = svgNode('path', {d: 'M' + x1 + ' ' + y1 + ' C' + half + ' ' + y1 + ' ' + half + ' ' + y2 + ' ' + x2 + ' ' + y2})
    edges.append(path)
    return path
  }
  function node(x, y, label, kind, full = label) {
    const group = svgNode('g', {class: 'node ' + kind, transform: 'translate(' + x + ' ' + y + ')'})
    const chars = Array.from(label)
    const short = chars.length > 12 ? chars.slice(0, 7).join('') + '…' + chars.slice(-4).join('') : label
    group.append(svgNode('title', {}, full), svgNode('rect', {x: -51, y: -14, width: 102, height: 28, rx: 8}),
      svgNode('text', {y: 4}, short))
    svg.append(group)
    return group
  }
  const inputNodes = inputs.map((value, i) => {
    const cy = y(i, inputs.length)
    const line = connect(107, cy, 129, mid)
    const title = 'Caso ' + (i + 1) + ' · ' + f.name + '(' + value + ') → ' + outputs[routes[i]]
    const group = node(56, cy, value || '()', 'input', title)
    group.setAttribute('tabindex', '0')
    group.setAttribute('role', 'button')
    group.setAttribute('aria-label', title)
    return {group, line}
  })
  const outputNodes = outputs.map((value, i) => {
    const cy = y(i, outputs.length)
    return {group: node(304, cy, value, 'result'), line: connect(231, mid, 253, cy)}
  })
  node(180, mid, f.name, 'fn')
  const origin = f.origin === 'ai' ? 'IA' : f.origin === 'human' ? 'Pessoa' : 'Biblioteca'
  svg.append(svgNode('text', {x: 180, y: mid - 23, class: 'origin'}, origin))
  if (f.model) {
    const m = f.model
    const pairs = m.states ? m.states.length * m.events.length : (m.max - m.min + 1) ** 2
    edges.append(svgNode('path', {class: 'model-link', d: 'M180 ' + (mid + 14) + ' v18'}))
    node(180, mid + 46, 'TLC · ' + pairs, 'model ' + (m.status || ''), pairs + ' pares · ' + (m.rule || m.path))
  }
  function highlight(i) {
    const c = f.cases[i]
    for (const [nodes, selected] of [[inputNodes, i], [outputNodes, routes[i]]]) {
      nodes.forEach(({group, line}, j) => {
        group.classList.toggle('active', j === selected)
        line.classList.toggle('active', j === selected)
        if (nodes === inputNodes) group.setAttribute('aria-pressed', String(j === selected))
      })
    }
    rows.forEach((row, j) => row.classList.toggle('current', j === i))
    const result = c.status === 'failed' ? ' · obtido ' + (c.error || JSON.stringify(c.actual)) : ''
    readout.className = c.status || ''
    readout.textContent = f.name + '(' + inputs[i] + ') → ' + outputs[routes[i]] + result
  }
  inputNodes.forEach(({group}, i) => {
    for (const action of ['click', 'focus', 'pointerenter']) group.addEventListener(action, () => highlight(i))
    group.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); highlight(i) }
    })
    rows[i].addEventListener('click', () => highlight(i))
  })
  highlight(Math.max(0, f.cases.findIndex(c => c.status === 'failed')))
  figure.append(caption, svg, readout)
  return figure
}

function componentGraph(f) {
  const figure = el('figure', 'graph scenarios')
  const caption = el('figcaption')
  const passed = f.cases.filter(c => c.status === 'passed').length
  const ran = f.cases.some(c => c.status)
  caption.append(el('strong', '', 'Cenários no Chromium'),
    el('span', '', (ran ? passed + '/' : '') + f.cases.length + (ran ? ' aprovados' : ' cenários')))
  const buttons = el('div', 'choices')
  const path = el('ol', 'timeline')
  const result = el('output')
  const label = step => step.op + '(' + step.args.map(a => JSON.stringify(a)).join(', ') + ')'
  const picker = el('select')
  picker.setAttribute('aria-label', 'Escolher cenário')
  function select(i) {
    const c = f.cases[i]
    picker.selectedIndex = i
    Array.from(buttons.children).forEach((btn, j) => btn.setAttribute('aria-pressed', String(j === i)))
    path.replaceChildren()
    c.steps.forEach((step, j) => {
      const state = c.failedStep === j + 1 ? 'failed' : c.status === 'passed' || j+1 < c.failedStep ? 'passed' : ''
      const entry = el('li', state)
      entry.append(el('code', '', label(step)))
      path.append(entry)
    })
    result.className = c.status || ''
    result.textContent = 'L' + c.line + ' · ' + (Number.isFinite(c.durationMs) ? duration(c.durationMs) + ' · ' : '') + (c.error || c.actual || 'Sem execução')
  }
  f.cases.forEach((c, i) => {
    const title = (i+1) + ' · ' + (Number.isFinite(c.durationMs) ? duration(c.durationMs) + ' · ' : '') + c.steps.map(label).join(' → ')
    const button = el('button', c.status, i+1)
    button.title = title
    button.setAttribute('aria-label', title + (c.status === 'failed' ? ' · falhou' : c.status ? ' · passou' : ''))
    button.onclick = () => select(i)
    buttons.append(button)
    picker.append(el('option', '', (c.status === 'failed' ? '✕ ' : c.status ? '✓ ' : '') + title))
  })
  picker.onchange = () => select(picker.selectedIndex)
  figure.append(caption)
  const slowest = f.cases.map((c,i) => ({i, ms:c.durationMs})).filter(c => Number.isFinite(c.ms))
    .sort((a,b) => b.ms - a.ms).slice(0, 3)
  if (slowest.length) {
    const timings = el('div', 'slowest')
    timings.append(el('span', '', 'Mais demorados'))
    for (const {i,ms} of slowest) {
      const link = el('button', '', '#' + (i+1) + ' · ' + duration(ms))
      link.onclick = () => select(i)
      timings.append(link)
    }
    figure.append(timings)
  }
  figure.append(buttons, picker, path, result)
  select(Math.max(0, f.cases.findIndex(c => c.status === 'failed')))
  return figure
}

function functionCases(box, f) {

  const timed = f.cases.some(c => Number.isFinite(c.durationMs))
  const cases = el('table')
  const head = cases.createTHead().insertRow()
  const ran = f.cases.some(c => c.status)
  for (const title of ['Entrada', 'Esperado', ran ? 'Obtido' : '', ...(timed ? ['Tempo'] : [])]) head.append(el('th', '', title))
  const body = cases.createTBody()
  for (const c of f.cases) {
    const row = body.insertRow()
    row.append(el('td', '', c.args.map(x => JSON.stringify(x)).join(', ')),
               el('td', '', JSON.stringify(c.expected)))
    const actual = c.error || JSON.stringify(c.actual)
    row.append(el('td', c.status, c.status ? (c.status === 'passed' ? '✓ ' : '✕ ') + actual : ''))
    if (timed) row.append(el('td', 'elapsed', Number.isFinite(c.durationMs) ? duration(c.durationMs) : '—'))
  }
  box.append(caseGraph(f, Array.from(body.rows)), cases)
}

const suiteNames = {unit:'Unitários', integration:'Integração', e2e:'E2E · Chromium'}
const metricNames = {lines:'Linhas', branches:'Ramos', functions:'Funções', statements:'Instruções'}

function percent(value) {
  return Number.isFinite(value?.percent) ? String(value.percent).replace('.', ',') + '%' : '—'
}

function coveragePanel(coverage) {
  const box = el('section', 'metrics')
  box.append(el('strong', '', 'Cobertura de código · Istanbul'))
  const grid = el('div', 'metric-grid')
  for (const [key, name] of Object.entries(metricNames)) {
    const stat = coverage[key]
    const block = el('div')
    block.append(el('span', 'label', name), el('strong', '', percent(stat)), el('small', '', stat.covered + '/' + stat.total))
    grid.append(block)
  }
  box.append(grid)
  for (const file of coverage.files) {
    const details = el('details')
    const head = el('summary', '', file.file + ' · ' + percent(file.lines) + ' das linhas')
    const counts = Object.entries(metricNames).map(([key, name]) => name + ' ' + file[key].covered + '/' + file[key].total)
    details.append(head, el('div', '', counts.join(' · ')))
    if (file.missed.length) details.append(el('code', '', 'Sem execução · L' + file.missed.join(', L')))
    box.append(details)
  }
  return box
}

function card(f) {
  const box = el('article')
  const top = el('div', 'row')
  const file = f.file === '-' ? '' : f.file.split(/[\\/]/).pop()
  const loc = el('span', 'path', (file ? file + ' · ' : '') + 'L' + f.line)
  loc.title = f.file
  top.append(loc)
  if (f.suite) top.append(el('span', 'pill', suiteNames[f.suite]))
  if (Number.isFinite(f.durationMs)) top.append(el('span','pill elapsed', duration(f.durationMs)))
  if (f.change) top.append(el('b', 'pill ' + f.change, f.change === 'before' ? 'Antes' : 'Depois'))
  box.append(top, el('h2', '', f.name), el('code', 'sig', f.signature), el('p', '', f.description))

  if (f.component) {
    if (Number.isFinite(f.setupMs)) {
      box.append(el('div', 'setup', 'Preparação · ' + duration(f.setupMs) + ' · ' +
        (f.workers === 1 ? 'execução sequencial' : 'até ' + f.workers + ' cenários simultâneos')))
    }
    if (f.coverage) {
      const {covered, total, missed} = f.coverage
      const cov = el('div', 'coverage', 'V8 · ' + covered + '/' + total + ' linhas mapeadas no Chromium')
      const bar = el('progress')
      bar.max = total
      bar.value = covered
      bar.setAttribute('aria-label', 'Linhas exercitadas')
      cov.append(bar)
      if (missed.length) cov.append(el('span', '', 'Sem execução · L' + missed.join(', L')))
      box.append(cov)
    }
    box.append(componentGraph(f))
    if (f.policy) box.append(field('Política para o TLC', f.policy))
  } else functionCases(box, f)
  const m = f.model
  if (m) {
    const status = {
      passed: '✓ ' + m.samples + ' pares verificados',
      failed: '✕ divergência no modelo',
      error: 'verificação não concluída'
    }[m.status] || 'sem execução'
    const domain = m.states ? m.states.length + ' estados × ' + m.events.length + ' eventos' : '[' + m.min + '..' + m.max + ']'
    box.append(field('TLA+ / TLC', (m.rule || m.path) + ' · ' + domain + ' · ' + status + (Number.isFinite(m.durationMs) ? ' · ' + duration(m.durationMs) : '')))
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
  let message = ran ? passed + '/' + count + ' casos aprovados' : 'Leitura estática · sem execução'
  const models = items.map(f => f.model).filter(Boolean)
  if (report.command === 'verify' && models.length) {
    const verified = models.filter(m => m.status === 'passed')
    const pairs = verified.reduce((n, m) => n + m.samples, 0)
    message += ' · TLC ' + (verified.length === models.length ? '✓ ' + pairs + ' pares verificados'
      : models.some(m => m.status === 'failed') ? '✕ divergência' : 'incompleto')
  }
  const summary = el('div', 'summary', message)
  if (ran && Number.isFinite(report.durationMs)) summary.prepend(el('strong','elapsed', 'Total ' + duration(report.durationMs) + ' · '))
  root.append(summary)
  if (ran) {
    const groups = el('div', 'suite-results')
    for (const [key,name] of Object.entries(suiteNames)) {
      const cases = items.filter(f => f.suite === key).flatMap(f => f.cases)
      if (!cases.length) continue
      const hits = cases.filter(c => c.status === 'passed').length
      groups.append(el('span', 'pill', name + ' · ' + hits + '/' + cases.length))
    }
    root.append(groups)
    if (report.coverage) root.append(coveragePanel(report.coverage))
  }
  if (report.trusted && typeof acquireVsCodeApi === 'function' && (items.length || report.availableSuites?.length)) {
    const editor = acquireVsCodeApi()
    const actions = el('div', 'actions')
    const available = new Set(report.availableSuites ?? items.map(f => f.suite))
    const options = Object.entries(suiteNames).filter(([key]) => available.has(key))
    if (options.length > 1) options.push(['all', 'Todos'])
    if (report.canVerify || models.length || items.some(f => f.policy)) options.push(['verify','Todos + TLC'])
    const toggle = el('label', 'measure')
    const input = el('input')
    input.type = 'checkbox'
    input.checked = !!report.coverage
    toggle.append(input, ' Medir cobertura')
    for (const [action,name] of options) {
      const button = el('button', action, '▶ ' + name)
      button.title = 'Executar no arquivo salvo'
      button.addEventListener('click', () => editor.postMessage({action, coverage:input.checked}))
      actions.append(button)
    }
    actions.append(toggle)
    const live = el('span', 'elapsed')
    live.setAttribute('role', 'status')
    window.addEventListener('message', ({data}) => {
      if (data?.type !== 'progress') return
      live.textContent = Number.isFinite(data.ms) ? 'Executando · ' + duration(data.ms) : ''
      for (const button of actions.querySelectorAll('button')) button.disabled = !!live.textContent
    })
    actions.append(live)
    header.append(actions)
  }
  for (const e of issues) root.append(el('div', 'issue', e.file + ':' + e.line + ' · ' + e.message))
  if (!items.length && !issues.length) root.append(el('p', 'empty', 'Nenhuma anotação @nooa completa encontrada.'))
  for (const f of [...items].sort((a,b) => Number(!!b.component) - Number(!!a.component))) {
    const box = card(f)
    root.append(box)
    if (f.line === report.focusLine && box.previousElementSibling?.matches("article")) requestAnimationFrame(() => box.scrollIntoView())
  }
}

const payload = document.querySelector('main').dataset.report
if (payload) {
  const report = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0))))
  render(report, report.file || 'TypeScript')
}
