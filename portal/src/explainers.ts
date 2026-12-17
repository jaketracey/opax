import { shortDate } from '../public/format.js'
import { escapeHtml as esc, safeHref } from './seo-content.ts'

// Reviewed, dated comparisons. The archive must stay readable when the social
// selection or latest annual reports change. Only published pieces belong here.
type Link = { href: string; label: string }
type Evidence = {
  heading: string
  detail: string
  figure?: string
  quote?: string
  context: string
  original: Link
  record: Link
  citation: string
}
interface Explainer {
  path: `/explainers/${string}`
  checked: string
  topic: string
  title: string
  answer: string
  evidence: [Evidence, Evidence]
  takeaway: string
  explanation: string
  next: Link
}

const origin = 'https://opax.com.au'
const collection = '/explainers'
const hansard = 'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;adv=yes;orderBy=_fragment_number,doc_date-rev;page=0;query=Dataset%3Ahansardr,hansardr80%20Date%3A'
const sitting = (date: string) => hansard + encodeURIComponent(date) + ';rec=0;resCount=Default'

const articles: Explainer[] = [
  {
    path: '/explainers/screenwest-lotterywest-grant',
    checked: '2026-12-17',
    topic: 'Western Australia · Agency funding',
    title: 'Where did Screenwest’s $10.8 million grant come from?',
    answer: 'The Western Australian Government funded Screenwest through Lotterywest in 2025–26. Both annual reports describe the same $10.8 million grant.',
    evidence: [
      {
        heading: 'Screenwest',
        detail: 'Recipient · 2025–26',
        figure: '$10.8 million',
        context: 'Screenwest says the grant supported Western Australian stories, screen talent and production companies. It names Lotterywest as the funding channel.',
        original: { label: 'Screenwest report, page 6 (PDF)', href: 'https://www.screenwest.com.au/wp-content/uploads/2026/10/Screenwest-Annual-Report-2025-2026.pdf#page=6' },
        record: { label: 'Screenwest figures on OPAX', href: '/report/agency-report-wa-screenwest-australia-limited-2025-26-annual-report' },
        citation: 'Screenwest (Australia) Limited, Annual Report 2025–26, PDF p. 6.',
      },
      {
        heading: 'Lotterywest',
        detail: 'Grant maker · 2025–26',
        figure: '10,800 × $1,000',
        context: 'In Note 4.2, Lotterywest lists Screenwest under discretionary grants for commercial film production. The 2026 column is in thousands of dollars. Multiplying 10,800 by $1,000 gives $10,800,000.',
        original: { label: 'Lotterywest report, page 49 (PDF)', href: 'https://cdn.sanity.io/files/cabqvweh/lw-corp-production/b5878c426ad82e18874f34e29b34468874893e92.pdf#page=49' },
        record: { label: 'Lotterywest figures on OPAX', href: '/report/agency-report-wa-lotteries-commission-lotterywest-2025-26-annual-report' },
        citation: 'Lotteries Commission (Lotterywest), Annual Report 2025–26, Note 4.2, “Distribution to grant beneficiaries”, 2026 column, PDF p. 49.',
      },
    ],
    takeaway: 'When did the money change hands?',
    explanation: 'Lotterywest records the full expense when the minister approves the grant. It pays unconditional grants in full on approval and conditional grants as recipients meet the conditions. These entries alone do not give the dates of payments to Screenwest. Adding the two figures would count the grant twice.',
    next: { label: 'Compare the two agency records', href: '/official-reports/agency-reports?q=Screenwest' },
  },
  {
    path: '/explainers/launceston-hospital-mental-health-contract',
    checked: '2026-12-17',
    topic: 'Tasmania · Hospital construction',
    title: 'Who won Launceston’s $71.3 million mental health contract?',
    answer: 'VOS Construction and Joinery Pty Ltd won the contract to build the Northern Mental Health Precinct at Launceston General Hospital. Tasmania’s Department of Health received two bids.',
    evidence: [
      {
        heading: 'Northern Mental Health Precinct',
        detail: 'IS-912 · Awarded 23 November 2026 · Including GST',
        figure: '$71,278,548',
        context: 'The plans include replacing the Northside inpatient unit and providing a 30-bed urgent care unit, a Recovery College and a Safe Haven. The contract runs from 20 January 2027 to 16 January 2029.',
        original: { label: 'Tasmanian award notice IS-912', href: 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14893' },
        record: { label: 'VOS contract on OPAX', href: '/money/state-contracts?record=tas%3A14893' },
        citation: 'Tasmanian Department of Health, Principal Contractor – Northern Mental Health Precinct, IS-912, awarded 23 November 2026.',
      },
      {
        heading: 'Northern Heart Centre',
        detail: 'IS-905 · Awarded 26 November 2026 · Including GST',
        figure: '$64,045,206.50',
        context: 'Three days later the department awarded a separate contract at the same hospital to Fairbrother Pty Ltd. That project includes a 24-bed cardiac inpatient unit.',
        original: { label: 'Tasmanian award notice IS-905', href: 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14909' },
        record: { label: 'Fairbrother contract on OPAX', href: '/money/state-contracts?record=tas%3A14909' },
        citation: 'Tasmanian Department of Health, Principal Contractor – Northern Heart Centre, IS-905, awarded 26 November 2026.',
      },
    ],
    takeaway: 'Why does the VOS notice also say $64.8 million?',
    explanation: 'The supplier line lists $64,798,680 before GST. Adding $6,479,868 in GST brings the total to $71,278,548. The award notices give contract values. They do not say how much the department has paid either builder.',
    next: { label: 'Compare Launceston General Hospital contracts', href: '/money/state-contracts?t.q=Launceston+General+Hospital&t.f.jurisdiction=%5B%22TAS%22%5D' },
  },
  {
    path: '/explainers/henry-pike-negative-gearing',
    checked: '2026-12-17',
    topic: 'Federal Parliament · House of Representatives',
    title: 'What did Henry Pike say about negative gearing in 2024 and 2026?',
    answer: 'In 2024, Henry Pike asked whether the government would change negative gearing. In 2026, he said the government had promised to leave it alone.',
    evidence: [
      {
        heading: '12 February 2024',
        detail: 'House of Representatives · Hansard',
        quote: 'Are we going to see changes to negative gearing?',
        context: 'During debate on the cost of living tax cuts and Medicare levy bills, Pike questioned what else might change after the revision of stage 3 tax cuts. He went on to discuss people hoping to buy an investment property.',
        original: { label: 'House Hansard, 12 February 2024', href: sitting('12/2/2024') },
        record: { label: 'Read Pike’s 2024 speech', href: '/doc/speech-1571703' },
        citation: 'Henry Pike, House of Representatives, Hansard, 12 February 2024, 6.06 pm, debate on the cost of living tax cuts and Medicare levy bills.',
      },
      {
        heading: '26 November 2026',
        detail: 'House of Representatives · Proof Hansard',
        quote: "This is the government that promised that they wouldn't touch negative gearing or CGT.",
        context: 'In a statement on the economy, Pike criticised the government’s handling of inflation, mortgage repayments and energy bills. He mentioned negative gearing alongside capital gains tax (CGT).',
        original: { label: 'House Hansard, 26 November 2026', href: sitting('26/11/2026') },
        record: { label: 'Read Pike’s 2026 speech', href: '/doc/speech-1635640' },
        citation: 'Henry Pike, House of Representatives, Proof Hansard, 26 November 2026, 1.48 pm, Statements by Members, Economy.',
      },
    ],
    takeaway: 'What do the two speeches establish?',
    explanation: 'Both passages record Pike’s words about government commitments. They do not settle what the government promised or whether his own position changed. The November 2026 transcript was still a proof when checked and may be corrected.',
    next: { label: 'Explore Henry Pike’s parliamentary record', href: '/subject/person/henry-pike' },
  },
]

const collectionTitle = 'Public records explained'
const collectionDescription = 'Follow a grant across two reports, compare hospital contracts or read what an MP said on two different days.'

export const explainerPages = [
  { path: collection, title: collectionTitle, description: collectionDescription, lastmod: articles.map(a => a.checked).sort().at(-1)! },
  ...articles.map(a => ({ path: a.path, title: a.title, description: a.answer, lastmod: a.checked })),
]

function link({ href, label }: Link) {
  const target = safeHref(href)
  if (!target) throw new Error('Invalid explainer link')
  return `<a href="${esc(target)}">${esc(label)}</a>`
}

function evidenceHTML(entry: Evidence) {
  const value = entry.quote
    ? `<blockquote cite="${esc(entry.original.href)}">“${esc(entry.quote)}”</blockquote>`
    : `<p class="ex-figure">${esc(entry.figure)}</p>`
  return `<section class="ex-evidence">
    <h2>${esc(entry.heading)}</h2><p class="ui-page-meta">${esc(entry.detail)}</p>
    ${value}<p>${esc(entry.context)}</p>
    <div class="ex-links">${link(entry.original)}${link(entry.record)}</div>
  </section>`
}

export function explainerPage(path: string) {
  if (path === collection) {
    const title = collectionTitle
    const description = collectionDescription
    const list = articles.map(a => `<li><p class="ui-page-meta">${esc(a.topic)}</p>
      <h2>${link({href: a.path, label: a.title})}</h2><p>${esc(a.answer)}</p></li>`).join('')
    return { title: title + ' · OPAX', description, trail: [{label: 'Explainers'}],
      card: { kicker: 'Explainers', title, lines: [description] },
      prerender: `<section id="prerender" class="wrap ex-page"><header class="ui-page-head"><h1>${title}</h1>
        <p class="ui-lede">${description}</p></header><ul class="ui-list ex-index">${list}</ul></section>` }
  }
  const story = articles.find(a => a.path === path)
  if (!story) return null
  const {topic, title, answer, checked, evidence, takeaway, explanation, next} = story
  const citation = evidence.map(entry => `<li>${esc(entry.citation)} ${link(entry.original)}</li>`).join('')
  return {
    title: title + ' · OPAX', description: answer, ogType: 'article' as const,
    card: { kicker: topic, title, lines: [answer] },
    trail: [{label: 'Explainers', href: collection}, {label: title}],
    jsonLd: { '@type': 'Article', headline: title, description: answer, url: origin + path, dateModified: checked,
      author: { '@id': origin + '/#organization' }, citation: evidence.map(e => e.original.href) },
    prerender: `<article id="prerender" class="wrap ex-page">
      <header class="ui-page-head"><h1>${esc(title)}</h1><p class="ui-lede">${esc(answer)}</p>
        <p class="ui-page-meta">${esc(topic)} · Sources checked <time datetime="${checked}">${shortDate(checked)}</time></p>
      </header>
      <div class="ex-pair">${evidence.map(evidenceHTML).join('')}</div>
      <section class="ui-section"><h2 class="ui-section-title">${esc(takeaway)}</h2><p>${esc(explanation)}</p>
        <div class="ex-links">${link(next)}</div>
        <details class="ui-disclosure"><summary>Cite these records</summary>
          <div class="ui-disclosure-body"><ol>${citation}</ol></div>
        </details>
      </section>
    </article>`,
  }
}
