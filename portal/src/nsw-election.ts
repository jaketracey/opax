import results from './nsw-2023.json' with { type: 'json' }
import { escapeHtml as esc } from './seo-content'
import { hubShell, type HubFooterConfig } from './hubs'
import { trail } from './nav-model.mjs'
import { shortDate } from '../public/format.js'
import { personUrl } from '../public/party-page.js'

const root = '/nsw-election-2027'
const commission = 'https://elections.nsw.gov.au/elections'
const calendar = commission + '/state-elections/2027-nsw-state-election'
const archive = 'https://pastvtr.elections.nsw.gov.au/SG2301/LA'
const districts = new Map(Object.entries(results))
const number = (value: number) => value.toLocaleString('en-AU')
const schedule = [
  ['2027-02-25', '25 February', 'Candidate announcement and ballot draw at 10 am'],
  ['2027-03-06', '6 March', 'Early voting opens for eligible voters'],
  ['2027-03-08', '8 March', 'Postal vote applications close at 6 pm'],
  ['2027-03-13', '13 March', 'Election day, 8 am to 6 pm'],
]
interface Seat {
  chamber: string; slug: string; name: string; url: string; representation_as_of: string | null
  representatives: {person: {name: string}; party?: string}[]
}

function dates() {
  return `<section class="ui-section"><h2 class="ui-section-title">Key dates in 2027</h2>
    <ol class="nsw-dates" role="list">${schedule.map(([iso, day, event]) =>
      `<li><time datetime="${iso}">${day}</time>${event}</li>`).join('')}</ol>
    <p>Early voting closes at 6 pm on 12 March. Check eligibility, voting locations and any changes with the <a href="${calendar}">NSW Electoral Commission</a>.</p></section>`
}

// Ballot names are usually surname first. A search can use either order,
// straight or smart apostrophes, or a name without punctuation.
function words(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

function pastResult(result: typeof results.albury) {
  const winner = result.candidates.find(c => c.name === result.winner)!
  const leader = result.candidates.reduce((a, b) => a.votes >= b.votes ? a : b)
  const gap = leader.votes - winner.votes
  const outcome = `<strong>${esc(winner.name)}</strong> was elected` + (gap > 0
    ? ` after preferences. ${esc(leader.name)} received ${number(gap)} more first preferences than the winner.`
    : ` with ${number(winner.votes)} first preferences (${(100 * winner.votes / result.formal).toFixed(2)}%).`)

  const rows = result.candidates.map(c => {
    const pct = 100 * c.votes / result.formal
    return `<tr role="row"><th scope="row" role="rowheader">${esc(c.name)}${c.name === result.winner ? ' <strong>Elected in 2023</strong>' : ''}<span>${esc(c.party || 'No party listed')}</span></th>
      <td role="cell">${number(c.votes)}<span aria-hidden="true"> votes</span></td><td role="cell"><meter min="0" max="100" value="${pct}" aria-hidden="true"></meter>${pct.toFixed(2)}%</td></tr>`
  }).join('')
  return `<section class="ui-section"><h2 class="ui-section-title">How ${esc(result.name)} voted in 2023</h2>
    <p class="nsw-outcome">${outcome}</p>\n    <p>Of ${number(result.enrolled)} enrolled voters, ${number(result.formal + result.informal)} voted (${esc(result.turnout)} turnout). The count included ${number(result.informal)} informal votes.</p>
    <div class="nsw-count"><table class="nsw-votes" role="table"><caption>First preferences in the 2023 state election</caption>
    <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Candidate</th><th scope="col" role="columnheader">Votes</th><th scope="col" role="columnheader">Share</th></tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>
    <p class="hub-meta">Shares use all ${number(result.formal)} formal votes. A candidate can win on preferences without leading the first count. The 2023 result excludes later by-elections.</p>
    <p>NSW Electoral Commission · <a href="${archive}/${result.district}/cc/fp_summary">First preferences</a> · <a href="${archive}/${result.district}/dop/dop">Preference distribution</a> · <a href="${archive}/state/turnout">Turnout</a> · <a href="${archive}/state/elected">Declared winners</a></p></section>`
}

export function nswElectionPage(id: string | null, seats: Seat[], query: string, config: HubFooterConfig) {
  const district = id === null ? null : districts.get(id)
  const failure = (status: number, title: string) => ({status, title: title + ' · OPAX', description: title,
    prerender: hubShell(`<h1>${title}</h1><p><a href="${root}">NSW election 2027</a> · <a href="${calendar}">NSW Electoral Commission</a></p>`, config)})
  if (id !== null && !district) return failure(404, 'District not found')
  const roster = new Map(seats.filter(s => s.chamber === 'nsw_la').map(s => [s.slug.replace(/^nsw-nsw-la-nsw-/, ''), s]))
  if (roster.size !== 93 || [...districts].some(([key, row]) => roster.get(key)?.name !== row.name))
    return failure(503, 'NSW district records are temporarily unavailable')
  const title = district ? `${district.name} · NSW election 2027` : 'NSW election 2027'
  const description = district
    ? `Find the NSW election dates for ${district.name}, check who represented the district and see the 2023 vote for each candidate. Election day is 13 March 2027.`
    : 'NSW votes on Saturday 13 March 2027. Find your district, check early and postal voting dates and compare the 2023 results in all 93 seats.'
  let body = `<header class="ui-page-head nsw-head"><h1>${esc(title)}</h1><p class="ui-lede">Saturday 13 March 2027, 8 am to 6 pm</p></header>`
  if (district && id) {
    const seat = roster.get(id)!
    const member = seat.representatives[0]
    body += `<p>Voters in ${esc(seat.name)} elect one member of the Legislative Assembly. The statewide ballot elects 21 members of the Legislative Council.</p>
      ${member && seat.representation_as_of ? `<p>On ${esc(shortDate(seat.representation_as_of))}, the parliamentary roster listed <a href="${esc(personUrl(member.person.name))}">${esc(member.person.name)}</a>${member.party ? ' (' + esc(member.party) + ')' : ''} for <a href="${esc(seat.url)}">${esc(seat.name)}</a>.</p>` : ''}
      <h2 class="ui-section-title">Who is standing in 2027?</h2>
      <p>Nominations close at noon on 24 February. See the <a href="${calendar}">official election page</a> for the ballot after the draw on 25 February. Dates checked <time datetime="2026-12-31">31 Dec 2026</time>.</p>
      <p><a href="${commission}/find-my-electorate">Check your address</a> · <a href="${root}">All 93 districts</a></p>
      ${pastResult(district)}${dates()}`
  } else {
    const q = query.trim().slice(0, 100)
    const terms = words(q)
    const matches = (name: string) => {
      const parts = words(name)
      return terms.length > 0 && terms.every(term => parts.some(part => part.includes(term)))
    }
    const shown = [...districts].flatMap(([slug, result]) => {
      const seat = roster.get(slug)!
      const member = seat.representatives[0]
      const direct = !q || matches(result.name) || seat.representatives.some(m => matches(m.person.name))
      const candidates = direct ? [] : result.candidates.filter(c => matches(c.name))
      if (!direct && !candidates.length) return []
      const detail = member && seat.representation_as_of
        ? `${member.person.name} · ${shortDate(seat.representation_as_of)}` : 'View result'
      const labels = direct ? [detail] : candidates.map(c => '2023 candidate · ' + c.name)
      return [`<li><a href="${root}/${slug}">${esc(result.name)}${labels.map(label => `<span>${esc(label)}</span>`).join('')}</a></li>`]
    })
    body += `<p>Voters elect 93 district members to the Legislative Assembly and 21 members to the Legislative Council statewide.</p>
      <section class="ui-section"><h2 class="ui-section-title">Find your district</h2>
      <form class="video-search" action="${root}" method="get" role="search"><label class="ui-field">District, member or 2023 candidate<input class="ui-input" name="q" type="search" value="${esc(q)}" maxlength="100"></label><button class="ui-button" data-variant="primary" type="submit">Find district</button>${q ? `<a href="${root}">Clear</a>` : ''}</form>
      <p>Unsure of your district? <a href="${commission}/find-my-electorate">Look up your address with the Electoral Commission</a>.</p></section>
      ${q ? '' : dates()}
      <section class="ui-section"><h2 class="ui-section-title">${q ? `${shown.length} matching district${shown.length === 1 ? '' : 's'}` : 'All 93 districts'}</h2>
      <p>${shown.length ? 'Dates show when Parliament listed each member. The 2023 candidates may differ from the 2027 ballot.' : 'Try a district or surname, or check your address with the Electoral Commission above.'}</p>
      <ul class="nsw-seats" role="list">${shown.join('')}</ul></section>
      ${q ? dates() : ''}<p><a href="${archive}/results">NSW Electoral Commission results for 2023</a> · <a href="/subject/electorate">All electorates</a></p>`
  }
  return {status: 200, title: title + ' · OPAX', description, noindex: Boolean(query),
    prerender: hubShell(body, config, district ? trail(root, district.name) : trail(root)),
    card: {kicker: 'New South Wales', title, lines: ['Saturday 13 March 2027', 'District guide and 2023 results']},
    jsonLd: {'@context':'https://schema.org','@type':district ? 'WebPage' : 'CollectionPage', name:title, description,
      url:'https://opax.com.au' + root + (id ? '/' + id : ''), citation:[calendar, archive + '/results']}}
}
