// The balance chart groups parties and combines receipt types. Keep the original
// financial year here so a by-election in the same calendar year cannot leak in.
import {fy, receiptSplit} from './donor-disclosure.js?v=2fc9bfa365';
import {partyLabelHTML, partyNameForPeriod} from './labels.js?v=3d4c26573f';

const categories = [
  ['donations', 'Donations'],
  ['other', 'Other receipts'],
  ['subscriptions', 'Subscriptions'],
  ['untyped', 'Type unspecified'],
  ['returned', 'Returned or refunded'],
];

// Matched against both sides of the 2024–25 AEC export. Fail closed on a
// changed donor, year or published total. These figures never enter the sums.
export function matchedGiftGuide(record) {
  if (record?.id !== 'donor:fox group' || record.label !== 'Fox Group Holdings Pty Ltd'
      || (record.jurisdiction && record.jurisdiction !== 'federal')) return null;
  const year = record.by_type_year?.['2024-25'];
  if (year?.donation_received?.[0] !== 1000000 || year.donation_received[1] !== 2
      || year.other_receipt?.[0] !== 37500 || year.other_receipt[1] !== 2) return null;
  const question = 'How much did Fox Group donate to Labor and the Liberals in 2024–25?';
  const answer = 'Fox Group Holdings donated $500,000 each to Labor and the Liberal Party on 15 May 2025. Labor also reported $37,500 in other receipts.';
  const evidence = `<p>Labor’s $537,500 includes two other receipts of $10,000 and $27,500. The two parties reported $1 million in donations between them. The company reported the same gifts, so each counts once.</p>
    <details class="ui-disclosure"><summary>Check the AEC returns</summary><div class="ui-disclosure-body">
    <p>In the 2024–25 returns, compare rows 1,350–1,351 of Donations Made with rows 1,993 and 4,813 of Detailed Receipts. The Liberal return uses the shorter name “Fox Group Holdings”. Labor’s other receipts are on rows 1,991–1,992. Row numbers start after the header in the reviewed export.</p>
    <p><a href="https://transparency.aec.gov.au/Download/AllAnnualData" rel="noopener">Download AEC annual data (ZIP)</a> · <a href="/money/receipts">Compare political receipts</a></p></div></details>`;
  return { question, answer, evidence };
}

export function annualReceipts(flows) {
  const years = new Map();
  for (const edge of flows) {
    if (!edge.by_type || !edge.target?.startsWith('party:')) continue;
    for (const [period, types] of Object.entries(edge.by_type_year || {})) {
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      // Use the same split as Ask. A refund stays in gross receipts but is
      // shown separately from donations. Never count the donor's copy.
      const excluded = edge.donation_exclusions?.by_type_year?.[period];
      const split = receiptSplit({
        typeCells: {[period]: types},
        donation_exclusions: excluded && {typeCells: {[period]: excluded}},
      });
      if (!split.all[1]) continue;
      if (!years.has(period)) years.set(period, {period, total: 0, donations: 0, rows: []});
      const year = years.get(period);
      year.total += split.all[0];
      year.donations += split.donations[0];
      const party = partyNameForPeriod(edge.target.slice('party:'.length), Number(period.slice(0, 4))).name;
      year.rows.push({party, split});
    }
  }
  return [...years.values()].sort((a, b) => b.period.localeCompare(a.period));
}

const aud = new Intl.NumberFormat('en-AU', {style: 'currency', currency: 'AUD', minimumFractionDigits: 0}).format;

function yearHTML({period, total, donations, rows}) {
  const summary = donations && donations === total ? `<strong>${aud(total)}</strong> in donations`
    : donations ? `<strong>${aud(total)}</strong> in receipts, including <strong>${aud(donations)}</strong> in donations`
    : `<strong>${aud(total)}</strong> in receipts`;
  const groups = rows.map(({party, split}) => {
    const items = categories.filter(([key]) => split[key]?.[1]);
    return `<tbody>${items.map(([key, label], i) => `<tr>
      ${i ? '' : `<th scope="rowgroup" rowspan="${items.length}">${partyLabelHTML(party)}</th>`}
      <th scope="row">${label}</th><td>${aud(split[key][0])}</td>
    </tr>`).join('')}</tbody>`;
  });
  return `<p class="donor-annual-summary">In ${fy(period)}, parties reported ${summary}.</p>
    <table>
      <caption class="visually-hidden">Federal party receipts by type in ${fy(period)}</caption>
      <thead><tr><th scope="col">Party</th><th scope="col">Type</th><th scope="col">Amount</th></tr></thead>
      ${groups.join('')}
    </table>`;
}

export function mountDonorAnnual(sections, flows) {
  const years = annualReceipts(flows);
  if (!years.length) return;
  const field = years.length > 1 ? `<label>Financial year
    <select class="ui-input">${years.map(({period}) => `<option value="${period}">${fy(period)}</option>`).join('')}</select>
  </label>` : '';
  sections.insertAdjacentHTML('beforeend', `<section id="donor-annual" data-accent="money" aria-labelledby="donor-annual-title">
    <div class="donor-annual-head">
      <h2 class="subject-section-title" id="donor-annual-title">Donations and other receipts</h2>
      ${field}
    </div>
    <div class="donor-annual-data" aria-live="polite">${yearHTML(years[0])}</div>
    <p class="entry-scope">Federal party returns only. Each receipt counts once. Branches are grouped by party.
      <a href="https://transparency.aec.gov.au/Download/AllAnnualData">Download AEC annual data (ZIP)</a></p>
  </section>`);
  const section = sections.querySelector('#donor-annual');
  section.querySelector('select')?.addEventListener('change', event => {
    section.querySelector('.donor-annual-data').innerHTML = yearHTML(years[event.target.selectedIndex]);
  });
}
