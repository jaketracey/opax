import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { importBundle } from './fixtures/import-bundle.mjs';

test('a committee page needs the published turn, original, date, speaker and matching passage', async () => {
  const compiled = await build({entryPoints:[new URL('../src/hearing-citation.ts',import.meta.url).pathname],
    bundle:true, write:false, platform:'browser', format:'esm', external:['node:*']});
  const { hearingCitation } = await importBundle(compiled.outputFiles[0].text, 'hearing-citation');
  const read = async path => JSON.parse(await readFile(new URL('../public'+path, import.meta.url)));
  const hearing = (await read('/hubs/estimates-video.json')).hearings.find(h=>h.ref==='30043');
  const turn = (await read('/hubs/hearing-turns/30043.json')).turns[1402];
  const meta = {source_url:hearing.source, date:hearing.date, speaker_raw:turn.speaker,
    citation_anchor:'committees/estimate/30043/lpdf/1403'};
  const body = '[Defence] ' + turn.text;
  const expected = {url:hearing.source, citation:{ref:'30043',location:'p. 79',revision:'Proof'}};
  assert.deepEqual(await hearingCitation(read,meta,body),expected);
  assert.deepEqual(await hearingCitation(read,{...meta,source_url:hearing.source.replace(/^https:/,'http:')},body),expected);
  assert.equal(await hearingCitation(read,{...meta,source_url:hearing.source.replace('0000%22','0001%22')},body),null);
  for (const override of [{source_url:'https://example.org'}, {date:'2026-10-28'}, {speaker_raw:'Another witness'},
      {citation_anchor:'committees/estimate/30043/lpdf/1402'}, {citation_anchor:'../30043/lpdf/1403'}])
    assert.equal(await hearingCitation(read,{...meta,...override},body),null);
  assert.equal(await hearingCitation(read,meta,body+' Other evidence'),null);
  assert.equal(await hearingCitation(async()=>{throw new Error('unavailable')},meta,body),null);
});
