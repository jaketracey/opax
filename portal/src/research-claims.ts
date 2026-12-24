import { reportAmount } from './research-agency-spending'

/** Deterministic associations carried from selected evidence to the writing boundary. */
export interface ClaimAtom {
  entity: string; metric: string; value: string; unit: string; chamber: string
  period: { since?: string; until?: string; label?: string }; evidenceId: string
}
export const normalClaim = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export const claimIdentity = (a: ClaimAtom) => JSON.stringify([normalClaim(a.entity),a.metric,a.value,a.unit,a.chamber,a.period])
export const numberValue = (s: string) => s.replace(/[$,%\s]/g,'').replace(/\.0+$/,'')
const CLAUSE_VERB = /\b(?:is|are|was|were|be|has|have|had|can|cannot|could|will|would|should|must|do|does|did|said|says|made|gave|received|provided|recorded|earned|declared|covers?|include[sd]?|exclude[sd]?|passed|defeated|voted|spoke|led|show[sn]?|contain[sd]?)\b/i
/** A surviving name or connective is not a claim, even when it has a citation. */
export function sentenceFragment(text: string, entities: string[] = []): boolean {
  const plain = normalClaim(text.replace(/\[\d+\]/g, '').replace(/^[-*•]\s*/, ''))
  if (!plain) return true
  // A clause left behind by a removed claim starts mid-sentence ("while a rebate…", "and Pasquale Minniti, …").
  const lead=text.trimStart().replace(/^(?:[-*•]\s*)?[,;:.]\s*/, '')
  if (/^(?:[-*•]\s*)?(?:while|and|but|or|nor|whereas|which|who|whom|whose|although|though|because|including|plus)\b/.test(lead)) return true
  const name = plain.replace(/^(?:the|a|an) /, '')
  const words = plain.split(' ')
  // Possessives and plural nouns are not finite verbs. In particular, a
  // surviving date/location lead must include a clause after that lead.
  if (/^(?:in|on|at|during|from|after|before|with|about)\b/i.test(plain) && !CLAUSE_VERB.test(plain) &&
      !/\b(?:\p{L}{3,}ed|argues|calls|proposes|recommends|criticises|supports|opposes|discusses|notes|warns|explains|urges|highlights|emphasises)\b/iu.test(plain)) return true
  if (/^(?:please )?(?:name|choose|specify|ask|check|select|try|tell|give|provide|narrow|clarify)\b/.test(plain) && words.length >= 2) return false
  if (words.length < 3) return !/\b(?:passed|failed|won|lost|spoke|voted|resigned|died)\b/i.test(plain) || words.length < 2
  const names = text.match(/[\p{L}'’-]+/gu) ?? []
  if (names.every(word => /^(?:and|of|the|for|to|a|an)$/.test(word) || /^\p{Lu}/u.test(word))) return true
  // Accept ordinary finite verbs beyond the common record vocabulary.
  if (CLAUSE_VERB.test(plain) || /\b\p{L}+(?:ed|es|s)\b/u.test(plain)) return false
  if (entities.some(entity => { const full = normalClaim(entity).replace(/^the /, ''); return full === name || full.startsWith(name + ' ') })) return true
  // Labelled numerical findings are used in checked record lists.
  if (/:\s*\$?\d/.test(text)) return false
  return words.length < 5
}
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December']
const datePattern=/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g
export const censusField=(text:string)=>/^(.+?) \([^)]+\): ([^:$\d]+?) (\$?\d[\d,]*(?:\.\d+)?%?)([^()]*) \(2021 Census \(ABS\)\)/.exec(text)
export function metricOf(text: string, unit: string): string {
  const topic=/\b(?:housing|gambling|poker|immigration|asylum|climate|health|agriculture|tax(?:-budget)?|budget|education)\b/i.exec(text)?.[0].toLowerCase()
  const tag=topic?'/'+({poker:'gambling',asylum:'immigration',tax:'tax-budget',budget:'tax-budget'}[topic]??topic):''
  if(/median household income/i.test(text))return 'median_household_income'
  if(/median (?:personal )?income/i.test(text))return 'median_personal_income'
  const field=censusField(text);if(field)return 'field:'+normalClaim(field[2])
  if(unit==='%')return /loading|plus/i.test(text)?'loading':/salary|annual pay/i.test(text)?'salary':/coverage|labels? cover|topic.*cover.*%|of (?:the |our )?record/i.test(text)?'coverage':'share'+tag
  if(/base salary|base \$/i.test(text))return 'base_salary'
  if(/salary|a year as|annual pay|earned|paid.*(?:minister|politician)/i.test(text))return 'salary'
  if(/speech|spoke/i.test(text))return 'speeches'+tag
  if(/divisions|votes?\b/i.test(text))return /all aye/i.test(text)?'all_aye':/all no/i.test(text)?'all_no':/split/i.test(text)?'split':'divisions'
  if(/contract/i.test(text))return 'contracts'
  if(/grant/i.test(text))return 'grants'
  return unit.startsWith('AUD')?'receipts':'count'
}
export function metricAt(text:string,at:number,unit:string):string {
  const before=text.slice(0,at),after=text.slice(at)
  if(/% of\s*$/.test(before)&&/^\d[\d,]* topic-labelled speeches/i.test(after))return 'topic_total'
  const vote=/(all aye|all no|split|aye|no) (?:in )?$/i.exec(before)?.[1].toLowerCase()
  return vote?normalClaim(vote).replace(/ /g,'_'):metricOf(text,unit)
}
export function atomsFromText(text: string, evidenceId: string, source: {speaker?:string;url?:string;href?:string} = {}): ClaimAtom[] {
  const rate=/^(.+?): (\$[\d,]+) a year as (.+?), (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2}); base (\$[\d,]+) plus ([\d.]+)%/.exec(text)
  const current=/^(.+?) \([^)]+\), (.+?): base salary (\$[\d,]+) plus a loading of ([\d.]+)%, (\$[\d,]+) a year/.exec(text)
  const label=/^([^:|]+):\s/.exec(text)?.[1]?.replace(/\s*\([^)]*\).*$/,'').trim()
  const table=text.startsWith('|')?text.split('|').map(s=>s.trim()).find(s=>/[a-z]/i.test(s)):undefined
  const entity=(rate?.[1]??current?.[1]??label??table??source.speaker??/^(.+?) (?:gave|received|was awarded)\b/.exec(text)?.[1]??'').replace(/\s+(?:received|provided|gave|led)\b.*$/i,'')
  const field=censusField(text)
  const dated=[...text.matchAll(datePattern)]
  const dates=dated.map(m=>{const human=/^(\d+) (\w+) (\d{4})$/.exec(m[0]);return human?`${human[3]}-${String(MONTHS.indexOf(human[2])+1).padStart(2,'0')}-${human[1].padStart(2,'0')}`:m[0]})
  const period:ClaimAtom['period']=rate?{since:rate[4],until:rate[5]}:{...(dates[0]?{since:dates[0]}:{}),...(dates[1]?{until:dates[1]}:{})}
  const fiscal=/\b(?:19|20)\d{2}[–-]\d{2}(?:\d{2})?\b/.exec(text)?.[0]
  if(fiscal)period.label=fiscal
  else if(!dates.length){const year=/\b(?:19|20)\d{2}s?\b/.exec(text)?.[0];if(year)period.label=year}
  if(/^\d{4}$/.test(entity)){period.since=entity+'-01-01';period.until=entity+'-12-31'}
  const chamber=/\bsenat(?:e|or)\b/i.test(text)?'senate':/House of Representatives/i.test(text)?'representatives':/committee/i.test(text)?'committee':/federal|Prime Minister|a year as/i.test(text)?'federal':''
  const cell=reportAmount(text)
  const out:ClaimAtom[]=cell ? [{entity:cell.agency, metric:normalClaim(cell.label), value:String(cell.amount), unit:'AUD',
    chamber:'', period:{label:cell.period}, evidenceId}] : []
  // A table quote may include unlabelled prior-year cells. Only the
  // selected cell has an identified unit and period.
  if(cell && /column "/.test(cell.detail))return out
  for(const m of text.matchAll(/\$\d+(?:,\d+)*(?:\.\d+)?|\b\d+(?:,\d+)*(?:\.\d+)?%?/g)) {
    const at=m.index!, value=m[0]
    if(cell && (at<text.indexOf(': "') || value.startsWith('$') || Number(numberValue(value))===cell.amount))continue
    if(dated.some(d=>at>=d.index!&&at<d.index!+d[0].length)||/^(?:19|20)\d{2}$/.test(value)||/\d(?:st|nd|rd|th)\b/.test(text.slice(at,at+7)))continue
    let unit=value.startsWith('$')?(rate||current||/\b(?:annual|a year|per year)\b/i.test(text)?'AUD/year':/per week|weekly/i.test(text)?'AUD/week':/per month|monthly/i.test(text)?'AUD/month':'AUD'):value.endsWith('%')?'%':'count'
    if(unit==='count'&&/^\s*per\s*cent\b/i.test(text.slice(at+value.length)))unit='%'
    let metric=metricAt(text,at,unit)
    if(field&&metric.startsWith('field:')&&!value.startsWith('$')&&!value.endsWith('%'))unit=field[4].trim()||'count'
    if(rate)metric=value===rate[2]?'salary':value===rate[6]?'base_salary':'loading'
    if(current)metric=value===current[5]?'salary':value===current[3]?'base_salary':'loading'
    out.push({entity,metric,value:numberValue(value),unit,chamber,period:{...period},evidenceId})
  }
  return out
}
/** An opening may be removed only when its semicolon tail has a standalone subject. */
export function standaloneClauseTail(text:string):boolean {
  const tail=text.trimStart()
  return /^\p{Lu}/u.test(tail)&&!/^(?:it|its|they|their|he|his|she|her|this|these|that|those)\b/i.test(tail)
}
/** Independent clauses retain their original offsets for Unicode citation rebasing. */
export function claimClauses(text: string): {text:string;start:number;end:number}[] {
  const out:{text:string;start:number;end:number}[]=[]
  const boundaries=[0]
  for (const match of text.matchAll(/(?<=[.!?])\s+(?=[A-Z$“"‘'(])|;\s+|,?\s+and\s+(?=(?:[A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*)*\s+(?:received|recorded|earned|had|has|was|spoke)|\$\d))/gu)) {
    // A conjunction inside an organisation name cannot start a second claim.
    if (/\band\b/.test(match[0]) && sentenceFragment(text.slice(boundaries.at(-1), match.index))) continue
    boundaries.push(match.index!)
  }
  boundaries.push(text.length)
  for(let i=0;i<boundaries.length-1;i++){
    const raw=text.slice(boundaries[i],boundaries[i+1]),leading=/^(?:\s*[,;]?\s*and\s+|\s+)/.exec(raw)?.[0]??'',value=raw.slice(leading.length).trim()
    if(value)out.push({text:value,start:boundaries[i]+leading.length,end:boundaries[i]+leading.length+value.length})
  }
  return out
}
/** Prose duplicate identity includes the owner and scope, never the amount alone. */
export function proseClaimKeys(text: string, inheritedEntity=''): string[] {
  const subject=/^(?:In \d{4}(?:[–-]\d{2,4})?,?\s+)?(.+?)\s+(?:received|recorded|earned|had|has|was|were|spoke|gave|described|secured)\b/i.exec(text)?.[1]??inheritedEntity
  const atoms=atomsFromText(text,'prose',{speaker:subject})
  return atoms.map(a=>claimIdentity({...a,entity:a.entity||subject}))
}
