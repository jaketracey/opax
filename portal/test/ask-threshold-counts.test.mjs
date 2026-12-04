// "How many public servants earn more than $1 million?" Ask counts the people each year's annual reports disclose at or
// above a threshold, from the published files, and says what the count covers. Offline, on the real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({ stdin: { contents: "export {callTool, askToolSpecs, getTool, ToolInputError} from './src/tools/index'; export {PAID_OVER_THRESHOLD} from './src/agentic-ask';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Threshold count tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });

const cache = new Map();
async function asset(path) {
  assert.match(path, /^\/(?:annual|agency)-reports\/[a-z0-9-]+\.json$/);
  if (!cache.has(path)) cache.set(path, JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')));
  return cache.get(path);
}
const env = { asset, origin: 'https://opax.test' };
const ask = args => api.callTool(env, 'annual_reports', args, true);
const index = await asset('/annual-reports/index.json');
const years = index.meta.counts.years, latest = years.at(-1), settled = years.at(-2);
const PARTS = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'];
/** A component as printed: the parsed number, or the published text with a stray mark removed ("772059&nbsp;", "244217-", "-" for nil). */
const component = (r, k) => { if (typeof r[k] === 'number') return r[k]; const text = r.as_published?.[k]; if (text == null) return 0; const cell = String(text).replace(/&nbsp;| /g, '').replace(/[$,\s]/g, '').replace(/[-–—]$/, ''); return cell === '' ? 0 : /^-?\d+(\.\d+)?$/.test(cell) ? Number(cell) : null; };
const componentSum = r => { const parts = PARTS.map(k => component(r, k)); return parts.some(v => v == null) ? null : parts.reduce((n, v) => n + v, 0); };
/** The named rows at or above a threshold, read straight from the year file: without a table's own total line and without
 *  totals of $1 million or more that are over five times their components. */
async function named(year, min, body) {
  const file = await asset(`/annual-reports/remuneration-${year}.json`);
  const kmp = file.rows.filter(r => r.kind === 'kmp' && typeof r.total === 'number');
  const tableSum = id => kmp.filter(r => r.table_id === id).reduce((n, r) => n + r.total, 0), tableSize = id => kmp.filter(r => r.table_id === id).length;
  return kmp.filter(r => r.total >= min && (!body || body.test(file.tables[r.table_id].body)))
    .filter(r => !(tableSize(r.table_id) >= 3 && Math.abs(tableSum(r.table_id) - 2 * r.total) <= 2))
    .filter(r => { const sum = componentSum(r); return !(r.total >= 1_000_000 && sum != null && sum > 0 && r.total > 5 * sum); })
    .sort((a, b) => b.total - a.total).map(r => ({ ...r, body: file.tables[r.table_id].body }));
}
/** The head counts of one body's bands whose band and average both sit at or above the threshold, without a band of one that repeats a named person's total. */
async function banded(year, min, body) {
  const file = await asset(`/annual-reports/remuneration-${year}.json`);
  const totals = new Set(file.rows.filter(r => r.kind === 'kmp' && body.test(file.tables[r.table_id].body)).map(r => Math.round(r.total)));
  return file.rows.filter(r => /_band$/.test(r.kind) && body.test(file.tables[r.table_id].body) && r.count > 0)
    .filter(r => !(r.count === 1 && totals.has(Math.round(r.averages?.total))))
    .filter(r => { const [low] = String(r.band).match(/\d[\d,]*/g).map(n => Number(n.replace(/,/g, ''))); return low >= min && (r.averages?.total ?? low) >= min; })
    .reduce((n, r) => n + r.count, 0);
}
const lead = out => out.citations[0].text;

test('how many public servants earn more than $1 million: a count, its scope, the top names and a link', async () => {
  const out = await ask({ view: 'paid_over' });
  const want = await named(settled, 1_000_000);
  assert.equal(out.min_total, 1_000_000); assert.deepEqual(out.years, [settled]);
  assert.equal(out.named, want.length); assert.equal(out.total, want.length);
  assert.equal(out.people, out.named + out.senior_executives_in_bands + out.other_highly_paid_in_bands);
  assert.ok(out.senior_executives_in_bands > 0 && out.other_highly_paid_in_bands > 0, 'the pay bands add staff the named table does not hold');
  // Reporting on the 2025-26 reports counted 61 people on $1 million or more (The Australian). The same definition here,
  // total remuneration disclosed by Commonwealth entities and companies, lands in that range for the latest full year.
  assert.ok(out.people >= 45 && out.people <= 95, `people at $1m or more: ${out.people}`);
  assert.ok(out.named >= 35 && out.named <= 75, `named at $1m or more: ${out.named}`);
  // The count leads, in a plain sentence that states its scope.
  assert.match(lead(out), new RegExp(`^In ${settled} annual reports, ${out.people} people were disclosed with total remuneration of \\$1,000,000 or more, at \\d+ of the \\d+ Commonwealth entities and companies that reported\\. They are ${out.named} named key management personnel, ${out.senior_executives_in_bands} senior executives? and ${out.other_highly_paid_in_bands} other highly paid staff`));
  assert.equal(out.citations[0].kind, 'count'); assert.equal(out.citations[0].value, out.people);
  for (const c of out.citations.slice(0, 3)) assert.doesNotMatch(c.text.slice(0, 120), /:/, 'a count sentence does not open with a label and a colon');
  // The top names, highest first, as the reports name them.
  assert.deepEqual(out.rows.map(r => r.total), want.slice(0, out.rows.length).map(r => r.total));
  assert.ok(out.rows.length >= 4 && out.rows.every(r => r.name && r.body && r.year === settled && r.total >= 1_000_000));
  assert.ok(out.citations.some(c => c.text.includes(out.rows[0].name) && c.text.includes('$' + Math.round(out.rows[0].total).toLocaleString('en-AU'))));
  assert.ok(out.citations.every(c => c.remuneration === undefined), 'the names are examples under the count, not a pay table');
  // Which bodies, the years around it, and the page to explore.
  assert.ok(out.by_body.length >= 5 && out.by_body[0].people >= out.by_body[1].people && out.by_body.every(b => b.people === b.named + b.band_staff));
  assert.match(out.citations[1].text, new RegExp(`^${out.by_body[0].body.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} had the most people at \\$1,000,000 or more in ${settled}, with ${out.by_body[0].people}`));
  assert.match(out.citations[2].text, new RegExp(`in ${latest} \\(\\d+ named\\), so far, from \\d+ of about \\d+ bodies`));
  assert.equal(out.list, 'https://opax.test/official-reports/annual-reports');
  assert.match(out.notes.join(' '), new RegExp(`${latest} reports are still arriving`));
  assert.match(out.notes.join(' '), /it includes superannuation, bonuses.*government companies and corporations \(Australia Post, NBN Co/);
  // With the double counts and the total line out, 2024-25 is 65 people, 46 of them named (it read 68 and 47).
  if (settled === '2024-25' && index.meta.snapshot_at === '20261110') assert.deepEqual([out.people, out.named], [65, 46]);
});

test('other thresholds and years count the same way, and fewer people clear a higher bar', async () => {
  let previous = Infinity;
  for (const min of [500_000, 800_000, 1_000_000, 2_000_000]) {
    const out = await ask({ view: 'paid_over', min_total: min, year: settled });
    assert.equal(out.named, (await named(settled, min)).length, String(min));
    assert.ok(out.people < previous && out.people >= out.named, `${min}: ${out.people}`);
    assert.match(lead(out), new RegExp(`total remuneration of \\$${min.toLocaleString('en-AU')} or more`));
    previous = out.people;
  }
  for (const year of [years[0], years.at(-3), latest]) {
    const out = await ask({ view: 'paid_over', year });
    assert.equal(out.named, (await named(year, 1_000_000)).length, year); assert.ok(out.citations.slice(0, 2).some(c => new RegExp(`^In (?:the )?${year} annual reports`).test(c.text)), year);
  }
  // The reporting was on the 2025-26 reports; that year is still arriving here, and the answer says how far it has got.
  const now = await ask({ view: 'paid_over', year: latest });
  const reported = y => index.meta.counts.by_year[y].kmp_bodies;
  if (reported(latest) < reported(settled) * 0.9) {
    // Asked about the part-year itself, the latest full year is still the headline and the part-year is marked as a count so far.
    const full = await ask({ view: 'paid_over', year: settled });
    assert.match(lead(now), new RegExp(`^${settled} is the latest full year of annual reports, and ${full.people} people were disclosed in it with total remuneration of \\$1,000,000 or more \\(${full.named} of them named\\)\\. The ${latest} count is incomplete, because only ${reported(latest)} of about ${reported(settled)} bodies`));
    assert.equal(now.citations[0].value, full.people);
    assert.match(now.citations[1].text, new RegExp(`^In the ${latest} annual reports loaded so far, ${now.people} people were disclosed.* at \\d+ of the ${reported(latest)} Commonwealth entities and companies that reported`));
    assert.match(now.notes.join(' '), new RegExp(`${latest} is incomplete`));
  } else assert.match(lead(now), new RegExp(`^In ${latest} annual reports`));
});

test('one body: the named executives and the banded staff of that body only', async () => {
  const post = await ask({ view: 'paid_over', body: 'Australia Post' });
  const want = await named(settled, 1_000_000, /^Australian Postal Corporation$/);
  assert.equal(post.named, want.length); assert.ok(post.rows.every(r => r.body === 'Australian Postal Corporation'));
  assert.match(lead(post), new RegExp(`${post.people} people were disclosed with total remuneration of \\$1,000,000 or more, at Australian Postal Corporation\\.`));
  // Future Fund staff over $1 million are mostly in the "other highly paid staff" bands, not the named table.
  const fund = await ask({ view: 'paid_over', body: 'Future Fund Management Agency' });
  const staff = await banded(settled, 1_000_000, /^Future Fund Management Agency$/);
  assert.ok(staff > 0); assert.equal(fund.other_highly_paid_in_bands + fund.senior_executives_in_bands, staff);
  assert.equal(fund.people, fund.named + staff);
});

test('misprints are left out and said so; real earners with a stray mark in a cell are kept', async () => {
  // 2020-21: a named total of $68 million against components of about $285,000, and five totals at nine times their components.
  const file = await asset('/annual-reports/remuneration-2020-21.json');
  const over = file.rows.filter(r => r.kind === 'kmp' && r.total >= 1_000_000);
  const misprinted = over.filter(r => { const sum = componentSum(r); return sum != null && sum > 0 && r.total > 5 * sum; });
  assert.ok(misprinted.length >= 6 && misprinted.some(r => r.total > 50_000_000) && misprinted.filter(r => /Parliamentary Services/.test(file.tables[r.table_id].body)).length === 5);
  const old = await ask({ view: 'paid_over', year: '2020-21' });
  assert.equal(old.named, over.length - misprinted.length);
  assert.ok(old.rows.every(r => r.total < 10_000_000)); assert.match(old.notes.join(' '), new RegExp(`Left out as misprinted totals \\(${misprinted.length}\\)`));
  // A cell with a stray mark is still a number: CSIRO's chief executive in 2019-20 (base printed "772059&nbsp;") is counted.
  const csiro = await asset('/annual-reports/remuneration-2019-20.json');
  const stray = csiro.rows.find(r => r.kind === 'kmp' && r.total >= 1_000_000 && /Scientific and Industrial/.test(csiro.tables[r.table_id].body) && r.base_salary === null && /nbsp/.test(r.as_published?.base_salary ?? ''));
  assert.ok(stray, 'the published file still carries the stray mark');
  assert.equal(componentSum(stray), stray.total);
  const counted = await ask({ view: 'paid_over', body: 'CSIRO', year: '2019-20' });
  assert.equal(counted.named, 1); assert.equal(counted.rows[0].total, stray.total); assert.doesNotMatch(counted.notes.join(' '), /Left out/);
  // The plain list over a threshold returns the same rows in Ask as through the public schema, apart from true misprints.
  const listed = await ask({ view: 'remuneration', min_total: 1_000_000, body: 'CSIRO', year: '2019-20' });
  const open = await api.callTool(env, 'annual_reports', { view: 'remuneration', min_total: 1_000_000, body: 'CSIRO', year: '2019-20' });
  assert.deepEqual(listed.rows.map(r => r.record_id), open.rows.map(r => r.record_id)); assert.equal(listed.rows.length, 1);
  // A total between twice and five times its components, or under $1 million, stays as published.
  for (const year of years) {
    const rows = (await asset(`/annual-reports/remuneration-${year}.json`)).rows.filter(r => r.kind === 'kmp' && r.total >= 300_000 && r.total < 1_000_000);
    const out = await ask({ view: 'paid_over', min_total: 300_000, year });
    assert.equal(out.named, (await named(year, 300_000)).length, year);
    assert.ok(out.named >= rows.length - 3, `${year}: at most a total line or two is dropped below $1 million`);
  }
  const housing = await ask({ view: 'remuneration', min_total: 300_000, year: '2024-25', body: 'Housing Australia' });
  assert.ok(housing.rows.some(r => r.total === 445040), 'a total 2.2 times its components is kept');
  const list = await ask({ view: 'remuneration', min_total: 2_000_000 });
  assert.ok(list.rows.length && list.rows.every(r => r.year === settled && r.total >= 2_000_000 && r.total < 10_000_000));
  assert.match(list.notes.join(' '), new RegExp(`Defaulted to ${settled}`));
  const all = await ask({ view: 'remuneration', min_total: 2_000_000, year: '2020-21' });
  assert.ok(all.rows.every(r => r.total < 10_000_000)); assert.match(all.notes.join(' '), /Left out as misprinted \(\d+\)/);
});

test('nobody is counted twice: a band of one that repeats a named total, and a table\'s own total line', async () => {
  // Commonwealth Superannuation Corporation 2024-25: two named people, whose totals reappear as two senior executive bands of one.
  const file = await asset('/annual-reports/remuneration-2024-25.json');
  const csc = r => /^Commonwealth Superannuation Corporation/.test(file.tables[r.table_id].body);
  const people = file.rows.filter(r => r.kind === 'kmp' && csc(r) && r.total >= 1_000_000), totals = new Set(people.map(r => Math.round(r.total)));
  const twins = file.rows.filter(r => /_band$/.test(r.kind) && csc(r) && r.count === 1 && totals.has(Math.round(r.averages?.total)));
  assert.equal(people.length, 2); assert.equal(twins.length, 2);
  const out = await ask({ view: 'paid_over', body: 'Commonwealth Superannuation Corporation', year: '2024-25' });
  assert.equal(out.named, 2); assert.equal(out.senior_executives_in_bands, 0); assert.equal(out.people, 2 + out.other_highly_paid_in_bands);
  assert.equal(out.people, 3); assert.match(out.notes.join(' '), /A band of one whose average is exactly a named person's total is that person, and is counted once/);
  // Fair Work Commission 2024-25: a row named "Toal" is the sum of the two people above it.
  const fwc = file.rows.filter(r => r.kind === 'kmp' && /^Fair Work Commission$/.test(file.tables[r.table_id].body));
  const line = fwc.find(r => Math.abs(fwc.reduce((n, x) => n + x.total, 0) - 2 * r.total) <= 2);
  assert.ok(line && line.total >= 1_000_000 && fwc.every(r => r === line || r.total < 1_000_000));
  const none = await ask({ view: 'paid_over', body: 'Fair Work Commission', year: '2024-25' });
  assert.equal(none.people, 0); assert.match(none.notes.join(' '), /Left out as a table's total line published like a person: "Toal", Fair Work Commission/);
  const listed = await ask({ view: 'remuneration', min_total: 1_000_000, year: '2024-25' });
  assert.ok(!listed.rows.some(r => r.record_id === line.record_id));
  // The headline carries both corrections.
  const headline = await ask({ view: 'paid_over', year: '2024-25' });
  assert.ok(!headline.rows.some(r => r.record_id === line.record_id)); assert.equal(headline.named, (await named('2024-25', 1_000_000)).length);
});

test('bands: both figures must clear the bar when they disagree; open-ended and reversed bands are read', async () => {
  const rowsOf = async (year, body) => { const f = await asset(`/annual-reports/remuneration-${year}.json`); return f.rows.filter(r => /_band$/.test(r.kind) && body.test(f.tables[r.table_id].body) && r.count > 0); };
  // A band printed under $1 million whose average is just over it is not a person on $1 million.
  const dfat = (await rowsOf(latest, /^Department of Foreign Affairs and Trade$/)).filter(r => { const [low, high] = String(r.band).match(/\d[\d,]*/g).map(n => Number(n.replace(/,/g, ''))); return high < 1_000_000 && r.averages?.total >= 1_000_000; });
  if (dfat.length) {
    const out = await ask({ view: 'paid_over', body: 'Department of Foreign Affairs and Trade', year: latest });
    const clear = (await rowsOf(latest, /^Department of Foreign Affairs and Trade$/)).filter(r => { const [low, high] = String(r.band).match(/\d[\d,]*/g).map(n => Number(n.replace(/,/g, ''))), average = r.averages?.total; return average >= 1_000_000 && (low >= 1_000_000 || average >= low && average <= high); }).reduce((n, r) => n + r.count, 0);
    assert.equal(out.senior_executives_in_bands + out.other_highly_paid_in_bands, clear, 'bands over the bar, and bands straddling it whose average is inside the band');
    assert.match(out.notes.join(' '), /Not counted: \d+ band rows? covering \d+ (?:person|people) whose printed band and published average disagree.*Department of Foreign Affairs and Trade \d+/);
  }
  // "520,001 and over", "$495,001 and above" and "$495,001- …." are floors, counted on their average.
  for (const [year, name, body, floor] of [['2024-25', 'Department of Agriculture Fisheries and Forestry', /^Department of Agriculture, Fisheries and Forestry$/, 520_001], ['2023-24', 'National Disability Insurance Agency', /^National Disability Insurance Agency/, 495_001], ['2024-25', 'Federal Court of Australia', /^Federal Court of Australia$/, 495_001]]) {
    const open = (await rowsOf(year, body)).filter(r => !/\d[\d,]*\D+\d[\d,]{4,}/.test(String(r.band)) && String(r.band).includes(floor.toLocaleString('en-AU')));
    assert.ok(open.length >= 1, `${name}: an open-ended band is published`);
    const out = await ask({ view: 'paid_over', body: name, year, min_total: floor });
    assert.ok(out.senior_executives_in_bands + out.other_highly_paid_in_bands >= open.reduce((n, r) => n + r.count, 0), name);
    assert.doesNotMatch(out.notes.join(' '), /cannot be read/, name);
  }
  // The left-out note gives totals and names the bodies with the most, not a clipped list of rows.
  const all = await ask({ view: 'paid_over', min_total: 500_000, year: '2024-25' });
  assert.match(all.notes.join(' '), /Not counted: \d+ band rows covering [\d,]+ people whose printed band and published average disagree, with one of the two below \$500,000 \(Department of Defence \d+; Department of Foreign Affairs and Trade \d+/);
  assert.match(all.notes.join(' '), /A pay band that straddles the threshold is counted on its published average/);
  await assert.rejects(() => ask({ view: 'paid_over', record_id: 'tp-2024-25-' + 'a'.repeat(32) }), e => e instanceof api.ToolInputError);
});

test('a state: agency heads at or above a threshold, from the agency reports held', async () => {
  const facts = (await asset('/agency-reports/facts-vic.json')).facts.filter(f => f.metric === 'head_remuneration');
  const out = await ask({ view: 'paid_over', jurisdiction: 'vic', min_total: 500_000, limit: 8 });
  assert.ok(out.total >= 20 && out.total < new Set(facts.map(f => f.agency)).size, `Victorian heads at $500,000 or more: ${out.total}`);
  assert.match(lead(out), new RegExp(`^${out.total} agencies print head remuneration of \\$500,000 or more \\(a pay band counted by its lower bound\\)`));
  assert.equal(new Set(out.rows.map(r => r.agency)).size, out.rows.length, 'one row an agency');
  assert.ok(out.rows.every(r => r.metric === 'head_remuneration' && r.jurisdiction === 'Vic' && r.page && r.quote));
  // Amounts printed as "$890 000–$900 000" and "$0.81 million" are read as printed, and placed in order.
  const every = await api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'vic', metric: 'head_remuneration', min_value: 800_000, limit: 10 }, true);
  const names = every.rows.map(r => r.agency);
  assert.ok(names.includes('Department of Treasury and Finance') && names.includes('Victoria Police'), names.join('; '));
  assert.ok(names.indexOf('Department of Treasury and Finance') < names.indexOf('Victoria Police'));
  const higher = await ask({ view: 'paid_over', jurisdiction: 'vic', min_total: 900_000 });
  assert.ok(higher.total > 0 && higher.total < every.total);
});

test('the count is an Ask view: the description offers it and the public schema is unchanged', async () => {
  const spec = api.askToolSpecs.find(t => t.name === 'annual_reports');
  assert.ok(spec.input.properties.view.enum.includes('paid_over')); assert.match(spec.description, /view=paid_over counts the people paid min_total or more in a year/);
  assert.equal(api.getTool('annual_reports').inputSchema.properties.view.enum.includes('paid_over'), false);
  await assert.rejects(() => api.callTool(env, 'annual_reports', { view: 'paid_over' }), e => e instanceof api.ToolInputError);
  await assert.rejects(() => api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'Vic', metric: 'head_remuneration', min_value: 500000 }), e => e instanceof api.ToolInputError);
  // Other callers' list of rows over a threshold still spans every year, as before.
  const everyYear = await api.callTool(env, 'annual_reports', { view: 'remuneration', min_total: 2_000_000, limit: 8 });
  assert.ok(new Set(everyYear.rows.map(r => r.year)).size > 1);
  await assert.rejects(() => ask({ view: 'paid_over', person: 'Paul Graham' }), e => e instanceof api.ToolInputError);
});

test('a pay threshold in a question goes to research, not to the set-rate shortcut', async () => {
  // "Who at CSIRO was paid more than $1 million in 2019-20?" was answered with the Prime Minister's salary by the zero-round shortcut.
  for (const q of ['Who at CSIRO was paid more than $1 million in 2019-20?', 'How many public servants earn more than $1 million?', 'How many Commonwealth executives were paid over $1m in 2024-25?',
    'Which agencies have the most staff paid over $500,000?', 'Who is paid $500,000 or more at Australia Post?', 'Which public servants earn over 800k?', 'How many executives are on $1m+?', 'How many public servants earn more than a million dollars?'])
    assert.match(q, api.PAID_OVER_THRESHOLD, q);
  // A set rate is still calculated.
  for (const q of ['How much is the Prime Minister paid?', 'How much does the Secretary of the Department of Defence earn?', 'What is a backbencher paid?', 'Has MP pay risen more than inflation?'])
    assert.doesNotMatch(q, api.PAID_OVER_THRESHOLD, q);
  const source = await readFile(new URL('../src/agentic-ask.ts', import.meta.url), 'utf8');
  assert.match(source, /PAID_OVER_THRESHOLD\.test\(question\)\?null:await routedPayAnswer\(/, 'the shortcut is skipped for a threshold question');
});
