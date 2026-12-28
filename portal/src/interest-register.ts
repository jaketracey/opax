import {applyQuery} from '../public/datatable.js'
import {interestTableData, interestTableConfig, type InterestRegister} from '../public/register-tables.js'
import corrections from '../../scripts/corrections/member-ids.json' with {type:'json'}

// A held register can predate a reviewed APH → roster rekey, and saved
// links can predate the next export. Prefer the actual file in both cases.
const alternatives = new Map<string, string>()
for (const {id,field,to} of corrections) {
  if (field !== 'person_id') continue
  const provisional = `/interests/${id}.json`, canonical = `/interests/${to}.json`
  alternatives.set(provisional, canonical)
  alternatives.set(canonical, provisional)
}

export async function interestAssetResponse(request: Request, assets: Fetcher): Promise<Response> {
  const response = await assets.fetch(request)
  if (response.status !== 404 || !['GET','HEAD'].includes(request.method)) return response
  const url = new URL(request.url)
  const alternate = alternatives.get(url.pathname)
  if (!alternate) return response
  url.pathname = alternate
  return assets.fetch(new Request(url, request))
}

/** A complete public projection for client tables. No query, paging or remote calls. */
export async function interestRegisterResponse(request: Request, assets: Fetcher): Promise<Response> {
  const headers = {'cache-control':'no-store','x-robots-tag':'noindex'}
  if (!['GET','HEAD'].includes(request.method)) return Response.json({error:'Method not allowed'},{status:405,headers})
  const pid = new URL(request.url).searchParams.get('pid') || ''
  if (!/^[\w-]+$/.test(pid)) return Response.json({error:'Register unavailable'},{status:404,headers})
  try {
    const response = await interestAssetResponse(new Request(`https://opax.com.au/interests/${pid}.json`), assets)
    if (response.status === 404) return Response.json({error:'Register unavailable'},{status:404,headers})
    if (!response.ok) throw new Error('unavailable')
    const register = await response.json() as InterestRegister
    const data = interestTableData(register)
    const rows=applyQuery(data.rows,interestTableConfig(data.rows),{pageSize:50_000}).rows
    return request.method === 'HEAD' ? new Response(null,{headers}) : Response.json({rows,omitted:data.omitted+data.rows.length-rows.length},{headers})
  } catch { return Response.json({error:'Register unavailable'},{status:503,headers}) }
}
