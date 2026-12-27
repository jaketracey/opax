import { shortDate } from './format.js';
// The server and browser use this same catalogue query and row renderer.
// Shared by the catalogue builder, collection filters and the section anchors on the report page.
export const FUNDING_SECTIONS = [
  ['funding-received', 'Funding received', ['funding_received']],
  ['funding-approved', 'Funding approved', ['funding_approved', 'funding_approved_total']],
  ['grant-expenditure', 'Grant expenses', ['grant_expenditure']],
  ['funding', 'Funding distributed', ['funding_distributed_total', 'funding_distributed']],
];
export const REPORT_COLLECTIONS = {
  royal_commission: { path: 'royal-commissions', title: 'Royal commissions', description: 'Reports, recommendations and hearing transcripts from royal commissions and other public inquiries.', source: 'Commission publishers and parliamentary report records', filters: [['jurisdiction', 'Jurisdiction'], ['status', 'Report status']] },
  integrity_report: { path: 'integrity', title: 'Integrity reports', description: 'Published reports from Australian integrity bodies, with case and operation names and hearing transcripts where held.', source: 'Integrity body publishers and parliamentary report records', filters: [['jurisdiction', 'Jurisdiction'], ['body', 'Integrity body']] },
  annual_report: { path: 'annual-reports', title: 'Annual reports', description: 'Commonwealth annual reports, arranged by body with each reporting year linked to its record.', source: 'Commonwealth Transparency Portal', filters: [['portfolio', 'Portfolio'], ['body_type', 'Body type'], ['year', 'Reporting year']] },
  agency_report: { path: 'agency-reports', title: 'Agency reports', description: 'Search public agencies and funded organisations by name, or find a funder or recipient mentioned in a report.', source: 'Agency publishers and parliamentary report records', filters: [['jurisdiction', 'Jurisdiction'], ['year', 'Reporting year'], ['status', 'Availability'], ['funding', 'Funding figures']] },
};
export const reportRoot = type => '/official-reports/' + REPORT_COLLECTIONS[type].path;
export const REPORT_QUERY_LIMIT = 240;
// Cross-collection links carry the search, never a filter or page from another collection.
export function reportSearchHref(type, query) {
  const path = type ? reportRoot(type) : '/official-reports';
  const q = query?.slice(0, REPORT_QUERY_LIMIT).trim();
  return q ? path + '?' + new URLSearchParams({ q }) : path;
}
const jurisdictions = { Cth: 'Commonwealth', NSW: 'New South Wales', Vic: 'Victoria', Qld: 'Queensland', WA: 'Western Australia', SA: 'South Australia', Tas: 'Tasmania', ACT: 'Australian Capital Territory', NT: 'Northern Territory' };
const jurisdictionCodes = new Set(Object.keys(jurisdictions).map(code => code.toLowerCase()));
export const jurisdictionName = value => jurisdictions[value] || value;
export const escapeReportHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esc = escapeReportHTML;
const fold = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[–—]/g, '-').replace(/[^a-z0-9]+/g, ' ').trim();
const words = value => fold(value).split(/\s+/).filter(Boolean);
export const PAGE_SIZE = 24;
export function reportState(params, type) {
  return Object.fromEntries(['q', ...REPORT_COLLECTIONS[type].filters.map(([key]) => key), 'sort', 'page'].map(key => [key, (params.get(key) || '').slice(0, REPORT_QUERY_LIMIT)]));
}
export function reportFilterCount(state, type) {
  return REPORT_COLLECTIONS[type].filters.filter(([key]) => state[key]).length + (state.sort && state.sort !== 'newest' ? 1 : 0);
}
export function reportFilterLabel(state, type) {
  const count = reportFilterCount(state, type);
  return `Filters and sort${count ? ` (${count})` : ''}`;
}
export function reportOptions(index, key) {
  const values = index.rows.flatMap(r => key === 'funding' ? (r.funding || []).map(f => f.type) : key === 'year' && index.type === 'annual_report' ? r.years.map(y => y.year) : key === 'portfolio' ? r.years.map(y => y.portfolio) : [r[key]]).filter(Boolean);
  return [...new Set(values)].sort((a, b) => key === 'year' ? b.localeCompare(a) : a.localeCompare(b));
}
const dateKey = row => row.years && Array.isArray(row.years) ? row.years.map(y => y.year + (y.date || '')).sort().at(-1) || '' : row.date || row.year || '';
function reportTerms(type, query = '') {
  let text = query;
  const years = [];
  let annualOnly = false;
  if (type === 'annual_report' || type === 'agency_report') {
    // Match a financial year as one field. Separate tokens can match a
    // calendar-year report and the date it was tabled the following year.
    const yearPair = /\b(?:fy\s*|financial\s+year\s+)?(\d{4})\s*[-–—/]\s*(\d{4}|\d{2})\b(?![-/]\d)/gi;
    text = text.replace(yearPair, (match, start, end) => {
      const next = String(Number(start) + 1);
      if (end !== next && end !== next.slice(-2)) return match;
      years.push(start + '-' + next.slice(-2));
      return ' ';
    });
    // Agency records also include statutory returns. Commonwealth rows
    // already represent annual reports, often without the phrase in the title.
    annualOnly = type === 'agency_report' && /\bannual\s+reports?\b/i.test(text);
    text = text.replace(/\bannual\s+reports?\b/gi, ' ');
  }
  const terms = words(text);
  const needles = [...new Set(terms.filter(w => !jurisdictionCodes.has(w)))];
  // Codes are jurisdictions, never fragments of "department" or "water".
  // Keep literal title phrases like "Highways Act" or "Aboriginal Investment NT"
  // without treating a search for "ACT police" as a match for "Police Act".
  const codes = terms.flatMap((code, i) => jurisdictionCodes.has(code)
    ? [{ code, phrase: i ? ' ' + terms[i - 1] + ' ' + code + ' ' : null }] : []);
  const matchesMetadata = (place, year, title) => years.every(y => y === year)
    && (!annualOnly || /\bannual\s+report\b/i.test(title))
    && codes.every(({ code, phrase }) => code === place?.toLowerCase()
      || (phrase && (' ' + fold(title) + ' ').includes(phrase)));
  return { needles, matchesMetadata, invalid: query.trim() && !fold(query) };
}
export function queryReports(index, state) {
  const { needles, matchesMetadata, invalid } = reportTerms(index.type, state.q);
  const annual = index.type === 'annual_report';
  // Only the overview ranks exact published titles ahead of newer hits.
  // Collection pages always honour the selected chronological or name sort.
  const titleQuery = annual && state.sort === 'relevance' && fold(state.q);
  const exact = new Set();
  // A query made up of punctuation alone must not match every record.
  const rows = invalid ? [] : index.rows.flatMap(row => {
    let r = row;
    if (annual) {
      if (state.body_type && row.body_type !== state.body_type) return [];
      const years = row.years.filter(y => {
        if ((state.year && y.year !== state.year) || (state.portfolio && y.portfolio !== state.portfolio)) return false;
        if (!matchesMetadata('Cth', y.year, y.title || row.title)) return false;
        if (!needles.length) return true;
        const haystack = fold([row.title, ...row.aliases, row.body_type, y.year, y.portfolio, y.title].join(' '));
        return needles.every(w => haystack.includes(w));
      });
      if (!years.length) return [];
      if (titleQuery) {
        const hit = years.findIndex(y => fold(y.title || `${row.title} Annual Report ${y.year}`) === titleQuery);
        if (hit >= 0) exact.add(row.id);
        if (hit > 0) years.unshift(...years.splice(hit, 1));
      }
      r = { ...row, years };
    } else {
      if (REPORT_COLLECTIONS[index.type].filters.some(([key]) => key !== 'funding' && state[key] && row[key] !== state[key])) return [];
      if (!matchesMetadata(row.jurisdiction, row.year, row.title)) return [];
      const haystack = fold([row.title, row.body, ...row.aliases, row.year, row.years, row.date, jurisdictionName(row.jurisdiction), row.operation].join(' '));
      const extra = needles.filter(w => !haystack.includes(w));
      if (index.type === 'agency_report' && (extra.length || state.funding)) {
        // Keep a recipient and the selected accounting basis together. Words from
        // different counterparties must not combine into a fictitious match.
        const funding = (row.funding || []).flatMap(f => {
          if (state.funding && f.type !== state.funding) return [];
          const terms = extra.filter(w => !fold(f.type).includes(w));
          const matches = terms.length ? f.names.filter(name => terms.every(w => fold(name).includes(w))) : [];
          return terms.length && !matches.length ? [] : [{ ...f, matches }];
        });
        if (!funding.length) return [];
        r = { ...row, funding };
      } else if (extra.length) return [];
    }
    return [r];
  });
  rows.sort((a, b) => (state.sort === 'title' ? 0 : state.sort === 'oldest' ? dateKey(a).localeCompare(dateKey(b)) : dateKey(b).localeCompare(dateKey(a))) || a.title.localeCompare(b.title) || (a.slug || a.id).localeCompare(b.slug || b.id));
  if (exact.size) rows.sort((a, b) => Number(exact.has(b.id)) - Number(exact.has(a.id)));
  const total = rows.length, reports = annual ? rows.reduce((sum, r) => sum + r.years.length, 0) : total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, parseInt(state.page, 10) || 1));
  const filtered = Boolean(state.q?.trim() || REPORT_COLLECTIONS[index.type].filters.some(([key]) => state[key]));
  return { rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total, reports, pages, page, filtered, available: index.rows.length, availableReports: index.count };
}
export function reportCount(result, type) {
  const n = value => value.toLocaleString('en-AU');
  const count = (value, all, singular, plural = singular + 's') => `${n(value)}${result.filtered ? ` of ${n(all)}` : ''} ${(result.filtered ? all : value) === 1 ? singular : plural}`;
  return type === 'annual_report' ? `${count(result.total, result.available, 'body', 'bodies')}, ${count(result.reports, result.availableReports, 'report')}` : count(result.total, result.available, type === 'royal_commission' ? 'inquiry' : 'report', type === 'royal_commission' ? 'inquiries' : 'reports');
}
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? shortDate(value) : value;
const metaHTML = values => values.filter(Boolean).map(esc).join(' · ');
function rowHTML(r, type) {
  if (type === 'annual_report') {
    const newest = r.years.reduce((latest, y) => y.year > latest.year ? y : latest, r.years[0]);
    return `<li class="or-row or-body"><h3>${esc(r.title)}</h3><p class="or-row-meta">${metaHTML([newest.portfolio, r.body_type])}</p><ul class="or-years" aria-label="Reporting years for ${esc(r.title)}" role="list">${r.years.map(y => `<li><a href="/report/${esc(y.slug)}"><span class="visually-hidden">${esc(r.title)} annual report </span>${esc(y.year.replace('-', '–'))}</a></li>`).join('')}</ul></li>`;
  }
  let meta;
  if (type === 'royal_commission') {
    const years = r.years.split(', ').filter(Boolean);
    const inquiry = r.inquiry_type && r.inquiry_type !== 'royal_commission' ? r.inquiry_type.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()) : '';
    meta = [jurisdictionName(r.jurisdiction), years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0], r.final_date ? `Final report ${day(r.final_date)}` : r.status, inquiry];
  } else {
    meta = [type === 'integrity_report' ? r.body : '', jurisdictionName(r.jurisdiction), r.year?.replace('-', '–'), r.date ? day(r.date) : '', type === 'agency_report' ? r.status : '', r.operation ? `Case / operation: ${r.operation}` : ''];
  }
  const disclosures = type === 'agency_report' ? (r.funding || []).map(f => {
    const section = FUNDING_SECTIONS.find(([, label]) => label === f.type);
    if (!section) return '';
    const names = f.matches?.length ? ` · ${esc(f.matches.slice(0, 3).join(', '))}` : '';
    return `<a href="/report/${esc(r.slug)}#${section[0]}">${esc(f.type)}${names}</a>`;
  }).join(' · ') : '';
  return `<li class="or-row"><h3><a href="/report/${esc(r.slug)}">${esc(r.title)}</a></h3><p class="or-row-meta">${metaHTML(meta)}</p>${disclosures ? `<p class="or-row-meta">${disclosures}</p>` : ''}${r.transcripts ? `<p class="or-transcripts">${r.transcripts.toLocaleString('en-AU')} hearing ${r.transcripts === 1 ? 'transcript' : 'transcripts'} held</p>` : ''}</li>`;
}
export function reportPageHref(type, state, page) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...state, page: String(page) })) if (value && !(key === 'page' && page === 1) && !(key === 'sort' && value === 'newest')) params.set(key, value);
  return reportRoot(type) + (params.size ? '?' + params : '');
}
export function reportRowsHTML(rows, type) {
  return `<ul class="ui-list or-results" data-density="airy" role="list">${rows.map(r => rowHTML(r, type)).join('')}</ul>`;
}
export function reportResultsHTML(result, type, state) {
  if (!result.total) {
    const relax = type === 'agency_report' && state.status
      ? `<a href="${esc(reportPageHref(type, { ...state, status: '' }, 1))}" data-or-page>Search without the availability filter</a>` : '';
    const searchAll = state.q?.trim() ? `<a href="${esc(reportSearchHref(null, state.q))}">Search all official reports</a>` : '';
    return `<div class="or-empty"><h3>No ${type === 'royal_commission' ? 'inquiries' : 'reports'} match ${state.q?.trim() ? `&quot;${esc(state.q.trim())}&quot;` : 'these filters'}</h3><p>Try a shorter name, another year or fewer filters.</p>${relax}${searchAll}<a href="${reportRoot(type)}" data-or-clear>Clear search and filters</a></div>`;
  }
  const pageLink = (label, page) => `<a href="${esc(reportPageHref(type, state, page))}" data-or-page>${label}</a>`;
  const pager = result.pages > 1 ? `<nav class="or-pagination" aria-label="Report results pages">${result.page > 1 ? pageLink('First', 1) + pageLink('Previous', result.page - 1) : ''}<span>Page ${result.page} of ${result.pages}</span>${result.page < result.pages ? pageLink('Next', result.page + 1) + pageLink('Last', result.pages) : ''}</nav>` : '';
  return reportRowsHTML(result.rows, type) + pager;
}
