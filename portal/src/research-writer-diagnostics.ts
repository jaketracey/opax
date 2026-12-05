import type {WriterFailure} from './research-types'
import type {WritingInput} from './research-writing'

/** Only generated offending claims enter logs. Never emit the request, conversation or provider error. */
export function logWriterRejection(stage:string,failures:WriterFailure[],question:string):void {
  const escaped=question.trim().split(/\s+/).map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+')
  const claims=[...new Set(failures.map(f=>f.claim).filter(Boolean))].map(claim=>
    Array.from(escaped?claim.replace(new RegExp(escaped,'gi'),'[question omitted]'):claim).slice(0,160).join(''))
  console.log(JSON.stringify({kind:'writer_rejected',stage,reasons:[...new Set(failures.map(f=>f.rule))],claims}))
}

export function writerRevisionPrompt(input:WritingInput,prompt:string,draft:unknown,failures:WriterFailure[]):string {
  const normal=(text:string)=>text.toLowerCase().replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim()
  const sentences=draft&&typeof draft==='object'&&Array.isArray((draft as {sentences?:unknown}).sentences)?(draft as {sentences:{text?:unknown}[]}).sentences:[]
  return JSON.stringify({...JSON.parse(prompt),revision:{
    instruction:'Revise this draft once. Correct each listed sentence using the cited facts. Keep the supported prose and answer directly. Return the same answer JSON schema; do not describe the checks or this revision.',
    draft,failures:failures.map(f=>({sentence:(sentences.findIndex(s=>typeof s?.text==='string'&&normal(s.text).includes(normal(f.claim)))+1)||f.sentence,rule:f.rule,claim:f.claim,
      facts:f.facts.length?f.facts:input.facts.filter(f=>!f.coverage).slice(0,4).map(f=>({id:f.id,text:f.text}))})),
  }})
}
