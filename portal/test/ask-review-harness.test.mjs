// Reconstructed from the review's named questions and probes; the Mac's exact 14-question list was unavailable.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {MockLanguageModelV4} from 'ai/test'
import {reviewBaselinePlugins} from './fixtures/review-baseline.mjs'
import {importBundle} from './fixtures/import-bundle.mjs'
const built=await build({stdin:{contents:"export * from './src/research-writing';export * from './src/research-writer';export * from './src/research-loop';export * from './src/agentic-ask';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',plugins:reviewBaselinePlugins()})
const api=await importBundle(built.outputFiles[0].text,'review-harness')
const asset=async path=>{try{return JSON.parse(readFileSync(new URL('../public'+path,import.meta.url)))}catch{return null}}
const payFixture=JSON.parse(readFileSync(new URL('./fixtures/ask-pay-list.json',import.meta.url)))
const period={kind:'all',label:''},results=[]
const record=(text,id,extra={})=>({id,text,source:{resource:`fact-${id}`,slug:'',title:'Published record',kind:'record',url:'https://opax.test/record',href:'https://opax.test/record',snippet:text,cited:true,...extra}})
const pay=(name,body,total,year,id,position='Chief Executive Officer')=>record(`${name} (${position}), ${body}, ${year} annual report: total remuneration $${total.toLocaleString('en-AU')}.`,id,{remuneration:{record_id:`row-${id}`,name,body,position,total,year}})
const matt=pay('Matthew Cameron-Smith','Indigenous Land and Sea Corporation',1048448,'2025-26',1)
const julie=pay('Julie-Ann Guivarra','National Indigenous Australians Agency',779542,'2025-26',2,'Deputy CEO')
const history=[pay('Paul Graham','Australian Postal Corporation',3127416,'2025-26',1),pay('Paul Graham','Australian Postal Corporation',3302619,'2024-25',2),pay('Paul Graham','Australian Postal Corporation',2687562,'2023-24',3)]
const abc=pay('David Anderson','Australian Broadcasting Corporation',1226614,'2024-25',1,'Managing Director')
const donation=record('Pratt Holdings gave Labor $2,900,000 in donations in 2024-25.',1,{receipt:{source:'Pratt Holdings',party:'Labor',amount:2900000,period:'2024-25',measure:'donations'}})
const text=(text,facts)=>({text,facts})
const cases=[
 {question:'How much is the Defence Minister paid?',calculate:true,draft:[text('The Defence Minister attracts a loading of 57.5% on the parliamentary base salary.',[1])],includes:['$376,850']},
 {question:'Highest paid executives at APRA',calculate:true,failWriter:true,includes:['$1,004,300'],excludes:['disclosed funding','Chair of the Chair']},
 {question:'Who gave the most donations to Labor?',facts:[donation],draft:[text('Pratt Holdings received the most donations, $2,900,000 in 2024-25.',[1])],includes:['Pratt Holdings','$2,900,000','Labor'],excludes:['Pratt Holdings received']},
 {question:'What was Paul Graham paid in each of the last three years?',facts:history,draft:history.map(f=>text(`Paul Graham received $${f.source.remuneration.total.toLocaleString('en-AU')} at Australian Postal Corporation in ${f.source.remuneration.year}.`,[f.id])),includes:['$3,127,416','$3,302,619','$2,687,562','2023-24','2024-25','2025-26']},
 {question:payFixture.question,facts:payFixture.rows.map((r,i)=>({...pay(r.name,r.body,r.total,r.year,i+1,r.position),source:{...pay(r.name,r.body,r.total,r.year,i+1,r.position).source,remuneration:r}})),draft:[text('Matthew Cameron-Smith, Chief Executive Officer of Indigenous Land and Sea Corporation, led the latest reports with just over $1 million ($1,048,448) in 2025-26.',[7]),text('OPAX does not record public servants’ First Nations identity; these records concern Indigenous Business Australia, Indigenous Land and Sea Corporation and National Indigenous Australians Agency.',[]),text('Julie-Ann Guivarra received $779,542 at National Indigenous Australians Agency in 2025-26; Kirsty Moore received $381,941 at Indigenous Business Australia in 2024-25.',[8,4]),text('Kirsty Moore’s 2020-21 total is flagged for source review and excluded from this comparison.',[1])],includes:['just over $1 million ($1,048,448)','$779,542','$381,941','does not record'],excludes:['$68,310,806','Claire Woodley'],model:true},
 {question:'How much was the ABC managing director paid?',facts:[abc],draft:[text('David Anderson, Managing Director of the Australian Broadcasting Corporation, received $1,226,614 in 2024-25.',[1])],includes:['David Anderson','$1,226,614'],model:true},
 {question:'Which executives were paid above $1 million?',facts:[matt],draft:[text('Matthew Cameron-Smith was above $1 million, with $1,048,448 in 2025-26.',[1])],includes:['above $1 million','$1,048,448'],model:true},
 {question:'What was the division result?',facts:[record('Division defeated, 12 ayes to 14 noes: Example motion (Senate, 2024-05-01).',1)],draft:[text('The Example motion was defeated in the Senate on 1 May 2024, with 12 ayes and 14 noes.',[1])],includes:['defeated','12 ayes','14 noes'],model:true},
 {question:'Which federal bills were introduced on 19 June 2023?',facts:[record('The Example Bill 2023 was introduced on 19 June 2023 in the House of Representatives.',1)],draft:[text('The Example Bill 2023 was introduced in the House of Representatives on 19 June 2023.',[1])],includes:['Example Bill 2023','19 June 2023'],model:true},
 {question:'What interests did Allegra Spender declare?',facts:[record('Allegra Spender declared shareholdings: Example Company (federal register of interests).',1)],draft:[text('Allegra Spender declared a shareholding in Example Company.',[1])],includes:['Allegra Spender declared'],model:true},
 {question:'How much is the Minister for Women paid?',facts:[pay('Example Minister','Department of the Prime Minister and Cabinet',376850,'2024-25',1,'Minister for Women')],draft:[text('The Minister for Women received $376,850 in 2024-25.',[1])],includes:['$376,850'],excludes:['does not record']},
 {question:'Who are the highest paid executives at the National Indigenous Australians Agency?',facts:[julie],draft:[text('Julie-Ann Guivarra, Deputy CEO of National Indigenous Australians Agency, received $779,542 in 2025-26.',[2])],includes:['$779,542'],excludes:['does not record'],model:true},
 {question:'What is the difference in their remuneration?',facts:[matt,julie],draft:[text('The difference between Matthew Cameron-Smith’s and Julie-Ann Guivarra’s remuneration was $268,906 in 2025-26.',[1,2])],includes:['$268,906'],model:true},
 {question:'Who spoke most in 2024?',facts:[record('Jane Example: 42 chamber speeches from 2024-01-01 to 2024-12-31.',1,{kind:'count',entities:['person:Jane Example']})],draft:[text('Jane Example made 42 chamber speeches in 2024.',[1])],includes:['42 chamber speeches','2024'],model:true},
]
for(const c of cases)test(`review harness: ${c.question}`,async()=>{
 const model=new MockLanguageModelV4({doGenerate:()=>{if(c.failWriter)throw Error('Writer unavailable');return {content:[{type:'text',text:JSON.stringify({sentences:c.draft})}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10},outputTokens:{total:10}},warnings:[]}}})
 const options={model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}}
 const out=c.calculate?await api.runAgentic(c.question,{asset,origin:'https://opax.test',kb:async()=>({}),research:api.createResearch(options),generate:async()=>{throw Error('Unexpected planner')}},async()=>{},40000,period,{}, {people:[],parties:[],bills:[],ambiguous:false,unresolved:false}):await api.createAnswerWriter(options)({question:c.question,period,facts:c.facts},{rounds:0,tokens:{input:0,output:0}},undefined,4000)
 const payload=out.qualitative??out
 results.push({question:c.question,answer:payload.answer,machine_written:payload.machine_written,citations:payload.citations})
 for(const value of c.includes??[])assert.ok(payload.answer.includes(value),payload.answer)
 for(const value of c.excludes??[])assert.ok(!payload.answer.includes(value),payload.answer)
 if(c.model)assert.equal(payload.machine_written,true,'ordinary correct prose survives the writing boundary')
 assert.ok(Object.keys(payload.citations).length,'the answer retains citations')
})
test.after(()=>{if(process.env.OPAX_HARNESS_REPORT)writeFileSync(process.env.OPAX_HARNESS_REPORT,JSON.stringify(results,null,2)+'\n')})
