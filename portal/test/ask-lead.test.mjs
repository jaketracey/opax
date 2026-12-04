// Ask answers lead with the model's answer, not the record's preamble (13 Nov 2026). Stored payloads from local evals
// (fixtures/ask-lead-payloads.json), recomposed as the writer hands them over: record prose first, then the model's
// points. No model calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'

const built=await build({stdin:{contents:"export {attributeSpokenFindings,ACCOUNTABILITY_QUESTION,leadWithAuthority,leadWithModelAnswer,restatesOpening} from './src/research-answer-shape';export {sentenceParts} from './src/research-claim-audit.mjs'",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'))
const stored=JSON.parse(readFileSync(new URL('./fixtures/ask-lead-payloads.json',import.meta.url),'utf8'))

// Lines of a stored answer with their citations, in code points.
const linesOf=payload=>{
  const out=[]
  for(const m of payload.answer.matchAll(/[^\n]+/g)){
    const a=Array.from(payload.answer.slice(0,m.index)).length,b=a+Array.from(m[0]).length
    const cites=Object.entries(payload.citations).flatMap(([id,ranges])=>ranges.filter(([x,y])=>x<b&&y>a).map(([x,y])=>[id,[x-a,y-a]]))
    out.push({text:m[0],cites})
  }
  return out
}
const join=lines=>{
  let answer='';const citations={}
  for(const line of lines){if(answer)answer+='\n\n';const offset=Array.from(answer).length;answer+=line.text;for(const [id,[a,b]] of line.cites)(citations[id]??=[]).push([offset+a,offset+b])}
  return {answer,citations}
}
// The composition before leading: the record writer's lines, then the model's points in the model's order.
const recompose=(id,pointLines)=>{
  const fixture=stored[id],lines=linesOf(fixture),points=pointLines.map(i=>lines[i]),record=lines.filter((_,i)=>!pointLines.includes(i))
  const composed=join([...record,...points]),own=join(points)
  return {question:fixture.question,payload:{...composed,sources:fixture.sources},points:{answer:own.answer.replace(/\n\n/g,'\n'),citations:{}}}
}
const sentences=answer=>api.sentenceParts(answer).map(p=>p.text)
const cited=(out,id)=>out.citations[id].map(([a,b])=>Array.from(out.answer).slice(a,b).join(''))

test('robodebt: the first sentence names a person the Commission made findings about; its dates appear once',()=>{
  // Line 0 is the model's uncited Royal Commission point; lines 4 to 8 are its cited speech points.
  const {question,payload,points}=recompose('event-01',[0,4,5,6,7,8])
  const out=api.leadWithModelAnswer(payload,points,question)
  const [first]=sentences(out.answer)
  assert.match(first,/Scott Morrison|Alan Tudge|Stuart Robert/,first)
  for(const date of ['18 August 2022','7 July 2023'])assert.equal(out.answer.split(date).length-1,1,date)
  assert.equal(out.answer.split('Catherine Holmes').length-1,1,'the commissioner is named once')
  // The finding on Tudge and Robert continues the Shorten line it depends on.
  assert.match(out.answer,/^Bill Shorten told the House[^\n]+\n\nThe same speech records/)
  // The Commission's details follow as context, before the other speakers.
  const at=s=>out.answer.indexOf(s)
  assert.ok(at('The same speech')<at('The Royal Commission into the Robodebt Scheme, established')&&at('The Royal Commission into the Robodebt Scheme, established')<at('Kate Thwaites'))
  // Citations move with their text.
  assert.match(cited(out,'speech-1551678/t/body/0-2979')[0],/^Bill Shorten told the House on 1 August 2023/)
  assert.match(cited(out,'fact-3/t/body/0')[0],/^The Royal Commission into the Robodebt Scheme, established by Letters Patent/)
  assert.match(cited(out,'speech-1553201/t/body/0-646')[0],/^Kate Thwaites told the House/)
})

test('identity: the opening does not restate who the person is; the record figures stay cited',()=>{
  const {question,payload,points}=recompose('identity-05',[0,8])
  const out=api.leadWithModelAnswer(payload,points,question)
  const [first,second]=sentences(out.answer)
  assert.match(first,/^Jacinta Allan is the Victorian Premier and member for Bendigo East/)
  assert.equal(api.restatesOpening(first,second),false,second)
  assert.doesNotMatch(second,/^Jacinta Allan is\b/)
  assert.match(second,/Labor/,'what the record sentence adds is kept')
  assert.match(cited(out,'fact-3/t/body/0')[0],/691 speeches/)
  assert.match(cited(out,'speech-857828/t/body/15-499')[0],/^Jacinta Allan is the Victorian Premier/)
})

test('restatement is read only from the subject and its description',()=>{
  assert.equal(api.restatesOpening('Jacinta Allan is the Victorian Premier.','Jacinta Allan is a Victorian Labor politician who represents Bendigo East.'),true)
  assert.equal(api.restatesOpening('Jacinta Allan is the Victorian Premier.','Jacinta Allan told the House about treaty.'),false)
  assert.equal(api.restatesOpening('Jacinta Allan is the Victorian Premier.','Tim Pallas is the Treasurer.'),false)
})

test('without an inquiry in the record, the model’s first point leads whatever it names',()=>{
  const record='- Example Holdings Pty Ltd was paid $2,000,000 for the land in 2018.'
  const points='- Pat Example told the House the purchase was approved by a deputy secretary.\n- Sam Sample told the Senate the price was ten times the land\'s value.'
  const answer=record+'\n'+points
  const out=api.leadWithModelAnswer({answer,citations:{'fact-1/t/body/0':[[2,Array.from(record).length]]}},{answer:points,citations:{}},'Who was responsible for the land purchase?')
  assert.match(out.answer,/^- Pat Example told the House/)
})

test('a money question keeps its calculated lead',()=>{
  const record='Example Holdings Pty Ltd gave the most to the Labor Party, $1,250,000 across 2022-23 and 2023-24.\n- Sample Group gave $640,000.'
  const point='Taylor Example told the House on 3 May 2024 that donations from developers should be capped.'
  const answer=record+'\n'+point,shift=Array.from(record).length+1
  const payload={answer,citations:{'fact-1/t/body/0':[[0,Array.from(record).length]],'speech-7/t/body/0':[[shift,shift+Array.from(point).length]]},sources:[]}
  const out=api.leadWithModelAnswer(payload,{answer:point,citations:{}},'Who gave the most money to the Labor Party?')
  assert.equal(out,payload)
  assert.match(out.answer,/^Example Holdings Pty Ltd gave the most/)
  const count=api.leadWithModelAnswer(payload,{answer:point,citations:{}},'How many speeches mentioned donations?')
  assert.equal(count.answer,answer)
})

test('a what question still leads with the model’s first point, then the record prose, then its other points',()=>{
  const record='- The review reported on 30 November 2021 with 28 recommendations.'
  const points='- The review found one in three staff had been sexually harassed.\n- Pat Example said the recommendations should all be adopted.'
  const answer=record+'\n'+points,shift=Array.from(record).length+1
  const out=api.leadWithModelAnswer({answer,citations:{'fact-1/t/body/0':[[2,Array.from(record).length]],'speech-2/t/body/0':[[shift+68,shift+Array.from(points).length]]}},{answer:points,citations:{}},'What did the 2021 Parliament House workplace review find?')
  assert.equal(out.answer,'- The review found one in three staff had been sexually harassed.\n\n- The review reported on 30 November 2021 with 28 recommendations.\n\n- Pat Example said the recommendations should all be adopted.')
  assert.match(cited(out,'speech-2/t/body/0')[0],/^Pat Example said/)
})

test('robodebt, second run: the model point reporting the Royal Commission leads, not another body clearing someone; the restated inquiry goes',()=>{
  // As composed: the writer's record prose (with one passage line inside it), then the model's points.
  const fixture=stored['event-01-run2'],lines=linesOf(fixture)
  const payload={...join(lines),sources:fixture.sources},points={answer:lines.slice(4).map(l=>l.text).join('\n'),citations:{}}
  const out=api.leadWithModelAnswer(payload,points,fixture.question)
  const [first]=sentences(out.answer)
  assert.match(first,/^Mark Dreyfus told the House on 10 October 2024 that the royal commission concluded the former Liberal government's scheme/,first)
  assert.doesNotMatch(first,/National Anti-Corruption Commission|cleared/)
  for(const date of ['18 August 2022','7 July 2023'])assert.equal(out.answer.split(date).length-1,1,date)
  assert.doesNotMatch(out.answer,/was the inquiry that established responsibility/)
  assert.match(out.answer,/Zali Steggall told the House/,'the other body\'s finding stays, after the answer')
  assert.match(cited(out,'fact-22/t/body/0')[0],/^The Royal Commission into the Robodebt Scheme was established by Letters Patent/)
  assert.match(cited(out,'speech-1594111/t/body/0-648')[0],/^Mark Dreyfus told the House/)
})

test('robodebt, third run: "The commission was established …" restates the record opening; a Royal Commission point leads',()=>{
  // Line 0 is the model's uncited point; lines 1 to 6 are the writer's record prose; lines 7 to 12 are the model's points.
  const {question,payload,points}=recompose('event-01-run3',[0,7,8,9,10,11,12])
  const out=api.leadWithModelAnswer(payload,points,question)
  const [first]=sentences(out.answer)
  assert.match(first,/^The royal commission described robodebt as a crude and cruel mechanism/,first)
  assert.doesNotMatch(first,/National Anti-Corruption Commission|NACC|cleared/)
  for(const date of ['18 August 2022','7 July 2023'])assert.equal(out.answer.split(date).length-1,1,date)
  assert.doesNotMatch(out.answer,/^The commission was established/m)
  assert.match(cited(out,'fact-4/t/body/0')[0],/^The Royal Commission into the Robodebt Scheme was established/)
})

test('an inquiry opening is recognised by name or as "the commission"; a finding it reports is not a restatement',()=>{
  const record='The Royal Commission into the Example Scheme was established on 1 March 2022.'
  const points='The commission was established by Letters Patent on 1 March 2022.\nTaylor Example told the House the Example Integrity Commission cleared the minister.\nThe royal commission found the scheme unlawful.'
  const answer=record+'\n'+points
  const out=api.leadWithModelAnswer({answer,citations:{'fact-1/t/body/0':[[0,Array.from(record).length]]}},{answer:points,citations:{}},'Who was responsible for the Example Scheme?')
  assert.equal(out.answer,'The royal commission found the scheme unlawful.\n\nThe Royal Commission into the Example Scheme was established on 1 March 2022.\n\nTaylor Example told the House the Example Integrity Commission cleared the minister.')
})

// Accountability questions (13 Nov 2026): the fourth stored robodebt run opened on Bill Shorten's claim in the House,
// ahead of the Commission's finding two lines later. A finding or an official record leads; nothing else moves.
test('robodebt, fourth run: the Commission\'s finding leads, not a member\'s claim in the House; every line and citation is kept',()=>{
  const fixture=stored['event-01-run4'],payload={answer:fixture.answer,citations:fixture.citations,sources:fixture.sources}
  assert.match(fixture.answer,/^Bill Shorten told the House/)
  const out=api.leadWithAuthority(payload,fixture.question)
  assert.match(out.answer,/^The commission found the scheme was "a crude and cruel mechanism, neither fair nor legal"/)
  assert.match(out.answer,/\n\nBill Shorten told the House that hearings/,'the member\'s claim stays, after the finding')
  const lines=s=>s.split(/\n+/).sort()
  assert.deepEqual(lines(out.answer),lines(fixture.answer),'no line is added, dropped or reworded')
  for(const [id,ranges] of Object.entries(fixture.citations))
    assert.deepEqual(cited(out,id).sort(),ranges.map(([a,b])=>Array.from(fixture.answer).slice(a,b).join('')).sort(),id)
  assert.match(cited(out,'speech-1514430/t/body/0-649')[0],/^Catryna Bilyk told the Senate/)
})

test('accountability lead: who is to blame and who decided read the same way; other questions and other leads are left alone',()=>{
  const at=(answer,ranges)=>({answer,citations:ranges,sources:[{resource:'speech-1',kind:'speech',speaker:'Pat Example'},{resource:'fact-1',kind:'record',title:'Example Inquiry report'}]})
  const answer='Pat Example told the House the minister signed it off.\n\nThe inquiry found the department ignored legal advice.',claim=[[0,55]]
  const payload=at(answer,{'speech-1/t/body/0':claim})
  for(const q of ['Who was responsible for the Example scheme?','Who is to blame for the Example scheme?','Who decided to start the Example scheme?','Who approved the Example grants?'])
    assert.match(api.leadWithAuthority(payload,q).answer,/^The inquiry found/,q)
  // Not an accountability question: the order is the model's.
  for(const q of ['What did the Example inquiry find?','Who is Pat Example?'])assert.equal(api.leadWithAuthority(payload,q),payload,q)
  // A member relaying a finding is still a member's claim; with no finding or official record to lead, nothing moves.
  const relayed=at('Pat Example told the House the inquiry found the minister misled Cabinet.\n\nSam Sample said the scheme was cruel.',{'speech-1/t/body/0':[[0,73]]})
  assert.equal(api.leadWithAuthority(relayed,'Who was responsible for the Example scheme?'),relayed)
  // An official record leads when no line reports a finding; an anaphoric line never leads.
  const text='Pat Example told the House the minister signed it off.\nThat report was tabled in 2021.\nThe Example Inquiry report names the department as the scheme\'s owner.',from=text.indexOf('The Example')
  const record=at(text,{'speech-1/t/body/0':[[0,55]],'fact-1/t/body/0':[[from,text.length]]})
  const led=api.leadWithAuthority(record,'Who was responsible for the Example scheme?')
  assert.equal(led.answer,'The Example Inquiry report names the department as the scheme\'s owner.\nPat Example told the House the minister signed it off.\nThat report was tabled in 2021.')
  assert.deepEqual(cited(led,'fact-1/t/body/0'),['The Example Inquiry report names the department as the scheme\'s owner.'])
  // A lead that is not a member's claim stays first, even when a finding follows.
  const own=at('Example Minister approved the scheme in 2015.\nThe inquiry found the scheme unlawful.',{})
  assert.equal(api.leadWithAuthority(own,'Who was responsible for the Example scheme?'),own)
})

// Round 2 (13 Nov 2026, live after #344): the answer opened on the Commission's establishment and report dates, then
// its commissioner and counts; its conclusion came at line 6, in Mark Dreyfus's words. A finding beats a metadata line.
test('robodebt, live r100: a metadata line about the Commission gives way to its conclusion; nothing else moves',()=>{
  const fixture=stored['event-01-live-r100'],payload={answer:fixture.answer,citations:fixture.citations,sources:fixture.sources}
  assert.match(fixture.answer,/^The Royal Commission into the Robodebt Scheme was established by Letters Patent/)
  const out=api.leadWithAuthority(payload,fixture.question),[first]=out.answer.split('\n')
  assert.match(first,/^Mark Dreyfus told the House the royal commission concluded the former Liberal government's robodebt scheme was a crude and cruel mechanism/)
  for(const metadata of [/established by Letters Patent/,/names Catherine Holmes/,/make 57 recommendations/])assert.doesNotMatch(first,metadata)
  const lines=s=>s.split(/\n+/).sort()
  assert.deepEqual(lines(out.answer),lines(fixture.answer),'no line is added, dropped or reworded')
  for(const [id,ranges] of Object.entries(fixture.citations))
    assert.deepEqual(cited(out,id).sort(),ranges.map(([a,b])=>Array.from(fixture.answer).slice(a,b).join('')).sort(),id)
})

test('a finding beats a metadata line; the body as subject beats a member reporting it; the asked subject comes first',()=>{
  const q='Who was responsible for the Example scheme?'
  const sources=[{resource:'fact-1',kind:'record',title:'Royal Commission into the Example Scheme'},{resource:'fact-2',kind:'record',title:'Sample Integrity Commission report'},{resource:'speech-1',kind:'speech',speaker:'Pat Example'}]
  const at=(text,cites)=>{const lines=text.split('\n'),citations={};let offset=0;lines.forEach((l,i)=>{if(cites[i])(citations[cites[i]]??=[]).push([offset,offset+Array.from(l).length]);offset+=Array.from(l).length+1});return {answer:text,citations,sources}}
  const meta='The Royal Commission into the Example Scheme was established on 1 March 2022 and its final report is dated 7 July 2023.'
  const relayed='Pat Example told the House the royal commission concluded the scheme was unlawful.'
  const other='The Sample Integrity Commission found two officials engaged in corrupt conduct.'
  const own='The Royal Commission found the Example scheme was approved by Cabinet without the change in law it needed.'
  const lead=(text,cites)=>api.leadWithAuthority(at(text,cites),q).answer.split('\n')[0]
  assert.equal(lead([meta,relayed,own].join('\n'),['fact-1/t/body/0','speech-1/t/body/0','fact-1/t/body/0']),own)
  assert.equal(lead([meta,relayed].join('\n'),['fact-1/t/body/0','speech-1/t/body/0']),relayed,'no finding with the body as subject: the member reporting it')
  assert.equal(lead([meta,other,own].join('\n'),['fact-1/t/body/0','fact-2/t/body/0','fact-1/t/body/0']),own,'the finding about what was asked')
  assert.equal(lead([meta,other].join('\n'),['fact-1/t/body/0','fact-2/t/body/0']),other,'another body\'s finding still beats metadata')
  // An uncited restatement of the inquiry's dates is metadata too.
  assert.equal(lead(['The commission was established by Letters Patent on 1 March 2022.',own].join('\n'),[undefined,'fact-1/t/body/0']),own)
  // With no finding, a metadata line stays first; a direct uncited answer is never displaced.
  const plain=at([meta,'Sam Sample said the scheme was cruel.'].join('\n'),['fact-1/t/body/0'])
  assert.equal(api.leadWithAuthority(plain,q),plain)
  const direct=at(['Example Minister approved the scheme in 2015.',own].join('\n'),[undefined,'fact-1/t/body/0'])
  assert.equal(api.leadWithAuthority(direct,q),direct)
})

// A line about what the records hold is OPAX's statement: it is never put in a member's mouth (4 Dec 2026). A gap line
// is known by its records subject or object; every other finding, negated or paraphrased, is attributed as before.
// Invented member; each probe cites her one speech.
const gapSpeech={resource:'speech-910041',kind:'speech',speaker:'Morgan Tavish',date:'2024-11-12',chamber:'senate',title:'Morgan Tavish — ADJOURNMENT — 2024-11-12',snippet:'The cost blew out by 40 per cent to $2.3 billion, and the royal commission found no evidence of fraud among contractors.'}
const citeOne=(text,speech=gapSpeech)=>({answer:'- '+text,citations:{[speech.resource+'/t/body/0-90']:[[2,2+Array.from(text).length]]},sources:[speech]})
test('a line about the records themselves is left as written, never attributed to the cited speaker',()=>{
  for(const gap of [
    'The Department of Health annual report itself does not appear in the record, no passage quoting its waiting-times statements was found.',
    'The annual report is not among the records held, and searches returned no committee finding on waiting times.',
    'No report by the Auditor-General on this subject was found in the records searched.',
    'The committee report was not found.',
    'The records don\'t show what the inquiry concluded.',
    'The records don’t show what the inquiry concluded.',
    'The records searched contain no committee report that found wrongdoing.',
    'OPAX does not have the report in which the Ombudsman reported that finding.',
    'The Ombudsman report that found the breach isn\'t in OPAX\'s holdings.',
    'The review that found the overspend is missing from this collection.',
    'The committee report that found the failure lies outside the records.',
    'The Ombudsman report itself is absent, only speeches that described it were found.',
    'The records are silent on what the review concluded.',
    'The records hold nothing on what the committee found.',
    'The sources include no report that found a breach.',
    'The passages do not show what the tribunal determined.',
  ]){const out=api.attributeSpokenFindings(citeOne(gap));assert.equal(out.answer,'- '+gap,gap);assert.doesNotMatch(out.answer,/Morgan Tavish/)}
})
test('negated, short and paraphrased findings keep their attribution: only a records line is exempt',()=>{
  const bare={...gapSpeech,snippet:undefined}
  for(const [finding,speech] of [
    ['The Ombudsman found the department did not hold records of 400 complaints.',gapSpeech],
    ['The inquiry found no one at the agency was held to account.',gapSpeech],
    ['The review found services were not available in remote towns.',gapSpeech],
    ['The review found services were not available in remote towns.',bare],
    ['The court held that the minister could not lawfully include the levy.',gapSpeech],
    ['The royal commission found no evidence of fraud among contractors.',gapSpeech],
    ['The Ombudsman found costs rose 40 per cent to $2.3 billion.',gapSpeech],
    ['The ANAO found the cost rose 40 per cent.',gapSpeech],
    ['The review found spending had ballooned well past its estimate.',gapSpeech],
    ['The Ombudsman found the department\'s records did not show who approved the payment.',gapSpeech],
    // A body's finding that mentions a record, a collection, an index or a missing document is still its finding.
    ['The court found no error in the record.',gapSpeech],
    ['The review found no bias in the collection of the data.',gapSpeech],
    ['The Auditor-General found the payments were not entered in the index of contracts.',gapSpeech],
    ['The commission found no minister was named in the records.',gapSpeech],
    ['The ANAO found 400 complaints were missing from the records.',gapSpeech],
    ['The inquiry found the document was missing.',gapSpeech],
    ['The court ruled the document was not held by the agency.',gapSpeech],
    ['The Ombudsman found the transcript was not retrieved before the decision was made.',gapSpeech],
    ['The court found the judge relied on material outside the record.',gapSpeech],
  ]){
    const out=api.attributeSpokenFindings(citeOne(finding,speech)).answer
    assert.equal(out,'- Morgan Tavish told the Senate on 12 November 2024 that the'+finding.slice(3),finding)
  }
})
test('attribution folds apostrophes in the speaker\'s surname and lower-cases a plain opening word',()=>{
  // A line already naming the speaker is left alone, whichever apostrophe either side uses. Invented member.
  const curly={...gapSpeech,resource:'speech-910042',speaker:'Bryn O’Calloway'}
  for(const line of ['The Ombudsman found O\'Calloway misled the committee.','The Ombudsman found O’Calloway misled the committee.'])
    assert.equal(api.attributeSpokenFindings(citeOne(line,curly)).answer,'- '+line,line)
  assert.equal(api.attributeSpokenFindings(citeOne('There is a report that found the tender was flawed.')).answer,'- Morgan Tavish told the Senate on 12 November 2024 that there is a report that found the tender was flawed.')
  assert.equal(api.attributeSpokenFindings(citeOne('What the inquiry found was a pattern of late payments.')).answer,'- Morgan Tavish told the Senate on 12 November 2024 that what the inquiry found was a pattern of late payments.')
})

// A body's finding cited only to one member's speech is that member's claim (BACKLOG A39). Invented members and bodies.
test('a finding resting only on one speech is attributed to its speaker, chamber and date; record findings stay',()=>{
  const speech={resource:'speech-910031',kind:'speech',speaker:'Rowan Ellery',date:'2026-02-04',chamber:'senate',title:'Rowan Ellery — STATEMENTS — 2026-02-04'}
  const report={resource:'fact-2',kind:'record',title:'Inquiry into Example Ports, report, page 12 [finding]'}
  const answer='- The Ombudsman found the port authority ignored four complaints.\n- The inquiry found the tender was not assessed on merit.\n- Rowan Ellery said the Ombudsman found the board was misled.'
  const lines=answer.split('\n'),at=i=>Array.from(lines.slice(0,i).join('\n')).length+(i?1:0),span=i=>[at(i)+2,at(i)+Array.from(lines[i]).length]
  const out=api.attributeSpokenFindings({answer,citations:{'speech-910031/t/body/0-90':[span(0),span(2)],'fact-2/t/body/0':[span(1)]},sources:[speech,report]})
  const [first,second,third]=out.answer.split('\n')
  assert.equal(first,'- Rowan Ellery told the Senate on 4 February 2026 that the Ombudsman found the port authority ignored four complaints.')
  assert.equal(second,lines[1],'a finding cited to the record stays the body\'s finding')
  assert.equal(third,lines[2],'a line already naming its speaker stays')
  // The citation covers the whole attributed line.
  const [[a,b]]=out.citations['speech-910031/t/body/0-90'],chars=Array.from(out.answer)
  assert.equal(chars.slice(a,b).join(''),first.slice(2))
  assert.match(chars.slice(...out.citations['fact-2/t/body/0'][0]).join(''),/^The inquiry found/)
  // Two speakers, or a passage with no recorded speaker, leave the line as written.
  const two=api.attributeSpokenFindings({answer:lines[0],citations:{'speech-910031/t/body/0-9':[[2,40]],'speech-910032/t/body/0-9':[[40,60]]},sources:[speech,{...speech,resource:'speech-910032',speaker:'Dana Whitlow'}]})
  assert.equal(two.answer,lines[0])
  const unnamed=api.attributeSpokenFindings({answer:lines[0],citations:{'speech-910031/t/body/0-9':[[2,40]]},sources:[{...speech,speaker:undefined}]})
  assert.equal(unnamed.answer,lines[0])
  assert.match('who was held accountable for the port tender',api.ACCOUNTABILITY_QUESTION)
})
