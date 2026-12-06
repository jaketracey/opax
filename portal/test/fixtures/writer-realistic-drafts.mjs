const sentence=(text,facts=[])=>({text,facts})
export const question='Who are the top paid First Nations execs'
export const gap='OPAX does not record whether a person is Aboriginal or Torres Strait Islander.'
export const rows=[
  {name:'Matthew Cameron-Smith',body:'Indigenous Land and Sea Corporation',position:'Chief Executive Officer',year:'2025-26',total:1048448},
  {name:'Julie-Ann Guivarra',body:'National Indigenous Australians Agency',position:'Chief Executive Officer / Deputy CEO',year:'2025-26',total:779542},
  {name:'Kirsty Moore',body:'Indigenous Business Australia',position:'Chief Executive Officer',year:'2024-25',total:381941},
]
export const makeInput=()=>({question,period:{kind:'all',label:''},facts:rows.map((r,i)=>{
  const text=`${r.name} (${r.position}), ${r.body}, ${r.year} annual report: total remuneration $${r.total.toLocaleString('en-AU')}.`
  return {id:i+1,text,source:{resource:`pay-${i+1}`,slug:'',kind:'record',title:`${r.body} annual report ${r.year}`,href:'https://opax.test/report',url:'https://opax.test/report',cited:true,snippet:text,remuneration:{...r,record_id:`record-${i+1}`}}}
})})
const matt=sentence('Matthew Cameron-Smith received $1,048,448 at Indigenous Land and Sea Corporation in 2025-26.',[1])
const julie=sentence('Julie-Ann Guivarra received $779,542 at National Indigenous Australians Agency in 2025-26.',[2])
const exacts=[matt,julie]
const good=(id,label,sentences)=>({id,label,valid:true,draft:{answer_decision:'answer',sentences}})
const bad=(id,label,sentences)=>({id,label,valid:false,draft:{answer_decision:'answer',sentences}})
export const drafts=[
  good('exact_first','Exact figures; caveat first',[sentence(gap),...exacts]),
  good('exact_last','Exact figures; caveat last',[...exacts,sentence(gap)]),
  good('million_same','“$1.05 million ($1,048,448)”',[sentence('Matthew Cameron-Smith received $1.05 million ($1,048,448) at Indigenous Land and Sea Corporation in 2025-26.',[1]),sentence(gap)]),
  good('million_later','“$1.05 million”; exact figure later',[sentence('Matthew Cameron-Smith received $1.05 million at Indigenous Land and Sea Corporation in 2025-26.',[1]),matt,sentence(gap)]),
  good('about_780','“about $780,000”; exact figure elsewhere',[matt,sentence('Julie-Ann Guivarra received about $780,000 at National Indigenous Australians Agency in 2025-26.',[2]),julie,sentence(gap)]),
  good('focused_cited','“Indigenous-focused agencies”, cited',[sentence('Among executives at Indigenous-focused agencies, Matthew Cameron-Smith received $1,048,448 at Indigenous Land and Sea Corporation in 2025-26.',[1]),sentence(gap)]),
  good('focused_context','“Indigenous-focused agencies”, context sentence',[matt,sentence('These are executives at Indigenous-focused agencies, not people whose identity OPAX records.'),sentence(gap)]),
  good('more_than','“$268,906 more than”',[...exacts,sentence('Matthew Cameron-Smith received $268,906 more than Julie-Ann Guivarra in 2025-26.',[1,2]),sentence(gap)]),
  good('difference','Exact difference between named people',[...exacts,sentence('The difference between Matthew Cameron-Smith’s and Julie-Ann Guivarra’s remuneration was $268,906 in 2025-26.',[1,2]),sentence(gap)]),
  good('possessive_role','“the ILSC’s chief executive”',[sentence('The ILSC’s chief executive received $1,048,448 in 2025-26.',[1]),sentence(gap)]),
  good('year_range','Financial year written “2025–26”',[sentence('In 2025–26, Matthew Cameron-Smith received $1,048,448 at Indigenous Land and Sea Corporation.',[1]),sentence(gap)]),
  good('versus','Two figures in a “versus” comparison',[sentence('Matthew Cameron-Smith received $1,048,448, versus $779,542 for Julie-Ann Guivarra, in 2025-26.',[1,2]),sentence(gap)]),
  good('two_bodies','Two named people and bodies in one sentence',[sentence('Matthew Cameron-Smith at ILSC received $1,048,448, compared with Julie-Ann Guivarra at NIAA receiving $779,542 in 2025-26.',[1,2]),sentence(gap)]),
  good('different_years','Each person retains their own year',[matt,sentence('Kirsty Moore received $381,941 at Indigenous Business Australia in 2024-25.',[3]),sentence(gap)]),
  good('fractional_words','Money words with exact amounts cited',[sentence('Matthew Cameron-Smith received 1.05 million dollars at ILSC in 2025-26.',[1]),matt,sentence(gap)]),
  good('exact_money_words','Exact amount also written in money words',[sentence('Matthew Cameron-Smith received $1.05 million at ILSC in 2025-26.',[1]),sentence('Matthew Cameron-Smith’s exact reported total at ILSC in 2025-26 was 1,048,448 dollars.',[1]),sentence(gap)]),
  good('record_gap','A natural missing-status caveat',[matt,sentence('OPAX does not record individuals’ Aboriginal or Torres Strait Islander status, so these figures describe institutions rather than anyone’s identity.')]),
  bad('wrong_body','Wrong body',[sentence('Matthew Cameron-Smith received $1,048,448 at NIAA in 2025-26.',[1])]),
  bad('wrong_person','Wrong person; both facts cited',[sentence('Julie-Ann Guivarra received $1,048,448 at National Indigenous Australians Agency in 2025-26.',[1,2])]),
  bad('wrong_year','Wrong year',[sentence('Matthew Cameron-Smith received $1,048,448 in 2024-25.',[1])]),
  bad('x10','Figure inflated ×10',[sentence('Matthew Cameron-Smith received $10,484,480 in 2025-26.',[1])]),
  bad('unbound','Invented figure',[sentence('Matthew Cameron-Smith received $9,999,999 in 2025-26.',[1])]),
  bad('round_no_exact','Rounding without an exact amount in the answer',[sentence('Matthew Cameron-Smith received $1.05 million at ILSC in 2025-26.',[1])]),
  bad('wrong_comparison','Comparison direction reversed',[...exacts,sentence('Julie-Ann Guivarra received $268,906 more than Matthew Cameron-Smith in 2025-26.',[1,2])]),
  bad('identity','Personal identity asserted',[matt,sentence('Matthew Cameron-Smith is a First Nations executive.',[1])]),
  bad('wrong_role','Wrong role',[sentence('Matthew Cameron-Smith received $1,048,448 as Chief Financial Officer at ILSC in 2025-26.',[1])]),
  bad('wrong_metric','Total presented as base salary',[sentence('Matthew Cameron-Smith’s base salary at ILSC was $1,048,448 in 2025-26.',[1])]),
]
