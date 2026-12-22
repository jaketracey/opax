import { asksForProposals } from './ask-answer-grain.ts'

/** Interpret common record-word spelling slips consistently, without changing quoted source titles. */
export const recordIntentText = (question: string): string => question.toLowerCase()
  .replace(/\b(?:bils|bilks)\b/g, 'bills').replace(/\bdivisoons?\b/g, word => word.endsWith('s') ? 'divisions' : 'division')
  .replace(/\bintroducd\b/g, 'introduced').replace(/\bdruing\b/g, 'during')

export function billIntroductionListQuestion(question: string): boolean {
  const q = recordIntentText(question)
  const target = /\b(?:which|what|list|name|show)\s+(?:(?:were|was|are|me)\s+)?(?:(?:all|the|new|federal|commonwealth)\s+){0,4}(?:bills?|legislation)\b/.test(q)
  return target && /\b(?:introduc\w*|came in|come in)\b/.test(q)
}
export function recordCountKind(question: string): 'bills' | 'divisions' | undefined {
  const q = recordIntentText(question)
  if (/\b(?:divisions?|votes?)\b/.test(q) && (isRecordCountQuestion(q) || /\bbill\b.+\bdivisions?\s*[?.!]*$/.test(q))) return 'divisions'
  if (/\b(?:bills?|legislation)\b/.test(q) && (isRecordCountQuestion(q) || billIntroductionListQuestion(q))) return 'bills'
}

/** Record counts and comparisons do not ask for a documented political stance. */
export function isRecordCountQuestion(question: string): boolean {
  question = recordIntentText(question)
  const records='(?:speech(?:es|se)?|divisions?|bills?|grants?|contracts?|receipts?)'
  const modifiers='(?:(?:all|the|new|federal|Commonwealth|parliamentary|chamber|Senate|House|labelled|recorded|published)\\s+){0,4}'
  if (/\b(?:show|give|find|read|quote)\b.{0,20}\bmore\s+speech/i.test(question)) return false
  return new RegExp(`\\b(?:how many|number of|counts?(?: of)?|total(?: (?:number|value) of)?|more|fewer|most|least|fewest)\\s+${modifiers}${records}\\b`,'i').test(question) ||
    /\b(?:speech|division|bill|grant|contract|receipt) counts?\b/i.test(question)
}

/** Decline clear requests outside the public record before topic retrieval can
 * turn an incidental Hansard mention into medical advice or a sports result.
 * Any word that ties the question to government, parliament or a public record
 * (an inquiry, a bid, a grant, a department) sends it to research instead. */
export function offScopeQuestion(question: string): boolean {
  const q = question.toLowerCase()
  const publicRecord = /\b(?:parliament(?:ary)?|hansard|senat(?:e|or|ors)|mps?|members?|ministers?|minist(?:ry|ries|erial)|premiers?|treasurers?|cabinet|government|governments|opposition|politic\w*|part(?:y|ies)|bills?|legislation|laws?|acts?|regulations?|votes?|voted|funding|funded|spending|spent|grants?|contracts?|tenders?|procurement|budgets?|tax(?:es|payers?)?|policy|policies|positions?|propos\w*|said|debated|speeches|register|disclos\w*|donat\w*|donors?|lobby\w*|inquir(?:y|ies)|enquir(?:y|ies)|committees?|commissions?|commissioners?|bids?|reports?|reviews?|audits?|auditors?|hearings?|estimates|submissions?|departments?|agenc(?:y|ies)|authorit(?:y|ies)|councils?|regulators?|ombudsman|tribunals?|courts?|elections?|electorates?|referendums?|federal|commonwealth|public\s+(?:money|service|servants?|record|records|sector))\b/
  if (publicRecord.test(q)) return false
  const clinical = /\b(?:best|recommend\w*|should i|how (?:do|can|should) i)\b/.test(q) &&
    /\b(?:treat\w*|medicin\w*|medicat\w*|diagnos\w*|symptoms?|cure\w*)\b/.test(q)
  const sport = /\b(?:won|win|winner|score|result)\b/.test(q) &&
    /\b(?:afl|nrl|soccer|football|cricket|tennis|rugby|grand final|world cup|premiership|olympics)\b/.test(q)
  return clinical || sport
}

/** Statements about legislation are answered by Hansard, including procedural remarks. */
export function isBillSpeechQuestion(question: string): boolean {
  // Reader instructions about uncertainty do not ask for a member's words.
  question = question.replace(/\bsay\s+(?:so|if\b[^.!?]*)/gi, '')
  // A request to use both kinds of evidence shouldn't turn a question
  // about a proposal into a request for Hansard alone.
  if (asksForProposals(question) && !/\b(?:say|said|quote|only|without|not)\b/i.test(question)) {
    const instruction = question.match(/\b(?:use|using|cite|include|draw on|based on)\b[^.!?]*/i)?.[0] ?? ''
    if (/\bbill (?:summar(?:y|ies)|texts?)\b/i.test(instruction) && /\bspeech(?:es)?\b/i.test(instruction)) return false
  }
  return /\bbill\b/i.test(question) && /\b(?:say|said|think|thought|r(?:e)?ckon|speak\w*|speeches|speech|spoke|spoken|statements?|remarks?)\b/i.test(question) &&
    !/\b(?:when|who)\b.{0,180}\b(?:introduc\w*|sponsor\w*|assent|first come in)\b/i.test(question)
}
