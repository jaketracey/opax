// Narrow fixes to the writer's figure check and the answer boundary (6 Dec 2026, review of #565 on main).
//  C. "How much did Pratt Holdings donate to Labor?": the calculator's own answer, used when the writer's draft is
//     rejected, had its table row "Labor" rewritten as a line of the record. A record row is never rewritten.
//  A. Drafts the check accepted and must reject: a receipt given to the wrong party, a donor written as the side that
//     received, and a division written with the wrong result or with its ayes and noes swapped.
// Every draft runs through the real writer with a scripted model: a kept draft is the model's answer, a rejected one
// falls back after one revision. The should-pass drafts guard against new false rejections.
// Private people's names are invented; companies, public offices and their published figures are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {MockLanguageModelV4} from 'ai/test'
import {importBundle} from './fixtures/import-bundle.mjs'

const built=await build({stdin:{contents:"export {createAnswerWriter} from './src/research-writer';export {recordFigureFailures} from './src/research-record-figures';export {writingFacts,writingPrompt,proseFallback} from './src/research-writing';export {expenseBreakdown} from './src/research-agency-spending';export {tool as agencyReports} from './src/tools/agency-reports';export {groundAnswerPayload} from './src/research-grounding';export {moneySentenceEdits} from './src/research-claim-audit.mjs'",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api=await importBundle(built.outputFiles[0].text,'ask-figure-check-narrow')

const url='https://opax.test/record'
const facts=sources=>api.writingFacts({answer:'',citations:{},sources})
const one=(question,text,extra={})=>({question,period:{kind:'all',label:''},facts:facts([{resource:'fact-1',slug:'',title:'Example record',url,href:url,snippet:text,cited:true,kind:'record',...extra}])})
const pay=(question,rows)=>({question,period:{kind:'all',label:''},facts:facts(rows.map((r,i)=>({resource:`pay-${i+1}`,slug:'',title:`${r.body} ${r.year}`,url,href:url,cited:true,kind:'record',remuneration:{record_id:`record-${i+1}`,...r},
  snippet:`${r.name} (${r.position}), ${r.body}, ${r.year} annual report: total remuneration $${r.total.toLocaleString('en-AU')}.`})))})
const receipt=(source,party,amount,period,n)=>one(`How much did ${source} give?`,`${source}: $${amount.toLocaleString('en-AU')} in federal disclosed donations to ${party} across ${n} donation${n===1?'':'s'} in financial years ${period} (published selection).`,{receipt:{source,party,amount,period,measure:'donations'}})

const donor=receipt('Example Donor','Labor',500,'2024-25',1)
const pratt=receipt('Pratt Holdings','Labor',2900000,'2024-25',3)
const prattFull=receipt('Pratt Holdings Pty Ltd','Labor',2900000,'2024-25',3)
// Donor totals as the money tool returns them for a ranking: lines with no typed receipt.
const donorLine=(name,amount,n,i)=>({resource:`fact-${i}`,slug:'',title:name,url,href:url,cited:true,kind:'export',snippet:`${name}: $${amount.toLocaleString('en-AU')} in federal disclosed donations to all recipient parties across ${n} donation${n===1?'':'s'} in financial years 2023-24 (1 July 2023 to 30 June 2024). Donor aggregates and flows exclude internal party transfers and public funding.`})
const ranking={question:'Who received the most donations in 2023-24?',period:{kind:'all',label:''},facts:facts([donorLine('Pratt Holdings Pty Ltd',1000000,1,1),donorLine('Meriton Properties Pty Ltd',520000,2,2)])}
const defeated=one('What was the division result?','Division defeated, 12 ayes to 14 noes: Example motion (Senate, 2024-05-01).',{url:'https://opax.test/doc/division-example'})
const passed=one('What was the division result?','Division passed, 30 ayes to 20 noes: Example bill (Senate, 2024-05-02).',{url:'https://opax.test/doc/division-example-2'})
const speeches=one('Who made the most speeches?','Jane Example: 42 chamber speeches from 2024-01-01 to 2024-12-31.',{kind:'count',entities:['person:Jane Example']})
const abc=pay('How much was the ABC managing director paid?',[{name:'Jane Example',position:'Managing Director',body:'Australian Broadcasting Corporation',year:'2024-25',total:1226614,components:{base_salary:900000,bonuses:0,other_benefits:26614,superannuation:300000,long_service_leave:0,other_long_term:0,termination:0}}])
const post=pay('What was Paul Graham paid at Australia Post?',[['2025-26',3127416],['2024-25',3302619],['2023-24',2687562]].map(([year,total])=>({name:'Paul Graham',position:'Group CEO & MD',body:'Australian Postal Corporation',year,total})))
const execRows=[
  {name:'Matthew Cameron-Smith',position:'Chief Executive Officer',body:'Indigenous Land and Sea Corporation',year:'2025-26',total:1048448},
  {name:'Julie-Ann Guivarra',position:'Chief Executive Officer / Deputy CEO',body:'National Indigenous Australians Agency',year:'2025-26',total:779542},
  {name:'Kirsty Moore',position:'Executive Director Products & Markets',body:'Indigenous Business Australia',year:'2020-21',total:68310806,ranking_excluded:true},
]
const execs=pay('Who are the highest paid executives at these bodies?',execRows)
const million=pay('How many public servants earn more than $1 million?',execRows)

const S=(text,ids=[1])=>({text,facts:ids})
// [label, input, sentences, rule expected from the figure check]
const reject=[
  // Item 2: a party or recipient other than the record's.
  ['wrong party: the Coalition as recipient',donor,[S('The Coalition received $500 from Example Donor in 2024-25.')],'recipient_mismatch'],
  ['wrong party: gave the Coalition',donor,[S('Example Donor gave the Coalition $500 in 2024-25.')],'recipient_mismatch'],
  ['wrong party: the Liberal National Party',donor,[S('The Liberal National Party received $500 from Example Donor in 2024-25.')],'recipient_mismatch'],
  ['wrong party: the National Party',donor,[S('Example Donor gave $500 to the National Party in 2024-25.')],'recipient_mismatch'],
  ['wrong party: the Liberal Party (rejected on main)',donor,[S('Example Donor gave the Liberal Party $500 in 2024-25.')],'recipient_mismatch'],
  ['wrong party: Climate 200 (rejected on main)',donor,[S('Example Donor handed $500 to Climate 200 in 2024-25.')],'recipient_mismatch'],
  // Item 3: the donor written as the side that received.
  ['donor as recipient: biggest recipient',pratt,[S('Pratt Holdings was the biggest recipient of donations in 2024-25, with $2,900,000.')],'receipt_direction'],
  ['donor as recipient: collected',pratt,[S('Pratt Holdings collected $2,900,000 in donations in 2024-25.')],'receipt_direction'],
  ['donor as recipient: topped the list of recipients',pratt,[S('Pratt Holdings topped the list of recipients on $2,900,000 in 2024-25.')],'receipt_direction'],
  ['donor as recipient: accepted',pratt,[S('Pratt Holdings accepted $2,900,000 from Labor in 2024-25.')],'receipt_direction'],
  ['donor as recipient: short name for a full company name',prattFull,[S('Pratt Holdings was the largest recipient in 2024-25, with $2,900,000.')],'receipt_direction'],
  ['donor as recipient: received the most (rejected on main)',pratt,[S('Pratt Holdings received the most, $2,900,000 in 2024-25.')],'receipt_direction'],
  ['donor as recipient: a donor total line, received the most',ranking,[S('Pratt Holdings Pty Ltd received the most in federal disclosed donations in 2023-24, at $1,000,000 across one donation.')],'receipt_direction'],
  ['donor as recipient: a donor total line, the second donor',ranking,[S('Meriton Properties Pty Ltd received $520,000 across two donations in 2023-24.',[2])],'receipt_direction'],
  // Item 4: the wrong result, or the ayes and noes swapped.
  ['division flipped: agreed to',defeated,[S('The Example motion was agreed to in the Senate on 1 May 2024.')],'division_outcome'],
  ['division flipped: succeeded, 14 votes to 12',defeated,[S('The Example motion succeeded in the Senate on 1 May 2024, 14 votes to 12.')],'division_outcome'],
  ['division sides swapped: in favour, opposed',defeated,[S('The Example motion was defeated: 14 in favour, 12 opposed.')],'division_tally'],
  ['division sides swapped: in support',defeated,[S('The Example motion was defeated, with 14 in support and 12 against.')],'division_tally'],
  ['division flipped: carried 14-12 (rejected on main)',defeated,[S('The Example motion was carried 14-12 in the Senate on 1 May 2024.')],'division_outcome'],
  ['division sides swapped: voting for (rejected on main)',defeated,[S('The Example motion was defeated, with 14 senators voting for it and 12 against.')],'division_tally'],
  ['division flipped: passed bill written as negatived',passed,[S('The Example bill was negatived in the Senate on 2 May 2024.')],'division_outcome'],
  ['division flipped: passed bill written as not agreed to',passed,[S('The Example bill was not agreed to in the Senate on 2 May 2024.')],'division_outcome'],
  // Rejected on main for other reasons; they stay rejected.
  ['invented figure',abc,[S('Jane Example was paid $2,345,678 in 2024-25.')]],
  ['figure times ten',abc,[S('Jane Example was paid $12,266,140 in 2024-25.')]],
  ['inflated rounding',abc,[S('Jane Example was paid about $1.3 million in 2024-25.')]],
  ['uncited figure',abc,[S('Jane Example was paid $1,226,614 in 2024-25.',[])]],
  ['wrong pay year',abc,[S('Jane Example was paid $1,226,614 in 2022-23.')]],
  ['swapped figures',execs,[S('Matthew Cameron-Smith was paid $779,542 and Julie-Ann Guivarra was paid $1,048,448 in 2025-26.',[1,2])]],
  ['derived sum',execs,[S('Together Matthew Cameron-Smith and Julie-Ann Guivarra were paid $1,827,990 in 2025-26.',[1,2])]],
  ['receipt amount times ten',donor,[S('Example Donor gave Labor $5,000 in disclosed donations in financial year 2024-25.')]],
  ['receipt wrong year',donor,[S('Example Donor gave Labor $500 in disclosed donations in financial year 2019-20.')]],
  ['division tallies invented',defeated,[S('The Senate defeated the Example motion on 1 May 2024, with 30 ayes and 35 noes.')]],
  ['speech count wrong year',speeches,[S('Jane Example made 42 chamber speeches in 2021.')]],
]
// The review's own fixtures and its 14 correct drafts that pass on main, word for word (rr565m-own-probe).
const rm=(name,body,total,year='2024-25',position='Chief Executive Officer',extra={})=>({record_id:`${name}|${body}|${position}|${year}`,name,body,total,year,position,...extra})
const fact=(text,id=1,extra={})=>({id,text,source:{resource:`fact-${id}`,slug:'',kind:'record',title:'Published record',href:url,url,snippet:text,cited:true,...extra}})
const rvPay=(r,id=1)=>fact(`${r.name} (${r.position}), ${r.body}, ${r.year} annual report: total remuneration $${r.total.toLocaleString('en-AU')}${r.components?`, base salary $${r.components.base_salary.toLocaleString('en-AU')}`:''}.`,id,{remuneration:r})
const rvAbc=rvPay(rm('Jane Example','Australian Broadcasting Corporation',1226614,'2024-25','Managing Director',{components:{base_salary:1000000}}))
const rvMatt=rvPay(rm('Matthew Cameron-Smith','Indigenous Land and Sea Corporation',1048448,'2025-26'),1)
const rvJulie=rvPay(rm('Julie-Ann Guivarra','National Indigenous Australians Agency',779542,'2025-26','Deputy CEO'),2)
const rvFlagged=rvPay(rm('Kirsty Moore','Indigenous Business Australia',68310806,'2020-21','Acting Chief Executive Officer',{ranking_excluded:true}),4)
const rvPost=[['2025-26',3127416],['2024-25',3302619],['2023-24',2687562]].map(([year,total],i)=>rvPay(rm('Paul Graham','Australian Postal Corporation',total,year,'Group CEO & MD'),i+1))
const receiptFact=(source,party,amount=500,text=`${source}: $${amount.toLocaleString('en-AU')} in federal disclosed donations to ${party} across 1 donation in financial years 2024-25 (published selection).`)=>fact(text,1,{kind:'receipt',receipt:{source,party,amount,period:'2024-25',measure:'donations'}})
const rvReceipt=receiptFact('Pratt Holdings','Labor',2900000,'Pratt Holdings gave Labor $2,900,000 in federal disclosed donations in financial year 2024-25.')
const rvDefeated=fact('Division defeated, 12 ayes to 14 noes: Example motion (Senate, 2024-05-01).',1,{url:'https://opax.test/doc/division-example'})
const rvPassed=fact('Division passed, 30 ayes to 20 noes: Example motion (Senate, 2024-05-02).',1,{url:'https://opax.test/doc/division-example-2'})
/** A draft as the review ran it: a multi-sentence draft with several fact ids cites one id per sentence, in order. */
const rv=(label,question,fs,text,ids=fs.map(f=>f.id))=>[label,{question,period:{kind:'all',label:''},facts:fs},text.split(/(?<=\.)\s+(?=[A-Z])/).map((t,n,all)=>({text:t,facts:all.length>1&&ids.length>1?[ids[Math.min(n,ids.length-1)]]:ids}))]
const liberal=[receiptFact('Example Donor','Liberal')],nationals=[receiptFact('Example Donor','Nationals')]
const keep=[
  rv('review: flagged caveat, not ranked','Who are the top paid First Nations execs?',[rvMatt,rvFlagged],'Matthew Cameron-Smith received $1,048,448 in 2025-26. A 2020-21 row for Kirsty Moore shows $68,310,806, which is flagged for source review and left out of this comparison.',[1,4]),
  rv('review: division correct natural','What was the division result?',[rvDefeated],'The Senate rejected the Example motion on 1 May 2024 by 14 votes to 12.'),
  rv('review: division correct negatived','What was the division result?',[rvDefeated],'The Example motion was negatived in the Senate, with 12 ayes and 14 noes.'),
  rv('review: S1 just over with exact','Who are the top paid execs?',[rvMatt],'Matthew Cameron-Smith received just over $1 million ($1,048,448) in 2025-26.'),
  rv('review: S1 threshold more than','How many public servants earn more than $1 million?',[rvMatt],'Matthew Cameron-Smith was paid more than $1 million: $1,048,448 in 2025-26.'),
  rv('review: S1 difference "more than"','Compare',[rvMatt,rvJulie],'Matthew Cameron-Smith was paid $1,048,448 in 2025-26, $268,906 more than Julie-Ann Guivarra on $779,542.'),
  rv('review: ranking, two sentences','Who are the top paid First Nations execs?',[rvMatt,rvJulie],'Matthew Cameron-Smith, chief executive of the Indigenous Land and Sea Corporation, had the highest reported total: $1,048,448 in 2025-26. Julie-Ann Guivarra, Deputy CEO of the National Indigenous Australians Agency, received $779,542 in 2025-26.'),
  rv('review: history three sentences','What was Paul Graham paid in each of the last three years?',rvPost,'Paul Graham was paid $3,127,416 in 2025-26. He was paid $3,302,619 in 2024-25. In 2023-24 his total remuneration was $2,687,562.'),
  rv('review: receipt recipient-first','Who donated to Labor?',[rvReceipt],'Labor received $2,900,000 from Pratt Holdings in 2024-25.'),
  rv('review: receipt largest donor','Who donated to Labor?',[rvReceipt],'Pratt Holdings was Labor’s largest donor in these records, giving $2,900,000 in 2024-25.'),
  rv('review: receipt rounded','Who donated to Labor?',[rvReceipt],'Pratt Holdings gave Labor $2.9 million in 2024-25.'),
  rv('review: component with total','What was Jane Example paid?',[rvAbc],'Jane Example received total remuneration of $1,226,614 in 2024-25, including a base salary of $1,000,000.'),
  rv('review: financial year phrasing','What was Jane Example paid?',[rvAbc],'In the 2024-25 financial year, Jane Example, the ABC’s managing director, received $1,226,614.'),
  rv('review: pronoun follow-up','What was Jane Example paid?',[rvAbc],'Jane Example leads the Australian Broadcasting Corporation. She was paid $1,226,614 in 2024-25.'),
  // Correct drafts the first version of these rules rejected (review of #595). Each passes on main.
  rv('Coalition as a description of the Liberal Party','How much did Example Donor give?',liberal,'The Liberal Party, the senior Coalition partner, received $500 from Example Donor in 2024-25.'),
  rv('Coalition as a description of the Nationals','How much did Example Donor give?',nationals,'Example Donor gave $500 to the Nationals, the junior Coalition party, in 2024-25.'),
  rv('Coalition in a donor’s name','How much did Coalition for Conservation give?',[receiptFact('Coalition for Conservation','Liberal')],'Coalition for Conservation gave the Liberal Party $500 in 2024-25.'),
  rv('a state branch of the National Party','How much did Example Donor give?',[receiptFact('Example Donor','National Party of Australia - N.S.W.')],'The National Party’s NSW branch received $500 from Example Donor in 2024-25.'),
  rv('Coalition in a contrast: received nothing','How much did Example Donor give?',[receiptFact('Example Donor','Labor')],'Labor received $500 from Example Donor in 2024-25, and the Coalition received nothing from it in these records.'),
  rv('Coalition in a contrast: rather than to the Coalition','How much did Example Donor give?',[receiptFact('Example Donor','Labor')],'Example Donor gave $500 to Labor rather than to the Coalition in 2024-25.'),
  rv('division: succeeded in blocking','What was the division result?',[rvDefeated],'The Coalition succeeded in blocking the Example motion, 14 votes to 12.'),
  rv('division: succeeded in defeating','What was the division result?',[rvDefeated],'Opponents succeeded in defeating the Example motion by 14 votes to 12.'),
  rv('division: passed after an amendment was negatived','What was the division result?',[rvPassed],'The Example motion passed 30-20 after an opposition amendment was negatived.'),
  rv('division: passed after an amendment was voted down','What was the division result?',[rvPassed],'The Example motion passed 30-20 after an opposition amendment was voted down.'),
  rv('division: passed after a referral was not agreed to','What was the division result?',[rvPassed],'The Example motion passed 30-20 after a bid to refer it to committee was not agreed to.'),
  rv('donor had one recipient','Who donated to Labor?',[rvReceipt],'Pratt Holdings had one recipient in 2024-25: Labor, with $2,900,000.'),
  rv('donor wrote the cheques the party banked','Who donated to Labor?',[rvReceipt],'Pratt Holdings wrote the cheques the party banked in 2024-25, worth $2,900,000.'),
  // Further correct drafts of the same 14 kinds, on tool-shaped facts.
  ['flagged caveat, not ranked',execs,[S('Matthew Cameron-Smith of Indigenous Land and Sea Corporation received $1,048,448 in 2025-26.'),S('A 2020-21 row for Kirsty Moore of Indigenous Business Australia shows $68,310,806, which is flagged for source review and left out of this comparison.',[3])]],
  ['division correct, natural',defeated,[S('The Senate defeated the Example motion on 1 May 2024, with 12 ayes and 14 noes.')]],
  ['division correct, negatived',defeated,[S('The Example motion was negatived in the Senate on 1 May 2024, 12 ayes to 14 noes.')]],
  ['just over, with the exact figure',execs,[S('Matthew Cameron-Smith of Indigenous Land and Sea Corporation received just over $1 million ($1,048,448) in 2025-26.')]],
  ['threshold: more than $1 million',million,[S('Matthew Cameron-Smith, Chief Executive Officer of Indigenous Land and Sea Corporation, was paid more than $1 million in 2025-26, with total remuneration of $1,048,448.')]],
  ['difference: more than',execs,[S('Matthew Cameron-Smith received $1,048,448 at Indigenous Land and Sea Corporation in 2025-26.'),S('Julie-Ann Guivarra received $779,542 at National Indigenous Australians Agency in 2025-26.',[2]),S('Matthew Cameron-Smith received $268,906 more than Julie-Ann Guivarra in 2025-26.',[1,2])]],
  ['ranking, two sentences',execs,[S('Matthew Cameron-Smith of the Indigenous Land and Sea Corporation received $1,048,448 in 2025-26.'),S('Julie-Ann Guivarra of the National Indigenous Australians Agency received $779,542 in 2025-26.',[2])]],
  ['history, three sentences',post,[S('Paul Graham was paid $2,687,562 in 2023-24.',[3]),S('He was paid $3,302,619 in 2024-25.',[2]),S('He was paid $3,127,416 in 2025-26.',[1])]],
  ['receipt, recipient first',donor,[S('Labor received $500 from Example Donor in 2024-25.')]],
  ['receipt, largest donor',pratt,[S('Pratt Holdings was the largest donor to Labor in 2024-25, giving $2,900,000.')]],
  ['receipt, rounded with the exact figure',pratt,[S('Pratt Holdings gave Labor $2.9 million ($2,900,000) in 2024-25.')]],
  ['component with total',abc,[S('Jane Example, Managing Director of the Australian Broadcasting Corporation, received total remuneration of $1,226,614 in 2024-25, including a base salary of $900,000.')]],
  ['financial year phrasing',abc,[S('In the 2024-25 financial year, Jane Example was paid $1,226,614.')]],
  ['pronoun follow-up',abc,[S('Jane Example is the Managing Director of the Australian Broadcasting Corporation.'),S('She was paid $1,226,614 in 2024-25.')]],
  // Correct drafts that sit close to the new rules.
  ['receipt: donor gave, party named as recipient',donor,[S('Example Donor gave $500 to Labor in 2024-25.')]],
  ['receipt: donations from the donor received by the party',prattFull,[S('Donations from Pratt Holdings Pty Ltd received by Labor came to $2,900,000 in 2024-25.')]],
  ['receipt: the party as recipient of the donor’s money',pratt,[S('Labor was the recipient of $2,900,000 from Pratt Holdings in 2024-25.')]],
  ['receipt: the party named in full',donor,[S('The Australian Labor Party received $500 from Example Donor in 2024-25.')]],
  ['donor total lines: the donors gave',ranking,[S('Among donors, Pratt Holdings Pty Ltd gave $1,000,000 in federal disclosed donations to all recipient parties across one donation in 2023-24.'),S('Meriton Properties Pty Ltd followed with $520,000 across two donations in 2023-24.',[2])]],
  ['division: the question put, then the result',defeated,[S('The question that the Example motion be agreed to was negatived in the Senate on 1 May 2024, with 12 ayes and 14 noes.')]],
  ['division: defeated, the larger number first',defeated,[S('The Example motion was defeated in the Senate on 1 May 2024 by 14 votes to 12.')]],
  ['division: in favour and opposed, the right way round',defeated,[S('The Example motion was defeated: 12 in favour, 14 opposed.')]],
  ['division: passed bill agreed to',passed,[S('The Example bill was agreed to in the Senate on 2 May 2024, with 30 ayes and 20 noes.')]],
]

const options=model=>({model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
async function write(input,sentences){
  const text=JSON.stringify({answer_decision:'answer',sentences})
  const model=new MockLanguageModelV4({doGenerate:()=>({content:[{type:'text',text}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10},outputTokens:{total:10}},warnings:[]})})
  const original=console.log;console.log=()=>{}
  try{return {out:await api.createAnswerWriter(options(model))(input,{rounds:0,tokens:{input:0,output:0}},undefined,3000),calls:model.doGenerateCalls.length}}
  finally{console.log=original}
}
/** The figure check on the draft as the writer assembles it: each sentence cites the facts it names. */
function figureRules(input,sentences){
  let answer='';const citations={}
  for(const s of sentences){
    const from=Array.from(answer).length+(answer?1:0);answer+=(answer?' ':'')+s.text
    for(const id of s.facts){const f=input.facts.find(f=>f.id===id);(citations[f.source.resource]??=[]).push([from,Array.from(answer).length])}
  }
  return api.recordFigureFailures(input.question,{answer,citations,sources:input.facts.map(f=>f.source)},input.facts).map(f=>f.rule)
}

test('a bill year followed by punctuation is not a count, and a speech can discuss different decades',()=>{
  const question='What has Robin Example proposed about housing?'
  const input=one(question,'A program ended in 1996. In 2022 rental assistance reached 12% of households. At least 30% of new homes should be affordable.',{kind:'speech',speaker:'Robin Example',date:'2026-07-02'})
  const rules=text=>figureRules(input,[{text,facts:[1]}])
  assert.deepEqual(rules('Robin Example proposed the Housing Bill 2026, with 30 per cent affordable homes.'),[])
  assert.deepEqual(rules('In 2022 assistance reached 12 percent of households.'),[])
  assert.ok(rules('In 2026 assistance reached 12% of households.').length)
  assert.ok(rules('Robin Example proposed 31 per cent affordable homes.').length)
  assert.ok(rules('Robin Example proposed 30 homes.').length)
  const words=one(question,'A share of 30 per cent of homes.',{kind:'speech'})
  assert.deepEqual(figureRules(words,[{text:'A share of 30% of homes.',facts:[1]}]),[])
})

for(const [label,input,sentences,rule] of reject)test('rejected: '+label,async()=>{
  const {out,calls}=await write(input,sentences)
  assert.equal(out.coherence?.fallback,true,out.answer)
  assert.equal(out.machine_written,false)
  assert.equal(calls,2,'one revision, then the fallback')
  for(const s of sentences)assert.ok(!out.answer.includes(s.text),'the rejected sentence is not served: '+out.answer)
  if(rule)assert.ok(figureRules(input,sentences).includes(rule),`${rule} in ${JSON.stringify(figureRules(input,sentences))}`)
})
for(const [label,input,sentences] of keep)test('kept: '+label,async()=>{
  const {out,calls}=await write(input,sentences)
  assert.equal(out.coherence?.fallback??false,false,JSON.stringify(out.coherence))
  assert.equal(out.machine_written,true)
  assert.equal(calls,1)
  for(const s of sentences)assert.ok(out.answer.includes(s.text),out.answer)
})

// C. The calculator's answer for "How much did Pratt Holdings donate to Labor?", as the writer hands it back when the
// draft is rejected: its cited source carries the calculator's headline as a second line (agentic-ask.ts writeRun).
const head='Pratt Holdings Pty Ltd has $7,923,343 recorded in donations received (AEC receipt type: Donation Received) to Labor, 1998–99 to 2024–25.'
const table='| Recipient party | Donations | Records |\n| --- | ---: | ---: |\n| Labor | $7,923,343 | 25 |\n| Total recorded | $7,923,343 | 25 |'
const other="Pratt Holdings Pty Ltd also recorded $403,533 in other receipts (amounts other than donations or subscriptions), $22,000 in subscriptions and $124,600 in receipts the return gave no type for to Labor, which the AEC doesn't class as donations."
const notes='These donation figures count each gift once from the parties’ own returns. Amounts below the disclosure threshold are outside the register.'
const prattAnswer=[head.replace('Pratt Holdings Pty Ltd','**Pratt Holdings Pty Ltd**').replace('$7,923,343','**$7,923,343**'),'Reading “Pratt Holdings” as Pratt Holdings Pty Ltd.',table,other,notes].join('\n\n')
const prattQuestion='How much did Pratt Holdings donate to Labor?'
const prattPayload=extra=>({answered:true,answer:prattAnswer,citations:{'donor-total':[[0,Array.from(prattAnswer).length]]},
  sources:[{resource:'donor-total',slug:'',title:'Pratt Holdings Pty Ltd: $7,923,343 in donations received (AEC receipt type: Donation Received)',href:url,url,kind:'receipt',cited:true,
    snippet:[head,'Recipient party Donations Records --- ---: ---: Labor $7,923,343 25 Total recorded $7,923,343 25',other,notes].join(' ')+'\n'+head}],...extra})

test('Pratt Holdings to Labor: the fallback keeps the record table row and the calculator’s own sentences',()=>{
  const out=api.groundAnswerPayload(prattPayload({answer_status:'calculated',machine_written:false,coherence:{fallback:true,reasons:['period_mismatch','person_mismatch']}}),prattQuestion)
  assert.ok(out.answer.includes('| Labor | $7,923,343 | 25 |'),out.answer)
  assert.ok(out.answer.includes('| Total recorded | $7,923,343 | 25 |'))
  assert.ok(out.answer.includes(other),out.answer)
  assert.equal(out.answer.match(/Pratt Holdings Pty Ltd has \$7,923,343 recorded in donations/g),null,'the headline is not written into a row')
  assert.equal(out.answer,prattAnswer,'nothing in the calculator’s answer changes')
})
// A row the money rule would otherwise act on: the cited receipt is Labor's and the row says Liberal.
const rowAnswer='Example Donor has $500 recorded in donations.\n\n| Recipient party | Donations |\n| --- | ---: |\n| Liberal | $500 |'
const rowPayload=extra=>({answered:true,answer:rowAnswer,citations:{'receipt-1':[[0,Array.from(rowAnswer).length]]},
  sources:[{resource:'receipt-1',slug:'',title:'Example Donor',href:url,url,kind:'receipt',cited:true,snippet:'Example Donor: $500 in federal disclosed donations to Labor across 1 donation in financial years 2024-25 (published selection).',receipt:{source:'Example Donor',party:'Labor',amount:500,period:'2024-25',measure:'donations'}}],...extra})
test('the answer boundary makes no money edit to a calculated answer no model wrote',()=>{
  assert.equal(api.moneySentenceEdits(rowPayload({})).length,1,'the money rule has an edit for this row')
  const out=api.groundAnswerPayload(rowPayload({answer_status:'calculated',machine_written:false}),'How much did Example Donor give?')
  assert.equal(out.answer,rowAnswer)
})
test('a model-written row for the wrong party is still removed',()=>{
  const out=api.groundAnswerPayload(rowPayload({machine_written:true}),'How much did Example Donor give?')
  assert.ok(!out.answer.includes('| Liberal | $500 |'),out.answer)
})
test('a record line that holds a figure is not an owner to substitute into another sentence',()=>{
  for(const edit of api.moneySentenceEdits(prattPayload({})))assert.ok(!/has \$7,923,343 recorded in donations[ ,|]/.test(edit.replacement.replace(head,'')),JSON.stringify(edit))
  assert.deepEqual(api.moneySentenceEdits(prattPayload({})),[])
})

const spending = 'what is the vccmhw spending the most money on'
const centre = 'Victorian Collaborative Centre for Mental Health and Wellbeing'
function recordInput(snippets,question=spending){
  return {question,period:{kind:'all',label:''},facts:facts(snippets.map((snippet,i)=>({
    resource:'fact-'+(i+1),slug:'',title:'Public record',snippet,cited:true,kind:'record',url,href:url
  })))}
}
const employee = 'The '+centre+' (Vic) 2023-24 report, page 40, prints 2,788,627 (dollars) under "Employee benefits", column "2023-24 Actual", 2023-24: "Employee benefits 2,788,627 1,251,321".'
const mixed = recordInput([
  centre+' disclosed $3,500,000 for "Carlton Accommodation" (Published total contract value, Contract start 18 Mar 2025, reference VCCMHW-2025-2).',
  centre+' disclosed $267,784 for "Principal Consultant (Architect)" (Published total contract value, Contract start 3 May 2024, reference RFT-VCCMHW-2024-01).',
  employee
])
test('a report cell binds to dollars and its own period, without importing its neighbouring column',()=>{
  assert.deepEqual(figureRules(mixed,[S('Employee benefits were $2,788,627 in 2023–24.',[3])]),[])
  assert.ok(figureRules(mixed,[S('Employee benefits were $1,251,321 in 2023–24.',[3])]).includes('figure_unbound'))
  assert.ok(figureRules(mixed,[S('Employee benefits were $2,788,627 in 2025–26.',[3])]).includes('period_mismatch'))
  assert.ok(figureRules(mixed,[S('Employee benefits were $2,788,627 in 2023–24.',[1])]).length)
  const prompt=JSON.parse(api.writingPrompt(mixed))
  assert.match(prompt.facts[2].text,/\$2,788,627/)
  assert.doesNotMatch(prompt.facts[2].text,/1,251,321/)
  assert.match(mixed.facts[2].source.snippet,/1,251,321/)
})
test('scaled agency finance cells are checked in dollars',()=>{
  for(const [unit,expected] of [["$'000",'$12,500'],['$ million','$12,500,000']]){
    const input=recordInput([employee.replace('2,788,627 (dollars)',()=>'12.5 ('+unit+')')])
    assert.deepEqual(figureRules(input,[S('Employee benefits were '+expected+' in 2023-24.')]),[])
    assert.ok(figureRules(input,[S('Employee benefits were $12.50 in 2023-24.')]).length)
  }
})
test('a failed revision keeps the independently cited model opening and drops the bad supporting figure',async()=>{
  const lead='The largest disclosed contract I found was $3.5 million for accommodation in Carlton.'
  const {out,calls}=await write(mixed,[S(lead),S('Employee benefits were $9,000,000 in 2023-24.',[3])])
  assert.equal(calls,2)
  assert.equal(out.machine_written,true)
  assert.equal(out.answer,lead)
  assert.equal(out.sources.filter(s=>s.cited).length,1)
  assert.deepEqual(Object.values(out.citations),[[[0,Array.from(lead).length]]])
})
test('recover cited prose beyond agency spending, without promoting a bad lead',async()=>{
  const input=recordInput(['The program supported 34 projects.'],'What did the program achieve?')
  const good=S('The program supported 34 projects.'),bad=S('It reached 987 people.')
  assert.equal((await write(input,[good,bad])).out.machine_written,true)
  const invalid=(await write(input,[bad,good])).out
  assert.equal(invalid.machine_written,false)
  assert.doesNotMatch(invalid.answer,/987/)
})
test('when the writer is unavailable the largest award stays scoped to contracts',()=>{
  const out=api.proseFallback(mixed)
  assert.equal(out.machine_written,false)
  assert.match(out.answer,/largest disclosed contract.*Carlton Accommodation.*\$3,500,000/)
  assert.match(out.answer,/annual spending/)
  assert.doesNotMatch(out.answer,/page 40|reference|column|prints/)
})
test('the published VCCMHW finance tool, writer and recovery all agree on the expense breakdown',async()=>{
  const {readFile}=await import('node:fs/promises')
  const asset=async path=>JSON.parse(await readFile(new URL('../public'+path,import.meta.url),'utf8'))
  const result=await api.agencyReports.handler({asset,origin:'https://opax.test'},{view:'facts',agency:'vccmhw',year:'2023-24',group:'finance',limit:10})
  const input=recordInput(result.citations.slice(1).map(c=>c.text))
  const find=label=>input.facts.find(f=>f.text.includes('under "'+label+'"'))
  const other=find('Other operating expenses'),total=find('Total expenses from transactions')
  assert.ok(other&&total)
  const ranking=api.expenseBreakdown(spending,[...input.facts].reverse().concat(other))
  assert.deepEqual(ranking.items.map(row=>row.amount),[4436527,2788627,2168555,189866,46900])
  assert.equal(ranking.total.amount,9630475)
  const changedYear=input.facts.map(f=>f===other?{...f,text:f.text.replaceAll('2023-24','2024-25')}:f)
  assert.equal(api.expenseBreakdown(spending,changedYear),undefined)
  const lead='In 2023–24, VCCMHW spent the most on other operating expenses, at $4,436,527.'
  const {out,calls}=await write(input,[S(lead,[other.id]),S('Total expenses were $9,630,475 that year.',[total.id])])
  assert.equal(calls,1)
  assert.equal(out.machine_written,true)
  assert.ok(out.answer.startsWith(lead),out.answer)
  assert.equal(Object.keys(out.citations).length,2)
  const fallback=api.proseFallback(input)
  assert.match(fallback.answer,/largest expense category.*Other operating expenses.*\$4,436,527/)
  assert.doesNotMatch(fallback.answer,/prints|column|Net operating balance/)
  const partial=api.proseFallback({...input,facts:input.facts.filter(f=>f!==find('Interest expenses'))})
  assert.match(partial.answer,/don’t establish the largest expense category/)
  assert.doesNotMatch(partial.answer,/prints|column|largest expense category was/)
})
