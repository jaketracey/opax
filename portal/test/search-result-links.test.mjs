import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const source=app.slice(app.indexOf('function searchResultHref'),app.indexOf('/**\n * A small format menu'));
const downloads=[],outcomes=[];
const context={URL,siteUrl:p=>'https://opax.com.au'+p,safeUrl:u=>typeof u==='string'&&/^https?:\/\//.test(u)?u:null,corpusVersion:()=> 'test',
 download:(name,mime,text)=>downloads.push({name,mime,text}),trackOutcome:(name,props)=>outcomes.push({name,props}),
 splitName:()=>({}),localISODate:()=> '2026-12-22'};
runInNewContext(source,context);
test('the export menu writes one file per chosen format and ignores anything else',()=>{
 const rows=[{slug:'speech-1',kind:'speech',title:'A speech',href:'/doc/speech-1'}];
 context.exportSources('csv',rows,['# question: test'],'opax-ask-sources');
 context.exportSources('bibtex',rows,[],'opax-ask-sources');
 context.exportSources('ris',rows,[],'opax-search');
 context.exportSources('pdf',rows,[],'opax-search');
 context.exportSources('csv',[],[],'opax-search');
 assert.deepEqual(downloads.map(d=>d.name),['opax-ask-sources.csv','opax-ask-sources.bib','opax-search.ris']);
 assert.match(downloads[0].text,/^# question: test/m);assert.match(downloads[1].text,/@misc\{opax-speech-1,/);assert.match(downloads[2].text,/UR  - https:\/\/opax.com.au\/doc\/speech-1/);
 assert.deepEqual(outcomes.map(o=>o.props.format),['csv','bibtex','ris']);
});
test('a machine-written excerpt, its OPAX page and the publisher document stay distinct in each format',()=>{
 const link='https://opax.com.au/bill/au-federal-s1234', publisher='https://example.org/original';
 const rows=[{slug:'bill-au-federal-s1234',kind:'bill',title:'Public Contracts Bill 2026',href:link,url:link,
  snippet:'The bill would require publication.',sourceUrl:publisher,excerpt_label:'Machine-written bill summary',machine:true},
  {slug:'speech-1',kind:'speech',title:'Contracts',href:'/doc/speech-1',url:'https://opax.com.au/doc/speech-1'}];
 for(const format of ['csv','bibtex','ris']){
  context.exportSources(format,rows,[],'opax-ask-sources');
  const {text}=downloads.at(-1);
  assert.ok(text.includes(link)&&text.includes(publisher));
  assert.doesNotMatch(text,/official record: https:\/\/opax\.com\.au/i);
  assert.equal(text.match(/Machine-written bill summary/g)?.length,1);
  if(format==='csv')assert.ok(text.includes([link,publisher,'Machine-written bill summary','true'].join(',')));
 }
});
test('BibTeX handles missing or repeated slugs without renaming the linked records',()=>{
 const rows=[{resource:'fact-2',href:'/bill/a'},{resource:'fact-3',href:'/bill/b'},{slug:'speech-2'},{slug:'speech-2'}];
 context.exportSources('bibtex',rows,[],'opax-ask-sources');
 const {text}=downloads.at(-1);
 assert.deepEqual([...text.matchAll(/@misc\{opax-([^,]+),/g)].map(m=>m[1]),['fact-2','fact-3','speech-2','speech-2-2']);
 assert.equal(text.match(/\/doc\/speech-2\}/g)?.length,2);
});
test('financial result links stay on the current site while exports use canonical URLs',()=>{
 const row={href:'/subject/supplier/s-123?contract=CN42',kind:'contract',slug:'catalog-42',title:'Contract award'};
 assert.equal(context.searchResultHref(row),row.href);
 assert.equal(context.searchResultUrl(row),'https://opax.com.au'+row.href);
 const csv=context.sourcesCSV([row],[]);assert.match(csv,/https:\/\/opax.com.au\/subject\/supplier\/s-123\?contract=CN42/);assert.doesNotMatch(csv,/\/doc\/catalog/);
});
test('the CSV export says which rows carry model-written text, in a machine_written column',()=>{
 const rows=[{slug:'catalog-7',href:'/bill/example-1',kind:'bill',title:'Example Reporting Amendment Bill 2026',snippet:'Before the Senate. Moves the reporting date.',machine:true},
  {slug:'catalog-8',href:'/bill/example-2',kind:'bill',title:'Example Customs Bill 2026',snippet:'Before the House.'},
  {slug:'speech-42',kind:'speech',title:'Alex Example: Budget',speaker:'Alex Example',snippet:'The papers show the figure.',machine:'true'}];
 const lines=context.sourcesCSV(rows,[]).trimEnd().split('\n').filter(line=>!line.startsWith('#'));
 assert.equal(lines[0],'slug,kind,title,speaker,party,state,date,score,snippet,opax_url,source_url,excerpt_label,machine_written');
 // The new column is last, so a reader of the old columns by position is undisturbed; only the flag itself counts.
 assert.deepEqual(lines.slice(1).map(line=>line.split(',').at(-1)),['true','false','false']);
 assert.equal(lines.length,4);
 for(const line of lines) assert.equal(line.split(',').length,13,line);
});
test('official external links retain their origin and unsafe links are rejected',()=>{
 assert.equal(context.searchResultHref({href:'https://foreigninfluence.ag.gov.au/Profile/42'}),'https://foreigninfluence.ag.gov.au/Profile/42');
 assert.equal(context.searchResultHref({href:'javascript:alert(1)',slug:'speech-42'}),'/doc/speech-42');
 assert.equal(context.searchResultHref({href:'//evil.example',slug:'speech-42'}),'/doc/speech-42');
});
test('financial exports escape source text and spreadsheet formulas',()=>{
 const csv=context.sourcesCSV([{slug:'catalog-1',href:'/money',kind:'receipt',title:'=HYPERLINK("bad")',snippet:'one,two\nthree'}],[]);
 assert.match(csv,/'=HYPERLINK/);assert.match(csv,/"one,two\nthree"/);
});

test('search and Ask downloads retain publisher URLs and exact page anchors beside the OPAX record', () => {
  const page = 'https://agency.gov.au/report.pdf#page=51';
  const record = 'https://opax.com.au/report/example';
  const rows = [
    { kind: 'report', slug: 'example', title: 'Report', href: '/report/example', source_url: page, citation: { url: page, page: 51 } },
    { kind: 'speech', slug: 'speech-1', href: '/doc/speech-1', url: 'https://opax.com.au/doc/speech-1',
      source_url: 'https://parliament.example/sitting', excerpt_label: 'Excerpt only' },
  ];
  for (const format of ['csv', 'bibtex', 'ris']) {
    context.exportSources(format, rows, [], 'opax-search');
    const { text } = downloads.at(-1);
    // Compare whole fields in order so an OPAX URL or a source nested inside
    // another URL cannot count as a match. Neither CSV fixture needs quoting.
    const lines = text.trimEnd().split('\n');
    let urls;
    if (format === 'csv') {
      const [header, ...records] = lines.filter(line => !line.startsWith('#'));
      const fields = header.split(',');
      urls = records.flatMap(line => ['opax_url', 'source_url'].map(field => line.split(',')[fields.indexOf(field)]));
    } else if (format === 'bibtex') {
      urls = [...text.matchAll(/^  (?:url|note) = \{(?:Source: )?([^{}\n]+)\},?$/gm)].map(match => match[1]);
    } else {
      urls = [...text.matchAll(/^(?:UR  - |N1  - Via OPAX corpus vtest; Source: )(.+)$/gm)].map(match => match[1]);
    }
    assert.deepEqual(urls, [record, page, 'https://opax.com.au/doc/speech-1', 'https://parliament.example/sitting']);
  }
});

test('explicit source choices survive and a missing or unsafe source never becomes a publisher', () => {
  const url = 'https://agency.gov.au/index';
  const sourceUrl = 'https://agency.gov.au/original';
  assert.equal(context.exportReference({ sourceUrl, source_url: url }).sourceUrl, sourceUrl);
  assert.equal(context.exportReference({ sourceUrl: '', url }).sourceUrl, '');
  assert.equal(context.exportReference({ citation: { url } }).sourceUrl, url);
  for (const source_url of ['https://opax.com.au/doc/1', 'https://www.opax.com.au:443/report/x', 'javascript:x', '/report/x', 'https://', 'https://user@example.org']) {
    const row = context.exportReference({ source_url });
    assert.equal(row.sourceUrl, '');
    assert.equal(row.citationNote, '');
  }
});
