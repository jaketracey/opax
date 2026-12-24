import { generateResearchText, answerEntryScanner, researchPreviewGuard } from './research-generation'
import { routingRefused } from './research-model'
import {researchTrace} from './research-trace'
import { reserveQuestionTurn, ASK_DEFAULT_TOKENS, ASK_MAX_TOKENS } from './ask-budgets'
import { proseFallback, verifyWrittenAnswer, writingPrompt, dedupeWritingFacts, rawToolEcho, type WritingInput } from './research-writing'
const VOTE_METRICS=new Set(['aye','no','all_aye','all_no','split'])
import { researchTurnReservationUsd } from './research-budget'
import { isResearchCreditError, researchCreditCooldown } from './research-credit'
import type { ResearchOptions } from './research-loop'
import {groundAnswerPayload} from './research-grounding'
import {withRecordedChambers} from './ask-chamber-phrases'
import {auditPayload} from './research-claim-audit.mjs'
import {unsupportedRecordFigures,recordFigureFailures,moneyValueMentioned} from './research-record-figures'
import {logWriterRejection,writerRevisionPrompt} from './research-writer-diagnostics'
import type { QualitativeAnswer, ResearchStats, AnswerPreview, WriterFailure } from './research-types'
import {moneyWritingInput} from './research-money-writing'
import {remunerationWritingInput} from './research-pay-facts'
import {payOnlyQuestion} from './research-record-answer'

/** Same pinned model, provider, limiter, token ceiling, wall cap and D1 reservation as research. */
export function createAnswerWriter(options: ResearchOptions) {
  return async (input: WritingInput, stats: ResearchStats, signal: AbortSignal | undefined, remainingMs: number, preview?: AnswerPreview): Promise<QualitativeAnswer> => {
    // Leave the enclosing bounded() race time to receive this writer's checked stopped-draft result.
    const deadline=Date.now()+Math.max(0,remainingMs-50)
    input=remunerationWritingInput(moneyWritingInput({...input,facts:dedupeWritingFacts(input.facts)}))
    const reasons=new Set<string>()
    const coherent=(payload:QualitativeAnswer,fallback=payload.coherence?.fallback??false,revised=false):QualitativeAnswer=>({...payload,coherence:{...payload.coherence,fallback,...(reasons.size?{reasons:[...reasons]}:{}),...(revised?{revised:true}:{})}})
    const reject=(stage:string,failures:WriterFailure[])=>{
      failures.forEach(f=>reasons.add(f.rule))
      stats.coherence={...stats.coherence,reasons:[...reasons]}
      logWriterRejection(stage,failures,input.question)
      if(!['admission','generation'].includes(stage))releasedDraft=undefined
    }
    const stop=(rule:string)=>reject('admission',[{rule,claim:'',sentence:0,facts:[]}])
    // Every check sees all the facts handed in, not just those a draft happened to cite.
    let releasedDraft:QualitativeAnswer|undefined
    const previewCheck=researchPreviewGuard('writer')
    const found=input.facts.map(f=>({...f.source,snippet:f.text,...(f.coverage?{coverage:true}:{})}))
    // A chamber named for a cited speaker is the one their source records (ask-chamber-phrases.ts).
    const ground=(payload:QualitativeAnswer)=>{const {research:_found,...checked}=groundAnswerPayload({...withRecordedChambers(payload),research:{pre_writer_sources:found}},input.question,releasedDraft?.answer);return checked as unknown as QualitativeAnswer}
    // No receipt is ever said to be lent (A34 review): the AEC types none as a loan, and OPAX matches none to a
    // declared debt. A draft that uses a lending word outside the facts' own text gives way to the facts-only version.
    const lendingWord=/\b(?:lent|lends?|lending|loan(?:s|ed)?|borrow(?:s|ed|ing)?)\b/i
    const saysLent=(answer:string)=>input.facts.some(f=>f.source.receipt)&&lendingWord.test(input.facts.reduce((rest,f)=>rest.split(f.text).join(' '),answer))
    let checkedLead:QualitativeAnswer|undefined
    // A stopped writer keeps what it wrote; with nothing written, the facts are rendered as recorded.
    const fallback=(reason?:string):QualitativeAnswer=>{
      if(reason)stop(reason)
      stats.coherence={...stats.coherence,fallback:true}
      if(releasedDraft)return coherent(releasedDraft,true)
      if(checkedLead)return coherent(checkedLead,true)
      const facts=input.calculatedAnswer??proseFallback(input)
      return coherent(ground({...facts,machine_written:false}),true)
    }, credits=options.creditCooldown ?? researchCreditCooldown
    if(!input.facts.length)return fallback('writer_no_facts')
    if(!options.model)return fallback('writer_unavailable')
    if(signal?.aborted||remainingMs<250)return fallback('writer_wall_budget')
    if(credits.blocked())return fallback('writer_credit_blocked')
    const required=input.calculatedAnswer??proseFallback(input),lead=required.answer.split('\n')[0]
    const headlineRequired=/highest|most|top|largest|biggest|how much/i.test(input.question)&&!/cannot|not identified|do not identify/i.test(lead)
    const ownerFigure=(fact:WritingInput['facts'][number])=>{
      const receipt=fact.source.receipt
      if(receipt)return {owner:receipt.source,amount:'$'+receipt.amount.toLocaleString('en-AU'),party:receipt.party}
      // Tool rate/receipt lines name their owners; an arbitrary prose lead before a colon is not an entity.
      const rate=/^([^:]+): (\$[\d,]+) a year\b/.exec(fact.text)??/^(.+?) (?:received|provided) (\$[\d,]+)/.exec(fact.text)
      return rate?{owner:rate[1],amount:rate[2]}:null
    }
    const named=input.facts.filter(f=>{const pair=ownerFigure(f);return pair&&input.question.toLowerCase().includes(pair.owner.toLowerCase())&&(!pair.party||input.question.toLowerCase().includes(pair.party.toLowerCase()))})
    const recipientFacts=/\b(?:which|what) parties\b/i.test(input.question)?input.facts.flatMap(f=>{const m=/^Disclosed receipt:\s*(.+?)\s*→\s*(.+?)\s*—/.exec(f.text);return m?[{f,party:m[2]}]:[]}):[]
    const requiredIds=new Set([...recipientFacts.map(r=>r.f.id),...named.map(f=>f.id),...(headlineRequired?Object.entries(required.citations).filter(([,ranges])=>ranges.some(([a])=>a<lead.length)).flatMap(([id])=>input.facts.filter(f=>id===(f.evidenceId??f.source.resource+'/t/body/0')).map(f=>f.id)):[])])
    const recipients=recipientFacts.map(r=>r.party)
    const primary=/\$([\d,]+(?:\.\d+)?)/.exec(required.answer.split('\n\n')[0])?.[1]
    const asksComponents=/\b(?:base salary|bonuses|benefits|superannuation|leave|termination|components)\b/i.test(input.question)
    const payAmounts=input.facts.flatMap(f=>{
      const r=f.source.remuneration
      return r&&!r.ranking_excluded?[r.total,...(asksComponents?Object.values(r.components??{}):[])].filter((n):n is number=>typeof n==='number'):[]
    })
    const keepsFigure=(answer:string)=>!headlineRequired||!(input.calculatedAnswer||payOnlyQuestion(input.question))||(!primary&&!payAmounts.length)||(input.calculatedAnswer||!payAmounts.length?!!primary&&moneyValueMentioned(answer,Number(primary.replaceAll(',',''))):payAmounts.some(n=>moneyValueMentioned(answer,n)))
    const keepsHeadline=(answer:string)=>keepsFigure(answer)&&recipients.every(p=>answer.toLowerCase().includes(p.toLowerCase()))&&input.facts.filter(f=>requiredIds.has(f.id)).every(f=>{const pair=ownerFigure(f);return !pair||answer.includes(pair.owner)&&moneyValueMentioned(answer,Number(pair.amount.replace(/[$,]/g,'')))})
    // A recorded vote count keeps its split: "aye 6, no 7" is the answer to how someone voted, and a writer
    // sentence that words it differently ("6 aye and 7 no") loses it to the figure checks.
    const voteFacts=input.facts.filter(f=>!f.coverage&&(f.atoms??[]).some(a=>VOTE_METRICS.has(a.metric)))
    const keepsVotes=(answer:string)=>voteFacts.every(f=>(f.atoms??[]).filter(a=>VOTE_METRICS.has(a.metric)).every(a=>new RegExp(`\\b${a.metric.replace('_',' ')} (?:in )?${a.value}\\b`,'i').test(answer)))
    if(voteFacts.length&&keepsVotes(required.answer))voteFacts.forEach(f=>requiredIds.add(f.id))
    // The writer's draft keeps the requested dollar figure and the aye/no split; one that drops them gives way to the
    // facts-only version, which carries them. That protects content and never swaps in a limitation.
    const keepsAll=(payload:QualitativeAnswer)=>keepsHeadline(payload.answer)&&(!voteFacts.length||!keepsVotes(required.answer)||keepsVotes(payload.answer))
    const requiredFailures=(checked:QualitativeAnswer):WriterFailure[]=>{
      if(required.answer_decision==='limitation')return []
      const facts=input.facts.filter(f=>requiredIds.has(f.id)).map(f=>({id:f.id,text:f.text})).slice(0,4)
      const failure=(rule:string):WriterFailure=>({rule,claim:checked.answer.split('\n')[0],sentence:1,facts})
      return [...(!keepsHeadline(checked.answer)?[failure('headline_missing')]:[]),
        ...(voteFacts.length&&keepsVotes(required.answer)&&!keepsVotes(checked.answer)?[failure('vote_split_missing')]:[]),
        ...(saysLent(checked.answer)&&!saysLent(required.answer)?[failure('receipt_lending')]:[])]
    }
    // One suspect supporting figure should trigger a revision, not erase a
    // separately cited answer. Save only a continuous, verified opening.
    // Calculations, rankings and multi-part comparisons must stay complete.
    const rememberOpening=(raw:unknown)=>{
      if(input.calculatedAnswer||voteFacts.length||input.facts.some(f=>f.source.receipt||f.source.remuneration)||
         /\b(?:top\s+\w+|list|compare|comparison|versus|vs|each|both|trend|by year|over time|rank\w*)\b/i.test(input.question))return
      const draft=raw as {sentences?:{text?:string;facts?:number[];coverage?:boolean}[];answer_decision?:string}
      if(!Array.isArray(draft.sentences)||draft.sentences.length<2||draft.answer_decision&&draft.answer_decision!=='answer')return
      const accepted: typeof draft.sentences=[]
      for(const line of draft.sentences.slice(0,16)){
        if(!Array.isArray(line?.facts)||!line.facts.length||line.coverage||typeof line.text!=='string'||rawToolEcho(line.text))break
        const one=verifyWrittenAnswer({sentences:[line]},input)
        if(!one?.answer.trim()||!Object.keys(one.citations).length||unsupportedRecordFigures(input.question,one,input.facts))break
        accepted.push(line)
      }
      if(!accepted.length||accepted.length===draft.sentences.length)return
      const partial=verifyWrittenAnswer({sentences:accepted},input)
      if(!partial||requiredFailures(partial).length||unsupportedRecordFigures(input.question,partial,input.facts))return
      const checked=ground(partial)
      if(!checked.answer.trim()||!Object.keys(checked.citations).length||requiredFailures(checked).length||
         unsupportedRecordFigures(input.question,checked,input.facts))return
      if(!checkedLead||checkedLead.answer.length<checked.answer.length)checkedLead=checked
    }
    const activeInput=input
    let prompt=writingPrompt(input)
    const startedWriting=Date.now()
    for(let pass=0;pass<2;pass++){
      if(credits.blocked())return fallback('writer_credit_blocked')
      if(signal?.aborted||deadline-Date.now()<(pass?250:1))return fallback('writer_wall_budget')
      const currentPrompt=prompt
      const inputReserve=Math.ceil(currentPrompt.length/3)+1024, outputReserve=Math.min(1400,Math.min(ASK_MAX_TOKENS,Number(options.tokens ?? ASK_DEFAULT_TOKENS))-stats.tokens.input-stats.tokens.output-inputReserve)
      if(outputReserve<=0)return fallback('writer_token_budget')
      try {if(await options.modelBudgetSpent())return fallback('writer_cost_budget')}catch{return fallback('writer_budget_unavailable')}
      const inPrice=options.inputPrice ?? 1, outPrice=options.outputPrice ?? 3
      let reservation;try {reservation=await reserveQuestionTurn(stats,researchTurnReservationUsd(inputReserve,outputReserve,inPrice,outPrice),options.dailyBudget)}catch{return fallback('writer_budget_unavailable')}
      if(!reservation)return fallback('writer_admission_denied')
      const controller=new AbortController(), abort=()=>controller.abort(signal?.reason)
      signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort()
      const timer=setTimeout(()=>controller.abort(new DOMException('Answer writing wall cap','TimeoutError')),Math.max(0,Math.min(8000,deadline-Date.now())))
      let receipt: number|undefined, turn: NonNullable<ResearchStats['turns']>[number]|undefined
      const started=Date.now()
      try {
        if(controller.signal.aborted||signal?.aborted||Date.now()-startedWriting>=remainingMs)return fallback('writer_wall_budget')
        stats.coherence={...stats.coherence,writer_passes:pass+1,second_passes:pass}
        stats.usageUnknown=true
        turn={round:stats.rounds+1,input:null,output:null,cached_input:null,input_reserve:inputReserve,ms:0,cost_usd:null}
        ;(stats.turns ??=[]).push(turn)
        const stopped=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true}))
        const scanner=answerEntryScanner('sentences'),sentences:unknown[]=[]
        let observing=true
        const result=await Promise.race([generateResearchText({model:options.model,prompt:currentPrompt,maxRetries:0,maxOutputTokens:outputReserve,abortSignal:controller.signal},preview?async chunk=>{
          if(!observing||controller.signal.aborted||chunk.type!=='text-delta')return
          await previewCheck(async()=>{
            const added=scanner.push(chunk.text)
            if(!added.length)return
            sentences.push(...added)
            const checked=verifyWrittenAnswer({sentences},activeInput)
            // A receipt's lending check and the required headline/vote split can replace the complete draft.
            // Retain that affected tail until its decision is known; no weaker per-sentence variant is substituted.
            if(!checked||!keepsAll(checked)||unsupportedRecordFigures(input.question,checked,activeInput.facts)||input.facts.some(f=>f.source.receipt))return
            const released=await preview({...withRecordedChambers(checked),research:{pre_writer_sources:found}} as QualitativeAnswer,keepsAll)
            if(released)releasedDraft=released
          })
        }:undefined),stopped]).finally(()=>{observing=false})
        stats.usageUnknown=false
        const inputTokens=result.usage.inputTokens ?? inputReserve, outputTokens=result.usage.outputTokens ?? outputReserve
        const meta=result.providerMetadata?.openrouter as {provider?:string;usage?:{cost?:number}}|undefined
        if(typeof meta?.usage?.cost==='number' && Number.isFinite(meta.usage.cost) && meta.usage.cost>=0)receipt=meta.usage.cost
        const cost=receipt ?? (inputTokens*inPrice+outputTokens*outPrice)/1e6
        stats.tokens.input+=inputTokens;stats.tokens.output+=outputTokens;stats.costUsd=(stats.costUsd??0)+cost
        Object.assign(turn,{input:inputTokens,output:outputTokens,cached_input:result.usage.inputTokenDetails?.cacheReadTokens??0,cost_usd:cost,provider:meta?.provider??'',ms:Date.now()-started})
        if(stats.tokens.input+stats.tokens.output>Math.min(ASK_MAX_TOKENS,Number(options.tokens ?? ASK_DEFAULT_TOKENS)))return fallback('writer_token_budget')
        let raw:unknown
        let stage='syntax',failures:WriterFailure[]=[]
        try{raw=JSON.parse(result.text.replace(/^```(?:json)?\s*|\s*```$/g,''))}
        catch{failures=[{rule:'draft_json',claim:result.text,sentence:0,facts:[]}]}
        const verified=failures.length?null:verifyWrittenAnswer(raw,activeInput)
        researchTrace('writer.verify',{raw,verified})
        if(!failures.length&&!verified){
          const lines=(raw as {sentences?:{text?:unknown}[]}|null)?.sentences
          failures=[{rule:Array.isArray(lines)&&lines.some(l=>typeof l?.text==='string'&&rawToolEcho(l.text))?'tool_echo':Array.isArray(lines)?'draft_empty':'draft_shape',claim:Array.isArray(lines)?lines.map(l=>String(l?.text??'')).join(' '):'',sentence:1,facts:[]}]
          stage='verification'
        }
        if(verified){
          stage='binding';failures=recordFigureFailures(input.question,verified,activeInput.facts)
          if(!failures.length){stage='headline';failures=requiredFailures(verified)}
          if(!failures.length){
            const audit=auditPayload(input.question,verified)
            researchTrace('writer.audit',{counts:audit.counts})
            const checked=ground(verified)
            stage='grounding';failures=[...recordFigureFailures(input.question,checked,activeInput.facts),...requiredFailures(checked)]
            if(!failures.length){stats.coherence={...stats.coherence,fallback:false};return coherent(checked,false,pass===1)}
          }
        }
        if(stage==='binding'&&failures.every(f=>['figure_unbound','figure_uncited','period_mismatch'].includes(f.rule)))rememberOpening(raw)
        reject(stage,failures)
        if(pass===0&&deadline-Date.now()>=500){
          prompt=writerRevisionPrompt(input,writingPrompt(input),raw??result.text,failures)
          continue
        }
        return fallback(pass===0?'writer_revision_budget':undefined)
      }catch(error){
        reject('generation',[{rule:controller.signal.aborted||signal?.aborted?'writer_timeout':routingRefused(error)?'writer_provider_refused':isResearchCreditError(error)?'writer_credit_blocked':'writer_generation_failed',claim:'',sentence:0,facts:[]}])
        // The writer makes no further request after a refusal (the answer is assembled from the gathered facts); count it.
        if(routingRefused(error)||isResearchCreditError(error))console.log(JSON.stringify({kind:'research_provider_refused',stage:'writer',reason:'provider_refused',count:1}))
        if(isResearchCreditError(error)){credits.exhaust();receipt=0;stats.usageUnknown=false;if(turn)Object.assign(turn,{input:0,output:0,cost_usd:0})}
        return fallback()
      }finally{
        if(turn)turn.ms=Date.now()-started
        clearTimeout(timer);signal?.removeEventListener('abort',abort)
        const cleanup=reservation.settle(receipt).catch(()=>{})
        if(options.cleanup)options.cleanup(cleanup)
        else await cleanup
        stats.cachedByTurn=stats.turns?.map(t=>t.cached_input);options.onUsage?.(stats)
      }
    }
    return fallback()
  }
}
