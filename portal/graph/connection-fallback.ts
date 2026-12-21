import { donorDisclosure } from '../public/donor-disclosure.js'
import type { MoneyEdge, MoneyGraph, MoneyMapHandle, MoneyMapOptions, MoneyScene, ReceiptMeasure } from './index.ts'
import { receiptGraphView, receiptMeasureLabel } from './receipt-view.ts'
import { filterMoneyEdges, readMoneyFilters, type MoneyFilters } from '../public/money-records.js'
import { formatMoney } from './map-types.ts'

/** The fallback uses the same directed edges and year windows as the 3D scene. */
export function connectionRows(data: MoneyGraph, scene?: MoneyScene, group?: string | null, measure: ReceiptMeasure = 'all_types') {
  return selectedRows(receiptGraphView(data, measure, scene?.from ?? -Infinity, scene?.to ?? Infinity), scene, group)
}

function selectedRows(data: MoneyGraph, scene?: MoneyScene, group?: string | null) {
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  const pairs = scene?.edges ? new Set(scene.edges.map(edge => JSON.stringify([edge.source, edge.target]))) : null
  return data.edges.filter(edge => {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) return false
    if (pairs) return pairs.has(JSON.stringify([edge.source, edge.target]))
    if (scene) return edge.source === scene.focusId || edge.target === scene.focusId
    return !group || [nodes.get(edge.source), nodes.get(edge.target)].some(node => node?.group === group || node?.industry === group)
  }).filter(edge => Number.isFinite(edge.total) && edge.total > 0)
    .sort((a, b) => b.total - a.total)
}

const pageSize = 24
type ReturnView = { scene?: MoneyScene; page: number }

/** A readable, keyboard-accessible graph when this device cannot create WebGL 2. */
export function mountConnectionFallback(container: HTMLElement, data: MoneyGraph, options: MoneyMapOptions = {}): MoneyMapHandle {
  const root = document.createElement('div')
  root.className = 'mm-connections'
  root.tabIndex = -1
  if (options.pageScroll) root.style.overscrollBehaviorY = 'auto'
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', 'Money connections')
  container.append(root)
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  let current: MoneyScene | undefined = options.focus ? { focusId: options.focus } : undefined
  let route = options.chrome !== 'mini' && typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
  let filters: MoneyFilters = options.filters || readMoneyFilters(route)
  const years = data.edges.flatMap(e => [e.firstYear, e.lastYear]).filter((n): n is number => typeof n === 'number')
  const yearMin = years.length ? Math.min(...years) : -Infinity, yearMax = years.length ? Math.max(...years) : Infinity
  const period = () => {
    const read = (key: string, fallback: number) => /^\d{4}$/.test(route.get(key) || '') ? Math.max(yearMin, Math.min(yearMax, Number(route.get(key)))) : fallback
    const from = current?.from ?? read('from', yearMin), to = current?.to ?? read('to', yearMax)
    return { from: Math.min(from, to), to: Math.max(from, to), cpi: route.get('cpi') === '1' }
  }
  let group: string | null = filters.industry || null
  let destroyed = false
  const add = (tag: string, parent: HTMLElement, value?: string) => {
    const node = document.createElement(tag)
    if (value !== undefined) node.textContent = value
    parent.append(node)
    return node
  }
  function pager(parent: HTMLElement, range: string, page: number, lastPage: number, go: (index: number) => void) {
    const bar = add('div', parent)
    bar.className = 'mm-connections-pager'
    function button(text: string, target: number) {
      const control = add('button', bar, text) as HTMLButtonElement
      control.type = 'button'
      control.disabled = target < 0 || target > lastPage
      control.setAttribute('aria-label', text + ' page of connections')
      control.addEventListener('click', () => {
        options.onInteract?.()
        go(target)
      })
    }
    button('Previous', page - 1)
    const status = add('span', bar, range)
    status.tabIndex = -1
    button('Next', page + 1)
    return status
  }
  function render(startPage = 0, back?: ReturnView) {
    if (destroyed) return
    root.replaceChildren()
    root.scrollTop = 0
    add('p', root, 'Connections · 2D view').className = 'mm-connections-title'
    if (back) {
      const clear = add('button', root, 'Back to connections') as HTMLButtonElement
      clear.type = 'button'
      clear.className = 'mm-connections-back'
      clear.addEventListener('click', () => {
        options.onInteract?.()
        current = back.scene
        render(back.page)
        root.focus({ preventScroll: true })
        options.onSelect?.(current ? nodes.get(current.focusId) ?? null : null)
      })
    }
    const measure: ReceiptMeasure = route.has('receipt') ? route.get('receipt') === 'donations' ? 'donation_only' : 'all_types' : options.receiptMeasure ?? 'all_types'
    if ((data.meta?.receipt_types as { available?: boolean } | undefined)?.available) {
      const label = add('label', root)
      add('span', label, 'Party receipts ')
      const select = add('select', label) as HTMLSelectElement
      select.className = 'ui-select'
      select.setAttribute('aria-label', 'Receipt measure')
      for (const value of ['all_types', 'donation_only'] as const) {
        const option = add('option', select, receiptMeasureLabel(value)) as HTMLOptionElement
        option.value = value
      }
      select.value = measure
      select.addEventListener('change', () => {
        options.onInteract?.()
        const donations = select.value === 'donation_only'
        route.set('receipt', donations ? 'donations' : 'all')
        // Full maps keep the measure in shared links without adding history entries.
        // Embeds and a map being torn down on another route do not own that URL.
        if ((options.chrome ?? 'full') === 'full' && typeof location !== 'undefined' && typeof history !== 'undefined') {
          const url = new URL(location.href)
          if (/^\/(?:money|map)\/?$/.test(url.pathname)) {
            if (donations) url.searchParams.set('receipt', 'donations')
            else url.searchParams.delete('receipt')
            history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
          }
        }
        render(0, back)
        root.querySelector('select')?.focus({ preventScroll: true })
      })
    }
    const window = period()
    const bounded = window.from > yearMin || window.to < yearMax
    const windowed = receiptGraphView(data, measure, bounded ? window.from : -Infinity, bounded ? window.to : Infinity, window.cpi)
    const rows = filterMoneyEdges({ ...windowed, edges: selectedRows(windowed, current, group) }, filters)
    const ids = new Set(rows.flatMap(e => [e.source, e.target]))
    options.onViewChange?.({ ...data, nodes: windowed.nodes.filter(n => ids.has(n.id)), edges: rows }, { ...filters, industry: group || '' }, window, measure)
    if (!rows.length) {
      add('p', root, 'No recorded connections in this view.')
      return
    }

    // Paging changes only the visible list. Keep the bar scale and the view
    // used by the map's totals and export tied to the entire filtered result.
    const maximum = Math.max(1, rows[0]!.total)
    const results = add('div', root)
    const lastPage = Math.ceil(rows.length / pageSize) - 1
    function showPage(index: number, moveFocus = true) {
      const page = Math.max(0, Math.min(index, lastPage))
      const start = page * pageSize
      const shown = rows.slice(start, start + pageSize)
      results.replaceChildren()
      const range = [start + 1, start + shown.length, rows.length].map(n => n.toLocaleString('en-AU'))
      const summary = `${range[0]}–${range[1]} of ${range[2]}`
      const status = lastPage > 0 ? pager(results, summary, page, lastPage, showPage) : null
      drawRows(results, shown, maximum, back ?? { scene: current, page })
      if (lastPage > 0) pager(results, summary, page, lastPage, showPage)
      root.scrollTop = 0
      if (moveFocus) status?.focus()
    }
    showPage(startPage, false)
  }

  function drawRows(results: HTMLElement, shown: MoneyEdge[], maximum: number, back: ReturnView) {
    const list = add('ul', results)
    list.setAttribute('aria-label', 'Connections, largest first')
    for (const edge of shown) {
      const row = add('li', list)
      const labels = add('div', row)
      labels.className = 'mm-connection-names'
      let donor: ReturnType<typeof donorDisclosure> | undefined
      for (const [index, id] of [edge.source, edge.target].entries()) {
        if (index) { const arrow = add('span', labels, '→'); arrow.setAttribute('aria-label', 'to') }
        const node = nodes.get(id)!
        // One control per name: a node with a profile page is a link to it;
        // one without is a button that narrows the list to its connections.
        const disclosure = node.kind === 'donor' ? donorDisclosure(node) : null
        if (disclosure) donor = disclosure
        const profile = disclosure?.href || (node.profileUrl && /^\/subject\/(agency|supplier)\//.test(node.profileUrl) ? node.profileUrl : null)
        const control = add(profile ? 'a' : node.kind==='donor' ? 'span' : 'button', labels) as HTMLAnchorElement | HTMLButtonElement
        const dot = add('i', control)
        dot.setAttribute('aria-hidden', 'true')
        // A node without a colour of its own takes the stylesheet's neutral dot.
        if (/^#[0-9a-f]{6}$/i.test(node.colour ?? '')) dot.style.background = node.colour!
        add('span', control, disclosure?.name ?? node.label)
        if (profile) {
          (control as HTMLAnchorElement).href = profile
        } else if (node.kind !== 'donor') {
          (control as HTMLButtonElement).type = 'button'
          control.addEventListener('click', () => {
            options.onInteract?.()
            current = { focusId: id, from: current?.from, to: current?.to }
            render(0, back)
            root.querySelector<HTMLButtonElement>('.mm-connections-back')?.focus({ preventScroll: true })
            options.onSelect?.(node)
          })
        }
      }
      add('strong', row, formatMoney(edge.total))
      const track = add('div', row)
      track.className = 'mm-connection-bar'
      track.setAttribute('aria-hidden', 'true')
      add('span', track).style.width = `${100 * edge.total / maximum}%`
      // Keep the register qualification with the connection, using the full
      // row width so it never pushes the recipient and amount off a phone.
      if (donor?.associated && donor.associatedUrl) {
        const source = add('a', row, donor.associated) as HTMLAnchorElement
        source.className = 'mm-connection-source'
        source.href = donor.associatedUrl
        source.rel = 'external noopener'
        source.target = '_blank'
      }
    }
  }
  render()
  return {
    setFilters: (value, nextRoute) => { if (nextRoute) route = nextRoute; current = undefined; filters = { ...value }; group = value.industry || null; render() },
    presentScene: scene => {
      if (destroyed || !nodes.has(scene.focusId)) return false
      current = scene
      route = new URLSearchParams()
      filters = {}
      group = null
      render()
      return true
    },
    clearScene: () => { route = new URLSearchParams(); current = undefined; group = null; filters = {}; render() },
    select: id => { current = id ? { focusId: id } : undefined; render() },
    isolate: value => { group = value; current = undefined; render() },
    fit: () => { current = undefined; group = null; render() },
    pauseScene: () => {},
    setPaused: () => {},
    destroy: () => { destroyed = true; if (root.parentNode === container) container.classList.remove('mm-root'); root.remove() },
  }
}
