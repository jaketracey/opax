import {createRemoteJWKSet,jwtVerify} from 'jose'
import {CommunityError,body,digest,json,limit,now,randomToken,sameOrigin} from './community-core'

const issuer='https://appleid.apple.com'
const audience='au.com.opax.app'
const keys=createRemoteJWKSet(new URL(issuer+'/auth/keys'),{timeoutDuration:5000})
const invalid=()=>new CommunityError(400,'Apple sign-in could not be verified. Please try again or use email.')
const proofPattern=/^[A-Za-z0-9_-]{43}$/

// The random challenge stays with the initiating device. Only its hash is
// supplied to Apple as the nonce. A signed identity token alone cannot log in.
export async function appleChallenge(req:Request,env:Env,deletionSession:string|null=null) {
 sameOrigin(req,env)
 await limit(env,'apple-start:'+(req.headers.get('cf-connecting-ip')||'local'),30,900)
 const challenge=randomToken(),nonce=await digest(challenge),t=now()
 await env.COMMUNITY_DB.batch([
  env.COMMUNITY_DB.prepare('DELETE FROM apple_challenges WHERE expires_at<=?').bind(t),
  env.COMMUNITY_DB.prepare('DELETE FROM apple_pending_links WHERE expires_at<=?').bind(t),
  env.COMMUNITY_DB.prepare('INSERT INTO apple_challenges(nonce,deletion_session,expires_at) VALUES(?,?,?)').bind(nonce,deletionSession,t+300)
 ])
 return json({challenge,nonce})
}

export async function appleProof(env:Env,data:Record<string,unknown>,deletionSession:string|null=null) {
 const {challenge,identity_token:token,user}=data
 if(typeof challenge!=='string'||!proofPattern.test(challenge)||typeof token!=='string'||token.length>8192||
    typeof user!=='string'||!user||user.length>255)throw invalid()
 const nonce=await digest(challenge)
 // A single attempt. Bind destructive reauthentication to this exact session.
 const consumed=await env.COMMUNITY_DB.prepare('DELETE FROM apple_challenges WHERE nonce=? AND deletion_session IS ? AND expires_at>? RETURNING nonce')
  .bind(nonce,deletionSession,now()).first()
 if(!consumed)throw invalid()
 const {payload}=await jwtVerify(token,keys,{
  issuer,audience,algorithms:['RS256'],requiredClaims:['exp','sub','nonce'],maxTokenAge:300
 }).catch(()=>{throw invalid()})
 if(payload.aud!==audience||payload.nonce!==nonce||payload.sub!==user)throw invalid()
 const verified=payload.email_verified===true||payload.email_verified==='true'
 const email=verified&&typeof payload.email==='string'&&payload.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)
  ?payload.email.toLowerCase():null
 return {subject:await digest('apple:'+user),email}
}

export async function signInWithApple(req:Request,env:Env,reserved:readonly string[]) {
 sameOrigin(req,env)
 await limit(env,'consume:'+(req.headers.get('cf-connecting-ip')||'local'),30,900)
 const {subject,email}=await appleProof(env,await body(req))
 const db=env.COMMUNITY_DB,t=now()
 const existing=await db.prepare('SELECT m.id,m.email FROM apple_identities a JOIN members m ON m.id=a.member_id WHERE a.subject_hash=?')
  .bind(subject).first<{id:string,email:string}>()
 // Apple may omit or change the address on subsequent authorisations.
 const address=existing?.email??email
 if(!address||reserved.includes(address.toLowerCase()))throw invalid()
 const id=existing?.id??crypto.randomUUID()
 if(!existing) {
  const match=await db.prepare('SELECT id FROM members WHERE email=?').bind(address).first<{id:string}>()
  if(match) {
   const link=randomToken()
   const pending=await db.prepare('INSERT INTO apple_pending_links(proof_hash,subject_hash,member_id,expires_at) SELECT ?,?,id,? FROM members WHERE id=? AND disabled=0 AND NOT EXISTS(SELECT 1 FROM apple_identities WHERE member_id=?)')
    .bind(await digest(link),subject,t+900,match.id,match.id).run()
   if(!pending.meta.changes)throw invalid()
   // The native client must also obtain and redeem a normal email challenge.
   return {email:address,link}
  }
 }
 const session=randomToken()
 // Never attach a new Apple ID to a concurrently created member. The
 // transaction either creates both new rows or uses an existing binding.
 const result=await db.batch([
  ...(!existing?[
   db.prepare('INSERT INTO members(id,email,created_at) VALUES (?,?,?)').bind(id,address,t),
   db.prepare('INSERT INTO apple_identities(subject_hash,member_id) VALUES (?,?)').bind(subject,id)
  ]:[]),
  db.prepare("INSERT INTO member_sessions(token_hash,member_id,expires_at,created_at,client) SELECT ?,m.id,?,?,'ios' FROM members m JOIN apple_identities a ON a.member_id=m.id WHERE m.id=? AND m.disabled=0 AND a.subject_hash=?")
   .bind(await digest(session),t+30*86400,t,id,subject)
 ])
 if(!result.at(-1)?.meta.changes)throw invalid()
 return {email:address,session}
}

// Only called after redeeming a real, non-reviewer, native OTP. Member deletion
// cascades pending links, so an old proof cannot attach to a recreated account.
export async function confirmAppleLink(env:Env,link:unknown,email:string) {
 if(typeof link!=='string'||!proofPattern.test(link))throw invalid()
 const hash=await digest(link),db=env.COMMUNITY_DB
 const [inserted]=await db.batch([
  db.prepare('INSERT INTO apple_identities(subject_hash,member_id) SELECT p.subject_hash,p.member_id FROM apple_pending_links p JOIN members m ON m.id=p.member_id WHERE p.proof_hash=? AND p.expires_at>? AND m.email=? AND m.disabled=0 ON CONFLICT DO NOTHING')
   .bind(hash,now(),email),
  db.prepare('DELETE FROM apple_pending_links WHERE proof_hash=?').bind(hash)
 ])
 if(!inserted.meta.changes)throw invalid()
}
