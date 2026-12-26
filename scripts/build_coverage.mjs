import {shortDate} from '../portal/public/format.js';
import {fy} from '../portal/public/money-scope.js';
import {serializeQuery} from '../portal/public/datatable.js';
import {readdirSync, readFileSync} from 'node:fs';
import {nswHansardCoverageNote} from './nsw_hansard_coverage.mjs';

const publicRoot = new URL('../portal/public/', import.meta.url);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const number = value => {
  if (!Number.isSafeInteger(value) || value < 0) throw Error(`Invalid coverage count: ${value}`);
  return value.toLocaleString('en-AU');
};
const range = values => {
  const sorted = [...new Set(values.filter(Boolean).map(String))].sort();
  return sorted.length ? sorted[0] === sorted.at(-1) ? sorted[0] : `${sorted[0]} to ${sorted.at(-1)}` : 'Dates not recorded';
};
const years = (rows, field) => range(rows.map(row => row[field]?.slice(0, 4)));
const sum = values => values.reduce((a, b) => a + b, 0);
const search = kind => `/ask?view=search&kind=${kind}`;
// The one coverage input the release build regenerates (build:search) rather than the nightly
// publishing it: stamp_assets.mjs --files lists it, so the restamp commits it with the table.
export const SEARCH_CATALOG_MANIFEST = 'search-catalog/manifest.json';

export function senateGapNote(corpus) {
  const coverage = corpus.refresh?.federal_hansard_coverage;
  const pending = coverage?.backfill_pending_days_by_year;
  const gap = (pending ? Object.entries(pending).filter(([, n]) => n > 0).map(([y]) => Number(y))
    : coverage?.unpublished_senate_years || [])
    .filter(year => year >= 2014 && year <= 2019).sort((a, b) => a - b);
  const runs = [];
  for (const year of new Set(gap)) {
    const last = runs.at(-1);
    if (last && last[1] + 1 === year) last[1] = year;
    else runs.push([year, year]);
  }
  return runs.length ? `Senate Hansard for ${runs.map(([a, b]) => a === b ? a : `${a} to ${b}`).join(', ')} is not yet held.` : '';
}

/** Read published snapshots, never fetch publishers or open private build inputs.
 * Counts below name their units: corpus resources, catalogue rows and register
 * totals are different populations. Stamping regenerates this alongside Methods.
 */
export function coverageCollections(read = path => JSON.parse(readFileSync(new URL(path, publicRoot), 'utf8'))) {
  const rows = [];
  const add = (id, group, name, href, publisher, scope, count, unit, reuse, refresh, snapshot, source, note = '') => {
    number(count);
    const row = {id, group, name, href, publisher, scope, count, unit, reuse, refresh, snapshot, source, note};
    rows.push(row);
    return row;
  };
  const manual = 'Reviewed snapshot; updated by manual intake or promotion.';
  const weekly = 'Weekly checks; last good snapshot kept when acquisition is held.';
  const corpus = read('corpus.json');
  const nswGapNote = nswHansardCoverageNote(read('nsw-hansard-coverage.json'));
  const corpusNotes = source => {
    const name = source.name;
    if (/AEC donations/.test(name)) return ['Australian Electoral Commission', 'Commonwealth', 'CC BY 4.0. Classified corpus records; current map rows are counted separately.', '/money', 'Reviewed AEC export; amended source rows await reconciliation.'];
    if (/Federal bill|Original federal bill/.test(name)) return ['Parliament of Australia', 'Commonwealth', 'Source document terms; text and metadata are separate records.', '/bills', 'Nightly pipeline; automatic bill acquisition currently paused.'];
    if (/MLCI|GrantConnect|Grant research/.test(name)) return ['Department of Infrastructure; Department of Finance (GrantConnect); attributed research sources', 'Commonwealth', 'GrantConnect CC BY 3.0 AU; other source terms and attributed notes.', search('all'), 'Dated research intake and manual supplements; GrantConnect acquisition currently paused.'];
    if (/notional/.test(name)) return ['Australian Electoral Commission', 'Commonwealth', 'CC BY 4.0; notional baseline, not an election result.', '/subject/electorate', manual];
    if (/representation/.test(name)) return ['Parliamentary rosters', 'Federal and state', 'Source terms; historical observations, not current tenure.', '/subject/person', manual];
    if (/Prime Minister|Government.*(releases|statements)|Premier releases|Treasury/.test(name)) {
      const publisher = /Prime Minister/.test(name) ? 'Department of the Prime Minister and Cabinet' : /NSW/.test(name) ? 'NSW Government' : /Queensland/.test(name) ? 'Queensland Government' : /Victorian/.test(name) ? 'Premier of Victoria' : 'Australian Treasury';
      return [publisher, /NSW/.test(name) ? 'NSW' : /Queensland/.test(name) ? 'Queensland' : /Victorian/.test(name) ? 'Victoria' : 'Commonwealth', 'Open source grants recorded with each release; check its citation.', search('press_release'), 'Nightly where permitted; dated supplement windows remain as listed.'];
    }
    if (/divisions/.test(name)) return ['They Vote For You and the publishing parliaments', 'Federal, NSW, Victoria, Queensland', 'TVFY database: ODbL; parliamentary source terms also apply.', '/sitting', 'Nightly checks; state coverage differs.'];
    const committee = /^(Senate|House|Joint) committee hearings$/.exec(name)?.[1].toLowerCase();
    if (committee) {
      const latest = corpus.refresh?.latest_source_dates?.[`committee_${committee}`];
      const paused = corpus.refresh?.source_access?.committees?.status === 'paused';
      const href = committee === 'senate' ? '/estimates' : `${search('speech')}&chamber=${committee}_committee`;
      const notes = [
        latest && `The latest hearing in OPAX was on ${shortDate(latest)}.`,
        paused && 'Automated access to ParlInfo is paused.',
        committee === 'senate' && 'Includes Senate estimates from locally saved Proof PDFs.',
      ].filter(Boolean);
      return ['Parliament of Australia', 'Commonwealth', 'Parliamentary copyright; CC BY-NC-ND 4.0, with source exceptions.', href, notes.join(' ') || 'See the source snapshot for coverage.'];
    }
    const jurisdiction = /NSW/.test(name) ? 'NSW' : /Victorian/.test(name) ? 'Victoria' : /QLD/.test(name) ? 'Queensland' : /SA Parliament/.test(name) ? 'South Australia' : /ACT/.test(name) ? 'ACT' : 'Commonwealth';
    const publisher = {NSW:'Parliament of New South Wales', Victoria:'Parliament of Victoria', Queensland:'Queensland Parliament', 'South Australia':'Parliament of South Australia', ACT:'ACT Legislative Assembly', Commonwealth:'Parliament of Australia'}[jurisdiction];
    const reuse = jurisdiction === 'Victoria' ? 'Parliamentary copyright; specific permission for fair, accurate and free reuse.' : ['Commonwealth', 'ACT'].includes(jurisdiction) ? 'CC BY-NC-ND 4.0; source exceptions apply.' : 'Parliamentary copyright; consult the source terms.';
    return [publisher, jurisdiction, reuse, search('speech'), ['Queensland','South Australia'].includes(jurisdiction) ? 'Automatic acquisition paused; stored coverage retained.' : 'Nightly checks where permitted.'];
  };
  corpus.sources.forEach((source, i) => {
    const [publisher, jurisdiction, reuse, href, refresh] = corpusNotes(source);
    add(`corpus-${i}`, 'Search corpus', source.name, href, publisher, `${jurisdiction}; ${source.coverage}`, source.docs, 'source records', reuse, refresh, corpus.version, '/corpus.json', /Senate.*openaustralia/i.test(source.name) ? senateGapNote(corpus) : /NSW.*Hansard|NSW Parliament/.test(source.name) ? nswGapNote : '');
  });

  // Headline figures, like the directory, are available before the live counters load.
  add('speeches', 'Parliament', 'Parliamentary speeches', search('speech'), 'Australian parliaments', 'House, Senate and committee contributions, with selected state and territory debates. Coverage varies by chamber and year.', corpus.collected_speeches, 'collected speeches', 'Check the parliamentary source terms below.', 'Nightly checks where permitted.', corpus.version, '/corpus.json');
  const bills = read('bills/index.json');
  add('federal-bills', 'Parliament', 'Federal bill registry', '/bills', 'Parliament of Australia', `Commonwealth; ${years(bills.bills, 'introduced')}. Registry entries, distinct from corpus text versions.`, bills.count, 'bills', 'Source document terms; model summaries labelled.', 'Nightly pipeline; acquisition currently paused.', bills.generated_at, '/bills/index.json');
  const divisions = read('divisions/index.json');
  add('division-catalogue', 'Parliament', 'Recorded division catalogue', '/sitting', 'They Vote For You; Parliament of New South Wales; Parliament of Victoria; Queensland Parliament', `Federal, NSW, Victoria, Queensland; ${years(divisions.divisions, 'date')}. Individual records available through bills and member pages.`, divisions.count, 'division records', 'ODbL for TVFY database; parliamentary source terms.', 'Nightly checks; last good records retained.', corpus.version, '/divisions/index.json');
  for (const [jur, name] of [['tas','Parliament of Tasmania'], ['act','ACT Legislative Assembly']]) {
    const d = read(`bills-${jur}/data.json`);
    add(`bills-${jur}`, 'Parliament', `${jur === 'tas' ? 'Tasmanian' : 'ACT'} bill register`, '/register/state-bills', name, `${jur === 'tas' ? 'Tasmania' : 'ACT'}; ${years(d.bills, 'introduced_date')}. ${d.scope}`, d.counts.bills, 'bill metadata records', `${d.licence.name}. Registry facts and original links only; document bodies withheld.`, manual, d.generated_at, `/bills-${jur}/data.json`);
  }
  const instruments = read('instruments/manifest.json');
  add('instruments', 'Parliament', 'Federal legislative instruments', search('instrument'), 'Office of Parliamentary Counsel, Federal Register of Legislation', 'Commonwealth; in-force title listing at the snapshot, with bounded version dates. This is not a historical series.', instruments.exported, 'exported titles', 'CC BY 4.0, with FRL exceptions; metadata only.', 'Thursday checks with completeness guards.', instruments.generated_at, '/instruments/manifest.json', `${number(instruments.count)} titles listed by FRL; ${number(instruments.unresolved_gap)} unresolved at export.`);
  const video = read('video/senate.json');
  add('senate-video', 'Parliament', 'Senate video', '/video/senate', video.meta.channel.title, `Commonwealth; ${years(video.videos, 'date')}`, video.videos.length, 'video links', video.meta.use, 'Nightly feed checks; back catalogue supplement.', video.meta.updated, '/video/senate.json', `${number(video.meta.counts.question_time)} Question Time; ${number(video.meta.counts.first_speech)} first speeches; ${number(video.meta.counts.other)} other.`);

  // The same public video selections used to build /hubs/estimates-video.json.
  // The generated hub itself is absent on a clean checkout.
  const videoDir = new URL('./hubs/estimates-video/', import.meta.url);
  const months = readdirSync(videoDir).filter(name => /^\d{4}-\d{2}\.json$/.test(name)).sort();
  const packs = months.map(name => JSON.parse(readFileSync(new URL(name, videoDir), 'utf8')));
  const hearings = packs.flatMap(pack => Object.values(pack.hearings));
  if (hearings.length) add('estimates-video', 'Parliament', 'Senate estimates videos', '/video/estimates', 'Parliament of Australia', `Commonwealth, ${range(months.map(name => name.slice(0, 4)))}. Some hearings have multiple parts.`, sum(hearings.map(h => h.videos.length)), 'video links', 'Parliamentary broadcasting terms apply. The videos stay with the publisher.', manual, packs.map(pack => pack.updated).sort().at(-1), '/hubs/estimates-video.json', `${number(hearings.length)} hearing days by committee, including ${number(hearings.filter(h => h.summary).length)} with a summary and Hansard.`);

  const rc = read('royal-commissions/index.json'), integrity = read('integrity-reports/index.json');
  const commissions = rc.commissions.map(c => read(c.file.slice(1)).commission);
  add('royal-commissions', 'Official reports and inquiries', 'Royal commissions and comparable public inquiries', '/official-reports/royal-commissions', 'The named commissions; government response publishers; Parliament of Victoria tabled copies', `All nine jurisdictions; loaded report dates ${years(rc.commissions.flatMap(c => c.reports), 'date')}. Some inquiries are listed by transcripts only.`, rc.meta.counts.commissions, 'inquiries', 'Document-specific copyright and reuse terms; citations retain publisher links.', `${weekly} Manual publisher supplements included.`, rc.meta.snapshot_at, '/royal-commissions/index.json', `${number(rc.meta.counts.recommendations)} recommendations; ${number(rc.meta.counts.with_status)} have a published government status. Inquiry types are retained.`);
  add('integrity-reports', 'Official reports and inquiries', 'Integrity body reports', '/official-reports/integrity', integrity.bodies.map(b => b.name).join('; '), `Commonwealth and all states and territories; ${years(integrity.reports, 'date')}`, integrity.meta.counts.records, `reports from ${number(integrity.meta.counts.bodies_loaded)} bodies`, 'Terms differ by body: NACC and Queensland CCC CC BY 4.0; other copyright and tabled-copy terms recorded per body/document.', `${weekly} Manual publisher supplements included.`, integrity.meta.snapshot_at, '/integrity-reports/index.json', `${number(integrity.meta.counts.findings)} quoted findings or opinions; ${number(integrity.meta.counts.recommendations)} recommendations. Allegations are not findings.`);
  const integrityTranscripts = Object.values(integrity.transcripts.files).flatMap(file => read(file.slice(1)).transcripts);
  const inquiryTranscripts = commissions.flatMap(c => c.transcripts);
  const transcripts = [...inquiryTranscripts, ...integrityTranscripts];
  add('hearing-transcripts', 'Official reports and inquiries', 'Commission hearing transcripts', search('report'), 'The listed inquiry and integrity commissions, including the Law Enforcement Conduct Commission', `All nine jurisdictions; ${years(transcripts, 'date')}. Selected hearings, not a complete hearing record.`, rc.meta.counts.transcripts + sum(Object.values(integrity.transcripts.counts)), 'transcripts listed', 'Publisher copyright, redactions and suppression orders retained. Integrity transcripts are linked, not republished.', 'Manual publisher intake.', integrity.transcripts.intake.snapshot_at, '/integrity-reports/index.json', `${number(rc.meta.counts.transcripts)} inquiry and ${number(sum(Object.values(integrity.transcripts.counts)))} integrity transcript listings. Evidence, not findings; open the hearing section of a report record.`);
  const text = read('transcripts/index.json'), textCounts = Object.values(text.commissions).map(c => c.counts);
  add('transcript-text', 'Official reports and inquiries', 'Licensed hearing transcript text', search('report'), Object.values(text.commissions).map(c => c.name).join('; '), `Commonwealth and NSW; ${years(inquiryTranscripts.filter(t => t.full_text), 'date')}`, sum(textCounts.map(c => c.transcripts)), 'licensed transcript records', 'CC BY 4.0. Transcripts recording publication orders or pseudonymous witnesses are not quoted.', 'Manual publisher intake and checked text export.', text.built_at, '/transcripts/index.json', `${number(sum(textCounts.map(c => c.quote)))} may be quoted; ${number(sum(textCounts.map(c => c.no_quotes)))} remain page pointers without quotations.`);
  const annual = read('annual-reports/index.json'), ac = annual.meta.counts;
  const reportingBodies = annual.bodies.filter(body => Object.keys(body.reports).length).length;
  const annualRow = add('annual-reports', 'Official reports and inquiries', 'Commonwealth annual report tables', '/official-reports/annual-reports', annual.meta.source, `Commonwealth; ${range(ac.years)}. Remuneration and bands from ${ac.coverage.remuneration[0]}; suppliers from ${ac.coverage.suppliers[0]}; headline figures from ${ac.coverage.headline[0]}. Latest year still being tabled.`, ac.reports, `reports across ${number(reportingBodies)} bodies`, 'Non-corporate Commonwealth entities CC BY 4.0; corporate entities and companies retain their copyright.', weekly, annual.meta.legacy_files.built_at, '/annual-reports/index.json', `${number(ac.kmp_rows)} named remuneration rows; ${number(ac.band_rows)} band rows; ${number(ac.supplier_rows)} supplier rows; ${number(ac.headline_rows)} headline rows.`);
  // A body can have tables without a report in some years. Count the report
  // entries themselves, not table rows or the number of active bodies.
  const byYear = ac.years.map(year => ({year, count: annual.bodies.filter(body => body.reports[year]).length}));
  if (sum(byYear.map(row => row.count)) !== ac.reports) throw Error('Commonwealth report totals disagree');
  annualRow.byYear = byYear;
  annualRow.bodies = reportingBodies;
  const agency = read('agency-reports/index.json');
  const agencyRow = add('agency-reports', 'Official reports and inquiries', 'Agency reports and quoted figures', '/official-reports/agency-reports', 'Commonwealth, state and territory agencies and the Victorian and South Australian parliaments', `All nine jurisdictions; ${range(agency.documents.map(d => d.reporting_year))}. ${number(agency.meta.counts.catalogue_only ?? 0)} listings have catalogue details only.`, agency.meta.counts.documents, 'report records', 'Document-specific terms; verbatim figures and source page links. OCR is marked.', 'Publisher PDFs checked by SHA-256 and SA Parliament tabling records.', agency.meta.snapshot_at, '/agency-reports/index.json', `${number(agency.meta.counts.facts)} figures with page references from ${number(agency.meta.counts.documents_read)} documents read. ${number(agency.documents.filter(d => d.text_source === 'ocr').length)} documents read with OCR.`);
  // The agency index also contains statutory returns and companion statements.
  // Use the publisher's document type, not an agency name, year or file slug.
  const reports = agency.documents.filter(d => /\bannual report\b/i.test(d.kind));
  const readReports = reports.filter(d => d.status === 'read').length;
  const listed = reports.filter(d => d.status === 'catalogue_only').length;
  if (readReports + listed !== reports.length) throw Error('Unknown annual report status');
  const annualSubset = add('agency-annual', agencyRow.group, 'Agency annual reports', agencyRow.href, agencyRow.publisher, `${range(reports.map(d => d.reporting_year))}. Part of the agency report collection. Counts editions labelled as annual reports, including catalogue listings. Some also appear in the Commonwealth tables.`, reports.length, 'annual report entries', agencyRow.reuse, agencyRow.refresh, agencyRow.snapshot, agencyRow.source, `${number(readReports)} read and ${number(listed)} catalogue only.`);
  annualSubset.annual = {readReports, listed};
  const funding = read('agency-reports/funding.json');
  add('agency-funding', agencyRow.group, 'Funding in agency reports', agencyRow.href, agencyRow.publisher, `${range(funding.facts.map(d => d.reporting_year))}. ${funding.scope}`, funding.facts.length, 'selected funding figures', agencyRow.reuse, agencyRow.refresh, funding.snapshot_at, '/agency-reports/funding.json');
  const audit = read('audit/manifest.json');
  add('qao', 'Official reports and inquiries', 'Queensland audit reports', '/audit', 'Queensland Audit Office', `Queensland; ${range(audit.facets.year)}`, audit.count, 'report records', 'CC BY 4.0 with per-report exceptions. PDF bodies and responses remain held under document terms.', weekly, audit.generated_at, '/audit/manifest.json', `${number(audit.html_recommendations)} HTML recommendations.`);
  const catalog = read(SEARCH_CATALOG_MANIFEST);
  add('official-report-records', 'Official reports and inquiries', 'Official report record pages and JSON', '/official-reports', 'Publishers of the four official-report collections above', 'Coverage follows the inquiry, integrity, Commonwealth annual-report and agency-report collections. These records overlap those totals.', catalog.counts.report, 'searchable report records', 'Source-cited records at /report/<slug>; JSON at /api/report/<slug>. Original document terms apply.', 'Rebuilt from the published collections at release.', corpus.version, '/search-catalog/manifest.json', 'One record per integrity report or agency document, per Commonwealth body-year, or per inquiry grouping its documents. Uncitable body-year stubs are excluded.');

  for (const [jur, title] of [['','Commonwealth'], ['qld','Queensland'], ['vic','Victoria'], ['tas','Tasmania']]) {
    const path = `graph/money${jur ? '.' + jur : ''}.json`, d = read(path), m = d.meta;
    add(`receipts-${jur || 'federal'}`, 'Money', `${title} political receipts`, `/money/receipts${jur ? '?jur=' + jur : ''}`, m.commission || 'Australian Electoral Commission', `${title}; ${m.coverage}. Map and ledger are selected projections.`, m.rows_considered, 'source rows considered for the map', m.licence || 'CC BY 4.0 (Australian Electoral Commission).', jur ? weekly : 'Reviewed AEC export; amended source rows await reconciliation.', m.generated, '/' + path, 'Disclosed receipts include categories other than donations. State and federal totals are never added.');
  }
  const receipts = read('graph/money-receipts.json');
  add('selected-receipts', 'Money', 'Federal party receipts in the ledger', '/money/receipts', 'Australian Electoral Commission', `Commonwealth, ${receipts.meta.coverage}. ${receipts.meta.methodology}`, sum(receipts.edges.map(e => e.count)), 'selected receipt records', 'CC BY 4.0. Includes receipt types other than donations.', manual, receipts.meta.generated, '/graph/money-receipts.json');
  const extra = read('graph/aec-extras.json'), campaigners = read('graph/campaigners.json');
  for (const [id, title, field, scope] of [['aec-returns','AEC annual return totals','ext_aec_returns',extra.meta.coverage.returns], ['aec-debts','AEC disclosed debts','ext_aec_debts',extra.meta.coverage.debts], ['aec-benefits','AEC benefits and capital contributions','ext_aec_benefits',`Benefits ${extra.meta.coverage.discretionary_benefits}; capital contributions ${extra.meta.coverage.capital_contributions}`]]) {
    add(id, 'Money', title, '/subject/party', 'Australian Electoral Commission', `Commonwealth; ${scope}. Party pages show their published slices.`, extra.meta.counts.rows[field], 'source rows', extra.meta.licence, 'Reviewed source snapshot and derived export.', extra.meta.generated, '/graph/aec-extras.json');
  }
  add('campaigners', 'Money', 'Campaigners, associated entities and third parties', '/subject/campaigner', 'Australian Electoral Commission', `Commonwealth; annual returns to ${campaigners.meta.latest_year}. Roster requires at least $${number(campaigners.meta.floor)} in a reported year.`, campaigners.meta.counts.entities, 'entities in the roster', campaigners.meta.licence, 'Reviewed source snapshot and derived export.', campaigners.meta.generated, '/graph/campaigners.json');
  for (const jur of ['federal','qld']) {
    const d = read(`graph/grants.${jur}.json`), m = d.meta;
    add(`grants-${jur}`, 'Money', `${m.label} grants`, `/money/grants?jur=${jur}`, jur === 'federal' ? 'Department of Finance, GrantConnect' : 'Queensland Government Investment Portal', `${m.label}; ${range(m.years)} (source-record years). ${m.threshold}`, m.counts.grants, jur === 'federal' ? 'award records' : 'annual funding lines', m.licence, jur === 'federal' ? 'Scheduled checks; automatic acquisition paused, manual GrantConnect supplement included.' : 'Retained source snapshot; guarded export.', m.generated, `/graph/grants.${jur}.json`, 'This count covers the source collection. The linked search and CSV cover selected recipient records. Some funding histories are incomplete. Awards measure commitments and annual funding lines measure spending. Source date anomalies remain visible.');
  }
  const suppliers = read('suppliers.json'), sm = suppliers.meta, agencies = read('agencies.json').meta;
  add('contracts', 'Money', 'Commonwealth contracts', '/money/contracts', 'Department of Finance, AusTender', `Commonwealth; notice dates ${sm.published_from} to ${sm.published_to}. Current collection window starts ${sm.publication_window_start}; older records supplement missing notices.`, sm.contract_count, 'contracts at latest recorded value', sm.licence, 'Nightly acquisition; monthly guarded supplier and agency exports.', sm.generated_at, '/suppliers.json', `${number(sm.supplier_count)} suppliers; ${number(agencies.agency_count)} agencies. Awards, not verified expenditure; amendments are not added together.`);
  const states = read('state-contracts/manifest.json');
  const registers = Object.entries(states.sources).sort(([a], [b]) => a.localeCompare(b));
  if (sum(registers.map(([, r]) => r.count)) !== states.count) throw Error('State contract totals disagree');
  add('state-contracts', 'Money', 'State and territory contracts', '/money/state-contracts', 'State and territory procurement registers and published disclosures', 'Selected public records. Coverage, dates and value definitions vary by register. This total includes the individual jurisdictions listed here.', states.count, 'contract records', 'Publisher terms apply. Disclosed values do not establish amounts paid.', manual, states.as_of, '/state-contracts/manifest.json');
  for (const [jur, register] of registers) {
    const href = '/money/state-contracts?' + serializeQuery({filters:{jurisdiction:[jur]}}, 't');
    add('contracts-' + jur.toLowerCase(), 'Money', jur + ' contracts', href, register.name, register.coverage, register.count, 'contract records', 'Publisher terms apply. Part of the state and territory register.', manual, states.as_of, '/state-contracts/manifest.json');
  }
  add('supplier-profiles', 'People and interests', 'Federal contract suppliers', '/subject/supplier', 'Department of Finance, AusTender', 'Supplier profiles from the published Commonwealth contract collection, including older notices.', sm.supplier_count, 'supplier profiles', sm.licence, 'Monthly supplier export.', sm.generated_at, '/suppliers.json');
  add('contracting-agencies', 'People and interests', 'Federal contracting agencies', '/subject/agency', 'Department of Finance, AusTender', 'Agency profiles from the published Commonwealth contract collection.', agencies.agency_count, 'agency profiles', sm.licence, 'Monthly agency export.', agencies.generated_at, '/agencies.json');

  const register = (id, title, href, publisher, jurisdiction, scopeField, unit, count) => {
    const d = read(`${id}/data.json`);
    const recordRows = d.rows || d.aggregates;
    const scope = scopeField ? range(recordRows.map(r => r[scopeField])) : d.scope;
    add(id, 'Registers and public finance', title, href, publisher, `${jurisdiction}; ${scope}`, count ? count(d) : recordRows.length, unit, d.licence?.name || 'CC BY 4.0, as recorded with each source document or row; exceptions retained.', manual, d.promotion.snapshot_date, `/${id}/data.json`);
  };
  register('budget', 'Federal Budget papers and figures', '/budget', 'Australian Treasury; Department of Finance; publishing portfolios', 'Commonwealth', null, 'published fiscal aggregate cells', d => d.aggregates.length);
  rows.at(-1).note = `${number(read('budget/data.json').measure_count)} measure records; source document and portfolio indexes also listed. Estimates, projections and actuals retain their labels.`;
  register('sa-budget', 'South Australian historical budget tables', '/budget', 'Department of Treasury and Finance, Government of South Australia', 'South Australia; 2015-16 Budget vintage', 'fiscal_year', 'published cells');
  register('sa-grants', 'Grants SA historical funded projects', '/register/sa-grants', 'Department of Human Services, Government of South Australia', 'South Australia', 'year', 'project rows');
  register('tax-expenditures', 'Tax expenditures', '/register/tax-expenditures', 'Australian Treasury', 'Commonwealth; 2025-26 statement', 'measure_year', 'published estimate cells');
  rows.at(-1).note = 'Revenue forgone estimates against tax benchmarks; publisher-withheld cells are excluded. Estimates are not cash payments and must not be added as a spending total.';
  register('gov-advertising', 'Government advertising expenditure', '/register/gov-advertising', 'Department of Premier and Cabinet, Victoria', 'Victoria only', 'financial_year', 'published table cells');
  register('government-finance', 'Government finance statistics', '/register/government-finance', 'Australian Bureau of Statistics', 'Australia; national, state and territory, local and consolidated government sectors as published', 'reference_year', 'financial and function cells', d => d.rows.length + d.function_rows.length);
  rows.at(-1).note = 'Published sector totals and spending by function are kept separately; OPAX does not add government levels together.';
  const gifts = read('vic-gifts/data.json');
  add('vic-gifts', 'Registers and public finance', 'Ministerial gifts, benefits and hospitality', '/register/vic-gifts', 'Department of Premier and Cabinet, Victoria', `Victoria; ${range(gifts.registers.flatMap(r => [r.document.period.start, r.document.period.end]))}. Ministers and parliamentary secretaries, not ordinary members\' returns.`, gifts.promotion.counts.rows, 'register rows', 'CC BY 4.0, with website exceptions and attribution.', manual, gifts.promotion.snapshot_date, '/vic-gifts/data.json');
  // ACT invoices live in D1, not public JSON. Pin the approved source snapshot's
  // own reconciliation, never a private table dump or an unreviewed staged row.
  const invoice = JSON.parse(readFileSync(new URL('../data/staged/act-invoices/hub.json', import.meta.url), 'utf8'));
  const invoiceCount = JSON.parse(readFileSync(new URL('../data/staged/act-invoices/reconciliation.json', import.meta.url), 'utf8'));
  add('act-invoices', 'Registers and public finance', 'ACT notifiable invoices', '/register/act-invoices', invoice.publisher, `ACT; ${invoice.catalogued_period}. Some payment dates predate the stated register start.`, invoiceCount.rows, 'records in the approved snapshot', invoice.licence, 'Manual reviewed snapshot; not acquired nightly.', invoice.snapshot, '/register/act-invoices', 'Invoices valued at $25,000 or more; individual payments can be smaller. Source rows are not a unique invoice count or all ACT spending.');

  const people = read('parliamentarians.json'), interests = read('interests/index.json'), pay = read('pay.json'), expenses = read('expenses.json'), fits = read('fits.json'), access = read('access.json');
  add('people', 'People and interests', 'Parliamentarian profiles', '/subject/person', 'Publishing parliaments; OpenAustralia; verified roster sources', `Federal and state speech record since ${people.meta.since}; roster dates differ.`, people.meta.people, 'profiles', 'Source-specific terms; portraits individually credited.', 'Guarded exports from speech and roster records.', people.meta.generated, '/parliamentarians.json');
  add('interests', 'People and interests', 'Members\' and senators\' interests', '/declared', 'Parliament of Australia; Queensland Parliament', 'House and Senate, 48th Parliament; Queensland, 58th Parliament. Entries as declared, not verified by OPAX.', interests._meta.rows, `declared entries across ${number(interests._meta.people)} people`, 'Federal registers CC BY-NC-ND; Queensland reuse not verified. Source facts and page links, not rewritten declarations.', 'Federal acquisition paused; retained reviewed register snapshots.', interests._meta.generated, '/interests/index.json');
  add('pay', 'People and interests', 'Parliamentary pay', '/subject/person', pay.meta.sources.map(s => s.publisher).filter((v, i, a) => a.indexOf(v) === i).join('; '), `Commonwealth; ${pay.meta.from} to ${pay.meta.as_of}. Calculated pay for recorded posts, not payslips.`, pay.meta.people, 'people with pay records', 'Published determinations and source terms; calculations identified.', 'Monthly checks and guarded export.', pay.meta.generated, '/pay.json');
  add('expenses', 'People and interests', 'Parliamentarians\' work expenses', '/subject/person', 'Independent Parliamentary Expenses Authority', `Commonwealth; ${expenses.meta.from} to ${expenses.meta.to}. Profile summaries retain adjustments.`, expenses.meta.rows, `source lines; ${number(expenses.meta.people)} linked profiles`, expenses.meta.licence, 'Monthly checks for new quarterly releases; guarded export.', expenses.meta.generated, '/expenses.json');
  add('diaries', 'People and interests', 'Ministerial diaries', '/subject/donor', 'The Cabinet Office, NSW; Queensland Cabinet Office', 'NSW and Queensland; dated meetings in retained diaries, including NSW from 2019 and the current Queensland government from November 2024. Profiles show matched slices.', access.meta.meetings_rows, 'source meeting rows', 'Source-specific terms; matched names and meetings do not establish influence.', 'NSW checked weekly; Queensland monthly. Matched slices exported weekly.', access.meta.generated, '/access.json');
  add('lobbyists', 'People and interests', 'Lobbyist registers and Queensland contacts', '/subject/donor', 'Attorney-General\'s Department; NSW Electoral Commission; Queensland Integrity Commission; Victorian Public Sector Commission; Department of the Premier and Cabinet, South Australia; Public Sector Commission, Western Australia', 'Commonwealth, NSW, Queensland, Victoria, South Australia, Western Australia; register snapshots. Queensland contact disclosures from 2016. Profiles show matched slices.', corpus.refresh.structured_sources.lobbyist_firms, 'source firms', 'Per-register terms; registration is a disclosure, not a finding.', weekly, corpus.version, '/corpus.json', `${number(corpus.refresh.structured_sources.lobbyist_client_links)} client links; ${number(corpus.refresh.structured_sources.lobbyist_people)} people; ${number(corpus.refresh.structured_sources.lobbyist_contact_disclosures)} Queensland contact disclosures.`);
  add('fits', 'People and interests', 'Foreign Influence Transparency Scheme', '/subject/donor', 'Attorney-General\'s Department', 'Commonwealth public-register snapshot; current and ceased relationships. Entity profiles show matched slices.', fits.meta.register_counts.registrants, 'registrants in the source snapshot', fits.meta.licence, weekly, fits.meta.register_loaded, '/fits.json', `${number(fits.meta.register_counts.activities)} activities. Registration is not a finding of wrongdoing.`);
  const tax = read('entities/tax-charity/index.json'), tc = tax.meta;
  for (const [key, title, count, scope, reuse] of [['register','Registered charity status',tc.counts.charity,tc.sources.register.snapshot_date,tc.sources.register.licence], ['ais','Charity Annual Information Statements',tc.counts.ais,range(Object.keys(tc.sources.ais.years)), 'CC BY 2.5 AU (2022); CC BY 3.0 AU (2023 and 2024).'], ['ato','Corporate Tax Transparency',tc.counts.ato,range(Object.keys(tc.sources.ato.years)), 'CC BY 3.0 AU. Tax payable is not tax paid.']]) {
    add(`tax-charity-${key}`, 'People and interests', title, '/subject/supplier', tc.sources[key].publisher, `Australia; ${scope}. Matched by ABN to existing organisation profiles, not the whole source register.`, count, 'matched ABNs with data', reuse, 'Weekly source checks; derived export after matching.', tc.data_as_of, '/entities/tax-charity/index.json');
  }
  const electorates = read('electorates/manifest.json'), ec = Object.values(electorates.coverage.jurisdictions);
  add('electorates', 'People and interests', 'Electorates, elections and Census context', '/subject/electorate', 'Australian Electoral Commission; Australian Bureau of Statistics; publishing parliaments', 'All nine jurisdictions for seat geography; federal results from 2019 and 2021 Census profiles. State results and verified roster coverage differ.', sum(ec.map(c => c.electorates)), 'electorate records', 'Per-source terms; ABS data CC BY 4.0. Statistical geography is not exact address allocation.', 'Reviewed releases and roster corrections.', electorates.generated, '/electorates/manifest.json', `${number(sum(ec.map(c => c.contests)))} federal contests; ${number(sum(ec.map(c => c.demographic_profiles)))} federal demographic profiles.`);
  const evidence = read('evidence/stats.json');
  add('connections', 'Derived collections', 'Programs and places connections', '/connections', 'The publishers of speeches, official releases and grant records', 'Collected source corpus; coverage differs from searchable records. Names and structured locations link to excerpts.', evidence.entities_with_connections, 'entities with connections', 'Original source terms. Name or location links do not establish influence.', 'Rebuilt when reviewed evidence inputs are available.', evidence.generated_at, '/evidence/stats.json');
  return rows;
}

function stamp(value) {
  const date = value.slice(0, 10);
  return `<time datetime="${esc(date)}">${esc(shortDate(date))}</time>`;
}

function overview(rows) {
  const get = id => rows.find(r => r.id === id);
  const annual = get('annual-reports'), agency = get('agency-annual');
  const {readReports, listed} = agency.annual;
  const most = Math.max(1, ...annual.byYear.map(r => r.count));
  const link = (row, label) => `<a href="${esc(row.href)}">${label}&nbsp;<span aria-hidden="true">→</span></a>`;
  const metrics = [
    ['speeches', 'Parliamentary speeches'], ['grants-federal', 'Federal grant awards'],
    ['contracts', 'Federal contracts'], ['state-contracts', 'State and territory contracts'],
  ];
  return `<header class="collection-cover">
  <h1 id="stats-title">The record in numbers</h1>
  <p id="stats-intro">Explore Australia’s public records by collection, publisher and year.</p>
  <nav aria-label="On this page"><a href="#stats-sources-title">All ${number(rows.length)} entries <span aria-hidden="true">↓</span></a><a href="#stats-live-title">Search index <span aria-hidden="true">↓</span></a></nav>
  <small><a href="https://commons.wikimedia.org/wiki/File:Exterior_of_Parliament_House,_Canberra,_2022,_01.jpg">Photo by Kgbo</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · cropped</small>
</header>
<ul class="collection-totals" role="list">${metrics.map(([id, label]) => {
    const row = get(id);
    return `<li><a href="${esc(row.href)}"><strong>${number(row.count)}</strong><span>${label}${id === 'grants-federal' ? '<br>Browse a selection' : ''}&nbsp;<span aria-hidden="true">→</span></span></a><small><span class="visually-hidden">Snapshot </span>${stamp(row.snapshot)}</small></li>`;
  }).join('')}</ul>
<section class="report-overview" aria-labelledby="stats-annual">
  <h2 id="stats-annual">Annual reports</h2>
  <p>Some reports appear in both collections, so the totals overlap.</p>
  <div class="annual-pair">
    <section>
      <h3><strong>${number(annual.count)}</strong> Commonwealth annual reports</h3>
      <p>These tables cover ${number(annual.bodies)} public bodies. Each entry covers one financial year. The latest year is incomplete.</p>
      <figure><figcaption class="visually-hidden">Commonwealth reports by financial year</figcaption>
        <ol class="annual-years" role="list">${annual.byYear.map(({year, count}) =>
          `<li><span>${esc(fy(year))}</span> <b>${number(count)}</b><i aria-hidden="true" style="--bar-size:${(count / most).toFixed(4)}"></i></li>`
        ).join('')}</ol>
      </figure>
      ${link(annual, 'Browse Commonwealth tables')}
    </section>
    <section>
      <h3><strong>${number(agency.count)}</strong> Agency annual reports</h3>
      <p>These include separate editions from federal, state and territory agencies. Some have only a catalogue listing.</p>
      <div class="annual-split" aria-hidden="true"><i style="width:${(100 * readReports / Math.max(1, agency.count)).toFixed(2)}%"></i></div>
      <dl class="annual-key"><div><dt>Reports read by OPAX</dt><dd>${number(readReports)}</dd></div><div><dt>Catalogue only</dt><dd>${number(listed)}</dd></div></dl>
      ${link(agency, 'Browse agency reports')}
    </section>
  </div>
</section>`;
}

const collectionRow = row => `<tr data-coverage="${esc(row.id)}" role="row">
<th scope="row" role="rowheader"><a href="${esc(row.href)}">${esc(row.name)}</a>
<details><summary>Source details<span class="visually-hidden"> for ${esc(row.name)}</span></summary>
<p>${esc(row.publisher)}</p><p>${esc(fy(row.scope))}</p>${row.note ? `<p>${esc(row.note)}</p>` : ''}
<p>${esc(row.reuse)} ${esc(row.refresh)}</p><a href="${esc(row.source)}">Dataset and provenance<span class="visually-hidden"> for ${esc(row.name)}</span></a></details></th>
<td role="cell" data-count="${row.count}"><b>${number(row.count)}</b> ${esc(row.unit)}</td>
<td role="cell"><span class="coverage-label" aria-hidden="true">Snapshot </span>${stamp(row.snapshot)}</td></tr>`;

export function coverageHTML(rows = coverageCollections()) {
  const groups = [...new Set(rows.map(r => r.group))].sort((a,b) => Number(a === 'Search corpus') - Number(b === 'Search corpus'));
  return `<section class="collection-directory" aria-labelledby="stats-sources-title">
<h2 id="stats-sources-title" tabindex="-1">Sources and coverage by collection</h2>
<p>Collections overlap, so their counts can’t be added together. Open source details to check the years covered, gaps and reuse terms.</p>
<div class="collection-controls" hidden>
  <label>Find a collection<input type="search" id="collection-query" placeholder="Try annual reports, grants or Victoria"></label>
  <label>Category<select id="collection-group"><option value="">All categories</option>${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select></label>
  <button type="button" id="collection-clear">Clear filters</button>
</div>
<p id="collection-results" role="status"></p>
${groups.map(group => `<section class="collection-group"><h3>${esc(group)}</h3>
<table class="coverage-table" role="table">
<caption class="visually-hidden">${esc(group)} sources and coverage</caption>
<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Collection</th><th role="columnheader" scope="col">Records</th><th role="columnheader" scope="col">Snapshot</th></tr></thead>
<tbody role="rowgroup">
${rows.filter(r => r.group === group).map(collectionRow).join('\n')}
</tbody></table></section>`).join('\n')}
</section>`;
}

export function renderCoverage(html, rows = coverageCollections()) {
  const pattern = /(<!-- coverage:begin -->)[\s\S]*?(<!-- coverage:end -->)/g;
  if ([...html.matchAll(pattern)].length !== 1) throw Error('Coverage marker missing or duplicated');
  return html.replace(pattern, (_, open, close) => `${open}\n${overview(rows)}\n${coverageHTML(rows)}\n${close}`);
}
