import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import * as nextSteps from '../public/next-steps.js';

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
].join('\n'), { nextSteps, corpusVersion: () => 'test', localISODate: () => '2026-12-19', siteUrl: path => 'https://opax.com.au' + path });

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

const sitting = 'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;adv=yes;orderBy=_fragment_number,doc_date-rev;page=0;query=Dataset%3Ahansards,hansards80%20Date%3A25%2F11%2F2026;rec=0;resCount=Default';
const speech = { slug: 'speech-1639817', title: 'Matters of urgency', speaker: 'Andrew Bragg', url: '',
  labels: { kind: 'speech', state: 'federal', chamber: 'senate' },
  metadata: { date: '2026-11-25', source_url: sitting.replace('https:', 'http:') } };

test('federal speeches retain the HTTPS sitting link alongside the OPAX permalink in both exports', () => {
  const panel = JSDOM.fragment(render(speech));
  const link = panel.querySelector('a');
  assert.equal(link.href, sitting);
  assert.match(link.textContent, /Senate sitting · Hansard .*whole sitting/);
  const fields = [...panel.querySelectorAll('pre')].map(n => n.textContent);
  assert.equal(fields.length, 4);
  assert.match(fields[0], /Parliamentary Debates, Senate, 25 Nov 2026/);
  const permalink = 'https://opax.com.au/doc/speech-1639817';
  const note = 'Senate sitting · Hansard: ' + sitting;
  assert.equal(/<([^>]+)>\.$/.exec(fields[0])?.[1], permalink);
  assert.equal(fields[1].split(' ').at(-1), permalink);
  assert.equal(/^  url = \{(.+)\},$/m.exec(fields[2])?.[1], permalink);
  assert.equal(/^UR  - (.+)$/m.exec(fields[3])?.[1], permalink);
  assert.equal(/^  note = \{(.+)\}$/m.exec(fields[2])?.[1], note);
  assert.equal(/^N1  - Via OPAX corpus vtest; (.+)$/m.exec(fields[3])?.[1], note);
  assert.doesNotMatch(panel.textContent, /Proof|http:\/\//);
});

test('the reviewed House proof keeps its qualification even without a resource URL', () => {
  const panel = JSDOM.fragment(render({ slug: 'speech-1635640', title: 'Negative gearing', speaker: 'Henry Pike',
    labels: { kind: 'speech', state: 'federal', chamber: 'representatives' }, metadata: { date: '2026-11-26' } }));
  assert.match(panel.querySelector('a').href, /hansardr,hansardr80%20Date%3A26%2F11%2F2026/);
  assert.equal(panel.textContent.match(/House sitting · Proof Hansard/g).length, 3);
});

test('missing, unsafe or mismatched sitting links are withheld from the panel and both exports', () => {
  for (const source_url of ['', 'javascript:alert(1)', 'https://user@parlinfo.aph.gov.au/', sitting.replace('25%', '26%'),
    sitting.replaceAll('hansards', 'hansardr'), sitting + '#page=4']) {
    const panel = JSDOM.fragment(render({ ...speech, url: source_url, metadata: { ...speech.metadata, source_url } }));
    assert.equal(panel.querySelector('a'), null);
    assert.doesNotMatch(panel.textContent, /parlinfo|javascript:|via the source link/);
  }
  const direct = 'https://www.aph.gov.au/Parliamentary_Business/Hansard';
  const panel = JSDOM.fragment(render({ ...speech, url: direct, metadata: { ...speech.metadata, source_url: 'javascript:alert(1)' } }));
  assert.equal(panel.querySelector('a').href, direct);
  assert.doesNotMatch(panel.textContent, /Senate sitting|javascript:/);
});

test('speech, division and bill text readers retain their existing formats', () => {
  for (const kind of ['speech', 'division']) {
    const html = render({ slug: kind + '-123', title: 'Debate', labels: { kind, state: 'federal' }, metadata: { date: '2025-04-03' } });
    assert.match(html, /Commonwealth, Parliamentary Debates, 3 Apr 2025/);
    assert.match(html, /APA 7/);
  }
  assert.match(render({ slug: 'bill-text-au-federal-test', title: 'Test', labels: { kind: 'bill_text' } }), /original bill document/);
});

test('Victorian contributions keep the official fragment and proof status in the reader and exports', () => {
  const doc = { slug:'speech-1640410', title:'Energy policy', speaker:'Katherine Copsey',
    labels:{kind:'speech',state:'vic',source:'vic_hansard',chamber:'vic_lc'} };
  const href = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37538#1805';
  const panel = (source_url,proof) => JSDOM.fragment(render({...doc,metadata:{date:'2026-12-24',source_url,proof}}));
  const verified = panel(href,true);
  assert.equal(verified.querySelector('a').href,href);
  assert.equal(verified.textContent.match(/Victorian Parliament · Proof Hansard/g).length,3);
  assert.doesNotMatch(panel(href,false).textContent,/Proof/);
  for (const wrong of [href.replace('974425065','2145855009'),href.replace('vic.gov.au','vic.gov.au.example'),href+'?x',undefined]) {
    assert.equal(panel(wrong,true).querySelector('a'),null);
  }
});

test('Victorian citations include the next proof turn only when its byline and source agree', () => {
  const first = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37397#1815';
  const note = {byline:'Richard WELCH:', interruption:'Members interjecting.', source_url:first+'X1'};
  const panel = (change={}) => JSDOM.fragment(render({slug:'speech-1640097',title:'Cybersecurity',speaker:'Richard Welch',
    text:['First turn.',note.interruption,note.byline,'Second turn.'].join('\n\n'),
    labels:{kind:'speech',state:'vic',source:'vic_hansard',chamber:'vic_lc'},
    metadata:{date:'2026-12-22',source_url:first,proof:true,hansard_continuation:{...note,...change}}}));
  const both = panel();
  assert.deepEqual([...both.querySelectorAll('a')].map(a=>a.href),[first,first+'X1']);
  for (const node of [...both.querySelectorAll('pre')].slice(-2)) assert.ok(node.textContent.includes(first+'X1'));
  for (const change of [{source_url:'javascript:void(0)'},{source_url:first+'X2'},{byline:'Someone else:'},{interruption:'Different.'}])
    assert.deepEqual([...panel(change).querySelectorAll('a')].map(a=>a.href),[first]);
});

test('estimates citations identify the hearing, original and verified proof page instead of a chamber debate', () => {
  const href = 'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;query=Id%3A%22committees%2Festimate%2F30043%2F0000%22';
  const doc = {slug:'speech-1631275', url:href, title:'Defence estimates', speaker:'Natasha Fox',
    labels:{kind:'speech', state:'federal', chamber:'senate_committee', source:'committee_senate', speaker_type:'witness'},
    metadata:{date:'2026-10-29', source_url:href, citation_anchor:'committees/estimate/30043/lpdf/1403'},
    hearing_citation:{ref:'30043', revision:'Proof', location:'p. 79'}};
  const fragment = JSDOM.fragment(render(doc));
  assert.doesNotMatch(fragment.textContent,/Parliamentary Debates/);
  for (const node of fragment.querySelectorAll('pre')) assert.match(node.textContent,/Proof.*p\. 79/);
  assert.equal(fragment.querySelector('a').href, href);
  const steps = nextSteps.docNextSteps(doc);
  assert.ok(steps.some(row => row.href==='/video/estimates/30043'));
  for (const ref of ['99999', '../30043']) {
    const other = {...doc, hearing_citation:{...doc.hearing_citation,ref}};
    assert.doesNotMatch(render(other), /p\. 79/);
    assert.deepEqual(nextSteps.docNextSteps(other), []);
  }
});

test('a debate involving several speakers never cites its legacy first speaker as the author', () => {
  const doc = {slug:'speech-1205900', title:'Example MP — Bills — 2026-08-20', speaker:null,
    labels:{kind:'speech',state:'federal',chamber:'senate',speaker_type:'multi_speaker'},
    metadata:{date:'2026-08-20'}, debate:'Bills'};
  const fragment = JSDOM.fragment(render(doc));
  assert.doesNotMatch(fragment.textContent,/Example MP|author = |AU  - /);
  for (const node of fragment.querySelectorAll('pre')) assert.match(node.textContent,/Several speakers/);
});
