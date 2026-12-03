import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';

function harness(decision,{expired=false,copyFails=false,claim=true,strict=false}={}) {
  const calls={copies:0,assessments:0,finished:[],receipts:0};
  const row={task_id:'11111111-1111-4111-8111-111111111111',kind:'video',candidate:{originalUrl:'https://media.example/video.mp4',provider:'kie',model:'veo'},
    revision:'revision',moderation_id:null,done:false,deadline_at:new Date(Date.now()+(expired?-1:60000)).toISOString()};
  function table(){let value={};const filters=[];const b={
    update(v){value=v;return b},eq(k,v){filters.push(r=>r[k]===v);return b},or(){return b},select(){return b},maybeSingle(){return b},
    then(ok,bad){if(filters.every(f=>f(row)))Object.assign(row,value);return Promise.resolve({data:{...row},error:null}).then(ok,bad)}
  };return b;}
  const modules={'server-only':{},'./moderation-media':{},'./storage':{},'@/models/db':{},
    '@/lib/image-generation-common':{},'@/lib/video-generation-common':{downloadAndUploadVideoToR2:async()=>{
      calls.copies++;if(copyFails)throw Error('storage');return 'https://stored.example/video.mp4';
    }},'./content-moderation':{
      moderationInstalled:()=>true, moderationHash:()=> 'revision',
      moderationSubmission:async()=>({kind:'video',business_request_id:'business',user_ref:'hmac',user_uuid:'user',context:{regional_strict:strict}}),
      moderationTable:table,moderationClient:()=>({submit:async()=>{calls.assessments++;if(decision==='throw')throw Error('network');return {id:'mod_test',decision}}}),
      moderationRpc:async(name,args)=>{if(name==='claim_output')return claim?{}:null;calls.finished.push(args);return true},flushModerationOutbox:async()=>{calls.receipts++},
    }};
  const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../lib/content-moderation-output.ts',import.meta.url),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,require:n=>{if(!(n in modules))throw Error(n);return modules[n]},Date,crypto:webcrypto,console:{warn(){},error(){}}});
  return {calls,row,run:()=>exports.resumeModeratedOutput('11111111-1111-4111-8111-111111111111'),gate:()=>exports.gateModeratedOutput('video','11111111-1111-4111-8111-111111111111',row.candidate)};
}
test('pending output remains quarantined without copy or delivery',async()=>{
  const h=harness(null);await h.run();assert.equal(h.calls.copies,0);assert.equal(h.calls.finished.length,0);assert.equal(h.row.lease_owner,null);
});
test('explicit block finalizes without copying media',async()=>{
  const h=harness('block');await h.run();assert.equal(h.calls.copies,0);assert.equal(h.calls.finished[0].p_decision,'block');assert.equal(h.calls.finished[0].p_url,null);
});
test('moderation error or transport failure fails open through controlled delivery',async()=>{
  for(const decision of ['error','throw']) {const h=harness(decision);await h.run();assert.equal(h.calls.copies,1);assert.equal(h.calls.finished[0].p_decision,'error');assert.ok(h.calls.finished[0].p_url);}
});
test('only explicit approval publishes a copied result; approved HTTPS source remains fallback',async()=>{
  for(const copyFails of [false,true]) {const h=harness('allow',{copyFails});await h.run();assert.equal(h.calls.copies,1);assert.equal(h.calls.finished[0].p_url,copyFails?'https://media.example/video.mp4':'https://stored.example/video.mp4');}
});
test('expired output fails open without a new paid assessment',async()=>{
  const h=harness(null,{expired:true});await h.run();assert.equal(h.calls.assessments,0);assert.equal(h.calls.copies,1);assert.equal(h.calls.finished[0].p_decision,'error');assert.ok(h.calls.finished[0].p_url);
});

test('unbound callback is not acknowledged as reviewed; provider must retry',async()=>{
  const h=harness('allow',{claim:false});await assert.rejects(h.gate,/moderation_output_claim_pending/);
  assert.equal(h.calls.assessments,0);assert.equal(h.calls.copies,0);
});

test('strict output errors and expiry never copy or deliver unchecked media',async()=>{
  for(const decision of ['error','throw',null]) {
    const h=harness(decision,{strict:true,expired:decision===null});
    await h.run();
    assert.equal(h.calls.copies,0);assert.equal(h.calls.finished[0].p_decision,'error');
    assert.equal(h.calls.finished[0].p_url,null);
  }
});
