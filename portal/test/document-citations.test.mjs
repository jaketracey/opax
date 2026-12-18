import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';

// Run the actual reader and export formatters on the shapes returned by /api/resource.
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
function declaration(name) {
  const start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return app.slice(start, app.indexOf('\n}', start) + 2);
}
const functions = ['esc', 'safeUrl', 'fmtDate', 'splitName', 'searchResultHref', 'searchResultUrl', 'opaxUrl', 'bibtexFor', 'risFor'];
const panel = app.slice(app.indexOf('function citePanelHTML('), app.indexOf('/* ---- divisions'));
const render = runInNewContext([
  ...app.match(/^const (?:MONTHS|STATE_NAMES) = .*;$/gm), ...functions.map(declaration), panel, 'citePanelHTML',
].join('\n'), { corpusVersion: () => 'test', localISODate: () => '2026-12-19', siteUrl: path => 'https://opax.com.au' + path });

function cite(kind, overrides = {}) {
  const doc = { slug: 'example-123', title: 'Record title', metadata: {}, ...overrides,
    labels: { kind, state: 'federal', ...overrides.labels } };
  const fragment = JSDOM.fragment(render(doc));
  const [citation, bib, ris] = [...fragment.querySelectorAll('pre')].map(n => n.textContent);
  assert.doesNotMatch(fragment.textContent, /Hansard|Parliamentary Debates|Parliament of |Parliamentary record|AGLC|undefined|null/);
  assert.equal(fragment.querySelector('button').dataset.docClose, 'doc-cite');
  assert.ok(citation.includes(doc.title));
  const permalink = 'https://opax.com.au/doc/' + doc.slug;
  assert.equal(citation.split('\n').at(-1), permalink);
  assert.equal(/^  url = \{(.+)\},$/m.exec(bib)?.[1], permalink);
  assert.equal(/^UR  - (.+)$/m.exec(ris)?.[1], permalink);
  return { fragment, citation, bib, ris };
}

test('a federal doorstop cites its transcript and original, including in both exports', () => {
  const url = 'https://pmtranscripts.pmc.gov.au/release/transcript-47226';
  const { fragment, citation, bib, ris } = cite('press_release', {
    slug: 'press-pmt-47226', title: "Anthony Albanese — Doorstop - The Royal Children's Hospital, Melbourne — 2026-02-17",
    labels: { release_type: 'Transcript' },
    speaker: 'Anthony Albanese', url, metadata: { date: '2026-02-17' },
  });
  for (const text of [citation, bib, ris]) {
    assert.match(text, /Australian Government/);
    assert.match(text, /Transcript/);
  }
  assert.equal(fragment.querySelector('a').href, url);
  assert.equal(/^  note = \{Source: (.+)\}$/m.exec(bib)?.[1], url);
  assert.equal(/^N1  - Via OPAX corpus vtest; Source: (.+)$/m.exec(ris)?.[1], url);
  assert.match(ris, /AU  - Albanese, Anthony/);
  assert.match(ris, /DA  - 2026\/02\/17/);
});

test('a state release keeps its role and date without inventing a personal author', () => {
  const { citation, ris } = cite('press_release', { title: 'Minister for Recovery — A release',
    labels: { state: 'nsw', release_type: 'Media Release' }, metadata: { date: '2026-02-25' } });
  assert.match(citation, /NSW Government/);
  assert.match(citation, /Media Release/);
  assert.match(citation, /25 Feb 2026/);
  assert.doesNotMatch(ris, /AU  - /);
});

test('a GrantConnect award uses the notice publication date, agency and lookup scope', () => {
  const url = 'https://www.grants.gov.au/Ga/ListResult?Type=Ga&GaId=GA580272';
  const { fragment, citation, bib, ris } = cite('grant_award', { metadata: {
    source_url: url, link_scope: 'award_id_lookup', record_id: 'GA580272',
    source_fields: { agency: 'National Indigenous Australians Agency', publish_date: '2026-09-21',
      start_date: '2026-09-07', end_date: '2029-06-30', ingested_at: '2026-10-01' },
  } });
  assert.match(citation, /Published 21 Sep 2026/);
  assert.match(citation, /National Indigenous Australians Agency/);
  assert.match(citation, /GA580272/);
  assert.equal(fragment.querySelector('a').href, url);
  assert.match(fragment.querySelector('a').textContent, /Look up/);
  for (const text of [fragment.textContent, bib, ris]) assert.match(text, /does not confirm payment/);
  assert.match(bib, /year = \{2026\}/);
  assert.match(ris, /DA  - 2026\/09\/21/);
  assert.doesNotMatch(fragment.textContent, /2029|7 Sep|1 Oct/);
});

test('an award with the publication date on the record keeps the direct notice link', () => {
  const url = 'https://www.grants.gov.au/Ga/Show/example';
  const { fragment, citation, ris } = cite('grant_award', { url, labels: { source: 'grantconnect' }, metadata: { date: '2026-08-05' } });
  assert.equal(fragment.querySelector('a').href, url);
  assert.doesNotMatch(fragment.textContent, /look up|lookup/i);
  assert.match(citation, /Published 5 Aug 2026/);
  assert.match(ris, /DA  - 2026\/08\/05/);
});

test('a grant invitation retains its list date, source page and funding stage', () => {
  const url = 'https://www.aph.gov.au/example.pdf#page=161';
  const { fragment, citation, bib, ris } = cite('grant_invitation', { url, metadata: { date: '2025-11-14' } });
  assert.equal(fragment.querySelector('a').href, url);
  for (const text of [citation, bib, ris]) {
    assert.match(text, /invitation/i);
    assert.match(text, /14 Nov 2025/);
  }
  assert.doesNotMatch(ris, /PY  - |DA  - /);
  assert.doesNotMatch(bib, /year = /);
});

test('verification, election and roster dates remain qualified outside publication fields', () => {
  for (const [kind, label] of [['research_report', 'Derived grant venue evidence'],
    ['election_baseline', 'Pre-election notional baseline'], ['parliamentary_profile', 'Recorded representation']]) {
    const { citation, bib, ris } = cite(kind, { metadata: { record_type: label, date: '2026-09-13', date_meaning: 'Reference date only' } });
    assert.ok(citation.includes(label));
    for (const text of [citation, bib, ris]) {
      assert.match(text, /Reference date only/);
      assert.match(text, /13 Sep 2026/);
    }
    assert.doesNotMatch(ris, /DA  - |PY  - |official record/i);
    assert.doesNotMatch(bib, /year = |official record/i);
  }
});

test('a source note keeps its publisher and handles absent dates and unsafe source values', () => {
  const { fragment, citation } = cite('research_report', { title: 'A <script> & research note', url: 'javascript:alert(1)',
    metadata: { provenance: { publisher: 'Centre for Public Integrity' }, record_type: 'Attributed research note' } });
  assert.match(citation, /Centre for Public Integrity/);
  assert.equal(fragment.querySelector('a, script'), null);
  assert.doesNotMatch(fragment.textContent, /javascript:|n\.d\.|, ,/);
});

test('speech, division and bill text readers retain their existing formats', () => {
  for (const kind of ['speech', 'division']) {
    const html = render({ slug: kind + '-123', title: 'Debate', labels: { kind, state: 'federal' }, metadata: { date: '2025-04-03' } });
    assert.match(html, /Commonwealth, Parliamentary Debates, 3 Apr 2025/);
    assert.match(html, /APA 7/);
  }
  assert.match(render({ slug: 'bill-text-au-federal-test', title: 'Test', labels: { kind: 'bill_text' } }), /original bill document/);
});
