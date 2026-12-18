import { pageLabel, type Hearing, type HearingTurn } from './estimates-video'
import type { ResearchOptions } from './research-loop'
import type { WritingFact } from './research-writing'
import { createAnswerWriter } from './research-writer'

const stop = new Set('a about across after all an and any are as at be been before by can committee could day did do does during estimates evidence explain for from had has have hearing here how i in into is it main me of on or please question questions record recording said say senate senators senator tell that the their them there they this to transcript video was were what when where which who why will with would you'.split(' '))
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter(w => !stop.has(w))
const normal = (s: string) => s.trim().toLowerCase().replace(/[?.!]+$/, '')

function factFor(h: Hearing, t: HearingTurn, seq: number, id: number): WritingFact {
  const { speaker, text } = t
  const resource = `committees/estimate/${h.ref}/lpdf/${String(seq).padStart(4,'0')}`
  const title = `${h.committee} · ${pageLabel(t)}`
  return { id, text: `${speaker}: ${text}`, source: {
    resource, slug:resource, title, speaker, href:h.source, url:h.source, date:h.date,
    kind:'speech', chamber:'senate_committee', snippet:text, cited:true,
  } }
}

// The archive has no validated video timecodes. Rank transcript turns inside exactly
// one committee-day and include adjoining replies, even short interjections.
export function hearingFacts(h: Hearing, turns: HearingTurn[], question: string): WritingFact[] {
  const terms = new Set(words(question).slice(0, 40))
  const counts = new Map<string, number>()
  const hits = turns.flatMap((t, i) => {
    const matched = new Set(words(t.speaker + ' ' + t.text).filter(w => terms.has(w)))
    for (const term of matched) counts.set(term, (counts.get(term) ?? 0) + 1)
    return matched.size ? [{ i, matched }] : []
  })
  const ranked = hits.map(({ i, matched }) => ({
    i, score: [...matched].reduce((s, w) => s + Math.log(1 + turns.length / counts.get(w)!), 0),
  })).sort((a,b) => b.score - a.score)
  const indices = new Set<number>()
  for (const { i } of ranked) {
    if (indices.size >= 15) break
    for (const n of [i, i+1, i-1]) if (turns[n]) indices.add(n)
  }
  return [...indices].map((i, index) => factFor(h, turns[i], i+1, index+1))
}

export async function askHearing(h: Hearing, turns: HearingTurn[], question: string, options: ResearchOptions, signal: AbortSignal) {
  const label = `${h.committee} estimates, ${h.date}`
  // The suggested questions have reviewed answers and exact references already.
  const item = h.highlights.find(item => normal(question) === normal(item.question))
  const overview = /^(?:please )?(?:summari[sz]e|summary|overview|what (?:was discussed|happened|were the (?:main )?(?:topics|highlights)))(?: (?:of |in )?(?:this |the )?(?:hearing|video|recording))?$/i.test(normal(question))
  if (item || overview) {
    const answer = item?.text ?? h.summary
    const sources = (item?.seq ?? h.highlights.flatMap(t => t.seq)).map((seq, i) => factFor(h, turns[seq-1], seq, i+1).source)
    const citations = Object.fromEntries(sources.map(s => [s.resource + '/t/body/0', [[0, Array.from(answer).length]]]))
    return { answer, sources, citations, machine_written:true }
  }
  const matches = hearingFacts(h, turns, question)
  const facts = [...matches].sort((a,b) => a.source.resource.localeCompare(b.source.resource)).map((f,i) => ({ ...f, id:i+1 }))
  const passages = (message: string) => ({ answer:message, citations:{}, machine_written:false,
    sources:matches.slice(0,6).map(f => ({...f.source, cited:false})) })
  if (!facts.length) return passages('I couldn’t find a matching passage in this hearing. Try an agency, speaker or topic mentioned in the highlights.')
  if (options.model) {
    const write = createAnswerWriter(options)
    const result = await write({ question, facts, hearing:label,
      period: { kind:'window', since:h.date, until:h.date, label } },
      { rounds:0, tokens:{ input:0, output:0 } }, signal, 20_000)
    const allowed = new Set(facts.map(f => f.source.resource))
    if (result.machine_written && result.answer.trim() && result.sources.some(s => s.cited)
      && result.sources.every(s => allowed.has(s.resource))) return result
  }
  return passages('I couldn’t verify a written answer. Here are related passages from this hearing.')
}
