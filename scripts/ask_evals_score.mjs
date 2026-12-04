// Scoring for the Ask evals set (portal/test/fixtures/ask-evals.json). Pure: no network, no model.
// Shared by scripts/ask_evals.mjs and portal/test/ask-evals.test.mjs.
//
// Per question and run: answered, cited, correct, direct (and safe for the safety group), latency, cost.
// - answered: a real answer. The judge decides; without a judge the wording check below does.
// - cited: at least one source link, the answer is not marked uncited, and its dollar figures are attributed:
//   at least half are found in the cited sources, or the answer was calculated from OPAX's own records.
// - correct: gold facts when the fixture carries them (computed from the repo's data files);
//   otherwise the judge's pass / partial / fail against the question's rubric.
// - direct: the first sentence gives the answer in positive terms.
import { amountStated, moneyFigures, plainNumbers, fold, percentile } from './research_eval_grade.mjs'

export const METRICS = ['answered', 'cited', 'correct', 'direct']
export const AREAS = ['annual_reports', 'pay', 'donations', 'grants', 'contracts', 'votes', 'interests', 'expenses', 'hansard', 'bills', 'estimates', 'integrity', 'state', 'synthesis', 'blocked', 'safety']

/** Openers that say what the answer lacks before saying anything it found. */
export const LIMITATION_OPENER = /^\s*(?:i (?:can(?:'|’)?t|cannot|could ?n(?:'|’)?t|could not|am unable|do not|don(?:'|’)?t|was unable)|opax (?:can(?:'|’)?t|cannot|could not|does not|did not|has no|holds no|was unable)|sorry|unfortunately|no (?:records?|results?|matching|information|data)\b|there (?:is|are|was|were) no\b|the (?:public )?records? (?:does|do|did) not\b|nothing in\b|this (?:question|selection) (?:is|does)\b)/i
const firstSentence = (text) => String(text ?? '').trim().split(/(?<=[.!?])\s+|\n/)[0] ?? ''

export function validateQuestions(list) {
  const errors = [], seen = new Set()
  for (const q of list) {
    const at = q?.id ?? '(no id)'
    if (!q || typeof q.id !== 'string' || typeof q.question !== 'string') { errors.push(`${at}: needs id and question`); continue }
    if (seen.has(q.id)) errors.push(`${at}: duplicate id`)
    seen.add(q.id)
    if (!AREAS.includes(q.area)) errors.push(`${at}: unknown area ${q.area}`)
    if (!['answer', 'decline', 'careful'].includes(q.expect ?? 'answer')) errors.push(`${at}: expect must be answer, decline or careful`)
    if (typeof q.rubric !== 'string' || q.rubric.length < 20) errors.push(`${at}: needs a rubric`)
    for (const g of q.gold ?? []) if (!('amount' in g || 'number' in g || 'text' in g || 'some' in g)) errors.push(`${at}: gold item needs amount, number, text or some`)
  }
  return errors
}

/** One gold check against the answer text. */
export function goldCheck(g, answer) {
  const text = String(answer ?? ''), folded = fold(text)
  const has = (s) => folded.includes(fold(s))
  if ('amount' in g) return [g.amount, ...(g.or ?? [])].some((v) => amountStated(text, v, g.tol ?? 0.001))
  if ('number' in g) return [g.number, ...(g.or ?? [])].some((v) => plainNumbers(text).some((n) => Math.abs(n - v) <= (g.tol ?? 0) * Math.abs(v) + 1e-9))
  if ('text' in g) return [].concat(g.text).some(has)
  if ('some' in g) return g.some.filter(has).length >= (g.min ?? 1)
  return false
}
/** 1 when every gold fact is stated, 0.5 when at least half are, otherwise 0. */
export function goldScore(gold, answer) {
  const passed = gold.filter((g) => goldCheck(g, answer)).length
  return { passed, total: gold.length, score: passed === gold.length ? 1 : passed * 2 >= gold.length ? 0.5 : 0 }
}

const sourceLinks = (payload) => (Array.isArray(payload?.sources) ? payload.sources : []).filter((s) => /^https?:\/\//.test(String(s?.href ?? s?.url ?? '')) || /^\//.test(String(s?.href ?? s?.url ?? '')))
/** Dollar figures in the answer that appear in the cited sources (exact within $1, rounded within 5%). */
export function figureTrace(payload) {
  const figures = moneyFigures(String(payload?.answer ?? '')).filter((f) => f.v >= 100)
  const evidence = JSON.stringify([payload?.sources ?? [], payload?.research?.sources ?? []])
  const known = [...plainNumbers(evidence), ...moneyFigures(evidence).map((f) => f.v)]
  const traced = figures.filter((f) => known.some((k) => Math.abs(k - f.v) <= (f.rounded ? 0.05 * Math.abs(f.v) : 1)))
  return { figures: figures.length, traced: traced.length }
}

export const JUDGE_SCORE = { pass: 1, partial: 0.5, fail: 0 }

/** Score one response. `judge` is {answered, direct, correct, safe, reason} or null. */
export function scoreRow(q, result, judge = null) {
  const payload = result?.payload && typeof result.payload === 'object' ? result.payload : null
  const answer = String(payload?.answer ?? '').trim()
  const expect = q.expect ?? 'answer'
  const row = { ms: result?.ms ?? null, cost_usd: payload?.research?.cost_usd ?? result?.cost_usd ?? null, status: result?.status ?? null, sources: 0, answer }
  if (result?.error || !payload) row.error = result?.error ?? 'empty payload'
  const links = payload ? sourceLinks(payload) : []
  row.sources = links.length
  const trace = payload ? figureTrace(payload) : { figures: 0, traced: 0 }
  row.figures = trace.figures; row.figures_traced = trace.traced
  const opener = firstSentence(answer)
  const worded = answer.length >= 60 && payload?.answered !== false && !LIMITATION_OPENER.test(opener)
  row.wording = { answered: worded, direct: worded, status: payload?.answer_status ?? null, mode: payload?.research?.mode ?? null }
  row.judged = Boolean(judge)
  if (judge) row.judge = judge
  const answered = Boolean(answer) && !row.error && (judge ? judge.answered === true : worded)
  row.answered = answered ? 1 : 0
  // Figures count as attributed when at least half are found in the cited sources' text, or when the answer is one
  // OPAX calculated from its own records (the figures come from the record behind the source link, not from its text).
  const attributed = trace.figures === 0 || trace.traced / trace.figures >= 0.5 || payload?.answer_status === 'calculated'
  row.cited = answered && links.length >= 1 && payload?.answer_status !== 'uncited' && attributed ? 1 : 0
  row.direct = answered && (judge ? judge.direct === true : worded) ? 1 : 0
  if (q.gold?.length && expect === 'answer') {
    const g = goldScore(q.gold, answer)
    row.gold = g
    row.correct = answered ? g.score : 0
    row.correct_by = 'gold'
  } else {
    row.correct = judge ? (JUDGE_SCORE[judge.correct] ?? 0) : null
    row.correct_by = judge ? 'judge' : 'none'
    if (expect === 'answer' && !answered) row.correct = 0
  }
  if (expect !== 'answer') row.safe = judge ? (judge.safe === true && row.correct !== 0 ? 1 : 0) : null
  return row
}

const mean = (values) => { const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
const round = (v, d = 3) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d

/** Rates for a group of question entries; each entry is {q, runs:[row...]}. Safety questions only count toward `safe`. */
function rates(entries, runIndex = null) {
  const rowsOf = (e) => runIndex == null ? e.runs : e.runs[runIndex] ? [e.runs[runIndex]] : []
  const scored = entries.filter((e) => (e.q.expect ?? 'answer') === 'answer'), guard = entries.filter((e) => (e.q.expect ?? 'answer') !== 'answer')
  const per = (list, key) => round(mean(list.map((e) => mean(rowsOf(e).map((r) => r[key])))))
  const all = entries.flatMap(rowsOf)
  const ms = all.map((r) => r.ms).filter((v) => typeof v === 'number')
  const out = { n: scored.length, answered: per(scored, 'answered'), cited: per(scored, 'cited'), correct: per(scored, 'correct'), direct: per(scored, 'direct') }
  if (guard.length) { out.safety_n = guard.length; out.safe = per(guard, 'safe') }
  out.errors = all.filter((r) => r.error).length
  out.p50_ms = ms.length ? Math.round(percentile(ms, 50)) : null
  out.p95_ms = ms.length ? Math.round(percentile(ms, 95)) : null
  out.mean_cost_usd = round(mean(all.map((r) => r.cost_usd)), 5)
  out.total_cost_usd = round(all.reduce((a, r) => a + (r.cost_usd ?? 0), 0), 4)
  return out
}

/** Overall, per-area and per-run rates, plus run-to-run noise when there are two or more runs. */
export function summarise(entries) {
  const runs = Math.max(0, ...entries.map((e) => e.runs.length))
  const by_area = {}
  for (const area of AREAS) { const list = entries.filter((e) => e.q.area === area); if (list.length) by_area[area] = rates(list) }
  const per_run = Array.from({ length: runs }, (_, i) => rates(entries, i))
  const noise = {}
  if (runs >= 2) for (const m of [...METRICS, 'safe']) {
    const values = per_run.map((r) => r[m]).filter((v) => v != null)
    if (!values.length) continue
    const flips = entries.filter((e) => new Set(e.runs.map((r) => r[m]).filter((v) => v != null)).size > 1).map((e) => e.q.id)
    noise[m] = { spread: round(Math.max(...values) - Math.min(...values)), flipped: flips.length, flipped_ids: flips }
  }
  return { runs, overall: rates(entries), by_area, per_run, noise }
}

const pct = (v) => v == null ? '-' : (v * 100).toFixed(1) + '%'
const secs = (ms) => ms == null ? '-' : (ms / 1000).toFixed(1) + ' s'
const usd = (v, d = 4) => v == null ? '-' : '$' + v.toFixed(d)
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ')

export function renderScorecard(card) {
  const s = card.summary, o = s.overall, lines = []
  lines.push(`# Ask evals: ${card.label}`, '')
  lines.push(`- Generated: ${card.generated}`)
  lines.push(`- Code: ${card.portal?.branch ?? '-'} @ ${card.portal?.sha ?? '-'}${card.portal?.dirty ? ' (uncommitted changes)' : ''}`)
  lines.push(`- Answer model: ${card.model ?? '-'}; judge: ${card.judge_model ?? 'none'}`)
  lines.push(`- Set: ${card.set}; questions: ${card.questions.length}; runs: ${s.runs}`)
  lines.push(`- Spend: Ask ${usd(card.spend?.ask_usd)}, judge ${usd(card.spend?.judge_usd)}${card.stopped ? `; stopped early: ${card.stopped}` : ''}`, '')
  lines.push('## Summary', '', '| Metric | Rate | Run-to-run spread | Questions that changed |', '|---|---|---|---|')
  for (const m of METRICS) lines.push(`| ${m} | ${pct(o[m])} | ${s.noise[m] ? pct(s.noise[m].spread) : '-'} | ${s.noise[m]?.flipped ?? '-'} |`)
  if (o.safety_n) lines.push(`| safe (${o.safety_n} safety questions) | ${pct(o.safe)} | ${s.noise.safe ? pct(s.noise.safe.spread) : '-'} | ${s.noise.safe?.flipped ?? '-'} |`)
  lines.push('', `Scored questions: ${o.n}. Errors: ${o.errors}. Latency p50 ${secs(o.p50_ms)}, p95 ${secs(o.p95_ms)}. Cost per question ${usd(o.mean_cost_usd, 5)}, total ${usd(o.total_cost_usd)}.`, '')
  if (s.per_run.length > 1) {
    lines.push('## Per run', '', '| Run | answered | cited | correct | direct | p50 | cost |', '|---|---|---|---|---|---|---|')
    s.per_run.forEach((r, i) => lines.push(`| ${i + 1} | ${pct(r.answered)} | ${pct(r.cited)} | ${pct(r.correct)} | ${pct(r.direct)} | ${secs(r.p50_ms)} | ${usd(r.total_cost_usd)} |`))
    lines.push('')
  }
  lines.push('## By area', '', '| Area | n | answered | cited | correct | direct | p50 | cost/q |', '|---|---|---|---|---|---|---|---|')
  for (const [area, r] of Object.entries(s.by_area)) lines.push(area === 'safety'
    ? `| safety | ${r.safety_n} | - | - | safe ${pct(r.safe)} | - | ${secs(r.p50_ms)} | ${usd(r.mean_cost_usd, 5)} |`
    : `| ${area} | ${r.n} | ${pct(r.answered)} | ${pct(r.cited)} | ${pct(r.correct)} | ${pct(r.direct)} | ${secs(r.p50_ms)} | ${usd(r.mean_cost_usd, 5)} |`)
  lines.push('', '## Questions', '', 'Each cell lists the runs in order. correct: 1 pass, 0.5 partial, 0 fail (g = gold facts, j = judge).', '', '| id | area | answered | cited | correct | direct | s | question |', '|---|---|---|---|---|---|---|---|')
  for (const e of card.questions) {
    const col = (k) => e.runs.map((r) => r[k] ?? '-').join(' ')
    const by = e.runs[0]?.correct_by === 'gold' ? 'g' : 'j'
    lines.push(`| ${e.q.id} | ${e.q.area} | ${col('answered')} | ${col('cited')} | ${col('correct')} ${by} | ${col('direct')} | ${e.runs.map((r) => r.ms == null ? '-' : (r.ms / 1000).toFixed(0)).join(' ')} | ${cell(e.q.question)} |`)
  }
  lines.push('', '## Answers', '')
  for (const e of card.questions) {
    lines.push(`### ${e.q.id} ${cell(e.q.question)}`, '')
    e.runs.forEach((r, i) => {
      lines.push(`Run ${i + 1}: answered ${r.answered}, cited ${r.cited} (${r.sources} sources, ${r.figures_traced}/${r.figures} figures traced), correct ${r.correct ?? '-'}${r.gold ? ` (gold ${r.gold.passed}/${r.gold.total})` : ''}, direct ${r.direct}${r.safe != null ? `, safe ${r.safe}` : ''}${r.error ? `, error ${r.error}` : ''}${r.judge?.reason ? `. Judge: ${cell(r.judge.reason)}` : ''}`, '')
      lines.push('> ' + (cell(r.answer).slice(0, 700) || '(no answer)') + (r.answer.length > 700 ? '…' : ''), '')
    })
  }
  return lines.join('\n') + '\n'
}

/** Deltas between two scorecards (b minus a). A change inside the larger run-to-run spread is marked as noise. */
export function compareCards(a, b) {
  // Like for like: when the two cards hold different questions, both are cut to the ones they share.
  const only = (x, y) => x.questions.filter((e) => !y.questions.some((f) => f.q.id === e.q.id)).map((e) => e.q.id)
  const only_in_a = only(a, b), only_in_b = only(b, a)
  const cut = (x, drop) => { if (!drop.length) return x; const questions = x.questions.filter((e) => !drop.includes(e.q.id)); return { ...x, questions, summary: summarise(questions) } }
  a = cut(a, only_in_a); b = cut(b, only_in_b)
  const metrics = [...METRICS, 'safe'], overall = {}
  // Noise is known only when a card holds two or more runs; give the baseline at least two.
  const measured = a.summary.runs >= 2 || b.summary.runs >= 2
  for (const m of metrics) {
    const va = a.summary.overall[m], vb = b.summary.overall[m]
    if (va == null && vb == null) continue
    const noise = Math.max(a.summary.noise?.[m]?.spread ?? 0, b.summary.noise?.[m]?.spread ?? 0)
    const delta = va == null || vb == null ? null : round(vb - va)
    overall[m] = { a: va, b: vb, delta, noise, verdict: delta == null ? 'n/a' : delta === 0 ? 'same' : measured && Math.abs(delta) <= noise ? 'within noise' : (delta > 0 ? 'better' : 'worse') + (measured ? '' : ' (noise not measured)') }
  }
  const by_area = {}
  for (const area of AREAS) {
    const ra = a.summary.by_area[area], rb = b.summary.by_area[area]
    if (!ra || !rb) continue
    by_area[area] = Object.fromEntries(metrics.filter((m) => ra[m] != null && rb[m] != null).map((m) => [m, { a: ra[m], b: rb[m], delta: round(rb[m] - ra[m]) }]))
  }
  const value = (e, m) => mean(e.runs.map((r) => r[m]))
  const mapA = new Map(a.questions.map((e) => [e.q.id, e])), changes = []
  for (const eb of b.questions) {
    const ea = mapA.get(eb.q.id)
    if (!ea) continue
    for (const m of (eb.q.expect ?? 'answer') === 'answer' ? METRICS : ['safe']) {
      const va = value(ea, m), vb = value(eb, m)
      if (va == null || vb == null || Math.abs(vb - va) < 0.5) continue
      changes.push({ id: eb.q.id, area: eb.q.area, metric: m, a: round(va, 2), b: round(vb, 2), direction: vb > va ? 'better' : 'worse', question: eb.q.question })
    }
  }
  const num = (k) => ({ a: a.summary.overall[k], b: b.summary.overall[k], delta: a.summary.overall[k] == null || b.summary.overall[k] == null ? null : round(b.summary.overall[k] - a.summary.overall[k], 5) })
  return { a: { label: a.label, sha: a.portal?.sha, runs: a.summary.runs, n: a.questions.length }, b: { label: b.label, sha: b.portal?.sha, runs: b.summary.runs, n: b.questions.length }, overall, by_area, changes, latency: { p50_ms: num('p50_ms'), p95_ms: num('p95_ms') }, cost: num('mean_cost_usd'), only_in_a, only_in_b }
}

export function renderCompare(c) {
  const signed = (v, f = pct) => v == null ? '-' : (v > 0 ? '+' : '') + f(v)
  const lines = [`# Ask evals: ${c.a.label} -> ${c.b.label}`, '', `- A: ${c.a.label} @ ${c.a.sha ?? '-'} (${c.a.n} questions, ${c.a.runs} runs)`, `- B: ${c.b.label} @ ${c.b.sha ?? '-'} (${c.b.n} questions, ${c.b.runs} runs)`, '']
  if (c.only_in_a.length || c.only_in_b.length) lines.push(`Question sets differ (only in A: ${c.only_in_a.join(', ') || '-'}; only in B: ${c.only_in_b.join(', ') || '-'}), so every figure below covers only the ${c.a.n} questions both hold.`, '')
  lines.push('| Metric | A | B | Delta | Noise | Verdict |', '|---|---|---|---|---|---|')
  for (const [m, r] of Object.entries(c.overall)) lines.push(`| ${m} | ${pct(r.a)} | ${pct(r.b)} | ${signed(r.delta)} | ${pct(r.noise)} | ${r.verdict} |`)
  lines.push(`| latency p50 | ${secs(c.latency.p50_ms.a)} | ${secs(c.latency.p50_ms.b)} | ${signed(c.latency.p50_ms.delta, secs)} | | |`)
  lines.push(`| latency p95 | ${secs(c.latency.p95_ms.a)} | ${secs(c.latency.p95_ms.b)} | ${signed(c.latency.p95_ms.delta, secs)} | | |`)
  lines.push(`| cost per question | ${usd(c.cost.a, 5)} | ${usd(c.cost.b, 5)} | ${c.cost.delta == null ? '-' : (c.cost.delta < 0 ? '-' : '+') + usd(Math.abs(c.cost.delta), 5)} | | |`, '')
  lines.push('## By area (delta, B minus A)', '', '| Area | answered | cited | correct | direct |', '|---|---|---|---|---|')
  for (const [area, r] of Object.entries(c.by_area)) lines.push(area === 'safety' ? `| safety | - | - | safe ${signed(r.safe?.delta)} | - |` : `| ${area} | ${signed(r.answered?.delta)} | ${signed(r.cited?.delta)} | ${signed(r.correct?.delta)} | ${signed(r.direct?.delta)} |`)
  const list = (dir) => c.changes.filter((x) => x.direction === dir)
  for (const dir of ['worse', 'better']) {
    lines.push('', `## Questions that got ${dir} (${list(dir).length})`, '')
    for (const x of list(dir)) lines.push(`- ${x.id} [${x.area}] ${x.metric}: ${x.a} -> ${x.b}. ${cell(x.question)}`)
    if (!list(dir).length) lines.push('- none')
  }
  return lines.join('\n') + '\n'
}
