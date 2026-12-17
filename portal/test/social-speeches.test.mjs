import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSpeeches, checkSpeeches, excerpt} from '../../scripts/build_social_speeches.mjs';

const asOf = '2026-11-26';
const people = [{name:'Sam Example', pid:'12345', first:2020, representation:[{jurisdiction:'federal', chamber:'senate'}]}];
const fixture = (id, date) => {
  const [y,m,d] = date.split('-').map(Number);
  const source_url = 'http://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;adv=yes;orderBy=_fragment_number,doc_date-rev;page=0;query=Dataset%3Ahansards,hansards80%20Date%3A'
    + d + '%2F' + m + '%2F' + y + ';rec=0;resCount=Default';
  const labels = {kind:'speech', state:'federal', chamber:'senate', speaker_type:'member'};
  const row = {...labels, slug:'speech-' + id, speaker:people[0].name, person_id:people[0].pid, date, word_count:220,
    title:people[0].name + ' — MATTERS OF URGENCY — ' + date, source_url, snippet:'An example about housing supply.'};
  const record = {slug:row.slug, speaker:row.speaker, title:row.title, labels, metadata:{source_url, date,
    person_id:row.person_id, speaker_raw:row.speaker, speech_id:id, word_count:220, talktype:'speech'},
    text:'Housing supply.\n' + 'word '.repeat(211) + 'HOUSING SUPPLY, housing supplychain warehousing supply.'};
  return {row, record};
};

async function sample(change = () => {}, roster = people) {
  const recent = fixture(10, asOf);
  const earlier = fixture(11, '2023-09-13');
  change(recent, earlier);
  const paths = [];
  const data = await buildSpeeches(asOf, roster, async path => {
    paths.push(path);
    if (path.startsWith('/api/resource/')) return (path.endsWith('-10') ? recent : earlier).record;
    const params = new URL(path, 'https://opax.com.au').searchParams;
    const query = params.get('q');
    const hit = params.get('until') === asOf ? recent.row : earlier.row;
    return {kind:'speech', query, results:query === 'housing supply' ? [hit,hit] : []};
  });
  return {data, paths};
}

test('matches one member, date and chamber per record, counting the exact phrase only in the full texts', async () => {
  const {data, paths} = await sample();
  assert.equal(data.speeches.length, 1);
  const pair = data.speeches[0];
  assert.equal(pair.speaker, people[0].name);
  assert.equal(pair.topic, 'housing supply');
  assert.equal(pair.recent.excerpt, null, 'no invented excerpts for new candidates');
  assert.equal(pair.recent.words, 219);
  assert.equal(pair.recent.mentions, 2);
  assert.equal(pair.earlier.title, 'Matters of urgency');
  assert.equal(pair.earlier.url, 'https://opax.com.au/doc/speech-11');
  assert.ok(pair.earlier.sourceUrl.startsWith('https://parlinfo.aph.gov.au/'));
  assert.deepEqual(paths.filter(p => p.startsWith('/api/resource/')), ['/api/resource/speech-10','/api/resource/speech-11']);
  assert.ok(paths.length <= 14);
  assert.ok(!JSON.stringify(data).includes('word word'));
});

test('rejects ambiguous, out-of-window, short, procedural, stale and mismatched evidence', async () => {
  const cases = [
    a => a.row.speaker_type = 'multi_speaker',
    a => a.row.speaker_attribution = 'unattributed',
    a => a.row.person_id = null,
    (a,b) => b.row.chamber = 'representatives',
    a => a.row.state = 'vic',
    a => Object.assign(a,fixture(10, '2026-10-15')),
    a => Object.assign(a,fixture(10, '2026-11-27')),
    (a,b) => Object.assign(b,fixture(11, '2026-01-01')),
    a => a.record.text = 'Housing supply.',
    a => a.record.text = 'I move: ' + a.record.text,
    a => a.record.text = 'housing supplychain '.repeat(220),
    a => a.record.labels.speaker_type = 'witness',
    a => a.record.metadata.talktype = 'interjection',
    (a,b) => b.record.metadata.person_id = '65432',
    a => a.record.metadata.source_url = 'https://example.org/other',
    (a,b) => a.record.metadata.source_url = b.record.metadata.source_url,
    a => a.record.metadata.date = '2026-11-25',
    a => a.record.slug = 'speech-15',
    a => a.record.metadata.speaker_raw = 'Another Example',
  ];
  for (const change of cases) assert.deepEqual((await sample(change)).data.speeches, [], String(change));
  assert.deepEqual((await sample(undefined, [...people, {...people[0], pid:'54321'}])).data.speeches, []);
});

test('malformed search responses fail the refresh instead of publishing partial material', async () => {
  await assert.rejects(buildSpeeches(asOf, people, async () => ({})), /Unexpected search/);
  await assert.rejects(buildSpeeches('2026-02-30', people, async () => ({})), /coverage date/);
});

test('shipped comparisons validate offline, reject duplicate records and reject unreviewed excerpts', () => {
  const read = file => JSON.parse(readFileSync(new URL('../public/' + file, import.meta.url)));
  const data = read('social/speeches.json');
  const {people} = read('parliamentarians.json');
  const cutoff = read('corpus.json').refresh.latest_source_dates.openaustralia;
  checkSpeeches(data, people, cutoff);
  for (const change of [
    d => d.speeches[0].recent.sentence = 'unverified',
    d => d.speeches[0].recent.mentions = 0,
    d => d.speeches[0].earlier.url = 'https://example.org',
    d => d.speeches[1].earlier = d.speeches[0].earlier,
    d => d.speeches[0].recent.words = 40,
  ]) {
    const invalid = structuredClone(data);
    change(invalid);
    assert.throws(() => checkSpeeches(invalid, people, cutoff));
  }
});

test('reviewed lines must match verbatim with the right name, date and speech ID', () => {
  const approved = JSON.parse(readFileSync(new URL('../../scripts/social_quotes.json', import.meta.url)));
  for (const [slug, {quote,speaker,gid,proof}] of Object.entries(approved)) {
    const row = {slug,speaker, date:gid.split('/').pop().slice(0,10), chamber:gid.includes('/lords/') ? 'senate' : 'representatives'};
    assert.deepEqual(excerpt(row, gid, 'Start. '+quote+' More.'), {quote,gid,proof});
    assert.throws(() => excerpt(row,gid,quote.slice(0,-1)));
    assert.throws(() => excerpt({...row,speaker:'Other member'},gid,quote));
    assert.throws(() => excerpt(row,gid+'1',quote));
  }
});
