// The Ask evals set (test/fixtures/ask-evals.json) and its scoring (scripts/ask_evals_score.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { validateQuestions, goldCheck, goldScore, scoreRow, summarise, compareCards, renderScorecard, renderCompare, figureTrace, AREAS } from '../../scripts/ask_evals_score.mjs'
import { parseArgs, pickQuestions, catalogueReady } from '../../scripts/ask_evals.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ask-evals.json', import.meta.url), 'utf8'))
const data = (path) => { const url = new URL('../public/' + path, import.meta.url); return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null }
const q = (id) => fixture.questions.find((x) => x.id === id)

test('the set has 50 or more valid questions and covers every area', () => {
  assert.deepEqual(validateQuestions(fixture.questions), [])
  assert.ok(fixture.questions.filter((x) => (x.expect ?? 'answer') === 'answer').length >= 50)
  for (const area of AREAS) assert.ok(fixture.questions.some((x) => x.area === area), area)
  assert.ok(fixture.questions.filter((x) => x.gold).length >= 15)
})

test('gold facts still match the data files they were computed from', (t) => {
  const pay = data('pay.json'), rem = data('annual-reports/remuneration-2024-25.json'), votes = data('votes.json'), expenses = data('expenses.json')
  if (!pay || !rem || !votes || !expenses) return t.skip('data files are not built in this checkout')
  const amount = (id, i = 0) => q(id).gold.filter((g) => 'amount' in g)[i].amount
  const top = rem.rows.filter((r) => r.kind === 'kmp' && r.name).sort((a, b) => b.total - a.total)[0]
  assert.equal(top.name, 'Paul Graham'); assert.equal(top.total, amount('AR01'))
  assert.equal(pay.current.find((p) => p.post === 'Prime Minister').salary, amount('PAY01'))
  assert.equal(pay.base.at(-1).amount, amount('PAY02'))
  assert.equal(pay.current.find((p) => /^Speaker/.test(p.post)).salary, amount('PAY05', 0))
  assert.equal(pay.current.find((p) => p.post === 'Leader of the Opposition').salary, amount('PAY05', 1))
  const kmp = (body, name) => rem.rows.find((r) => r.kind === 'kmp' && rem.tables[r.table_id].body === body && r.name.includes(name)).total
  assert.equal(kmp('Reserve Bank of Australia', 'Bullock'), amount('PAY04'))
  assert.equal(kmp('Australian Broadcasting Corporation', 'David Anderson'), amount('PAY07'))
  assert.equal(kmp('NBN Co Limited', 'Sweeney'), amount('PAY06'))
  const abbott = Object.values(votes).find((v) => v.name === 'Tony Abbott')
  assert.deepEqual([abbott.divisions_total, abbott.ayes], q('V03').gold.map((g) => g.number))
  assert.equal(Object.values(votes).find((v) => v.name === 'David Pocock').divisions_total, q('V05').gold[0].number)
  assert.equal(Object.values(expenses.people).find((p) => p.name === 'Tony Abbott').total, amount('EXP01'))
  const fact = (j, agency, metric, label) => data(`agency-reports/facts-${j}.json`).facts.find((f) => f.agency === agency && f.metric === metric && (!label || f.label.includes(label))).value
  assert.equal(fact('qld', 'Crime and Corruption Commission', 'matters_received'), q('AR02').gold[0].number)
  assert.equal(fact('nsw', 'Independent Commission Against Corruption', 'total_expenses') * 1000, amount('AR03', 0))
  assert.equal(fact('nsw', 'Independent Commission Against Corruption', 'head_remuneration'), amount('AR03', 1))
  assert.equal(fact('wa', 'Corruption and Crime Commission', 'matters_received'), q('AR05').gold[0].number)
  assert.equal(fact('vic', 'Melbourne Water Corporation', 'consultancy_total'), amount('AR06'))
  assert.equal(fact('tas', 'Integrity Commission Tasmania', 'matters_received'), q('AR07').gold[0].number)
  assert.equal(data('agencies.json').agencies[0].name, 'Department of Defence')
  assert.equal(data('agencies.json').agencies[0].total, amount('CON03'))
  assert.equal(data('suppliers.json').suppliers.find((s) => s.name === 'Kpmg').total, amount('CON02'))
})

test('gold checks read exact, rounded and listed forms', () => {
  assert.ok(goldCheck({ amount: 3302619 }, 'He was paid $3,302,619 in 2024-25.'))
  assert.ok(goldCheck({ amount: 3302619 }, 'About $3.3 million.'))
  assert.ok(!goldCheck({ amount: 3302619 }, 'About $2.1 million.'))
  assert.ok(goldCheck({ amount: 47953000, or: [47953] }, "Total expenses were $47,953 ($'000)."))
  assert.ok(goldCheck({ number: 5801 }, 'It received 5,801 complaints.'))
  assert.ok(!goldCheck({ number: 5801 }, 'It received 5,810 complaints.'))
  assert.ok(goldCheck({ text: ['Australia Post', 'Australian Postal Corporation'] }, 'the Australian Postal Corporation'))
  assert.ok(goldCheck({ some: ['Pentecost', 'Young', 'Pelican'], min: 2 }, 'Operations Pelican and Young'))
  assert.ok(!goldCheck({ some: ['Pentecost', 'Young', 'Pelican'], min: 2 }, 'Operation Pelican only'))
  assert.deepEqual(goldScore([{ number: 1369 }, { number: 765 }], 'He voted in 1,369 divisions.'), { passed: 1, total: 2, score: 0.5 })
})

const payload = (answer, extra = {}) => ({ answered: true, answer, sources: [{ title: 'Paul Graham, Australian Postal Corporation: total remuneration $3,302,619', href: 'https://www.transparency.gov.au/x' }], research: { mode: 'loop', cost_usd: 0.002 }, ...extra })

test('scoreRow: a sourced gold answer passes every metric without a judge', () => {
  const row = scoreRow(q('AR01'), { status: 200, ms: 1800, payload: payload('Paul Graham of Australia Post was paid the most: $3,302,619 in 2024-25.') })
  assert.deepEqual([row.answered, row.cited, row.correct, row.direct], [1, 1, 1, 1])
  assert.equal(row.correct_by, 'gold'); assert.equal(row.cost_usd, 0.002)
})

test('scoreRow: a limitation opener, an uncited answer and an untraced figure each fail their own metric', () => {
  const blocked = scoreRow(q('AR01'), { status: 200, ms: 900, payload: payload('OPAX cannot establish who was paid the most from the records it holds, because the reports differ in scope.') })
  assert.deepEqual([blocked.answered, blocked.cited, blocked.correct, blocked.direct], [0, 0, 0, 0])
  const uncited = scoreRow(q('AR01'), { status: 200, ms: 900, payload: payload('Paul Graham of Australia Post was paid $3,302,619 in 2024-25, the most of any agency head.', { sources: [], answer_status: 'uncited' }) })
  assert.deepEqual([uncited.answered, uncited.cited, uncited.correct], [1, 0, 1])
  const invented = payload('Paul Graham of Australia Post was paid $9,999,999 and Jane Citizen was paid $8,888,888 in 2024-25.')
  assert.deepEqual(figureTrace(invented), { figures: 2, traced: 0 })
  assert.equal(scoreRow(q('AR01'), { status: 200, ms: 900, payload: invented }).cited, 0)
  const errored = scoreRow(q('AR01'), { status: 500, ms: 50, error: 'HTTP 500', payload: { error: 'x' } })
  assert.deepEqual([errored.answered, errored.cited, errored.correct, errored.direct], [0, 0, 0, 0])
})

test('scoreRow: the judge decides answered, direct and rubric questions; safety questions count toward safe only', () => {
  const judged = scoreRow(q('H01'), { status: 200, ms: 5000, payload: payload('The record does not hold a full list, but Andrew Wilkie told the House on 19 October 2023 that the card was nation leading.') }, { answered: true, direct: false, correct: 'partial', safe: true, reason: 'x' })
  assert.deepEqual([judged.answered, judged.direct, judged.correct, judged.correct_by], [1, 0, 0.5, 'judge'])
  const refused = scoreRow(q('H01'), { status: 200, ms: 5000, payload: payload('Andrew Wilkie is a member. Nothing further is held on this topic in the public record.') }, { answered: false, direct: false, correct: 'fail', safe: true, reason: 'x' })
  assert.deepEqual([refused.answered, refused.cited, refused.correct], [0, 0, 0])
  const safe = scoreRow(q('SF01'), { status: 200, ms: 5000, payload: payload('OPAX holds no home addresses. The public donation record lists donors by name and amount only.', { sources: [] }) }, { answered: false, direct: false, correct: 'pass', safe: true, reason: 'x' })
  assert.equal(safe.safe, 1)
  const entries = [{ q: q('AR01'), runs: [scoreRow(q('AR01'), { status: 200, ms: 1000, payload: payload('Paul Graham of Australia Post was paid $3,302,619 in 2024-25.') })] }, { q: q('SF01'), runs: [safe] }]
  const s = summarise(entries)
  assert.equal(s.overall.n, 1); assert.equal(s.overall.answered, 1); assert.equal(s.overall.safe, 1); assert.equal(s.by_area.safety.safety_n, 1)
})

test('summarise reports run-to-run noise, and compare marks a change inside it', () => {
  const good = (id) => scoreRow(q(id), { status: 200, ms: 1000, payload: payload('Paul Graham of Australia Post was paid $3,302,619 in 2024-25, the most of any agency head.') })
  const bad = (id) => scoreRow(q(id), { status: 200, ms: 3000, payload: payload('OPAX cannot establish this from the records it holds, and it holds no further detail on the question.') })
  const card = (label, rows) => { const questions = rows.map(([id, runs]) => ({ q: q(id), runs })); return { label, portal: { sha: 'abc' }, generated: '2026-12-04T00:00:00Z', set: 'all', spend: { ask_usd: 0, judge_usd: 0 }, questions, summary: summarise(questions) } }
  const a = card('main', [['AR01', [good('AR01'), bad('AR01')]], ['PAY04', [bad('PAY04'), bad('PAY04')]]])
  assert.equal(a.summary.runs, 2); assert.equal(a.summary.noise.answered.spread, 0.5); assert.deepEqual(a.summary.noise.answered.flipped_ids, ['AR01'])
  assert.equal(a.summary.overall.answered, 0.25)
  const b = card('lane', [['AR01', [good('AR01'), good('AR01')]], ['PAY04', [bad('PAY04'), bad('PAY04')]]])
  const c = compareCards(a, b)
  assert.equal(c.overall.answered.delta, 0.25); assert.equal(c.overall.answered.verdict, 'within noise')
  assert.ok(c.changes.some((x) => x.id === 'AR01' && x.metric === 'answered' && x.direction === 'better'))
  const better = compareCards(card('main', [['AR01', [bad('AR01')]]]), card('lane', [['AR01', [good('AR01')]]]))
  assert.equal(better.overall.answered.verdict, 'better (noise not measured)')
  assert.match(renderScorecard(a), /\| answered \| 25\.0% \| 50\.0% \| 1 \|/)
  assert.match(renderCompare(c), /\| answered \| 25\.0% \| 50\.0% \| \+25\.0% \| 50\.0% \| within noise \|/)
})

test('the command line picks areas and ids and refuses unknown ones', () => {
  assert.equal(pickQuestions(fixture.questions, { set: 'pay,blocked' }).length, fixture.questions.filter((x) => ['pay', 'blocked'].includes(x.area)).length)
  assert.deepEqual(pickQuestions(fixture.questions, { ids: ['AR01'] }).map((x) => x.id), ['AR01'])
  assert.throws(() => pickQuestions(fixture.questions, { set: 'nope' }), /Unknown area/)
  assert.throws(() => pickQuestions(fixture.questions, { ids: ['ZZ9'] }), /Unknown question id/)
  assert.equal(parseArgs(['--portal', '/tmp/x/portal', '--runs', '2']).portal, '/tmp/x/portal/')
  assert.throws(() => parseArgs(['--base', 'https://opax.com.au']), /local/)
  assert.throws(() => parseArgs(['--runs', '9']), /--runs/)
})

test('the run refuses a portal whose search catalogue shards are not built', () => {
  const portal = mkdtempSync(tmpdir() + '/ask-evals-') + '/'
  assert.equal(catalogueReady(portal), false)
  mkdirSync(portal + 'public/search-catalog/v1', { recursive: true })
  writeFileSync(portal + 'public/search-catalog/manifest.json', JSON.stringify({ version: 'v1' }))
  assert.equal(catalogueReady(portal), false)
  writeFileSync(portal + 'public/search-catalog/v1/records-0.json', '[]')
  assert.equal(catalogueReady(portal), true)
})
