/** Pay evidence is selected and labelled here; the model decides how to explain it. */
import type { Fact } from './agentic-ask'
import type { WritingInput } from './research-writing'
import { agencyHeadRanking, governancePosition, implausibleRemuneration, remunerationPersonKey } from './ask-remuneration'
import { payOnlyQuestion } from './research-record-answer'
import { identityPerson } from './ask-followup'

export const PUBLIC_SERVANT_SCOPE_RULE = 'For a question naming a public-servant group whose identity or gender OPAX does not record, open with one factual sentence stating that scope and the bodies searched instead, then answer from those bodies using recorded roles and pay as the evidence about each person. '
const warning = 'Pay record warning: this total needs review because the published components do not add up or the total is far above the available comparison rows; use plausible rows for a pay ranking.'
const warnedText = (text: string) => text.includes(warning) ? text : text + '\n' + warning

/** Retain suspect figures and their provenance as evidence, with an explicit ranking exclusion. */
export function markRemunerationFacts(facts: Fact[]): Fact[] {
  const rows = facts.flatMap(f => f.cite.remuneration ? [f.cite.remuneration] : [])
  return facts.map(f => f.cite.remuneration && implausibleRemuneration(f.cite.remuneration, rows)
    ? {...f, text:warnedText(f.text), cite:{...f.cite, remuneration:{...f.cite.remuneration, ranking_excluded:true}}} : f)
}

export function remunerationScope(input: WritingInput) {
  const attributes = [
    /\b(?:first nations|indigenous|aboriginal|torres strait islander)\b/i.test(input.question) ? 'First Nations identity' : '',
    /\b(?:women|woman|female|men|male|gender)\b/i.test(input.question) ? 'gender' : '',
  ].filter(Boolean)
  const bodies = [...new Set(input.facts.flatMap(f => f.source.remuneration ? [f.source.remuneration.body] : []))].sort()
  return attributes.length && bodies.length ? {unrecorded_public_servant_attributes:attributes, searched_bodies:bodies} : undefined
}

export function remunerationWritingInput(input: WritingInput): WritingInput {
  const marked = markRemunerationFacts(input.facts.map(f => ({id:f.id,text:f.text,cite:{kind:f.source.kind as Fact['cite']['kind'],url:f.source.url,label:f.source.title,remuneration:f.source.remuneration}})))
  let facts = input.facts.map((f,i) => marked[i].cite.remuneration?.ranking_excluded
    ? {...f,text:marked[i].text,source:{...f.source,remuneration:marked[i].cite.remuneration,snippet:warnedText(f.source.snippet)}} : f)
  // Choose evidence, not an answer shape. Keep suspect rows beside the latest plausible rows so
  // the writer can explain a source discrepancy. Named identity and agency-head scopes stay intact.
  if (payOnlyQuestion(input.question) && !identityPerson(input.question) && !agencyHeadRanking(input.question) && !/\b(?:each year|by year|year-by-year|over time|trend|changed?|compar\w*|between|versus|vs)\b/i.test(input.question)) {
    const yearMatch = /\b((?:19|20)\d{2})[-–/](\d{4}|\d{2})\b/.exec(input.question)
    const year = input.constraints?.remunerationYear ?? (yearMatch ? `${yearMatch[1]}-${yearMatch[2].slice(-2)}` : undefined)
    const executives = /\bexec(?:s|utives?)?\b/i.test(input.question)
    const rows = facts.filter(f => f.source.remuneration && (!executives || !governancePosition(f.source.remuneration.position)))
    const latest = new Map<string, number>()
    for (const f of [...rows].sort((a,b) => b.source.remuneration!.year.localeCompare(a.source.remuneration!.year))) {
      const r = f.source.remuneration!, key = remunerationPersonKey(r.name)
      if (!r.ranking_excluded && (!year || r.year === year) && !latest.has(key)) latest.set(key,f.id)
    }
    facts = facts.filter(f => !f.source.remuneration || rows.includes(f) && (f.source.remuneration.ranking_excluded || latest.get(remunerationPersonKey(f.source.remuneration.name)) === f.id))
  }
  return {...input,facts}
}
