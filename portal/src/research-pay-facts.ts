/** Pay evidence is selected and labelled here; the model decides how to explain it. */
import type { Fact } from './agentic-ask'
import type { WritingInput } from './research-writing'
import { agencyHeadRanking, governancePosition, implausibleRemuneration, remunerationPersonKey } from './ask-remuneration'
import { payOnlyQuestion } from './research-record-answer'
import { identityPerson } from './ask-followup'
import { bodyRemit, remunerationBodyRemit } from './body-remits'

export const PUBLIC_SERVANT_SCOPE_RULE = 'For a question naming a public-servant group whose identity or gender OPAX does not record, answer from the recorded roles and pay of the bodies searched, and give one factual sentence stating that OPAX does not record that attribute and naming those bodies. For First Nations pay questions, say once that OPAX does not record whether a person is Aboriginal or Torres Strait Islander. Compare the best-paid executives at each Commonwealth body whose documented remit is First Nations affairs, using each person’s latest plausible reporting year. Label the comparison by the bodies’ remit, never by the executives’ identity. Include only those bodies. Write connected prose, with no list or table. '
const warning = 'Pay record warning: this total needs review because the published components do not add up or the total is far above the available comparison rows; use plausible rows for a pay ranking.'
const warnedText = (text: string) => text.includes(warning) ? text : text + '\n' + warning

/** Retain suspect figures and their provenance as evidence, with an explicit ranking exclusion. */
export function markRemunerationFacts(facts: Fact[]): Fact[] {
  const rows = facts.flatMap(f => f.cite.remuneration ? [f.cite.remuneration] : [])
  return facts.map(f => f.cite.remuneration && implausibleRemuneration(f.cite.remuneration, rows)
    ? {...f, text:warnedText(f.text), cite:{...f.cite, remuneration:{...f.cite.remuneration, ranking_excluded:true}}} : f)
}

export function remunerationScope(input: WritingInput) {
  let groupQuestion = input.question
  for (const f of input.facts) if(f.source.remuneration) {
    for(const name of [f.source.remuneration.body,f.source.remuneration.position]) {
      groupQuestion=groupQuestion.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),' ')
    }
  }
  const attributes = [
    /\b(?:first nations|indigenous|aboriginal|torres strait islander)\b/i.test(groupQuestion) ? 'First Nations identity' : '',
    /\b(?:women|woman|female|men|male|gender)\b/i.test(groupQuestion) ? 'gender' : '',
  ].filter(Boolean)
  const bodies = [...new Set(input.facts.flatMap(f => f.source.remuneration ? [f.source.remuneration.body] : []))].sort()
  return attributes.length && bodies.length ? {unrecorded_public_servant_attributes:attributes, searched_bodies:bodies,
    ...(remunerationBodyRemit(input.question)?{body_remit:'First Nations affairs'}:{})} : undefined
}

export function remunerationWritingInput(input: WritingInput): WritingInput {
  const marked = markRemunerationFacts(input.facts.map(f => ({id:f.id,text:f.text,cite:{kind:f.source.kind as Fact['cite']['kind'],url:f.source.url,label:f.source.title,remuneration:f.source.remuneration}})))
  let facts = input.facts.map((f,i) => marked[i].cite.remuneration?.ranking_excluded
    ? {...f,text:marked[i].text,source:{...f.source,remuneration:marked[i].cite.remuneration,snippet:warnedText(f.source.snippet)}} : f)
  const remit=input.constraints?.remunerationRemit??remunerationBodyRemit(input.question)
  if(remit)facts=facts.filter(f=>!f.source.remuneration||bodyRemit(f.source.remuneration.body)?.id===remit)
  // A named person's records remain a history: scope and years are the writer's to explain.
  const fold=(text:string)=>' '+text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
  const named = !!input.constraints?.people?.length || facts.some(f=>f.source.remuneration&&fold(input.question).includes(fold(f.source.remuneration.name)))
  if (payOnlyQuestion(input.question) && !named && !identityPerson(input.question) && !agencyHeadRanking(input.question)) {
    const years = new Set([...input.question.matchAll(/\b((?:19|20)\d{2})[-–/](\d{4}|\d{2})\b/g)].map(m=>`${m[1]}-${m[2].slice(-2)}`))
    if(!years.size&&input.constraints?.remunerationYear)years.add(input.constraints.remunerationYear)
    const executives = /\bexec(?:s|utives?)?\b/i.test(input.question)
    const rows=facts.filter(f=>f.source.remuneration&&(!executives||!governancePosition(f.source.remuneration.position,f.source.remuneration.body)))
    const key=(r:NonNullable<WritingInput['facts'][number]['source']['remuneration']>)=>[remunerationPersonKey(r.name),fold(r.body),...(remit?[]:[fold(r.position)])].join('|')
    const latest=new Map<string,string>()
    for(const f of rows){const r=f.source.remuneration!;if(!r.ranking_excluded&&(!latest.has(key(r))||r.year>latest.get(key(r))!))latest.set(key(r),r.year)}
    facts=facts.filter(f=>!f.source.remuneration||rows.includes(f)&&(f.source.remuneration.ranking_excluded||(years.size?years.has(f.source.remuneration.year):latest.get(key(f.source.remuneration))===f.source.remuneration.year)))
  }
  return {...input,facts}
}
