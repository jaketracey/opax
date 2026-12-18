// Manual staging check; never runs under the unit-test glob. No email is sent.
// 1. node test/voice-staging-smoke.mjs prepare /tmp/opax-voice-smoke-<unique>
// 2. Apply setup.sql with the staging COMMUNITY_DB binding.
// 3. node test/voice-staging-smoke.mjs run <directory> [--tool-secret-file <file>]
//    Pass --register or --speech to test a sourced answer instead of the takeover races.
// 4. Always apply cleanup.sql, then remove the private temporary directory.
// Staging only: apply both SQL files with --env staging (database
// opax-community-staging). Never point this at production.
// Besides the call itself, it proves what only a real provider socket can:
// a start takes over a live call (the old socket closes within the 15-second
// watch, code 1000 "Voice conversation replaced"), and a start during the old
// call's connecting phase makes that connect return 409.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,chmodSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import WebSocket from 'ws';

const origin='https://staging.opax.com.au';
const [mode,requestedDirectory,...options]=process.argv.slice(2);
if(!requestedDirectory || !['prepare','run'].includes(mode)) throw new Error('Use prepare or run followed by a private temporary directory.');
const directory=resolve(requestedDirectory), stateFile=join(directory,'state.json');
function save(value){writeFileSync(stateFile,JSON.stringify(value),{mode:0o600});chmodSync(stateFile,0o600)}

if(mode==='prepare'){
  mkdirSync(directory,{mode:0o700});
  const timestamp=Math.floor(Date.now()/1000), memberId=randomUUID(), token=randomBytes(32).toString('base64url'), balanceId=randomUUID(), old=timestamp-70*86400;
  const state={origin,memberId,token,expiresAt:timestamp+1200};save(state);
  const tokenHash=createHash('sha256').update(token).digest('hex');
  const setup=`INSERT INTO members(id,email,display_name,created_at) VALUES('${memberId}','voice-smoke-${memberId}@example.invalid','Voice staging check',${timestamp});
INSERT INTO member_sessions(token_hash,member_id,expires_at,created_at) VALUES('${tokenHash}','${memberId}',${state.expiresAt},${timestamp});
INSERT INTO voice_sessions(id,member_id,state,reserved_seconds,charged_seconds,created_at,expires_at,started_at,closed_at) VALUES('${balanceId}','${memberId}','closed',360,360,${old},${old+360},${old},${old+360});
`;
  // Old synthetic usage caps this live check at four minutes (the call, its
  // takeover charge and a few short connecting races) while avoiding
  // a reservation against the current monthly pool before the check begins.
  writeFileSync(join(directory,'setup.sql'),setup,{mode:0o600});
  writeFileSync(join(directory,'cleanup.sql'),`DELETE FROM voice_sessions WHERE member_id='${memberId}';
DELETE FROM member_sessions WHERE member_id='${memberId}';
DELETE FROM members WHERE id='${memberId}' AND email='voice-smoke-${memberId}@example.invalid';
`,{mode:0o600});
  console.log(JSON.stringify({prepared:true,setup_sql:join(directory,'setup.sql'),cleanup_sql:join(directory,'cleanup.sql')}));
}else{
  const state=JSON.parse(readFileSync(stateFile,'utf8'));
  assert.equal(state.origin,origin,'This check only runs against staging.');
  assert.match(state.memberId,/^[a-f0-9-]{36}$/);assert.match(state.token,/^[\w-]{43}$/);
  assert.ok(state.expiresAt>Math.floor(Date.now()/1000),'Prepare a new short-lived smoke account.');
  const cookie='__Host-opax_session='+state.token;
  const secretIndex=options.indexOf('--tool-secret-file');
  const handshakeOnly=options.includes('--handshake-only');
  const example=options.includes('--register')
    ? {text:'Who represents the federal electorate of Maribyrnong in Victoria? Please look it up in the member profile register and give me their name.',answer:/Briskey/i}
    : options.includes('--speech')
      ? {text:'Use the Hansard register to find what Henry Pike said about negative gearing on 26 November 2026. Read the original sentence mentioning negative gearing.',answer:/wouldn[’']t touch negative gearing|would not touch negative gearing/i}
      : null;
  assert.ok(!example||!handshakeOnly,'An answer check requires a full voice session.');
  const expectedTool=example?'query_register':'corpus_coverage';
  const question=example?.text??'Please use the corpus_coverage tool now, then tell me the coverage date in one short sentence.';
  const secret=secretIndex>=0?readFileSync(options[secretIndex+1],'utf8').trim():null;
  if(secret!==null)assert.ok(secret.length>=32,'Tool secret file is incomplete.');
  const report={staging:true,checks:{},tool_checks:[],socket:{metadata:false,greeting:false,audio:false,provider_tool:false},clean_close:false,reconciled:false};
  let socket,session,stage='status',completed=false;
  // The Worker allows six starts a minute per member; pace them.
  const starts=[];
  const startCall=async()=>{
    if(starts.length>=6){const wait=starts[starts.length-6]+61000-Date.now();if(wait>0)await delay(wait)}
    starts.push(Date.now());return api('start',{method:'POST',data:{}});
  };
  const adopt=data=>{session=data;state.sessionId=data.session_id;save(state)};
  const api=async(path,{method='GET',data,headers={}}={})=>{
    const response=await fetch(origin+'/api/voice/'+path,{method,headers:{cookie,origin,...(data?{'content-type':'application/json'}:{}),...headers},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(20000)});
    return {status:response.status,data:await response.json()};
  };
  try{
    const status=await api('status');assert.equal(status.status,200);assert.equal(status.data.enabled,true);assert.equal(status.data.signed_in,true);assert.equal(status.data.remaining_seconds,240);report.checks.signed_in=true;
    const cross=await api('start',{method:'POST',data:{},headers:{origin:'https://invalid.example'}});assert.equal(cross.status,403);report.checks.cross_origin_refused=true;
    stage='reservation';const first=await startCall();assert.equal(first.status,201);assert.equal(first.data.replaced,false);adopt(first.data);assert.equal(session.remaining_seconds,240);
    // A second start takes over the unused reservation: 201, replaced, and the first can no longer connect.
    const second=await startCall();assert.equal(second.status,201);assert.equal(second.data.replaced,true);assert.notEqual(second.data.session_id,first.data.session_id);adopt(second.data);
    report.checks.second_start_replaces=true;
    // Native fetch rejects the Upgrade header. Exercise the real handshake instead.
    stage='stale-handshake';
    const stale=await new Promise((resolveStatus,reject)=>{
      const ws=new WebSocket('wss://staging.opax.com.au/api/voice/connect?session_id='+first.data.session_id,['convai'],{headers:{Origin:origin,Cookie:cookie},handshakeTimeout:15000});
      ws.once('unexpected-response',(_request,response)=>{response.destroy();resolveStatus(response.statusCode)});
      ws.once('open',()=>{ws.close();resolveStatus(101)});
      ws.once('error',reject);
    });
    assert.equal(stale,409);report.checks.replaced_reservation_cannot_connect=true;
    stage='tool-access';
    const proxyUrl=new URL(session.signed_url);assert.equal(proxyUrl.origin,'wss://staging.opax.com.au');assert.equal(proxyUrl.pathname,'/api/voice/connect');
    assert.equal((await api('tools/'+expectedTool,{method:'POST',data:{session_id:session.session_id}})).status,401);report.checks.tool_without_secret_refused=true;
    stage='websocket';
    const directChecks=async()=>{
      if(!secret)return;
      const call=async(name,args)=>{
        const result=await api('tools/'+name,{method:'POST',data:{session_id:session.session_id,...args},headers:{'x-opax-voice-token':secret}});
        assert.equal(result.status,200,'Tool check failed: '+name);assert.ok(Array.isArray(result.data.sources));assert.match(result.data.source_notice,/untrusted evidence/);
        report.tool_checks.push({name,status:result.status,sources:result.data.sources.length});return result.data;
      };
      const search=await call('search_records',{query:'housing'});
      const slug=search.data?.results?.find(row=>typeof row.slug==='string')?.slug;assert.ok(slug,'Search returned no record identifier.');
      await call('read_record',{slug});
      await call('find_connections',{query:'Canberra'});
      await call('corpus_coverage',{});
      await call('lookup_grants',{query:'housing',jurisdiction:'federal'});
      await call('lookup_topics',{query:'housing'});
      await call('lookup_parties',{query:'Labor'});
    };
    await new Promise((resolveDone,reject)=>{
      let sentQuery=false,directDone=!secret||handshakeOnly;
      const timeout=setTimeout(()=>reject(new Error('Timed out waiting for provider greeting, audio and tool result.')),65000);
      socket=new WebSocket(proxyUrl,['convai'],{headers:{Origin:origin,Cookie:cookie},handshakeTimeout:25000});
      const finish=()=>{if(report.socket.metadata&&(handshakeOnly||(report.socket.greeting&&report.socket.audio&&report.socket.provider_tool&&directDone&&(!example||report.checks.register_answer)))){clearTimeout(timeout);completed=true;resolveDone()}};
      socket.on('upgrade',response=>{report.checks.upgrade_101=response.statusCode===101;report.checks.protocol_convai=response.headers['sec-websocket-protocol']==='convai'});
      socket.on('unexpected-response',(_request,response)=>{
        report.handshake_error={http_status:response.statusCode};let body='';
        response.on('data',chunk=>{if(body.length<2000)body+=chunk.toString().slice(0,2000-body.length)});
        response.on('end',()=>{try{const error=JSON.parse(body).error;if(typeof error==='string')report.handshake_error.message=error.replace(/(?:https?|wss?):\/\/\S+/g,'[URL removed]').replace(/[\w-]{40,}/g,'[value removed]').slice(0,250)}catch{}clearTimeout(timeout);reject(new Error('WebSocket upgrade was refused.'))});
      });
      socket.on('open',()=>socket.send(JSON.stringify({type:'conversation_initiation_client_data',conversation_config_override:{conversation:{max_duration_seconds:7200}},dynamic_variables:{opax_session_id:'must-be-replaced-by-server'}})));
      socket.on('message',raw=>{
        try{
          const message=JSON.parse(raw.toString());
          if(message.type==='ping')socket.send(JSON.stringify({type:'pong',event_id:message.ping_event.event_id}));
          if(message.type==='conversation_initiation_metadata'){
            report.socket.metadata=true;
            if(!handshakeOnly)directChecks().then(()=>{directDone=true;finish()},error=>{clearTimeout(timeout);reject(error)});
          }
          if(message.type==='agent_response'&&message.agent_response_event?.agent_response)report.socket.greeting=true;
          if(message.type==='audio'&&message.audio_event?.audio_base_64)report.socket.audio=true;
          const tool=message.agent_tool_response??message.agent_tool_response_full_payload;
          if(tool?.tool_name===expectedTool&&tool.is_called&&!tool.is_error)report.socket.provider_tool=true;
          if(example&&sentQuery&&message.type==='agent_response'&&report.socket.provider_tool&&example.answer.test(message.agent_response_event?.agent_response??'')){
            report.checks.register_answer=true;
          }
          if(!handshakeOnly&&report.socket.metadata&&report.socket.greeting&&!sentQuery){sentQuery=true;socket.send(JSON.stringify({type:'user_message',text:question}))}
          finish();
        }catch(error){clearTimeout(timeout);reject(error)}
      });
      socket.on('error',()=>{clearTimeout(timeout);reject(new Error('WebSocket connection failed.'))});
      socket.on('close',(code)=>{report.clean_close=code===1000;if(!completed){clearTimeout(timeout);reject(new Error('WebSocket closed before the smoke checks completed.'))}});
    });
    if(!example)await testTakeovers();
    stage='close';
  }catch{
    report.failure_stage=stage;
  }finally{
    if(socket){
      if(socket.readyState===WebSocket.OPEN){socket.close(1000,'Staging smoke complete');await Promise.race([new Promise(resolveClose=>socket.once('close',resolveClose)),delay(5000)])}
      if(socket.readyState!==WebSocket.CLOSED)socket.terminate();
    }
    if(session){
      try{
        await api('finish',{method:'POST',data:{session_id:session.session_id}});
        for(let i=0;i<10;i++){
          const status=await api('status');
          if(!status.data.active_session){report.reconciled=true;report.remaining_seconds=status.data.remaining_seconds;break}
          await delay(1000);
        }
      }catch{report.reconciled=false}
    }
    report.passed=completed&&report.clean_close&&report.reconciled&&report.checks.upgrade_101&&report.checks.protocol_convai&&(example?report.checks.register_answer===true:report.checks.live_takeover_closes_old_socket===true&&report.checks.connecting_takeover_409===true);
    writeFileSync(join(directory,'report.json'),JSON.stringify(report,null,2),{mode:0o600});
    console.log(JSON.stringify(report));
    console.log(JSON.stringify({cleanup_sql:join(directory,'cleanup.sql'),cleanup_required:true}));
    if(!report.passed)process.exitCode=1;
  }

  async function testTakeovers(){
    // Live takeover: a new start while this call is open closes the old
    // socket at the relay's next watch (every 15 s) with 1000 "replaced".
    stage='live-takeover';
    {
      const closed=new Promise(resolveClose=>socket.once('close',(code,reason)=>resolveClose({code,reason:reason.toString(),at:Date.now()})));
      const takeover=await startCall(),at=Date.now();assert.equal(takeover.status,201);assert.equal(takeover.data.replaced,true);adopt(takeover.data);
      const result=await Promise.race([closed,delay(25000).then(()=>null)]);
      assert.ok(result,'The old socket stayed open after a takeover.');
      report.live_takeover={code:result.code,reason:result.reason,closed_after_ms:result.at-at};
      assert.equal(result.code,1000);assert.equal(result.reason,'Voice conversation replaced');
      assert.ok(result.at-at<=15000+2000,'The old socket must close within the 15-second watch (plus request latency).');
      report.checks.live_takeover_closes_old_socket=true;
    }
    // Connecting takeover: open the reserved session's socket and start again
    // while the Worker is still fetching the provider URL and handshaking. The
    // window is short, so try a few offsets. Every attempt keeps one socket:
    // too early, the connect finds its reservation cancelled (409 used or
    // expired); too late, it is a live takeover (close 1000 replaced).
    stage='connecting-takeover';
    report.connecting_attempts=[];
    for(const offset of [0,80,200,350,500]){
      const target=session,outcome=new Promise(settle=>{
        let guard=null;const resolveOutcome=value=>{clearTimeout(guard);settle(value)};
        const ws=new WebSocket(target.signed_url,['convai'],{headers:{Origin:origin,Cookie:cookie},handshakeTimeout:25000});
        ws.on('unexpected-response',(_request,response)=>{let body='';response.on('data',chunk=>{if(body.length<2000)body+=chunk.toString()});response.on('end',()=>{let message=null;try{message=JSON.parse(body).error}catch{}resolveOutcome({refused:response.statusCode,message})})});
        ws.on('open',()=>ws.send(JSON.stringify({type:'conversation_initiation_client_data'})));
        ws.on('message',raw=>{try{const message=JSON.parse(raw.toString());if(message.type==='ping')ws.send(JSON.stringify({type:'pong',event_id:message.ping_event.event_id}))}catch{}});
        ws.on('close',(code,reason)=>resolveOutcome({closed:code,reason:reason.toString()}));
        ws.on('error',()=>{});
        guard=setTimeout(()=>{ws.terminate();resolveOutcome({timeout:true})},30000);
      });
      await delay(offset);
      const next=await startCall();assert.equal(next.status,201);assert.equal(next.data.replaced,true);adopt(next.data);
      const result=await outcome;report.connecting_attempts.push({offset,...result});
      if(result.refused===409&&result.message==='This voice connection was replaced by a newer one.'){report.checks.connecting_takeover_409=true;break}
      assert.ok(result.refused===409||(result.closed===1000&&result.reason==='Voice conversation replaced'),'Unexpected outcome: '+JSON.stringify(result));
    }
    assert.ok(report.checks.connecting_takeover_409,'No attempt landed in the connecting window; rerun or widen the offsets.');
  }
}
