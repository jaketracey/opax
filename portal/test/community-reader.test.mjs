import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {MONTHS,shortDate} from '../public/format.js';

const source=readFileSync(new URL('../public/community.js',import.meta.url),'utf8')
 .replace("import {MONTHS,shortDate} from './format.js';","");
const member={id:'reader',name:'Test reader',role:'member',has_display_name:true};
const list={id:'one',member_id:'reader',title:'Research',count:0,public:false};

// No network, email delivery, cookies or account operations. Exercise the actual form handlers.
async function community(t,route,{signedIn=null,respond={},saved=null}={}){
 const dom=new JSDOM('<main id="community-main"><div id="community-message"></div><div id="community-content"></div></main>',{
  url:'https://opax.test/community?view='+route,runScripts:'outside-only',
 });
 const w=dom.window,requests=[];
 t.after(()=>w.close());
 if(saved)w.localStorage.setItem('opax-community-next',saved);
 Object.assign(w,{MONTHS,shortDate,scrollTo(){},matchMedia:()=>({matches:true}),fetch:async(path,options)=>{
  const api=path.replace('/api/community/','').split('?')[0];
  requests.push(api);
  const data=api==='status'?{enabled:true,member:signedIn&&{...signedIn}}:typeof respond[api]==='function'?respond[api](options):respond[api];
  return {ok:data!==undefined,json:async()=>data??{error:'Unexpected request'}};
 }});
 await w.eval('(async()=>{'+source+'\n})()');
 const submit=async kind=>{
  const form=w.document.querySelector('[data-form="'+kind+'"]');
  assert.ok(form,kind);
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
 };
 return {w,requests,submit,doc:w.document};
}

test('first discussion examples and source search are available beside an empty search',async t=>{
 const {doc}=await community(t,'home&q=housing%26education',{respond:{threads:{threads:[]}}});
 assert.ok(doc.querySelector('.community-search + .community-guide a[href="/community?view=guidelines"]'));
 assert.ok(doc.querySelector('.community-guide details').open);
 assert.equal(new URL(doc.querySelector('.community-empty a[href^="/ask"]').href).searchParams.get('q'),'housing&education');
});

for(const [view,phrase] of Object.entries({members:'find members',messages:'read your messages',activity:'see your activity',moderation:'review moderation reports'})){
 test('signed-out '+view+' names the destination and stores no private parameters',async t=>{
  const {doc,w,requests,submit}=await community(t,view+'&id=secret&q=private&to=recipient',{respond:{'auth/request':{}}});
  assert.equal(doc.querySelector('h1').textContent,'Sign in to '+phrase);
  assert.deepEqual(requests,['status']);
  assert.equal(w.localStorage.length,0);
  doc.querySelector('[name=email]').value='reader@example.test';
  await submit('signin');
  const intent=w.localStorage.getItem('opax-community-next');
  assert.equal(JSON.parse(intent).view,view);
  assert.doesNotMatch(intent,/private|reader|recipient|secret|example/);
 });
}

test('the email tab restores a section once, leaving moderator access restricted',async t=>{
 const saved=JSON.stringify({view:'moderation',at:Date.now()});
 const {doc,w,submit,requests}=await community(t,'signin#token=fixture',{signedIn:member,saved,respond:{'auth/consume':{}}});
 await submit('consume');
 assert.equal(w.location.search,'?view=moderation');
 assert.match(doc.body.textContent,/Only moderators/);
 assert.equal(w.localStorage.length,0);
 assert.deepEqual(requests,['status','auth/consume','status']);
});

test('expired and unrecognised destinations fall back to the account',async t=>{
 for(const intent of [{view:'members',at:Date.now()-901000},{view:'//elsewhere.test',at:Date.now()},{view:'delete-account',at:Date.now()}]){
  const {w,submit}=await community(t,'signin#token=fixture',{signedIn:member,saved:JSON.stringify(intent),respond:{'auth/consume':{}}});
  await submit('consume');
  assert.equal(w.location.href,'https://opax.test/community?view=account');
 }
});

test('record links reach new or existing lists and visibility stays beside the save action',async t=>{
 const route='&source=%2Fdoc%2Fspeech-123';
 const {doc,w,submit}=await community(t,'lists'+route,{signedIn:member,respond:{lists:{lists:[list],id:'one'},'lists/one':{list,items:[]}}});
 assert.equal(doc.querySelector('a[href*="view=list&"]').search,'?view=list&id=one'+route);
 await submit('list');
 assert.equal(w.location.search,'?view=list&id=one'+route);
 assert.equal(doc.querySelector('[name=path]').value,'/doc/speech-123');
 assert.match(doc.querySelector('[data-form=add-item] button').textContent,/private/);
 const shared={...list,public:true};
 const owner=await community(t,'list&id=one'+route,{signedIn:member,respond:{'lists/one':{list:shared,items:[]}}});
 assert.match(owner.doc.querySelector('[data-form=add-item] button').textContent,/shared/);
 const guest=await community(t,'list&id=one'+route,{respond:{'lists/one':{list:shared,items:[]}}});
 assert.equal(guest.doc.querySelector('form'),null);
});

test('discussion prefills survive the email tab and reject non-record destinations',async t=>{
 const saved=JSON.stringify({view:'new-thread',source:'/doc/speech-123',at:Date.now()});
 const {doc,submit}=await community(t,'signin#token=fixture',{signedIn:member,saved,respond:{'auth/consume':{}}});
 await submit('consume');
 assert.equal(doc.querySelector('[name=source_path]').value,'/doc/speech-123');
 assert.match(doc.querySelector('.ui-lede').textContent,/public/);
 for(const value of ['//other.test','/community?view=messages','/doc/x?token=private','/doc/../other']){
  const page=await community(t,'new-thread&source='+encodeURIComponent(value),{signedIn:member});
  assert.equal(page.doc.querySelector('[name=source_path]').value,'');
 }
});

test('first discussion asks for a public name before drafting and keeps the selected source and bio',async t=>{
 const fresh={...member,name:'Community member',has_display_name:false,bio:'Reading about housing'};
 const saved=JSON.stringify({view:'new-thread',source:'/doc/speech-123',at:Date.now()});
 let profile;
 const respond={'auth/consume':{},profile:options=>{
  profile=JSON.parse(options.body);
  Object.assign(fresh,{name:profile.name,has_display_name:true});
  return {saved:true};
 }};
 const {doc,submit,requests}=await community(t,'signin#token=fixture',{signedIn:fresh,saved,respond});
 await submit('consume');
 assert.equal(doc.querySelector('[data-form=thread]'),null);
 assert.equal(doc.querySelector('[data-form=discussion-profile] a').pathname,'/doc/speech-123');
 doc.querySelector('[name=name]').value='My public name';
 await submit('discussion-profile');
 assert.deepEqual(profile,{name:'My public name',bio:'Reading about housing'});
 assert.equal(doc.querySelector('[name=source_path]').value,'/doc/speech-123');
 assert.deepEqual(requests,['status','auth/consume','status','profile','status']);
});

test('a saved record appears first with its original note and no duplicate add form',async t=>{
 const items=[{id:'a',title:'Other',note:'Another note',path:'/doc/other'},{id:'b',title:'My title',note:'My existing note',path:'/doc/speech-123'}];
 const {doc,requests}=await community(t,'list&id=one&source=%2Fdoc%2Fspeech-123',{signedIn:member,respond:{'lists/one':{list,items}}});
 assert.match(doc.body.textContent,/Already saved/);
 assert.equal(doc.querySelector('[data-form=add-item]'),null);
 assert.equal(doc.querySelector('article h3').textContent,'My title');
 assert.equal(doc.querySelector('article p').textContent,'My existing note');
 assert.equal(doc.querySelectorAll('article').length,2);
 assert.deepEqual(requests,['status','lists/one']);
});
