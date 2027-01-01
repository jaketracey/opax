import type { PayData } from './ask-pay'
import { payPeriod } from './pay-records.mjs'
import { escapeHtml as esc, safeHref } from './seo-content'

const day = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-AU',
  { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const aud = (value: number) => '$' + value.toLocaleString('en-AU')
const fy = (year: number) => year + '–' + String(year + 1).slice(-2)
const sourceLink = (url: string | undefined, label: string) => {
  const href = url && safeHref(url)
  return href?.startsWith('https://') ? `<a href="${esc(href)}" rel="noreferrer">${esc(label)}</a>` : esc(label)
}

// A Handbook ID identifies a pay history independently of the speaker directory.
// Never derive a person from the slug or substitute a similarly named speaker.
export function payRecordPage(id: string, pay: PayData) {
  if (!pay?.people || !pay.meta?.as_of || !pay.base?.length) throw new Error('Pay data unavailable')
  const person = Object.hasOwn(pay.people, id) ? pay.people[id] : null
  if (!person?.spells?.length) return {
    status: 404, title: 'Pay record not found · OPAX', description: 'No parliamentary pay history is available at this address.',
    prerender: '<section id="prerender" class="wrap"><h1>Pay record not found</h1><p><a href="/ask?view=search&amp;kind=pay">Search parliamentary pay</a></p></section>',
  }
  const asOf = pay.meta.as_of
  const to = person.to || asOf
  const last = person.spells[person.spells.length - 1]
  const notice = (assumed?: number) => assumed ? ' if named in the Opposition Leader’s notice' : ''
  const description = `${person.name} · ${last[2]} · ${aud(last[4])} a year${notice(last[5])} on ${day(to)}.`
  const posts = [...person.spells].reverse().map(([from, end, post, pct, salary, assumed]) => {
    const period = end ? payPeriod(from, end, day) : day(from) + ' to ' + day(asOf)
    const loading = pct ? 'base plus ' + pct + '%' : 'base salary'
    return `<li><strong>${esc(post)}</strong> · ${esc(period)}<br>${esc(aud(salary))} a year (${esc(loading)})${notice(assumed)}</li>`
  })
  const years = [...person.by_year].reverse().map(([year, amount]) =>
    `<div><dt>${esc(fy(year))}</dt><dd>${esc(aud(amount))}${to >= year + '-07-01' && to < (year + 1) + '-06-30' ? ' through ' + esc(day(to)) : ''}</dd></div>`)
  // A single post can span several base-rate instruments. Keep each one that
  // overlapped actual service, including the rate in force on the first day.
  const rates = pay.base.filter((step, i) => person.spells.some(([start, stop]) =>
    (stop ? step.from < stop : step.from <= asOf) && (!pay.base[i + 1] || pay.base[i + 1].from > start)))
    .reverse().map(step => `<li>${sourceLink(step.url, aud(step.amount) + ' base salary from ' + day(step.from))}</li>`)
  const handbook = pay.meta.sources.find(s => s.id === 'handbook')
  const rules = pay.meta.sources.filter(s => s.id === 'mp-determination' ||
    (s.id === 'ministerial-report' && person.spells.some(spell => spell[3] > 0)))
    .map(s => `<li>${sourceLink(s.url, s.title)}</li>`)
  const title = person.name + ' · Parliamentary pay'
  const html = `<section id="prerender" class="wrap rr-head"><div class="ui-page-head">
    <h1>${esc(title)}</h1><p class="ui-page-meta">Federal Parliament · Handbook ID ${esc(id)} · Data to ${esc(day(asOf))}</p>
    <p>${esc(description)} OPAX estimates salary entitlements from the posts held. Actual payments may differ.</p>
    <a href="#salary-sources">Check the original sources</a>
  </div></section>
  <div class="wrap rr-record"><div class="rr-body">
    <section class="ui-section"><h2 class="ui-section-title">Salary by financial year</h2>
      <p>Estimated Australian dollars for days in office from ${esc(day(person.from))} to ${esc(day(to))}. Each year runs from July to June.</p>
      <dl class="ui-kv rr-kv" data-stack="phone">${years.join('')}</dl>
      <p>Figures exclude allowances, expenses, superannuation, outside income and committee chair or deputy chair loadings.</p>
    </section>
    <section class="ui-section"><h2 class="ui-section-title">Posts and annual rates</h2>
      <p>The annual rate is the rate on the last day shown for each post. Estimates above use the rate in force on each day.</p>
      <ul class="rr-notes">${posts.join('')}</ul>
    </section>
    <section class="ui-section rr-section" id="salary-sources"><h2 class="ui-section-title">Sources</h2>
      <ul class="rr-notes"><li>${sourceLink(handbook?.url, 'Parliamentary Handbook for posts and dates')}</li>${rates.join('')}</ul>
      <h3>Tribunal rules at the data cut-off</h3>
      <ul class="rr-notes">${rules.join('')}<li><a href="/pay.json">All OPAX parliamentary pay records (JSON)</a></li></ul>
      <p><a href="/ask?view=search&amp;kind=pay">Search parliamentary pay</a></p>
    </section>
  </div></div>`
  return { status: 200, title: title + ' · OPAX', description, prerender: html,
    trail: [{ label: 'Parliamentary pay', href: '/ask?view=search&kind=pay' }, { label: person.name }] }
}
