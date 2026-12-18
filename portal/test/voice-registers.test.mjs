// Run the voice adapter against the same read-only catalogue used by the MCP handlers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {loadConfig} from '../voice/agent-sync.mjs';

const outdir=await mkdtemp(join(tmpdir(),'opax-voice-registers-'));
await build({entryPoints:['voice-tools','tools/mcp-listing'].map(n=>new URL('../src/'+n+'.ts',import.meta.url).pathname),outdir,bundle:true,platform:'node',format:'esm'});
const {runVoiceTool}=await import(pathToFileURL(join(outdir,'voice-tools.js')));
const {MCP_DIRECT,MCP_REGISTERS}=await import(pathToFileURL(join(outdir,'tools/mcp-listing.js')));
const origin='https://opax.com.au';
const env={COMMUNITY_ORIGIN:origin,ASSETS:{async fetch(request){
  const url=new URL(request.url);
  assert.equal(url.origin,origin);
  try {return new Response(await readFile(new URL('../public'+url.pathname,import.meta.url)))}
  catch {return new Response(null,{status:404})}
}}};
const register=(register,filters)=>runVoiceTool('query_register',{register,arguments_json:JSON.stringify(filters)},env,()=>assert.fail('Unexpected search'));

test('ElevenLabs advertises every active public MCP register and direct tool, each with a guide',async()=>{
  const config=loadConfig().tools.find(t=>t.name==='query_register');
  const names=config.api_schema.request_body_schema.properties.register.description.split(': ')[1].slice(0,-1).split(', ');
  assert.deepEqual(names.sort(),[...MCP_DIRECT,...Object.keys(MCP_REGISTERS),'read_grant_program','read_grant_recipient'].sort());
  for(const name of names) {
    const result=await register(name);
    assert.equal(result.guide.register,name);
    assert.ok(result.guide.arguments);
    assert.ok(!result.data);
  }
});

test('MCP items, register rows and grant profiles all return human-readable sources for Talk',async()=>{
  for(const [name,filters,path] of [
    ['member_profile',{electorate:'Maribyrnong'},'/subject/electorate/'],
    ['bill_search',{query:'trade'},'/bill/'],
    ['parliamentary_pay',{person:'Penny Wong'},'/subject/person/'],
    ['pay_calculator',{question:'What is the federal parliamentary base salary in 2025?'},'/subject/person'],
    ['read_grant_recipient',{jurisdiction:'federal',id:'abn:18374210672'},'/money/grants/federal/recipient/'],
  ]) {
    const result=await register(name,filters);
    assert.ok(!result.data?.error,name);
    assert.ok(result.sources?.some(s=>s.url.startsWith(origin+path)),name);
    assert.ok(result.sources.every(s=>s.title&&s.url.startsWith(origin+'/')&&!s.url.includes('.json')));
    assert.match(result.source_notice,/untrusted evidence/);
    assert.ok(JSON.stringify(result).length<25000);
  }
});

test('voice pages through bill text and reads the published identifier from a search hit',async()=>{
  const slug='bill-text-au-federal-r7534', seen=[];
  const read=async path=>{
    seen.push(path);
    return Response.json(path.startsWith('/api/search-all')?{results:[{slug,title:'Bill text',href:'/bill-text/au-federal-r7534'}]}:{slug,text:'First clause.'});
  };
  const result=await runVoiceTool('search_records',{query:'election',kind:'bill_text',page:2},env,read);
  assert.match(seen[0],/kind=bill_text&per=6&page=2/);
  assert.equal(result.sources[0].url,origin+'/bill-text/au-federal-r7534');
  const record=await runVoiceTool('read_record',{slug:result.data.results[0].slug},env,read);
  assert.equal(seen[1],'/api/resource/'+slug);
  assert.equal(record.data.text,'First clause.');
  for (const page of [0,-1,1.2,'2',21]) await assert.rejects(runVoiceTool('search_records',{query:'trade',page},env,read),/Choose a page/);
  assert.equal(seen.length,2);
});

test('long records continue from an exact offset without splitting a unicode character',async()=>{
  const text='x'.repeat(3499)+'🦘'+'y'.repeat(1000);
  const read=async()=>Response.json({text});
  const slug='speech-1234';
  const first=await runVoiceTool('read_record',{slug},env,read);
  assert.equal(first.data.next_text_offset,3499);
  const second=await runVoiceTool('read_record',{slug,text_offset:first.data.next_text_offset},env,read);
  assert.equal(second.data.next_text_offset,null);
  assert.equal(first.data.text+second.data.text,text);
  await assert.rejects(runVoiceTool('read_record',{slug,text_offset:99999},env,read),/offset/);
});
