/** Institutional remits, never an attribute of a person employed by the body. */
const guide = 'https://www.aph.gov.au/About_Parliament/Parliamentary_departments/Parliamentary_Library/Research/Quick_Guides/2023-24/AustralianGovernmentIndigenous-specificbodiesandbudgets'
export const FIRST_NATIONS_BODIES = [
  {name:'National Indigenous Australians Agency', acronym:'NIAA', source:guide},
  {name:'Indigenous Land and Sea Corporation', acronym:'ILSC', source:guide},
  {name:'Indigenous Business Australia', acronym:'IBA', source:guide},
  {name:'Australian Institute of Aboriginal and Torres Strait Islander Studies', acronym:'AIATSIS', source:guide},
  {name:'Torres Strait Regional Authority', acronym:'TSRA', source:guide},
  {name:'Aboriginal Hostels Limited', acronym:'AHL', source:guide},
  {name:'Wreck Bay Aboriginal Community Council', acronym:'WBACC', source:guide},
  {name:'Northern Territory Aboriginal Investment Corporation', acronym:'NTAIC', source:'https://www.aboriginalinvestment.org.au/about-us/'},
  {name:'National Commission for Aboriginal and Torres Strait Islander Children and Young People', acronym:'NCATSICYP', source:'https://www.ncatsicyp.gov.au/about-us/about-national-commission'},
] as const
export const FIRST_NATIONS_REMIT = 'First Nations affairs'
const fold = (text:string) => ' '+text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '
export function bodyRemit(body:string) {
  const row=FIRST_NATIONS_BODIES.find(b=>fold(b.name)===fold(body))
  return row ? {id:'first_nations' as const, label:FIRST_NATIONS_REMIT, source:row.source} : undefined
}
/** A broad pay question can be answered by institutional remit, with the identity gap stated once.
 * An explicitly named body retains its own scope, including bodies outside this group. */
export function remunerationBodyRemit(question:string): 'first_nations' | undefined {
  if(question.length>4000||!/\b(?:paid|pay|salar(?:y|ies)|remuneration|earn\w*)\b/i.test(question)||
    !/\b(?:exec(?:s|utives?)?|CEOs?|chief executives?|agency heads?|public servants?)\b/i.test(question)||
    !/\b(?:first nations|indigenous|aboriginal|torres strait islander)\b/i.test(question))return
  const q=fold(question)
  if(FIRST_NATIONS_BODIES.some(b=>q.includes(fold(b.name))||q.includes(fold(b.acronym))))return
  return 'first_nations'
}
