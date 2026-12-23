import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash,timingSafeEqual} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {generateKeyPair,exportJWK,SignJWT} from 'jose'

const {outputFiles}=await build({entryPoints:['src/community.ts'],bundle:true,write:false,format:'esm',platform:'node'})
const {communityRoute}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const pair=await generateKeyPair('RS256'), other=await generateKeyPair('RS256')
const keys=[{...await exportJWK(pair.publicKey),kid:'test',alg:'RS256',use:'sig'}]
const hash=s=>createHash('sha256').update(s).digest('hex')
const origin='https://opax.test',email='hidden@privaterelay.appleid.com',user='apple-id-1'
crypto.subtle.timingSafeEqual??=timingSafeEqual
const apple='/auth/apple',del='/account/apple/delete'
function setup(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const f of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('migrations/'+f,'utf8'))
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(String(url),'https://appleid.apple.com/auth/keys')
  return Response.json({keys})
 })
 const statement=(sql,args=[])=>({
  bind(...values){return statement(sql,values)},
  async first(){return db.prepare(sql).get(...args)||null},
  async all(){return {results:db.prepare(sql).all(...args)}},
  run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}
 })
 const outbox=[]
 const env={COMMUNITY_DB:{prepare:statement,async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},
  COMMUNITY_ENABLED:'true',COMMUNITY_ORIGIN:origin,COMMUNITY_CODE_MAC_SECRET:'test-secret-'.repeat(5),COMMUNITY_EMAIL:{send:async msg=>{outbox.push(msg)}}}
 const post=async (path,data={},cookie='',source=origin)=>{
  const res=await communityRoute(new Request(origin+'/api/community'+path,{method:'POST',headers:{origin:source,cookie,'content-type':'application/json'},body:JSON.stringify(data)}),env)
  assert.equal(res.headers.get('cache-control'),'no-store')
  return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],...await res.json()}
 }
 async function proof(overrides={},cookie='',key=pair.privateKey){
  const {challenge,nonce}=await post((cookie?'/account/apple':apple)+'/challenge',{},cookie)
  assert.equal(nonce,hash(challenge))
  const now=Math.floor(Date.now()/1000)
  const claims={iss:'https://appleid.apple.com',aud:'au.com.opax.app',sub:user,exp:now+3600,iat:now,nonce,email,email_verified:'true',...overrides}
  const identity_token=await new SignJWT(claims).setProtectedHeader({alg:'RS256',kid:'test'}).sign(key)
  return {challenge,user:claims.sub,identity_token}
 }
 return {db,post,proof,outbox,env}
}
test('Apple creates one native session, rejects replay, returns by subject without email and respects logout and moderation',async t=>{
 const {db,proof,post,outbox}=setup(t)
 const data=await proof()
 const [a,b]=await Promise.all([post(apple,data),post(apple,data)])
 const signed=a.cookie?a:b
 assert.equal(signed.signed_in,true)
 assert.equal(signed.email,email)
 assert.deepEqual([a.status,b.status].sort(),[200,400])
 assert.match(signed.cookie,/^__Host-opax_session=[\w-]{43}$/)
 assert.equal(db.prepare('select client from member_sessions').get().client,'ios')
 assert.equal((await post('/auth/logout',{},signed.cookie)).signed_out,true)
 assert.equal(db.prepare('select count(*) n from member_sessions').get().n,0)
 assert.equal((await post(apple,await proof({email:undefined,email_verified:undefined}))).email,email)
 assert.equal(db.prepare('select count(*) n from members').get().n,1)
 assert.equal(outbox.length,0)
 db.exec('update members set disabled=1')
 assert.equal((await post(apple,await proof())).cookie,undefined)
})
test('Apple proof rejects wrong origin, nonce, key, issuer, client, expiry, subject, email and reviewer',async t=>{
 const {db,proof,post}=setup(t)
 assert.equal((await post(apple+'/challenge',{},'','https://wrong.test')).status,403)
 for(const bad of [{iss:'wrong'},{aud:'other'},{exp:1},{iat:1},{nonce:'wrong'},{email_verified:'false'},{email:undefined},{email:'app-review@opax.com.au'}]){
  assert.equal((await post(apple,await proof(bad))).status,400)
 }
 assert.equal((await post(apple,await proof({},'',other.privateKey))).status,400)
 assert.equal((await post(apple,{...await proof(),user:'different'})).status,400)
 const expired=await proof()
 db.exec('update apple_challenges set expires_at=0')
 assert.equal((await post(apple,expired)).status,400)
 assert.equal(db.prepare('select count(*) n from members').get().n,0)
})
test('existing email requires its own code before Apple is linked',async t=>{
 const {db,proof,post,outbox}=setup(t)
 db.prepare("insert into members(id,email,created_at) values('existing',?,0)").run(email)
 const link=await post(apple,await proof())
 assert.equal(link.signed_in,false)
 assert.equal(link.cookie,undefined)
 assert.match(link.apple_link,/^[\w-]{43}$/)
 const {challenge_id}=await post('/auth/request',{email,client:'ios'})
 const code=outbox[0].text.match(/\b\d{8}\b/)[0]
 const data={challenge_id,apple_link:link.apple_link,code}
 assert.equal((await post('/auth/consume-code',{...data,code:'bad'})).status,400)
 assert.equal(db.prepare('select count(*) n from apple_identities').get().n,0)
 assert.equal((await post('/auth/consume-code',data)).signed_in,true)
 assert.equal(db.prepare('select member_id from apple_identities').get().member_id,'existing')
 assert.equal((await post(apple,await proof({email:undefined}))).signed_in,true)
})
test('Apple deletion requires fresh same-subject, same-session authorisation, even when community is paused',async t=>{
 const {db,post,proof,env}=setup(t)
 const {cookie}=await post(apple,await proof())
 const second=await post(apple,await proof())
 assert.equal((await post(del,await proof(),cookie)).status,400)
 assert.equal((await post(del,await proof({sub:'wrong'},cookie),cookie)).status,400)
 assert.equal((await post(del,await proof({},cookie),second.cookie)).status,400)
 assert.equal(db.prepare('select count(*) n from members').get().n,1)
 env.COMMUNITY_ENABLED="false"
 const deletion=await proof({},cookie)
 assert.equal((await post(del,deletion,cookie)).deleted,true)
 for(const table of ['members','apple_identities','member_sessions'])assert.equal(db.prepare('select count(*) n from '+table).get().n,0)
})
test('a valid email code for a different member cannot link Apple, and a stale authorisation cannot delete after logout',async t=>{
 const {db,post,proof,outbox}=setup(t)
 db.prepare("insert into members(id,email,created_at) values('existing',?,0)").run(email)
 const pending=await post(apple,await proof())
 const {challenge_id}=await post('/auth/request',{email:'other@example.test',client:'ios'})
 const code=outbox[0].text.match(/\b\d{8}\b/)[0]
 assert.equal((await post('/auth/consume-code',{challenge_id,apple_link:pending.apple_link,code})).status,400)
 assert.equal(db.prepare('select count(*) n from apple_identities').get().n,0)
 const {cookie}=await post(apple,await proof({sub:'second',email:'second@example.test'}))
 const data=await proof({sub:'second'},cookie)
 await post('/auth/logout',{},cookie)
 assert.equal(db.prepare('select count(*) n from apple_challenges').get().n,0)
 assert.equal((await post(del,data,cookie)).status,401)
})
