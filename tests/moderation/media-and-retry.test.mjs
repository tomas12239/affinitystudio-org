import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as crypto from 'node:crypto';

function load(name,globals={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../../lib/${name}.ts`,import.meta.url),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,require:n=>n==='./generation-recovery-endpoints'?load('generation-recovery-endpoints',globals):n==='./video-submission-recovery'?load('video-submission-recovery',globals):n==='node:crypto'?crypto:n==='server-only'?{}:
      n==='./video-browser-signal-headers'?{videoBrowserSignalHeaders:()=>({
        'x-video-browser-languages':'en-US','x-video-browser-timezone':'Europe/Berlin'})}:(()=>{throw Error(n)})(),
      Buffer,URL,URLSearchParams,Headers,Date,crypto,process:{env:{MODERATION_RECOVERY_KEY:'test-only-key-'.repeat(4)}},...globals});
  return exports;
}
test('private inline image links reject changed task/revision/expiry/signature',()=>{
  const m=load('moderation-media');const id=crypto.randomUUID();const revision='a'.repeat(64);
  const signed=new URL(m.moderationMediaUrl(id,revision,Date.now()+60000));
  assert.equal(m.verifyModerationMedia(signed).id,id);
  for(const [key,value] of [['id',crypto.randomUUID()],['revision','b'.repeat(64)],['expires',String(Date.now()-1)],['token','0'.repeat(64)]]){
    const changed=new URL(signed);changed.searchParams.set(key,value);assert.equal(m.verifyModerationMedia(changed),null);
  }
  assert.equal(m.decodeModerationImage('data:image/png;base64,aGk=').bytes.toString(),'hi');
  assert.throws(()=>m.decodeModerationImage('data:text/html;base64,aGk='));
});
test('browser pending retry reuses exact body and request identity',async()=>{
  const calls=[];const m=load('moderated-generation-fetch',{fetch:async(url,init)=>{
    calls.push({body:init.body,id:init.headers.get('x-generation-request-id'),
      language:init.headers.get('x-video-browser-languages'),timezone:init.headers.get('x-video-browser-timezone')});
    return calls.length===1?Response.json({error:'moderation_pending'},{status:202}):Response.json({success:true});
  },setTimeout:fn=>fn()});
  assert.equal((await m.moderatedGenerationFetch('/generate',{method:'POST',body:JSON.stringify({prompt:'Cat',client_request_id:'request-1234567890'})})).status,200);
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].id,'request-1234567890');
  assert.equal(calls[0].language,'en-US');assert.equal(calls[0].timezone,'Europe/Berlin');
});
test('browser never retries network errors, arbitrary 202s or blocked requests',async()=>{
  for(const result of ['network',202,422]) {
    let calls=0;const m=load('moderated-generation-fetch',{fetch:async()=>{
      calls++;if(result==='network')throw Error('network');return Response.json({error:'something_else'},{status:result});
    }});
    const action=m.moderatedGenerationFetch('/generate',{method:'POST',body:'{}'});
    if(result==='network')await assert.rejects(action);else assert.equal((await action).status,result);
    assert.equal(calls,1);
  }
});
