import type {QualitativeAnswer, RemunerationRecord, ReceiptFact, WriterFailure} from './research-types'
import type {WritingFact} from './research-writing'
import {atomsFromText, claimClauses, metricOf, normalClaim, type ClaimAtom} from './research-claims'
import {sentenceParts} from './research-claim-audit.mjs'
import {bodyRemit,remunerationBodyRemit} from './body-remits'

type EvidenceFact=Pick<WritingFact,'text'|'source'> & Partial<Pick<WritingFact,'atoms'|'evidenceId'>>
type Bound={fact:EvidenceFact; value:number; unit:string; metric:string; entity:string; period:ClaimAtom['period']; periods?:string[]; pay?:RemunerationRecord; receipt?:ReceiptFact; division?:{result:string;ayes:number;noes:number;date:string}; side?:string}
type Quantity={value:number;unit:string;at:number;end:number;raw:string}
const fold=normalClaim
const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const has=(text:string,name:string)=>!!name&&(' '+fold(text)+' ').includes(' '+fold(name)+' ')
const acronym=(name:string)=>name.split(/[^\p{L}]+/u).filter(w=>w&&!/^(?:the|and|of|for)$/i.test(w)).map(w=>w[0]).join('')
const equivalent=(a:string,b:string)=>fold(a)===fold(b)||a.length>=3&&a===acronym(b)||b.length>=3&&b===acronym(a)
const party=(name:string)=>fold(name).replace(/australian labor party|australian labour party|alp/g,'labor').replace(/liberal party of australia|liberal party|lpa/g,'liberal').replace(/^the /,'')
/** "The Coalition" written as the side that received: "the Coalition received", "gave the Coalition $n", "to the
 * Coalition". A description ("the senior Coalition partner") or a name ("Coalition for Conservation") is not that. */
const COALITION_RECIPIENT=/\b(?:the )?Coalition(?: parties)? (?:(?:has|had|have|also) )*(?:received|receives|collected|accepted|banked|got|took)\b|\b(?:gave|gives|donated|handed|paid|provided|contributed)(?: \$[\d,.]+(?: (?:million|billion|thousand))?)? (?:to )?the Coalition\b(?! (?:partner|party|member|for)\b)|\bto the Coalition\b(?! (?:partner|party|member|for)\b)/i
const COALITION_PARTY=/^(?:liberal|nationals?|national party|lnp|clp|country liberal|coalition)\b/
// The source as the grammatical subject of a receiving verb ("X received", "X has collected"), or of a recipient noun
// ("X was the biggest recipient", "X topped the list of recipients").
const RECEIVED_VERB=/^\s+(?:(?:has|had|have|also|then|in turn)\s+)*(?:received|receives|collected|collects|accepted|accepts|pocketed|banked)\b/i
const RECIPIENT_NOUN=/^\s+(?:was|is|were|are|has been|had been|became|remained|ranked|topped|tops|led|leads|headed|heads)\s+(?:as\s+)?(?:(?:the|a|an)\s+)?(?:list\s+of\s+)?(?:(?:single|biggest|largest|top|main|leading|major|second|third|[\w-]+est)\s+){0,3}recipients?\b/i
/** The receipt's source written as the side that received the money: "X was the biggest recipient", "X collected $n",
 * "X topped the list of recipients". The words must attach to the source as their subject, directly after its name, so
 * "X had one recipient", "the cheques the party banked" and "donations from X received by Labor" are left alone. */
function sourceWrittenAsRecipient(text:string,source:string):boolean{
 const names=[source,source.replace(/\s+(?:Pty\.?\s+Ltd\.?|Pty\.?\s+Limited|Limited|Ltd\.?|Inc\.?)$/i,'')].filter((n,i,a)=>n&&a.indexOf(n)===i)
 for(const name of names)for(const m of text.matchAll(new RegExp(`(?<![\\p{L}])${escape(name).replace(/ /g,'\\s+')}(?![\\p{L}])`,'giu'))){
  const tail=text.slice(m.index!+m[0].length),verb=RECEIVED_VERB.exec(tail)
  // "received by Labor" after the source's name is a passive about the money.
  if(verb&&!/^\s+by\b/i.test(tail.slice(verb[0].length))||RECIPIENT_NOUN.test(tail))return true
 }
 return false
}
const WORDS:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90}
const numberWords=Object.keys(WORDS).join('|')
const wordNumber=(raw:string)=>{
 let total=0,group=0
 for(const word of raw.toLowerCase().split(/[ -]+/)){if(word in WORDS)group+=WORDS[word];else if(word==='hundred')group=(group||1)*100;else if(['thousand','million','billion'].includes(word)){total+=(group||1)*({thousand:1000,million:1e6,billion:1e9}[word]!);group=0}}
 return total+group
}
const dateRanges=(text:string)=>[...text.matchAll(/\b(?:19|20)\d{2}[-–/]\d{2}(?:[-/]\d{2})?\b|\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)(?: \d{4})?\b/g)].map(m=>({at:m.index!,end:m.index!+m[0].length}))
/** Drops trailing commas and whitespace without a backtracking regex (CodeQL js/polynomial-redos). */
function trimTrailingSeparators(value:string):string{
 let end=value.length
 while(end>0){const c=value.charCodeAt(end-1);if(c===44||c===32||c===9||c===10||c===13||c===160)end--;else break}
 return value.slice(0,end)
}
function quantities(text:string):Quantity[]{
 const out:Quantity[]=[],dates=dateRanges(text)
 const money=new RegExp(String.raw`(?:\$|AUD)\s*\d[\d,]*(?:\.\d+)?\s*(?:million|billion|thousand|[mbk](?!\w))?|\b\d[\d,]*(?:\.\d+)?\s*(?:million|billion|thousand)?\s+dollars?\b|\b(?:(?:${numberWords}|hundred|thousand|million|billion|and)[ -]+){1,16}dollars?\b`,'gi')
 for(const m of text.matchAll(money)){
  const raw=trimTrailingSeparators(m[0]),digits=/\d[\d,]*(?:\.\d+)?/.exec(raw),scale=/million|[\d\s]m\b/i.test(raw)?1e6:/billion|[\d\s]b\b/i.test(raw)?1e9:/thousand|[\d\s]k\b/i.test(raw)?1000:1
  const value=digits?Number(digits[0].replaceAll(',',''))*scale:wordNumber(raw)
  out.push({value,unit:'AUD',at:m.index!,end:m.index!+raw.length,raw})
 }
 const counts=new RegExp(String.raw`\b\d[\d,]*(?:\.\d+)?%?|\b(?:${numberWords})(?:[ -]+(?:${numberWords}|hundred|thousand|million|billion|and))*\b`,'gi')
 for(const m of text.matchAll(counts)){
  // A comma after a bill year is punctuation. Keep the commas inside a count.
  const at=m.index!,raw=trimTrailingSeparators(m[0]),end=at+raw.length
  if(out.some(q=>q.at<=at&&q.end>at)||dates.some(d=>at>=d.at&&at<d.end)||/^(?:19|20)\d{2}$/.test(raw))continue
  if(/\b(?:s(?:ection)?\.?|page|item|article|chapter|table|note|record|fact|row)[ -]*$/i.test(text.slice(Math.max(0,at-25),at))||/^one$/i.test(raw)&&/^\s+of\b/i.test(text.slice(end)))continue
  // Number words in idioms and coverage qualifications are prose, rather than record counts.
  if(!/^\d/.test(raw)&&!/^\s+(?:(?:chamber|recorded|federal)\s+)?(?:bodies|speeches|bills?|divisions?|ayes?|noes?|donations?|receipts?|contracts?|grants?|people|persons?|executives?)\b/i.test(text.slice(end)))continue
  const percent=raw.endsWith('%') || /^\s*per\s*cent\b/i.test(text.slice(end))
  out.push({value:/^\d/.test(raw)?Number(raw.replace(/[,%]/g,'')):wordNumber(raw),unit:percent?'%':'count',at,end,raw})
 }
 return out.sort((a,b)=>a.at-b.at)
}
/** Exact numeric equality, independent of commas, dollar signs or money words. */
export const moneyValueMentioned=(text:string,value:number):boolean=>quantities(text).some(q=>q.unit==='AUD'&&q.value===value)
function boundFacts(facts:EvidenceFact[]):Bound[]{
 return facts.flatMap<Bound>(f=>{
  const pay=f.source.remuneration,receipt=f.source.receipt
  if(pay){const values:[string,number|null|undefined][]=[['remuneration',pay.total],...Object.entries(pay.components??{})];return values.filter(([,n])=>typeof n==='number').map(([metric,n])=>({fact:f,value:n!,metric,unit:'AUD',entity:pay.name,period:{label:pay.year},pay}))}
  if(receipt)return [{fact:f,value:receipt.amount,metric:receipt.measure==='donations'?'donations':'receipts',unit:'AUD',entity:receipt.source,period:{label:receipt.period},receipt}]
  const d=/^Division (passed|defeated|outcome not recorded)(?:, (\d[\d,]*) ayes to (\d[\d,]*) noes)?: .+ \([^,()]+, (\d{4}-\d{2}-\d{2})\)/.exec(f.text)
  if(d&&d[2]&&d[3]){
   const division={result:d[1],ayes:Number(d[2].replaceAll(',','')),noes:Number(d[3].replaceAll(',','')),date:d[4]}
   return ['ayes','noes'].map(side=>({fact:f,value:side==='ayes'?division.ayes:division.noes,metric:'division',unit:'count',entity:'',period:{label:division.date},division,side}))
  }
  const periods=/reporting years/i.test(f.text)?[...f.text.matchAll(/\b(?:19|20)\d{2}-\d{2}\b/g)].map(m=>m[0]):undefined
  const id=f.evidenceId??f.source.resource
  const atoms=f.atoms??atomsFromText(f.text,id,f.source)
  // A Hansard excerpt can cover decades. The year in its first line need
  // not be the year of a proposal several paragraphs later. Bind shares
  // to their own sentence, with the speech date for an undated proposal.
  const localShares=f.source.kind==='speech'&&atoms.some(a=>a.unit==='%')
  const bound=localShares?atoms.filter(a=>a.unit!=='%'):atoms
  if(localShares)for(const part of sentenceParts(f.text)){
   for(const a of atomsFromText(part.text,id,f.source)){
    if(a.unit!=='%')continue
    if(!a.period.label&&!a.period.since&&f.source.date)a.period={since:f.source.date,until:f.source.date}
    bound.push(a)
   }
  }
  return bound.map(a=>({fact:f,value:Number(a.value),metric:f.source.kind==='pay'&&a.unit.startsWith('AUD')?'salary':a.metric,unit:a.unit.startsWith('AUD')?'AUD':a.unit,entity:a.entity,period:a.period,periods}))
 })
}
function periodMatches(text:string,b:Bound):boolean{
 const periods=[...text.matchAll(/\b(?:19|20)\d{2}(?:[-–/]\d{2}(?:[-/]\d{2})?)?\b/g)].map(m=>m[0].replaceAll('–','-').replaceAll('/','-'))
 if(!periods.length)return true
 const label=b.period.label?.replaceAll('–','-'),since=b.period.since,until=b.period.until
 return periods.every(p=>{
  if(b.division)return p===b.division.date||p.length===4&&b.division.date.startsWith(p)
  if(b.periods)return b.periods.includes(p)
  if(since){if(p.length===4)return p>=since.slice(0,4)&&(!until||p<=until.slice(0,4));if(p.length===10)return p>=since&&(!until||p<=until)}
  if(label){
   if(p===label)return true
   if(label.includes(' to ')){
    const years=[...label.matchAll(/\b(?:19|20)\d{2}/g)].map(m=>Number(m[0]))
    if(years.length>=2)return Number(p.slice(0,4))>=years[0]&&Number(p.slice(0,4))<=years.at(-1)!+(p.length===4?1:0)
   }
   if(p.length===4)return p===label.slice(0,4)||p===String(Number(label.slice(0,4))+1)
   return false
  }
  return true
 })
}
const payRoles=/\b(?:chief (?:executive|financial|operating|investment|information|people|technology) officer|managing director|executive director|deputy CEO|acting CEO|CEO|CFO|COO|chair(?:person)?)\b/gi
const roleKey=(role:string)=>fold(role).replace(/chief executive officer/g,'ceo').replace(/chief financial officer/g,'cfo').replace(/chief operating officer/g,'coo')
function bodiesIn(text:string,bodies:string[]):string[]{
 const out=bodies.filter(body=>has(text,body)||acronym(body).length>=3&&new RegExp(`\\b${escape(acronym(body))}\\b`).test(text))
 for(const m of text.matchAll(/\b(?:at|from|of|by)\s+(?:the\s+)?((?:[A-Z][\p{L}'’-]*|[A-Z]{2,})(?:\s+(?:[A-Z][\p{L}'’-]*|and|of|the|&)){0,12})/gu)){
  const name=m[1].trim()
  if(/\b(?:Corporation|Authority|Agency|Commission|Department|Service|Bank|Council|Office|Australia)\b|^[A-Z]{3,}$/.test(name)&&!['CEO','CFO','COO','AUD'].includes(name))out.push(name)
 }
 return [...new Set(out)]
}
function subjectFor(text:string,q:Quantity,names:string[]):string|undefined{
 const hits=names.flatMap(name=>[...text.matchAll(new RegExp(`(?<![\\p{L}])${escape(name).replace(/ /g,'\\s+')}(?![\\p{L}])`,'giu'))].map(m=>({name,at:m.index!,end:m.index!+m[0].length}))).sort((a,b)=>a.at-b.at||b.end-a.end)
 const after=hits.find(h=>h.at>=q.end&&/^\s*(?:for|to|by|paid to|received by)\s+/i.test(text.slice(q.end,h.at)))
 return after?.name??hits.filter(h=>h.end<=q.at).at(-1)?.name??hits[0]?.name
}
/** A comparison's other subject does not own this amount, body or role. */
function associationClause(text:string,q:Quantity):{text:string;q:Quantity}{
 const boundaries=[...text.matchAll(/[,;]?\s+(?:(?:compared|contrasted)\s+with|versus|whereas|while)\s+/gi)]
 const before=boundaries.filter(m=>m.index!+m[0].length<=q.at).at(-1),after=boundaries.find(m=>m.index!>=q.end)
 const start=before?before.index!+before[0].length:0,end=after?.index??text.length
 return {text:text.slice(start,end),q:{...q,at:q.at-start,end:q.end-start}}
}
function associationProblem(text:string,q:Quantity,b:Bound,all:Bound[]):string|undefined{
 if(b.pay){const local=associationClause(text,q);text=local.text;q=local.q}
 if(!periodMatches(text,b))return 'period_mismatch'
 if(b.pay){
  const names=[...new Set(all.flatMap(a=>a.pay?[a.pay.name]:[]))],owner=subjectFor(text,q,names)
  if(owner&&fold(owner)!==fold(b.pay.name))return 'person_mismatch'
  const namedSubject=/^([A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+){1,5})(?:[’']s)?\s+(?:received|earned|was paid|had (?:reported )?(?:total )?remuneration)\b/u.exec(text)?.[1]
  if(namedSubject&&!owner&&!has(b.pay.name,namedSubject)&&!has(b.pay.position,namedSubject))return 'person_mismatch'
  const bodies=[...new Set(all.flatMap(a=>a.pay?[a.pay.body]:[]))]
  if(bodiesIn(text,bodies).some(body=>!equivalent(body,b.pay!.body)))return 'body_mismatch'
  if([...text.matchAll(payRoles)].some(m=>!roleKey(b.pay!.position).includes(roleKey(m[0]))))return 'role_mismatch'
  const componentName=[...text.slice(Math.max(0,q.at-120),q.at).matchAll(/\b(total(?: remuneration| pay| salary| package)?|remuneration|base salary|bonuses|other benefits|superannuation|long service leave|other long-term benefits|annual leave|termination)\b/gi)].at(-1)?.[1].toLowerCase()
  const component=componentName?.startsWith('total')||componentName==='remuneration'?undefined:componentName==='other long-term benefits'?'other_long_term':componentName?.replaceAll(' ','_')
  if(component ? b.metric!==component : b.metric!=='remuneration')return 'metric_mismatch'
  if(b.pay.ranking_excluded&&(/highest|largest|most|best paid|top paid/i.test(text)||!/flagged|source review|looks wrong|implausible|left out|excluded/i.test(text)))return 'flagged_ranking'
  if(/\b(?:funding|donat\w*|receipts?)\b/i.test(text))return 'metric_mismatch'
 }else if(b.receipt){
  const r=b.receipt,knownParties=[...text.matchAll(/\b(?:Australian Labor Party|Australian Labour Party|Labor|ALP|Liberal Party(?: of Australia)?|Liberal|Greens|Nationals|LNP|One Nation)\b/gi)].map(m=>m[0])
  if(knownParties.some(p=>party(p)!==party(r.party)))return 'recipient_mismatch'
  // The Coalition named as the recipient fits a Liberal, Nationals, LNP or Country Liberal record, and no other.
  // Where the sentence also names the record's own party as the recipient, the Coalition is a contrast ("and the
  // Coalition received nothing", "rather than to the Coalition"), not the owner of this amount.
  const ownRecipient=knownParties.filter(p=>party(p)===party(r.party)).some(p=>new RegExp(`\\b${escape(p)} (?:(?:has|had|have|also) )*(?:received|receives|collected|accepted|banked|got|took)\\b|\\b(?:gave|gives|donated|handed|paid|provided|contributed)(?: \\$[\\d,.]+(?: (?:million|billion|thousand))?)? (?:to )?(?:the )?${escape(p)}\\b|\\bto (?:the )?${escape(p)}\\b`,'i').test(text))
  if(COALITION_RECIPIENT.test(text)&&!ownRecipient&&!COALITION_PARTY.test(party(r.party)))return 'recipient_mismatch'
  const recipient=/\bto (?:the )?([A-Z][\p{L}'’-]*(?:\s+(?:[A-Z][\p{L}'’-]*|of|the|and)){0,6})/u.exec(text)?.[1]
  if(recipient&&party(recipient)!==party(r.party))return 'recipient_mismatch'
  if(/\b(?:did not|never)\s+(?:give|donate|receive|provide|contribute)\b/i.test(text))return 'receipt_direction'
  const relation=/\b(?:gave|gives|donat\w*|provided|contributed|received|receives|took|takes|got|gets)\b/i.exec(text)
  const subject=relation?subjectFor(text.slice(0,relation.index),{...q,at:relation.index,end:relation.index},[r.source,r.party]):subjectFor(text,q,[r.source,r.party]),before=relation?.[0]??text.slice(0,q.at)
  const receiving=/\b(?:received|receives|recipient|took|takes|got|gets)\b/i.test(before),giving=/\b(?:gave|gives|donat\w*|provided|contributed)\b/i.test(before)
  if(!r.aggregate&&subject&&fold(subject)===fold(r.source)&&receiving||subject&&party(subject)===party(r.party)&&giving)return 'receipt_direction'
  // A donor stays a donor: the source named as the side that received is the record's direction reversed.
  if(!r.aggregate&&sourceWrittenAsRecipient(text,r.source))return 'receipt_direction'
  if(/\b(?:gave|donat\w*)\b/i.test(text)&&r.measure&&r.measure!=='donations')return 'metric_mismatch'
 }else if(b.division){
  // Further result words are read only when the sentence has none of the first set, so "passed 30-20 after an
  // amendment was negatived" keeps its stated result. "That the bill be agreed to" is the question put, and
  // "succeeded in blocking" is about someone else, so neither is a result.
  const stated=/\b(?:not defeated|not rejected)\b/i.test(text)?'passed':/\b(?:did not pass|not passed|not carried|defeated|rejected|failed|lost)\b/i.test(text)?'defeated':/\b(?:passed|carried|adopted|approved)\b/i.test(text)?'passed':undefined
  const result=stated??(/\b(?:not agreed(?: to)?|disagreed to|did not succeed|negatived|voted down)\b/i.test(text)?'defeated':/\b(?:(?:was|were|is|been|and|then|being) agreed(?: to)?|agreed to by|succeeded(?! by\b)(?! in \w+ing\b))\b/i.test(text)?'passed':undefined)
  if(result&&result!==b.division.result)return 'division_outcome'
  const after=text.slice(q.end),before=text.slice(0,q.at)
  const side=/^\s*(?:votes?\s+)?(ayes?|noes?|nos?|for|against|in favou?r|in support|opposed|opposing)\b/i.exec(after)?.[1]??/\b(ayes?|noes?|nos?)\s*$/i.exec(before)?.[1]
  const tally=[...text.matchAll(/\b(\d+)\s*[-–]\s*(\d+)\b/g)].find(m=>m.index!<=q.at&&m.index!+m[0].length>=q.end)
  const claimedSide=side?(/aye|^for$|favou?r|support/i.test(side)?'ayes':'noes'):tally?(q.at===tally.index?'ayes':'noes'):undefined
  if(claimedSide&&claimedSide!==b.side)return 'division_tally'
 }else{
  if(b.fact.source.kind==='pay'&&q.unit==='AUD'&&/\b(?:funding|donat\w*|receipts?)\b/i.test(text))return 'metric_mismatch'
  // A donor total line ("X: $n in federal disclosed donations to Labor across 3 donations") has the same direction as
  // a typed receipt: X gave.
  const given=/^(.+?)(?: \([^()]*\))?: \$[\d,.]+ in [^.$]*?\b(?:donations|receipts) to (.+?) across \d/.exec(b.fact.text)
  if(given&&sourceWrittenAsRecipient(text,given[1]))return 'receipt_direction'
  const metric=metricOf(text,q.unit)
  if(q.unit==='count'&&metric!=='count'&&metric!==b.metric)return 'metric_mismatch'
  const names=[...new Set(all.filter(a=>!a.pay&&!a.receipt&&!a.division).map(a=>a.entity).filter(Boolean))],owner=subjectFor(text,q,names)
  if(owner&&b.entity&&!equivalent(owner,b.entity))return 'person_mismatch'
 }
 return undefined
}
const associationMatches=(text:string,q:Quantity,b:Bound,all:Bound[])=>!associationProblem(text,q,b,all)
function comparisonCheck(text:string,q:Quantity,available:Bound[]):string|true|undefined {
 if(q.unit!=='AUD')return
 const relation=/^\s*(more|less|higher|lower)\s+than\b/i.exec(text.slice(q.end))
 if(!relation&&!/\bdifference\b/i.test(text))return
 const usable=available.filter(b=>b.unit==='AUD'&&!b.pay?.ranking_excluded&&periodMatches(text,b))
 const pairs=usable.flatMap(a=>usable.filter(b=>a!==b&&a.metric===b.metric&&JSON.stringify(a.period)===JSON.stringify(b.period)&&has(text,a.entity)&&has(text,b.entity)).map(b=>({a,b})))
 if(!relation)return pairs.some(({a,b})=>Math.abs(a.value-b.value)===q.value)?true:'comparison_unbound'
 const names=[...new Set(usable.map(b=>b.entity))]
 const left=subjectFor(text.slice(0,q.at),{...q,at:q.at,end:q.at},names)
 const rightText=text.slice(q.end+relation[0].length),right=subjectFor(rightText,{...q,at:0,end:0},names)
 const pair=pairs.find(({a,b})=>a.entity===left&&b.entity===right)
 if(!pair||Math.abs(pair.a.value-pair.b.value)!==q.value)return 'comparison_unbound'
 return (/(?:more|higher)/i.test(relation[1])?pair.a.value-pair.b.value:pair.b.value-pair.a.value)===q.value?true:'comparison_direction'
}
function unsupportedIdentity(text:string,facts:EvidenceFact[]):boolean{
 let remaining=text
 // A statement about a missing field is not a claim about a person's identity. Strip
 // only these negative constructions; a following positive claim still faces the gate.
 remaining=remaining.replace(/\b(?:OPAX(?:['’]s records)?|(?:the|these) records) (?:do not|does not|cannot) (?:record|identify|confirm) whether (?:a person|an individual|someone|anyone) is (?:Aboriginal(?: or Torres Strait Islander)?|Torres Strait Islander|First Nations|Indigenous|female|male|a woman)\b/gi,' ')
   .replace(/\b(?:do not|does not|cannot) (?:identify|confirm) (?:any individual|any person|anyone) as (?:an? )?(?:First Nations|Indigenous|Aboriginal|Torres Strait Islander) (?:executive|person)\b/gi,' ')
   .replace(/\bno (?:ranked list|list|ranking) of (?:top[- ]paid )?(?:First Nations|Indigenous|Aboriginal|Torres Strait Islander) (?:executives|public servants) can be (?:confirmed|established)\b/gi,' ')
 for(const f of facts)if(f.source.remuneration){remaining=remaining.replace(new RegExp(escape(f.source.remuneration.body),'gi'),' ')}
 const pay=facts.flatMap(f=>f.source.remuneration?[f.source.remuneration]:[])
 if(pay.length&&pay.every(r=>bodyRemit(r.body)))remaining=remaining
   .replace(/\b(?:Commonwealth )?bodies whose (?:documented )?remit is First Nations affairs\b/gi,' ')
   .replace(/\b(?:First Nations|Indigenous)[- ](?:specific|focused) (?:bodies|agencies|offices?)\b/gi,' ')
 const assertion=/\b(?:identifies? as|is|are|was|were)\s+(?:an?\s+)?(?:[\p{L}-]+\s+){0,3}(?:Aboriginal|First Nations|Indigenous|Torres Strait Islander|female|male|woman|women)\b|\b(?:First Nations|Indigenous)[- ]specific\s+(?:office|body|agency)\b|\b(?:First Nations|Indigenous|Aboriginal|Torres Strait Islander|female|male|women)\s+(?:executives?|leaders?|chairs?|members?|officials?|public servants?|bodies|agenc(?:y|ies))\b/iu.test(remaining)
 if(!assertion)return false
 return !facts.some(f=>/\b(?:identifies? as|is|are|was|were)\s+(?:an?\s+)?(?:Aboriginal|First Nations|Indigenous|female|male|woman|women)\b|\b(?:First Nations|Indigenous)[- ]specific\s+(?:office|body|agency)\b/i.test(f.text)&&has(f.text,remaining.replace(/[.!]$/,'')))
}
/** Verify the selected fact's tuple, including provenance fields. Snippet co-occurrence is never evidence. */
export function recordFigureFailures(question:string,payload:Pick<QualitativeAnswer,'answer'|'citations'|'sources'>,facts?:EvidenceFact[]):WriterFailure[]{
 const failures:WriterFailure[]=[]
 const trusted=facts??payload.sources.map(source=>({text:source.snippet,source,atoms:source.claim_atoms})),all=boundFacts(trusted)
 const parts=sentenceParts(payload.answer)
 const evidenceFor=(part:{at:number;text:string})=>{
  const from=Array.from(payload.answer.slice(0,part.at)).length,to=from+Array.from(part.text).length
  const ids=Object.entries(payload.citations).filter(([,ranges])=>ranges.some(([a,b])=>a<to&&b>from)).map(([id])=>id)
  return trusted.filter(f=>ids.some(id=>id===f.source.resource||id.startsWith(f.source.resource+'/')))
 }
 // An ordinary rounded amount needs the same correctly bound exact figure elsewhere in this answer.
 const exactMentions=parts.flatMap(part=>{const selected=evidenceFor(part);return claimClauses(part.text).flatMap(clause=>quantities(clause.text).flatMap(q=>all.filter(b=>selected.includes(b.fact)&&!b.pay?.ranking_excluded&&b.value===q.value&&b.unit===q.unit&&associationMatches(clause.text,q,b,all))))})
 const sameFact=(a:Bound,b:Bound)=>a.fact===b.fact||!!a.pay&&!!b.pay&&a.pay.record_id===b.pay.record_id&&a.metric===b.metric&&a.value===b.value
 for(const [index,part]of parts.entries()){
  const selected=evidenceFor(part)
  const available=all.filter(b=>selected.includes(b.fact))
  const scopedPay=selected.filter(f=>f.source.remuneration)
  const identityFacts=remunerationBodyRemit(question)?(scopedPay.length?scopedPay:trusted.filter(f=>f.source.remuneration)):selected
  const reject=(rule:string,claim=part.text,evidence:EvidenceFact[]=selected)=>failures.push({rule,claim,sentence:index+1,facts:evidence.slice(0,4).map(f=>({id:(f as WritingFact).id??0,text:f.text}))})
  if(unsupportedIdentity(part.text,identityFacts))reject('identity_unrecorded')
  // Outcome words carry a vote claim even when its tallies were omitted.
  for(const b of available.filter(b=>b.division))if(!associationMatches(part.text,{value:b.value,unit:b.unit,at:part.text.length,end:part.text.length,raw:''},b,all))reject('division_outcome')
  for(const clause of claimClauses(part.text))for(const q of quantities(clause.text)){
   const candidates=available.filter(b=>b.value===q.value&&b.unit===q.unit&&associationMatches(clause.text,q,b,all))
   if(candidates.some(b=>!(index===0&&b.pay?.ranking_excluded)))continue
   if(q.unit==='AUD'&&available.some(b=>b.unit==='AUD'&&b.value>0&&!b.pay?.ranking_excluded&&Math.abs(q.value-b.value)<=b.value*0.005+1e-9&&associationMatches(clause.text,q,b,all)&&exactMentions.some(exact=>sameFact(b,exact))))continue
   const exact=quantities(clause.text).filter(n=>n.unit===q.unit&&n!==q&&available.some(b=>b.value===n.value&&b.unit===n.unit&&associationMatches(clause.text,n,b,all)))
   const qualifier=clause.text.slice(Math.max(0,q.at-20),q.at)
   if(q.unit==='AUD'&&/above|over|at least|more than|below|under/i.test(qualifier)&&quantities(question).some(n=>n.unit==='AUD'&&n.value===q.value)&&available.some(b=>b.unit==='AUD'&&(/below|under/i.test(qualifier)?b.value<q.value:/at least/i.test(qualifier)?b.value>=q.value:b.value>q.value)&&associationMatches(clause.text,{...q,value:b.value},b,all)))continue
   if(q.unit==='AUD'&&/just over|nearly/i.test(qualifier)&&exact.some(n=>Math.abs(n.value-q.value)/q.value<=0.1&&(!/just over/i.test(qualifier)||n.value>q.value)&&(!/nearly/i.test(qualifier)||n.value<q.value)))continue
   const comparison=comparisonCheck(clause.text,q,available)
   if(comparison===true)continue
   if(q.unit==='count'&&/\bbodies\b/i.test(clause.text)&&q.value===new Set(available.flatMap(b=>b.pay?[b.pay.body]:[])).size)continue
   const equal=available.filter(b=>b.value===q.value&&b.unit===q.unit)
   const rule=comparison??equal.map(b=>associationProblem(clause.text,q,b,all)).find(Boolean)??(!available.length?'figure_uncited':'figure_unbound')
   const related=equal.length?equal:available.filter(b=>b.unit===q.unit&&associationMatches(part.text,{...q,at:clause.start+q.at,end:clause.start+q.end},b,all))
   const proof=[...new Set(related.map(b=>b.fact))]
   reject(rule,clause.text,proof.length?proof:selected)
  }
 }
 return failures
}

/** Compatibility boolean for callers that only need an accept/reject decision. */
export function unsupportedRecordFigures(question:string,payload:Pick<QualitativeAnswer,'answer'|'citations'|'sources'>,facts?:EvidenceFact[]):boolean {
 return recordFigureFailures(question,payload,facts).length>0
}
