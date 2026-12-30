import { RECORD_TEXT_NOTICE } from './mcp-common'
import { MCP_OUTPUT_BYTES } from './mcp-listing'

type GrantReply = {
  content: { type: 'text'; text: string }[]
  isError: boolean
  structuredContent?: Record<string, unknown>
}
type GrantRequest = { jurisdiction: 'federal' | 'qld'; id: string; detail: 'concise' | 'full' }

/** Public grant details shared by MCP and signed-in Talk calls. Resolve IDs only through the published index. */
export function grantReaders(env: Pick<Env, 'COMMUNITY_ORIGIN' | 'ASSETS'>) {
  type ProgramEntry={id:string,n:string,key:string}
  async function grantIndex(jurisdiction:string){
   const response=await env.ASSETS.fetch(new Request(env.COMMUNITY_ORIGIN+'/graph/grants.'+jurisdiction+'.json'))
   if(!response.ok)return null
   try{return await response.json() as {recipients?:{id:string,sh:number}[],programs?:ProgramEntry[]}}catch{return null}
  }
  const programReference=(jurisdiction:string,p:ProgramEntry)=>({jurisdiction,id:p.id,name:p.n,opax_url:env.COMMUNITY_ORIGIN+'/money/grants?'+new URLSearchParams({jur:jurisdiction,program:p.id})})
  const fieldGuide={currency:'AUD',n:'name or grant title',t:'total grant value, not necessarily money paid',c:'grant count',k:'recipient kind',jur:'jurisdiction',y0:'first financial year',y1:'last financial year',by:'financial year -> [value, source row count]; see coverage.value_basis',agencies:'top agencies: [name, grant value]',programs:'top recipient program labels: [label, grant value]; use program_lookup for catalog IDs',sel:'selection process -> value (recipient) or [value, count] (program)',el:'electorate (grant) or top [electorate, value] pairs (recipient)',grants:{v:'value; see coverage.value_basis',n:'title',ag:'agency',pr:'program label',cat:'category',fy:'financial year',s:'start date',a:'approval date',rid:'recipient ID for read_grant_recipient',rn:'recipient name',guid:'original Grants.gov.au record identifier',source_url:'source link; source_kind distinguishes an original record from a dataset'},more:'grants omitted from the recipient asset',recipients:'top program recipients: [id, name, kind, value, count, donor_match]; a donor match does not establish influence'}
  function grantResult(file:Record<string,unknown>,opax_url:string,jurisdiction:string,full:boolean){
   const all=Array.isArray(file.grants)?file.grants:[]
   const qld=jurisdiction==='qld'
   const dataset_source_url=qld?'https://www.data.qld.gov.au/dataset/b102c881-2c7f-484a-a8b6-b056fe318964':'https://www.grants.gov.au/'
   const grants=all.map((g:Record<string,unknown>)=>typeof g.guid==='string'&&g.guid?{...g,source_url:'https://www.grants.gov.au/Ga/Show/'+encodeURIComponent(g.guid),source_kind:'original_record',original_source_status:'available'}:qld?{...g,source_url:dataset_source_url,source_kind:'dataset',original_source_status:'individual_record_url_unavailable'}:{...g,original_source_status:'individual_record_url_unavailable'})
   const coverage={value_basis:qld?'Annual expenditure lines per funding agreement, including grants, service agreements and other assistance. A multi-year agreement appears once per financial year paid. Counts are expenditure rows, not distinct awards.':'Published award values; varied awards use their current value and aggregate awards may bundle recipients. Values are not evidence of payments received.',summaries:'Recipient agencies, programs and electorates and program top recipients may be partial summaries. Do not use their sums as complete totals.',program_lookup:qld
     ? 'Only exported catalog programs can be opened. An empty candidate list means no matching catalog label, not that no program exists.'
     : 'Use the award pid with read_grant_program. It identifies an OPAX group, which may be an activity rather than an official round. Candidates link published award IDs. The recipient_value covers the whole label and may span several groups. An empty list means no confirmed link.',source_links:'Dataset links support dataset provenance, not an individual grant record. Source links are supplied when known; availability at the external site is not guaranteed.'}

   const size=(text:string)=>new TextEncoder().encode(text).length
   // The files list grants largest first. A short list by default; detail=full sends as many as one response holds.
   let listed=full?grants.length:Math.min(10,grants.length)
   const encode=()=>JSON.stringify({...file,grants:grants.slice(0,listed),grants_total:file.grants_total??file.c??grants.length,grants_listed:listed,...(file.truncated||Number(file.more)>0||listed<grants.length||Number(file.grants_total)>listed?{truncated:true}:{}),record_text_notice:RECORD_TEXT_NOTICE,field_guide:{...fieldGuide,t:qld?'total expenditure value':'total published award value',c:qld?'expenditure row count, not distinct awards':'award record count'},coverage,dataset_source_url,opax_url})
   let payload=encode()
   if(size(payload)>MCP_OUTPUT_BYTES){
    listed=Math.min(200,listed);payload=encode()
    while(size(payload)>MCP_OUTPUT_BYTES&&listed>0){listed=Math.floor(listed/2);payload=encode()}
   }
   if(size(payload)>MCP_OUTPUT_BYTES)return {content:[{type:'text' as const,text:JSON.stringify({error:'This record is larger than one response allows, even without its grant list. Open the url.',url:opax_url})}],isError:true}
   return {content:[{type:'text' as const,text:payload}],structuredContent:JSON.parse(payload) as Record<string,unknown>,isError:false}
  }
  const fileKey=(id:string)=>{const i=id.indexOf(':'),kind=i<0?'x':id.slice(0,i),slug=(i<0?id:id.slice(i+1)).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'x';return kind+'-'+slug}
  async function readRecipient({jurisdiction,id,detail}: GrantRequest): Promise<GrantReply> {
   const notFound={content:[{type:'text' as const,text:JSON.stringify({error:'No grant recipient has that id in '+(jurisdiction==='qld'?'Queensland':'federal')+' grants. Get ids from search_records with kind grant: each result carries a grant_recipient field.'})}],isError:true}
   const opax_url=env.COMMUNITY_ORIGIN+'/money/grants/'+jurisdiction+'/recipient/'+encodeURIComponent(id)
   const index=await grantIndex(jurisdiction)
   if(!index)return notFound
   const recipients=index.recipients
   const entry=Array.isArray(recipients)?recipients.find(r=>r.id===id):undefined
   if(!entry||!Number.isInteger(entry.sh))return notFound
   const shardResponse=await env.ASSETS.fetch(new Request(env.COMMUNITY_ORIGIN+'/grants/'+jurisdiction+'/shard-'+String(entry.sh).padStart(2,'0')+'.json'))
   if(!shardResponse.ok)return notFound
   let shard:Record<string,Record<string,unknown>>;try{shard=await shardResponse.json() as Record<string,Record<string,unknown>>}catch{return notFound}
   const record=shard?.[fileKey(id)]
   if(!record||record.id!==id||typeof record.n!=='string'||!Array.isArray(record.grants))return notFound
   const catalog=Array.isArray(index.programs)?index.programs:[]
   const awards=record.grants
   const program_lookup=(Array.isArray(record.programs)?record.programs:[]).filter(Array.isArray).map(([label,recipient_value])=>{
    if(jurisdiction==='qld')return {label,recipient_value,match:'catalog label only; verify membership against the program grants',candidates:catalog.filter(p=>p.n===label||p.id===label).map(p=>programReference(jurisdiction,p))}
    // export_grants.py groups by pr or title, omitting pr when it equals the
    // title. Only its verified pid links an individual award to a published group.
    const idsByProgram=new Map<string,string[]>()
    for(const award of awards){
     if((award?.pr||award?.n)!==label||!award?.pid||!award.id)continue
     const ids=idsByProgram.get(award.pid)??[]
     ids.push(award.id)
     idsByProgram.set(award.pid,ids)
    }
    const candidates=catalog.flatMap(p=>{
     const award_ids=idsByProgram.get(p.id)
     return award_ids?[{...programReference(jurisdiction,p),award_ids}]:[]
    })
    return {label,recipient_value,match:'published award IDs',candidates}
   })
   return grantResult({...record,program_lookup},opax_url,jurisdiction,detail==='full')
  }
  async function readProgram({jurisdiction,id,detail}: GrantRequest): Promise<GrantReply> {
   const notFound={content:[{type:'text' as const,text:JSON.stringify({error:'No grant program has that id in '+(jurisdiction==='qld'?'Queensland':'federal')+' grants. Get ids from search_records with kind grant (the grant_program field) or from read_grant_recipient (program_lookup candidates).'})}],isError:true}
   const index=await grantIndex(jurisdiction),catalog=Array.isArray(index?.programs)?index.programs:[]
   // The exporter assigns collision suffixes and trims truncated keys. Resolve its
   // authoritative key instead of guessing a filename from a name or ID.
   let matches=catalog.filter(p=>p.id===id)
   if(!matches.length)matches=catalog.filter(p=>p.key===id)
   if(!matches.length)matches=catalog.filter(p=>p.n===id)
   if(!matches.length)return notFound
   if(matches.length>1)return {content:[{type:'text' as const,text:JSON.stringify({error:'This program label matches several programs. Choose a candidate id.',candidates:matches.map(p=>programReference(jurisdiction,p))})}],isError:true}
   const entry=matches[0]
   if(!/^[a-z0-9][a-z0-9-]{0,100}$/.test(entry.key))return notFound
   const response=await env.ASSETS.fetch(new Request(env.COMMUNITY_ORIGIN+'/grants/'+jurisdiction+'/programs/'+entry.key+'.json'))
   if(!response.ok)return notFound
   let file:Record<string,unknown>;try{file=await response.json() as Record<string,unknown>}catch{return notFound}
   // Missing assets may return a 200 fallback page; identity must match the catalog.
   if(!file||typeof file!=='object'||file.id!==entry.id||typeof file.n!=='string'||!Array.isArray(file.grants))return notFound
   const opax_url=env.COMMUNITY_ORIGIN+'/money/grants?'+new URLSearchParams({jur:jurisdiction,program:entry.id})
   return grantResult(file,opax_url,jurisdiction,detail==='full')
  }
  return {readRecipient, readProgram}
}
