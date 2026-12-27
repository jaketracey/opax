import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {workerFetch} from './helpers/worker-fetch.mjs';

const root='https://opax.com.au';
const record='/bill/au-federal-r7541';
const rss='/editions/rss.xml';
const bill={title:'Schools & childcare <levy>',kind:'bill',url:root+record,subject:'bill:au-federal-r7541',
  text:'Short public text',caption:'An explanation of the levy.\n\n<iframe src="https://example.com"></iframe>\n\nPhoto: Test · CC BY\n\n'+root+record,
  channel_caption:'DO NOT PRINT THE CHANNEL FIELD',operator:'OPERATOR-ONLY'};
const program={kind:'program',subject:'program:GO1043',title:'Community grants',text:'Award values, not payments.',url:root+'/money/grants?jur=federal&program=go1043'};

function journal(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  for(const name of ['0005_social_publication','0007_social_stories','0008_social_bluesky']) {
    db.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const prepare=sql=>{
    assert.match(sql,/^SELECT /);
    assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|DROP|REPLACE)\b/i);
    return {bind(...args){
      return {async all(){return {results:db.prepare(sql).all(...args)}}, async first(){return db.prepare(sql).get(...args)}}
    }};
  };
  const env={COMMUNITY_DB:{prepare}};
  const receipt=(day,channel,status='posted',id='confirmed-post-id',at=day+'T00:01:00Z')=>
    db.prepare('INSERT INTO social_deliveries(edition_date,channel,status,post_id,updated_at) VALUES(?,?,?,?,?)').run(day,channel,status,id,at);
  const insert=(day,post=bill,channel='instagram')=>{
    db.prepare('INSERT INTO social_editions VALUES(?,?,?,?)').run(day,post.subject,JSON.stringify({date:day,...post}),day+'T00:00:00Z');
    if(channel) receipt(day,channel);
  };
  return {db,env,insert,receipt,get:(path,init)=>workerFetch(path,env,init)};
}
const html=async response=>new JSDOM(await response.text(),{url:root}).window.document;
const xml=async response=>new JSDOM(await response.text(),{contentType:'application/xml'}).window.document;

test('editions require a confirmed delivery, one row across channels, with a date and permanent evidence link', async t=>{
  const {insert,receipt,get,db}=journal(t);
  insert('2025-11-10'); receipt('2025-11-10','facebook','posted','other-id','2025-11-10T00:25:00Z');
  insert('2025-10-30',program);
  const secret={...bill,title:'Internal only'};
  insert('2025-11-11',secret,null);
  for(const [i,status] of ['sending','preparing','review_required','failed'].entries()){
    const day='2025-11-'+(12+i);insert(day,secret,null);receipt(day,'x',status);
  }
  for(const [i,id] of [null,'','   '].entries()){
    const day='2025-11-'+(16+i);insert(day,secret,null);receipt(day,'x','posted',id);
  }
  insert('2025-11-19',secret,null);
  receipt('2025-11-19','facebook','posted','id','2999-01-01T01:00:00Z');
  insert('2999-01-01',secret);
  db.prepare('INSERT INTO social_editions VALUES(?,?,?,?)').run('2025-11-20','bill:bad','{','2025-11-20');
  receipt('2025-11-20','x');
  const page=await get('/editions');
  assert.equal(page.status,200);
  const doc=await html(page);
  assert.equal(doc.querySelector('link[rel=canonical]').href,root+'/editions');
  assert.equal(doc.querySelector('link[type="application/rss+xml"]').href,root+rss);
  assert.equal(doc.querySelector('footer a[href="/editions"]').textContent,'Daily editions');
  assert.equal(doc.querySelector('main h1').textContent,'Daily editions');
  assert.equal(doc.querySelector('main a[href="#edition-months"]').textContent,'Browse by month');
  assert.equal(doc.querySelector('#edition-months a').textContent,'November 2025');
  assert.deepEqual([...doc.querySelectorAll('main .ui-row-title a')].map(a=>a.href),[root+'/editions/2025-11-10',root+'/editions/2025-10-30']);
  assert.equal(doc.querySelector('main a[href^="/money/"]').href,program.url);
  assert.equal(doc.querySelector('main a[href^="/bill/"]').href,bill.url);
  assert.doesNotMatch(doc.body.textContent,/Internal only|OPERATOR-ONLY|confirmed-post-id|2999/);
  assert.doesNotMatch(doc.head.innerHTML,/Internal only|OPERATOR-ONLY/);
  assert.equal(doc.querySelector('script[src^="/app.js"], script[src^="/spa-"]'),null);
  const month=await get('/editions/2025-10');
  assert.equal(month.headers.get('x-robots-tag'),'noindex');
  const monthDoc=await html(month);
  assert.equal(monthDoc.querySelectorAll('main .ui-row-title').length,1);
  assert.equal(monthDoc.querySelector('main .ui-row-title').textContent,program.title);
  for(const day of ['2025-11-11','2025-11-14','2025-11-16','2025-11-19','2025-11-20','2025-02-29','2025-13','2999-01-01']){
    const absent=await get('/editions/'+day);
    assert.equal(absent.status,404,day);
    assert.equal(absent.headers.get('x-robots-tag'),'noindex');
    assert.doesNotMatch(await absent.text(),/Internal only|OPERATOR-ONLY/);
  }
  const feed=await get(rss);
  assert.match(feed.headers.get('content-type'),/^application\/rss\+xml/);
  const parsed=await xml(feed);
  const items=[...parsed.querySelectorAll('item')];
  assert.equal(items.length,2);
  assert.equal(items[0].querySelector('title').textContent,bill.title);
  assert.equal(items[0].querySelector('guid').textContent,root+'/editions/2025-11-10');
  assert.equal(items[0].querySelector('link').textContent,items[0].querySelector('guid').textContent);
  assert.equal(items[0].querySelector('pubDate').textContent,new Date('2025-11-10T00:01:00Z').toUTCString());
  const desc=new JSDOM(items[1].querySelector('description').textContent).window.document;
  assert.match(desc.body.textContent,/GrantConnect/);
  assert.equal(desc.querySelector('a').href,program.url);
  assert.doesNotMatch(parsed.documentElement.textContent,/Internal only|confirmed-post-id|OPERATOR-ONLY|CHANNEL FIELD|explanation of the levy|iframe|Short public text/);
});

test('the dated article preserves published qualifications, authorisation, the source and escaped copy',async t=>{
  const {insert,get}=journal(t);
  insert('2025-10-02',{...bill, caption:bill.caption+'\n\nAuthorised by Example.'});
  const day='/editions/2025-10-02';
  const response=await get(day);
  const doc=await html(response);
  assert.equal(doc.querySelector('link[rel="canonical"]').href,root+day);
  assert.equal(doc.querySelector('article h1').textContent,bill.title);
  assert.equal(doc.querySelector('article iframe'),null);
  const body=doc.querySelector('article').textContent;
  assert.match(body,/Machine-written summary/);
  assert.match(body,/Check the original record/);
  assert.match(body,/Photo: Test · CC BY/);
  assert.match(body,/Authorised by Example/);
  assert.doesNotMatch(body,/CHANNEL FIELD|OPERATOR-ONLY/);
  assert.equal(doc.querySelector('article a').href,bill.url);
  const graph=JSON.parse(doc.querySelector('#ld-page').textContent)['@graph'];
  assert.equal(graph.find(n=>n['@type']==='Article').citation,bill.url);
  assert.deepEqual(graph.find(n=>n['@type']==='BreadcrumbList').itemListElement.map(n=>n.name),['Home','Daily editions','2 October 2025']);
  const withQuery=await get(day+'?anything=secret');
  assert.equal(withQuery.headers.get('x-robots-tag'),'noindex');
  assert.equal((await html(withQuery)).querySelector('link[rel=canonical]').href,root+day);
  for(const path of [rss,day,'/editions']){
    const head=await get(path,{method:'HEAD'});
    assert.equal(head.status,200,path);
    assert.equal(await head.text(),'');
    const etag=head.headers.get('etag');
    assert.ok(etag);
    assert.equal((await get(path,{headers:{'If-None-Match':etag}})).status,304);
    const post=await get(path,{method:'POST'});
    assert.equal(post.status,405);
    assert.equal(post.headers.get('allow'),'GET, HEAD');
    assert.equal((await get(path+'/')).headers.get('location'),root+path);
  }
});

test('the public quote keeps its proof date and both speeches, while a short-only delivery cannot expose a draft caption',async t=>{
  const {insert,get}=journal(t);
  const member={kind:'politician',subject:'person:Test Member',title:'Test Member',url:root+'/subject/person/test-member',
    text:'Public short text',caption:'1 June 2025 · Proof\n“First quote.”\nhttps://opax.com.au/doc/speech-990\n\nEarlier · 2 June 2023\n“Second quote.”\nhttps://opax.com.au/doc/speech-112'};
  insert('2025-07-21',member);
  insert('2025-07-20',{...member,caption:'draft long text'},'bluesky');
  const doc=await html(await get('/editions/2025-07-21'));
  assert.deepEqual([...doc.querySelectorAll('article a[href^="/doc/"]')].map(a=>a.pathname),['/doc/speech-990','/doc/speech-112']);
  assert.equal(doc.querySelectorAll('.edition-quote blockquote').length,2);
  assert.match(doc.querySelector('article').textContent,/1 June 2025 · Proof.*“First quote.”/s);
  const short=await (await get('/editions/2025-07-20')).text();
  assert.match(short,/Public short text/);
  assert.doesNotMatch(short,/draft long text/);
});

test('the GA520888 archive and v1 reader correct the mismatched donor without rewriting the published record',async t=>{
  const {insert,get,db}=journal(t);
  const day='2026-11-18', api='/api/app/v1/edition/';
  const url=root+'/money/grants/federal/recipient/abn:78106094461?award=GA520888';
  const withdrawn='Disclosed donor: University of the Sunshine Coast, AEC annual return · 2018-19 · https://transparency.aec.gov.au/';
  const correction='We removed an incorrect donor reference because the ABNs differed.';
  const award='$5,105,000 in published grant funding for Griffith University.';
  const source='GrantConnect award GA520888, Department of Finance, CC BY 3.0 AU';
  const slide={kicker:'Grant award',title:'Griffith University',alt:withdrawn+'. '+award};
  const grant={kind:'grant',subject:'grant:GA520888',title:'GA520888: Griffith University',url,
    text:[withdrawn,url].join('\n\n'),caption:[award,'Award: GA520888',url,withdrawn].join('\n\n'),
    slides:[{...slide,type:'cover',line:withdrawn+'. '+award},{...slide,type:'number',lines:[withdrawn,'Synergy Grants']},
      {...slide,type:'source',url,rows:[withdrawn,source]}]};
  insert(day,grant);
  const snapshot=()=>db.prepare('SELECT * FROM social_editions WHERE date=?').get(day);
  const before=snapshot();
  const doc=await html(await get('/editions/'+day));
  assert.match(doc.querySelector('article').textContent,/\$5,105,000 in published grant funding for Griffith University/);
  assert.ok(doc.querySelector('article').textContent.includes(correction));
  assert.doesNotMatch(doc.documentElement.outerHTML,/Sunshine Coast|Disclosed donor/);
  assert.equal(doc.querySelector('.edition-source a').href,url.replace('abn:', 'abn%3A'));
  const feed=await xml(await get(rss));
  assert.equal(feed.querySelector('item title').textContent,'Grant · '+grant.title);
  assert.doesNotMatch(feed.documentElement.textContent,/Sunshine Coast|Disclosed donor/);
  const response=await get(api+day);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.schema_version,1);
  assert.doesNotMatch(JSON.stringify(body),/Sunshine Coast|Disclosed donor/);
  assert.equal(body.edition.text,correction+'\n\n'+url);
  assert.equal(body.edition.caption,grant.caption.replace(withdrawn,correction));
  assert.equal(body.edition.slides[0].line,award);
  assert.ok(body.edition.slides.every(s=>s.alt===award));
  assert.deepEqual(body.edition.slides[1].lines,['Synergy Grants']);
  assert.deepEqual(body.edition.slides[2].rows,[source]);
  assert.equal(body.edition.slides[2].url,url);
  assert.deepEqual((await (await get(api+'latest')).json()).edition,body.edition);
  assert.equal(response.headers.get('cache-control'),'public, max-age=300, must-revalidate');
  const etag=response.headers.get('etag');
  assert.ok(etag);
  assert.equal((await get(api+day,{headers:{'if-none-match':etag}})).status,304);
  assert.deepEqual(snapshot(),before);
  insert('2026-11-17',grant);
  assert.equal((await (await get(api+'2026-11-17')).json()).edition.caption,grant.caption);
});

test('the national map belongs to published days only, and related links follow the publication gate',async t=>{
  const {insert,get}=journal(t);
  insert('2025-10-02',bill);
  insert('2025-10-03',program);
  insert('2025-10-04',{...bill,title:'Unpublished bill'},null);
  const day=await html(await get('/editions/2025-10-02'));
  assert.ok(day.querySelector('script[type=module][src="/edition-map.js"]'));
  assert.ok(day.querySelector('link[href="/edition.css"]'));
  assert.ok(day.querySelector('aside.edition-map a[href="/money?type=receipts&receipt=donations"]'));
  assert.ok(day.querySelector('.edition-scene a[href="/money/receipts"]'));
  assert.deepEqual([...day.querySelectorAll('.edition-focus button')].map(b=>b.dataset.filter),['receipts','grants','contracts']);
  const awards=await html(await get('/editions/2025-10-03'));
  assert.equal(awards.querySelector('.edition-focus [aria-pressed="true"]').dataset.filter,'grants');
  assert.deepEqual([...day.querySelectorAll('.edition-stories a')].map(a=>a.pathname),['/editions/2025-10-03']);
  assert.doesNotMatch(day.body.textContent,/Unpublished bill/);
  for(const path of ['/editions','/editions/2025-10','/editions/2025-10-04',rss]){
    assert.doesNotMatch(await (await get(path)).text(),/edition-map\.js|edition\.css|edition-scene/);
  }
});

test('only the exact published gifts get a proportional breakdown and party controls',async t=>{
  const {insert,get}=journal(t);
  const title='Fox Group Holdings Pty Ltd';
  const lead=title+' donated $500,000 to Australian Labor Party (ALP) and $500,000 to Liberal Party of Australia in 2024–25.';
  const rows='15 May 2025 · $500,000 to Australian Labor Party (ALP)\n15 May 2025 · $500,000 to Liberal Party of Australia';
  const post={kind:'donation',title,url:root+'/subject/donor/'+encodeURIComponent(title),subject:'donation:2024-25:'+title,
    text:lead,caption:[lead,rows,'Each gift is counted once.','https://transparency.aec.gov.au/Download/AllAnnualData'].join('\n\n')};
  insert('2026-02-07',post);
  insert('2026-02-06',post,'bluesky');
  insert('2026-02-05',{...post,caption:post.caption.replace('15 May','14 May')});
  insert('2026-02-04',{...post,subject:'donation:2023-24:'+title});
  const day=await html(await get('/editions/2026-02-07'));
  assert.equal(day.querySelector('.edition-gifts h2').textContent,'$1,000,000 in 2 gifts');
  assert.deepEqual([...day.querySelectorAll('.edition-gifts rect')].map(r=>[r.getAttribute('x'),r.getAttribute('width')]),[['0','50'],['50','50']]);
  assert.deepEqual([...day.querySelectorAll('.edition-gifts li strong')].map(s=>s.textContent),['$500,000','$500,000']);
  assert.equal(day.querySelectorAll('.edition-gifts time[datetime="2025-05-15"]').length,2);
  assert.deepEqual([...day.querySelectorAll('.edition-focus button')].map(b=>b.dataset.filter),['','party:Labor','party:Liberal']);
  assert.equal(day.querySelector('.edition-source a').href,post.url);
  assert.ok(day.querySelector('article a[href="https://transparency.aec.gov.au/Download/AllAnnualData"]'));
  assert.match(day.querySelector('article').textContent,/Each gift is counted once/);
  for(const date of ['06','05','04']){
    const other=await html(await get('/editions/2026-02-'+date));
    assert.equal(other.querySelector('.edition-gifts, [data-filter^="party:"]'),null);
    if(date==='06') assert.doesNotMatch(other.querySelector('article').textContent,/15 May|Each gift|\$1,000,000/);
    if(date==='05') assert.match(other.querySelector('article').textContent,/14 May 2025/);
  }
});

test('the archive includes reviewed company gifts and single awards and excludes withdrawn, unsafe and personal records',async t=>{
  const {insert,get,env}=journal(t);
  insert('2025-03-01',{kind:'contract',subject:'contract:tas:123',title:'Hospital upgrade',text:'Award value',url:root+'/money/state-contracts?record=tas%3A123'});
  const donor=name=>({kind:'donation',subject:'donation:2023-24:'+name,title:name,text:'Party annual return',url:root+'/subject/donor/'+encodeURIComponent(name)});
  insert('2025-03-02',donor('Test Pty Ltd'));
  insert('2025-03-03',donor('Private Person'));
  insert('2025-03-04',{...bill,url:'https://opax.com.au@other.example/bill/au-test'});
  insert('2025-03-05',{...bill,url:bill.url+'?utm_source=hidden'});
  insert('2025-03-06',{...bill,url:bill.url+'#hidden'});
  insert('2025-03-07',{...bill,date:'2025-03-04'});
  insert('2025-03-08',{kind:'topic',subject:'topic:housing',title:'Housing report',text:'Topic',url:root+'/reports/housing'});
  const grant=recipient=>({kind:'grant',subject:'grant:GA232',title:'City project',text:'Award value, not a payment',url:root+'/money/grants/federal/recipient/'+recipient+'?award=GA232'});
  insert('2025-03-09',grant('person%3A123'));
  insert('2025-03-10',grant('abn:18374210672'));
  insert('2025-03-11',{...bill,url:root+'/bill/different-bill'});
  insert('2025-03-12',{...bill,text:bill.title,caption:bill.url});
  const feed=await xml(await get(rss));
  assert.deepEqual([...feed.querySelectorAll('item title')].map(el=>el.textContent),['Grant · City project','Political donations · Test Pty Ltd','Contract award · Hospital upgrade']);
  assert.equal((await html(await get('/editions/2025-03-10'))).querySelector('article a').href,grant('abn%3A18374210672').url);
  assert.equal((await get('/editions/2025-03-08')).status,404);
  env.REPORTS_ENABLED='true';
  assert.equal((await get('/editions/2025-03-08')).status,200);
});

test('empty and inaccessible journals never turn a preview into an edition',async t=>{
  const {get}=journal(t);
  const empty=await get('/editions');
  assert.equal(empty.headers.get('x-robots-tag'),'noindex');
  assert.equal((await xml(await get(rss))).querySelectorAll('item').length,0);
  for(const path of ['/editions','/editions/2025-01-01',rss]){
    const unavailable=await workerFetch(path,{COMMUNITY_DB:{prepare(){throw Error('database unavailable')}}});
    assert.equal(unavailable.status,503,path);
    assert.equal(unavailable.headers.get('retry-after'),'60');
    assert.equal(unavailable.headers.get('cache-control'),'no-store');
    assert.doesNotMatch(await unavailable.text(),/database unavailable/);
  }
});

test('Melbourne midnight, the 31 entry feed limit and older months remain independent of the server time zone',async t=>{
  const {insert,env,db}=journal(t);
  const result=await build({entryPoints:[new URL('../src/edition-archive.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
  const {editionFeed}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
  for(let d=1;d<=31;d++)insert('2025-01-'+String(d).padStart(2,'0'));
  insert('2025-02-01');
  // Even an early receipt must wait for 1 February in Melbourne.
  db.prepare("UPDATE social_editions SET created_at=? WHERE date='2025-02-01'").run('2025-01-31T12:01:00Z');
  db.prepare("UPDATE social_deliveries SET updated_at=? WHERE edition_date='2025-02-01'").run('2025-01-31T12:02:00Z');
  const url=new Request(root+rss);
  const before=await xml(await editionFeed(url,env,Date.parse('2025-01-31T12:59:59Z')));
  assert.equal(before.querySelector('item guid').textContent,root+'/editions/2025-01-31');
  const parsed=await xml(await editionFeed(url,env,Date.parse('2025-01-31T13:00:00Z')));
  assert.equal(parsed.querySelectorAll('item').length,31);
  assert.equal(parsed.querySelector('item guid').textContent,root+'/editions/2025-02-01');
  const january=await html(await workerFetch('/editions/2025-01',env));
  assert.equal(january.querySelectorAll('main .ui-row-title').length,31);
});

test('the home briefing follows posted editions only, escaping titles and linking dated records',async t=>{
  const {insert,receipt,get}=journal(t);
  insert('2025-11-10',bill);
  insert('2025-11-09',program);
  insert('2025-11-11',{...bill,title:'Waiting for editorial review'},null);
  receipt('2025-11-11','x','review_required');
  insert('2025-11-12',{...bill,title:'Cross-origin entry',url:'https://example.com/bill/au-federal-r7541'});
  insert('2099-11-12',{...bill,title:'Future edition'});
  const response=await get('/');
  assert.equal(response.status,200);
  const html=await response.text(), doc=new JSDOM(html).window.document;
  assert.equal(doc.querySelector('#hp-edition-date time').dateTime,'2025-11-10');
  assert.equal(doc.querySelector('#hp-lead a').getAttribute('href'),'/editions/2025-11-10');
  assert.equal(doc.querySelector('#hp-lead h2').textContent,bill.title);
  assert.equal(doc.querySelector('#hp-recent a').getAttribute('href'),'/editions/2025-11-09');
  assert.equal(doc.querySelectorAll('#hp-recent li').length,1);
  assert.doesNotMatch(html,/Waiting for editorial review|Cross-origin entry|Future edition|OPERATOR-ONLY|DO NOT PRINT THE CHANNEL FIELD/);
  assert.ok(response.headers.get('etag'));
});

test('the Launceston lead belongs to its exact tender and the no-feed fallback is dated',async t=>{
  const {insert,get}=journal(t);
  insert('2025-12-01',{kind:'contract',subject:'contract:tas:14893',title:'Launceston tender',text:'Two bids',url:root+'/money/state-contracts?record=tas%3A14893'});
  const doc=new JSDOM(await (await get('/')).text()).window.document;
  assert.equal(doc.querySelector('#hp-lead a').getAttribute('href'),'/explainers/launceston-hospital-mental-health-contract');
  assert.equal(doc.querySelector('#hp-edition-date time').dateTime,'2025-12-01');
  assert.equal(doc.querySelector('.brief-recent'),null);
  const fallback=await workerFetch('/',{COMMUNITY_DB:{prepare(){throw new Error('journal unavailable')}}});
  const offline=new JSDOM(await fallback.text()).window.document;
  assert.equal(offline.querySelector('#hp-edition-date time').dateTime,'2026-12-18');
  assert.ok(offline.querySelector('#hp-record-query'));
});

test('an archived activity uses its original grant program key without accepting a substitute', async t=>{
  const {insert,get}=journal(t);
  const {assets}=JSON.parse(readFileSync(new URL('fixtures/social-content-editions.json',import.meta.url)));
  const award=assets['/social/programs.json'].programs.find(p=>p.id==='activity:Female Facilities & Water Safety Stream');
  const post={...program,subject:'program:'+award.id,title:award.n,url:root+'/money/grants?jur=federal&program='+award.key};
  insert('2026-11-16',post);
  insert('2026-11-15',{...post,url:program.url});
  insert('2026-11-14',{...post,url:post.url+'&other=1'});
  insert('2026-11-13',{...post,subject:'program:activity:Female Facilities - Water Safety Stream'});
  insert('2026-11-12',{...post,url:post.url.replace('federal','qld')});
  const response=await get('/editions/2026-11-16');
  assert.equal(response.status,200);
  assert.equal((await html(response)).querySelector('.edition-source a').href,post.url);
  const month=await html(await get('/editions/2026-11'));
  assert.deepEqual([...month.querySelectorAll('main .ui-row-title a')].map(a=>a.href),[root+'/editions/2026-11-16']);
  for (const day of [12,13,14,15]) assert.equal((await get('/editions/2026-11-'+day)).status,404);
});
