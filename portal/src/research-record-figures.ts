import type {QualitativeAnswer} from './research-types'
import {auditPayload} from './research-claim-audit.mjs'
import {atomsFromText} from './research-claims'

/** Acceptance checks supplement the unchanged grounding audit: every record figure has a cited
 * value and owner. Structured facts also support source wording the prose audit cannot parse. */
export function unsupportedRecordFigures(question: string, payload: Pick<QualitativeAnswer,'answer'|'citations'|'sources'>): boolean {
  const normal = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  return auditPayload(question,payload).findings.some(finding => {
    if(finding.type!=='figure')return false
    const offset=finding.offset
    if(offset==null)return true
    const ids=Object.entries(payload.citations).filter(([,ranges])=>ranges.some(([start,end])=>start<=offset&&end>offset)).map(([id])=>id)
    return !payload.sources.some(source=>{
      if(!ids.some(id=>id===source.resource||id.startsWith(source.resource+'/')))return false
      const owner=normal(finding.entity??'')
      if(owner&&!(' '+normal(source.snippet)+' ').includes(' '+owner+' '))return false
      return atomsFromText(source.snippet,source.resource,source).some(atom=>atom.value===finding.value)
    })
  })
}
