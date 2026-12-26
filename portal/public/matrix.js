/**
 * OPAX Matrix — who owns which debate: party share of every labelled topic.
 *
 * A party × topic table over the live enrichment labels. Rows are the 21
 * taxonomy topics (linking to their topic pages), columns the biggest
 * parties; each cell is that party's share of the topic's labelled speeches
 * and links to the filtered search that proves it. Plain browser ES module,
 * no dependencies.
 *
 *   import { mountMatrix } from '/matrix.js'
 *   const mx = mountMatrix(container)   // renders into container
 *   mx.destroy()                        // removes DOM + aborts loads
 *
 * Data source (same-origin): GET /api/matrix
 *   labelled: speeches carrying any topic label (the honest denominator)
 *   parties:  column order, biggest first, long tail folded into "Other"
 *   cells:    {topicSlug: {party: count}}
 *   totals:   {topicSlug: labelled-so-far count} — filtered totals, never
 *             facet sums, so a multi-label speech counts once per row
 *
 * Honesty rules: the labelling pass is still running, so every number is a
 * floor; shares are row-normalised (raw counts would just mirror party
 * size); speeches without a party label mean rows need not sum to 100%.
 * Shading is bronze intensity, never party colour — party identity is only
 * ever the dot + text chip.
 */

const DATA_URL = '/api/matrix'
const STYLE_ID = 'mx-styles'

const NUM = new Intl.NumberFormat('en-AU')

// Mirror of app.js TOPICS (the enrichment taxonomy is canonical there):
// slug → display name, in taxonomy order.
const TOPICS = {
  'gambling': 'Gambling',
  'financial-services': 'Financial services',
  'mining-energy': 'Mining & energy',
  'climate-environment': 'Climate & environment',
  'property-construction': 'Property & construction',
  'housing': 'Housing',
  'health': 'Health',
  'media-communications': 'Media & communications',
  'hospitality-alcohol': 'Hospitality & alcohol',
  'defence-security': 'Defence & security',
  'agriculture': 'Agriculture',
  'unions-workplace': 'Unions & workplace',
  'immigration': 'Immigration',
  'indigenous-affairs': 'Indigenous affairs',
  'tax-budget': 'Tax & budget',
  'education': 'Education',
  'welfare-social': 'Welfare & social services',
  'integrity-democracy': 'Integrity & democracy',
  'infrastructure-transport': 'Infrastructure & transport',
  'justice-law': 'Justice & law',
  'foreign-affairs': 'Foreign affairs',
}

/** How a topic reads as a search seed (mirror of app.js topicPhrase). */
function topicPhrase (slug) {
  if (slug === 'indigenous-affairs') return 'Indigenous affairs'
  return (TOPICS[slug] || slug).toLowerCase().replace(/ & /g, ' and ')
}

// Mirror of labels.js PARTY_MAP + PARTY_NAMES: party label → [dot class,
// the short name a label shows, the full name it says]. Dots are always
// redundant with the name, never colour alone.
const PARTY_MAP = {
  'labor': ['alp', 'Labor', 'Australian Labor Party'], 'liberal': ['lib', 'Liberal', 'Liberal Party'],
  'nationals': ['nat', 'Nationals', 'The Nationals'], 'lnp': ['lnp', 'LNP', 'Liberal National Party'],
  'country liberal party': ['nat', 'CLP', 'Country Liberal Party'], 'greens': ['grn', 'Greens', 'Australian Greens'],
  'one nation': ['onp', 'One Nation', "Pauline Hanson's One Nation"], 'independent': ['ind', 'Independent', 'Independent'],
  'centre alliance': ['oth', 'Centre Alliance', 'Centre Alliance'],
  "katter's australian party": ['oth', 'KAP', "Katter's Australian Party"],
  'united australia party': ['oth', 'UAP', 'United Australia Party'],
  'australian democrats': ['oth', 'Democrats', 'Australian Democrats'],
  'family first': ['oth', 'Family First', 'Family First'], 'dlp': ['oth', 'DLP', 'Democratic Labour Party'],
  'jln': ['oth', 'JLN', 'Jacqui Lambie Network'],
}

/** Mirror of app.js searchHash — a deep link into the filtered search. */
function searchHash (q, f) {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  for (const k of ['speaker', 'party', 'state', 'topic', 'from', 'to']) {
    if (f[k]) p.set(k, f[k])
  }
  return `/ask?view=search&${p.toString()}`
}

// The chart mark (bronze) at a strength that scales with share. Capped so
// ink text stays readable on the deepest wash.
function shadeFor (share) {
  const a = Math.min(0.72, share * 0.9)
  return a < 0.01 ? 'transparent' : `color-mix(in srgb, var(--chart-mark) ${(a * 100).toFixed(1)}%, transparent)`
}

function pctText (share) {
  const pct = Math.round(share * 100)
  return pct === 0 && share > 0 ? '<1%' : `${pct}%`
}

// ---------------------------------------------------------------------------
// Styles — .mx- prefix, site tokens (tokens.css), light-only
// ---------------------------------------------------------------------------

const CSS = `
.mx-root {
  font: var(--type-body);
  color: var(--ink);
}
.mx-root :focus-visible { outline: var(--border-focus) solid var(--bronze-ink); outline-offset: 2px; }

.mx-root > h2 { margin: 0 0 var(--space-heading); font: var(--type-heading); }
.mx-intro {
  margin: 0 0 var(--space-heading); font: var(--type-body);
  color: var(--ink-soft);
}
.mx-intro b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }

/* No box round the table: the header's rule and the row hairlines carry it. */
.mx-party { display: flex; flex-wrap: wrap; gap: var(--space-tight); align-items: center;
  font: var(--type-label); margin-bottom: var(--space-heading); }
.mx-party .ui-input { width: auto; max-width: 100%; min-width: 0; }
.mx-tablewrap {
  /* position: relative keeps the absolutely positioned visually-hidden
     spans in zero cells inside this clip; without it their static
     positions widen the host dialog's scroll area. */
  position: relative; overflow: auto; max-height: min(65vh, 850px);
}
.mx-table {
  border-collapse: collapse; width: 100%; min-width: 640px;
  font: var(--type-fine);
}
.mx-table.mx-single { min-width: 0; }
.mx-single .mx-cell .mx-count { display: block; white-space: normal; }
.mx-single .mx-cell { width: 45%; }
.mx-table thead th {
  position: sticky; top: 0; z-index: 2;
  background: var(--paper);
  border-bottom: var(--border-hairline) solid var(--divider-default);
  padding: var(--space-tight); text-align: right; white-space: nowrap;
  font: var(--type-label); color: var(--ink-soft);
}
.mx-table thead th.mx-th-topic { text-align: left; left: 0; z-index: 3; }
.mx-table:not(.mx-single) .mx-td-topic {
  position: sticky; left: 0; z-index: 1; background-color: var(--paper);
  max-width: 8rem;
}
.mx-table td, .mx-table tbody th {
  padding: var(--space-tight); border-bottom: var(--border-hairline) solid var(--divider-subtle);
  text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap;
}
.mx-table tbody th.mx-td-topic {
  text-align: left; white-space: normal; overflow-wrap: anywhere; font: var(--type-label);
}
/* The row under the pointer: a faint navy layer over each cell's own shading. */
.mx-table tbody tr:hover td, .mx-table tbody tr:hover th {
  background-image: linear-gradient(color-mix(in srgb, var(--navy) 4%, transparent), color-mix(in srgb, var(--navy) 4%, transparent));
}

.mx-table a {
  color: inherit; text-decoration: underline;
  text-decoration-color: currentColor; text-underline-offset: 2px;
}
.mx-table a:hover { color: var(--bronze-ink); text-decoration-color: var(--bronze-ink); }
.mx-cell a { display: block; text-decoration: none; }
.mx-cell a:hover { text-decoration: underline; }
.mx-table thead .ui-party { justify-content: flex-end; }

.mx-count { color: var(--ink-soft); }
.mx-zero { color: var(--ink-faint); }
.mx-dim td { color: var(--ink-faint); }
.mx-dim .mx-notyet { text-align: left; font-style: italic; white-space: normal; }

.mx-status {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-tight) var(--space-heading);
  padding: var(--space-group) 0; font: var(--type-body); color: var(--ink-soft);
}

.mx-fineprint {
  margin: var(--space-row) 0 0; font: var(--type-fine);
  color: var(--ink-soft);
}
.mx-fineprint a { color: var(--bronze-ink); text-decoration-color: currentColor; }

.mx-visually-hidden {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
`

function injectStyles () {
  if (document.getElementById(STYLE_ID)) return
  const tag = document.createElement('style')
  tag.id = STYLE_ID
  tag.textContent = CSS
  document.head.appendChild(tag)
}

// ---------------------------------------------------------------------------
// DOM helpers (all live data goes through textContent — never innerHTML)
// ---------------------------------------------------------------------------

function el (tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

/** The shared PartyLabel (ui-controls.css): a dot beside the party's short
 *  name, the full name spoken and in the title (mirror of labels.js). */
function partyChip (party) {
  const hit = PARTY_MAP[String(party).toLowerCase()]
  const chip = el('span', `ui-party party party-${hit ? hit[0] : 'oth'}`)
  const dot = el('i')
  dot.setAttribute('aria-hidden', 'true')
  chip.appendChild(dot)
  const [short, long] = hit ? [hit[1], hit[2]] : [String(party), String(party)]
  if (short === long) {
    chip.appendChild(document.createTextNode(short))
  } else {
    const shown = el('span', null, short)
    shown.setAttribute('aria-hidden', 'true')
    chip.title = long
    chip.append(shown, el('span', 'mx-visually-hidden', long))
  }
  return chip
}

// ---------------------------------------------------------------------------
// mountMatrix
// ---------------------------------------------------------------------------

export function mountMatrix (container) {
  injectStyles()

  const aborter = new AbortController()

  // ---- static chrome (no data passes through this template) ---------------
  const root = el('section', 'mx-root')
  root.setAttribute('aria-label', 'Who owns which debate: party share of each labelled topic')
  root.innerHTML = `
    <h2>Who owns which debate</h2>
    <p class="mx-intro"></p>
    <label class="mx-party" hidden>Show party
      <select class="ui-input" data-ui-size="compact"><option value="">All parties</option></select>
    </label>
    <div class="mx-tablewrap" role="region" tabindex="0"
         aria-label="Party by topic matrix (scrollable)">
      <div class="mx-status">Counting the labelled record…</div>
      <table class="mx-table" hidden>
        <caption class="mx-visually-hidden">Each party's share of the labelled
          speeches on each topic. Topic names open topic pages; shares open the
          filtered search.</caption>
        <thead><tr></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <p class="mx-fineprint">Topic labels are incomplete, so shares may change.
      Speeches without a party label still count in the topic total.
      Rounding and missing party labels can leave rows short of 100%.
      Darker cells mean a larger share. <a href="#/methods">Methodology</a></p>
  `

  const introEl = root.querySelector('.mx-intro')
  const statusEl = root.querySelector('.mx-status')
  const tableEl = root.querySelector('.mx-table')
  const headRow = root.querySelector('thead tr')
  const bodyEl = root.querySelector('tbody')

  function renderHead (parties, single) {
    headRow.textContent = ''
    const topicTh = el('th', 'mx-th-topic', 'Debate')
    topicTh.scope = 'col'
    headRow.appendChild(topicTh)
    if (single) {
      const share = el('th', null, 'Share')
      share.scope = 'col'
      headRow.appendChild(share)
      return
    }
    const nTh = el('th', null, 'Labelled')
    nTh.scope = 'col'
    nTh.title = 'Speeches carrying this topic label so far'
    headRow.appendChild(nTh)
    for (const party of parties) {
      const th = el('th')
      th.scope = 'col'
      if (party === 'Other') th.appendChild(el('span', 'mx-count', 'Other'))
      else th.appendChild(partyChip(party))
      headRow.appendChild(th)
    }
  }

  function renderBody (data, single) {
    const { parties, cells, totals } = data
    const slugs = Object.keys(TOPICS)
      .sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0) ||
        TOPICS[a].localeCompare(TOPICS[b], 'en'))

    const frag = document.createDocumentFragment()
    for (const slug of slugs) {
      const name = TOPICS[slug]
      const total = totals[slug] ?? 0
      const tr = document.createElement('tr')

      const topicTd = el('th', 'mx-td-topic')
      topicTd.scope = 'row'
      const topicLink = el('a', null, name)
      topicLink.href = `#/subject/topic/${slug}`
      topicTd.appendChild(topicLink)
      tr.appendChild(topicTd)

      if (total === 0) {
        tr.className = 'mx-dim'
        if (!single) tr.appendChild(el('td', 'mx-count', '0'))
        const td = el('td', 'mx-notyet', 'No labelled speeches on this debate yet.')
        td.colSpan = parties.length
        tr.appendChild(td)
        frag.appendChild(tr)
        continue
      }

      if (!single) tr.appendChild(el('td', 'mx-count', NUM.format(total)))
      const row = cells[slug] || {}
      for (const party of parties) {
        const n = row[party] ?? 0
        const td = el('td', 'mx-cell')
        if (n === 0) {
          td.appendChild(el('span', 'mx-zero', '·'))
          td.title = party === 'Other'
            ? `No labelled ${name} speeches by other parties yet`
            : `No labelled ${name} speeches by ${party} yet`
          const sr = el('span', 'mx-visually-hidden', 'none yet')
          td.appendChild(sr)
        } else {
          const share = n / total
          // The colour, not the shorthand: the row's hover layer is a background image.
          td.style.backgroundColor = shadeFor(share)
          const detail = `${NUM.format(n)} of ${NUM.format(total)} labelled ${name} speeches (${pctText(share)})`
          if (party === 'Other') {
            const span = el('span', null, pctText(share))
            td.appendChild(span)
            td.title = `Smaller parties: ${detail}`
          } else {
            const a = el('a', null, pctText(share))
            a.href = searchHash(topicPhrase(slug), { topic: slug, party })
            a.title = `${party}: ${detail}. Opens the filtered search.`
            a.setAttribute('aria-label', a.title)
            td.appendChild(a)
          }
        }
        if (single) td.appendChild(el('span', 'mx-count', NUM.format(n) + ' of ' + NUM.format(total)))
        tr.appendChild(td)
      }
      frag.appendChild(tr)
    }
    bodyEl.textContent = ''
    bodyEl.appendChild(frag)
  }

  async function load () {
    statusEl.hidden = false
    statusEl.textContent = 'Counting the labelled record…'
    tableEl.hidden = true
    // A cold count can take a minute upstream; the view waits twelve seconds.
    const attempt = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; attempt.abort() }, 12000)
    const stop = () => attempt.abort()
    aborter.signal.addEventListener('abort', stop, { once: true })
    try {
      const res = await fetch(DATA_URL, { signal: attempt.signal })
      if (!res.ok) throw new Error(`${DATA_URL} → ${res.status}`)
      const data = await res.json()
      introEl.textContent = ''
      introEl.appendChild(el('b', null, NUM.format(data.labelled ?? 0)))
      introEl.append(' speeches have topic labels. A share of 25% means the party made one in four labelled speeches on that topic. Open a linked share to read the speeches.')
      const picker = root.querySelector('.mx-party select')
      const parties = data.parties || []
      for (const party of parties) picker.appendChild(el('option', null, party))
      // Start with a readable two-column table on phones. Filtering the
      // columns never changes the denominator for a topic.
      if (parties.length && root.clientWidth > 0 && root.clientWidth < 560) picker.selectedIndex = 1
      const showShares = () => {
        const single = Boolean(picker.value)
        tableEl.classList.toggle('mx-single', single)
        const visible = single ? [picker.value] : parties
        renderHead(visible, single)
        renderBody({ ...data, parties: visible }, single)
        tableEl.parentElement.scrollLeft = 0
      }
      showShares()
      picker.addEventListener('change', showShares)
      picker.parentElement.hidden = !parties.length
      statusEl.hidden = true
      tableEl.hidden = false
    } catch (err) {
      if (aborter.signal.aborted) return
      statusEl.hidden = false
      statusEl.textContent = timedOut ? 'The matrix counts are updating.' : 'The matrix could not be loaded.'
      const retry = el('button', 'ui-button', 'Try again')
      retry.type = 'button'
      retry.dataset.uiSize = 'compact'
      retry.addEventListener('click', load)
      statusEl.appendChild(retry)
    } finally {
      clearTimeout(timer)
      aborter.signal.removeEventListener('abort', stop)
    }
  }

  // Every cell and row name links out (topic page, filtered search); the
  // destination should be visible, so a link click closes the host dialog,
  // the way the nav drawer closes on its own links.
  root.addEventListener('click', (e) => {
    // Opening a separate tab or window leaves this tool active in the original tab.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (!e.target.closest('a')) return
    const host = root.closest('dialog')
    if (host && host.open) host.close()
  })

  container.appendChild(root)
  load()

  let destroyed = false
  return {
    destroy () {
      if (destroyed) return
      destroyed = true
      aborter.abort()
      root.remove()
    },
  }
}
