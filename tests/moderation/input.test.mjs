import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as crypto from 'node:crypto';
import * as safety from '../../lib/generation-content-safety.ts';

function harness(decision = 'allow', mode='enforce') {
  const config={MODERATION_ENABLED:mode==='enforce'};
  const env={CONTENT_MODERATION_MODE:mode,MODERATION_CENTER_URL:'https://review.example',MODERATION_SITE_API_KEY:'secret'};
  let currentDecision=decision;
  const submitted=[];
  const rows = []; let generated = 0; let reviews = 0;
  const tables = {moderation_submissions: rows, moderation_outbox: [], image_generations: []};
  function from(name) {
    const filters=[]; let operation='select', value; let single=false;
    const b={select(){return b},eq(k,v){filters.push(r=>r[k]===v);return b},is(k,v){return b.eq(k,v)},
      order(){return b},limit(){return b},single(){single=true;return b},maybeSingle(){single=true;return b},
      upsert(v){operation='insert';value=v;return b},update(v){operation='update';value=v;return b},
      then(resolve,reject){try {
        const all=tables[name] || [];
        if(operation==='insert'&&!all.some(r=>r.user_uuid===value.user_uuid&&r.client_request_id===value.client_request_id))
          all.push({id:crypto.randomUUID(),status:'checking',created_at:new Date().toISOString(),input_payload:null,...value});
        const selected=all.filter(r=>filters.every(f=>f(r)));
        if(operation==='update') selected.forEach(r=>Object.assign(r,value));
        return Promise.resolve({data:structuredClone(single?(selected[0]||null):selected),error:null}).then(resolve,reject);
      }catch(e){return Promise.reject(e).then(resolve,reject)}}};return b;
  }
  const db={from,async rpc(name,args){
    if(name==='moderation_finish_input') Object.assign(rows.find(r=>r.id===args.p_id),{status:'finished',response_json:args.p_response,response_status:args.p_status});
    return {data:null,error:null};
  }};
  const exports={};
  const review=async body=>{submitted.push(body);reviews++;if(currentDecision==='throw')throw Error('network');return {id:'mod_test',decision:currentDecision}};
  const modules={'@/config/moderation':config,'./generation-content-safety':safety,'server-only':{},'next/server':{NextResponse:Response},'node:crypto':crypto,
    './moderation-context':{runModeratedGeneration:(_id,fn)=>fn()},'./image-generation-common':{ensurePublicUrls:async xs=>xs},
    '@/models/db':{getSupabaseClient:()=>db,getTableName:n=>n},'@/services/user':{getUserUuid:async()=> 'user'},
    '@/models/image-generation-batch':{findImageGenerationBatchByUuid:async()=>null},
    '@/.moderation-kit/client.mjs':{siteUserRef:async()=> 'hash',ModerationClient:class {submit=review;get=review;reportOutcome=async()=>({})}}};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../lib/content-moderation.ts',import.meta.url),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,require:n=>{if(!(n in modules))throw Error(n);return modules[n]},console:{error(){},warn(){}},process:{env},Date,JSON});
  async function post(body={prompt:'A cat'},id='same-request-123456',country='DE',kind='image',signals=null) {
    const req=new Request('https://flow.example/api/generate',{method:'POST',headers:{'x-generation-request-id':id,
      ...(country?{'cf-ipcountry':country}:{}),
      ...(signals?.languages?{'x-video-browser-languages':signals.languages}:{}),
      ...(signals?.timezone?{'x-video-browser-timezone':signals.timezone}:{})},body:JSON.stringify(body)});
    req.nextUrl=new URL(req.url);
    return exports.withContentModeration(req,kind,'kie',async(_req,generationId)=>{generated++;return Response.json({success:true,generation_id:generationId})});
  }
  return {post,rows,env,config,exports,submitted,setDecision:value=>{currentDecision=value},counts:()=>({generated,reviews})};
}
test('disabled code bypasses new requests despite stale enforce environment',async()=>{
  const h=harness('block');h.config.MODERATION_ENABLED=false;
  assert.equal((await h.post()).status,200);
  assert.equal((await h.post({prompt:'No ID'},'')).status,200);
  assert.deepEqual(h.counts(),{generated:2,reviews:0});assert.equal(h.rows.length,0);
  assert.equal(h.exports.moderationInstalled(),true);
});
test('regional adult rule runs before provider submission with the review center disabled',async()=>{
  for(const country of ['CN','HK','TW','JP','SG','US',null]){
    const h=harness('allow');h.config.MODERATION_ENABLED=false;
    const response=await h.post({prompt:'成人裸体照片'},'regional-request-123456',country);
    assert.equal(response.status,400,country);
    assert.equal((await response.json()).error,'prompt_nsfw_not_supported');
    assert.deepEqual(h.counts(),{generated:0,reviews:0});
  }
  const allowed=harness('allow');allowed.config.MODERATION_ENABLED=false;
  assert.equal((await allowed.post({prompt:'成人裸体照片'},'allowed-request-123456','DE','image',
    {languages:'en-CA',timezone:'Europe/Berlin'})).status,200);
  assert.deepEqual(allowed.counts(),{generated:1,reviews:0});
  const minor=harness('allow');minor.config.MODERATION_ENABLED=false;
  assert.equal((await minor.post({prompt:'未成年女孩裸体'},'minor-request-123456','DE')).status,400);
  assert.deepEqual(minor.counts(),{generated:0,reviews:0});
  const spoof=harness('allow');spoof.config.MODERATION_ENABLED=false;
  assert.equal((await spoof.post({prompt:'成人裸体照片',country_code:'DE'},'spoof-request-123456','US')).status,400);
  assert.deepEqual(spoof.counts(),{generated:0,reviews:0});
});
test('browser video signals block paid submissions before provider work',async()=>{
  const blocked=harness('allow');blocked.config.MODERATION_ENABLED=false;
  for(const signals of [{languages:'zh-CN',timezone:'Europe/Berlin'},{languages:'en-US',timezone:'Asia/Shanghai'},null]){
    const response=await blocked.post({prompt:'Adult nude video'},'video-browser-123456','DE','video',signals);
    assert.equal(response.status,400);
  }
  assert.deepEqual(blocked.counts(),{generated:0,reviews:0});
  const allowed=harness('allow');allowed.config.MODERATION_ENABLED=false;
  assert.equal((await allowed.post({prompt:'Adult nude video'},'video-allowed-123456','DE','video',
    {languages:'en-CA',timezone:'Europe/Berlin'})).status,200);
  assert.deepEqual(allowed.counts(),{generated:1,reviews:0});
});
test('browser image signals block paid submissions before provider work',async()=>{
  const blocked=harness('allow');blocked.config.MODERATION_ENABLED=false;
  for(const signals of [{languages:'zh-CN',timezone:'Europe/Berlin'},{languages:'en-US',timezone:'Asia/Macau'},null]){
    const response=await blocked.post({prompt:'Adult nude image'},'image-browser-123456','DE','image',signals);
    assert.equal(response.status,400);
    assert.equal((await response.json()).error,'prompt_nsfw_not_supported');
  }
  assert.deepEqual(blocked.counts(),{generated:0,reviews:0});
});
test('enabled code still reviews with stale off environment',async()=>{
  const h=harness('block');h.env.CONTENT_MODERATION_MODE='off';
  assert.equal((await h.post()).status,422);assert.equal(h.counts().generated,0);
});
test('shutdown does not bypass pending or blocked retries',async()=>{
  for(const decision of [null,'block']){
    const h=harness(decision);await h.post();h.config.MODERATION_ENABLED=false;
    assert.equal((await h.post()).status,decision===null?202:422);
    assert.equal(h.counts().generated,0);
  }
});
test('blocked review never reaches credit/provider path and the response replays',async()=>{
  const h=harness('block');assert.equal((await h.post()).status,422);
  await h.post();assert.equal(h.counts().generated,0);assert.equal(h.counts().reviews,1);
});
test('moderation error or transport failure fails open without duplicate generation',async()=>{
  for(const verdict of ['error','throw']) {
    const h=harness(verdict);assert.equal((await h.post()).status,200);
    await h.post();assert.equal(h.counts().generated,1);assert.equal(h.counts().reviews,1);
    assert.equal(h.rows[0].input_decision,'error');
  }
});
test('pending reviews never charge or submit generation',async()=>{
  const h=harness(null);assert.equal((await h.post()).status,202);assert.equal(h.counts().generated,0);
});
test('a pending assessment fails open after the input deadline without duplicate generation',async()=>{
  const h=harness(null);
  assert.equal((await h.post()).status,202);
  h.rows[0].created_at = new Date(Date.now() - h.exports.INPUT_MODERATION_DEADLINE_MS - 1).toISOString();
  assert.equal((await h.post()).status,200);
  await h.post();
  assert.deepEqual(h.counts(),{generated:1,reviews:2});
  assert.equal(h.rows[0].input_decision,'error');
});
test('concurrent approved retries claim generation once and completed response replays',async()=>{
  const h=harness();await Promise.all([h.post(),h.post(),h.post()]);
  assert.equal(h.counts().generated,1);const result=await h.post();assert.equal(result.status,200);
  assert.equal((await result.json()).generation_id,h.rows[0].id);assert.equal(h.counts().generated,1);
});
test('reused request id with changed payload conflicts before new review',async()=>{
  const h=harness();await h.post();assert.equal((await h.post({prompt:'Different'})).status,409);assert.equal(h.counts().generated,1);
});
test('invalid request ids fail before review/provider',async()=>{
  const h=harness();
  assert.equal((await h.post({prompt:'x'},'short')).status,400);assert.deepEqual(h.counts(),{generated:0,reviews:0});
});

test('audio remains supported and is excluded from visual/text review',async()=>{
  const h=harness();assert.equal((await h.post({prompt:'A presenter',audioUrl:'https://audio.example/a.mp3',imageUrls:['https://media.example/a.png']})).status,200);
  assert.equal(h.counts().generated,1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.submitted[0].items)),[{id:'prompt',type:'text',text:'A presenter'},{id:'image-0',type:'image',url:'https://media.example/a.png'}]);
});
test('drain bypasses new requests but preserves idempotency for existing retries',async()=>{
  const h=harness();await h.post();h.config.MODERATION_ENABLED=false;await h.post();
  assert.equal(h.counts().generated,1);
  await h.post({prompt:'New'},'new-request-123456');assert.equal(h.counts().generated,2);assert.equal(h.counts().reviews,1);
});

test('matching region forces input review with global moderation disabled',async()=>{
  for(const [country,signals] of [
    ...['CN','HK','MO','TW','JP','KR','SG','US','GB','BG','BE','AE','BR','IN'].map(c=>[c,{languages:'fr-FR',timezone:'Europe/Paris'}]),
    ['FR',{languages:'fr-FR,zh-Hant',timezone:'Europe/Paris'}],
    ['FR',{languages:'fr-FR,hi',timezone:'Europe/Paris'}],
    ['FR',{languages:'fr-FR,en-IN',timezone:'Europe/Paris'}],
    ['FR',{languages:'fr-FR',timezone:'Asia/Calcutta'}],
  ]) {
    const h=harness('block','off');
    const response=await h.post({prompt:'A cat'},'regional-review-123456',country,'image',signals);
    assert.equal(response.status,422,JSON.stringify([country,signals]));
    assert.deepEqual(h.counts(),{generated:0,reviews:1});
    assert.equal(h.rows[0].context.regional_strict,true);
  }
});
test('strict input outage never invokes provider, and retry preserves one submission',async()=>{
  for(const decision of ['error','throw']) {
    const h=harness(decision,'off');
    assert.equal((await h.post({prompt:'A cat'},'strict-retry-123456','IN')).status,503);
    assert.equal(h.counts().generated,0);
    h.setDecision('allow');
    // Removing matching browser hints on retry cannot downgrade the saved envelope.
    assert.equal((await h.post({prompt:'A cat'},'strict-retry-123456','FR')).status,200);
    await h.post({prompt:'A cat'},'strict-retry-123456','IN');
    assert.equal(h.rows.length,1);assert.equal(h.counts().generated,1);
  }
});
test('Japanese Korean and an unmatched region keep ordinary image behavior',async()=>{
  const h=harness('block','off');
  const response=await h.post({prompt:'A cat'},'other-region-123456','FR','image',{languages:'fr-FR,ja-JP,ko-KR',timezone:'Europe/Paris'});
  assert.equal(response.status,200);assert.deepEqual(h.counts(),{generated:1,reviews:0});
});

test('regional enforcement does not enable video review',async()=>{
  const h=harness('block','off');
  assert.equal((await h.post({prompt:'Adult nude video'},'unchanged-video-123456','IN','video',{languages:'en-US',timezone:'Europe/Paris'})).status,200);
  assert.deepEqual(h.counts(),{generated:1,reviews:0});
});

test('reviewed UUID image requests retain the unreviewed task identity across regions',async()=>{
  const h=harness('allow','off'),id=crypto.randomUUID();
  const response=await h.post({prompt:'A cat'},id,'IN');
  assert.equal((await response.json()).generation_id,id);
  assert.equal(h.rows[0].id,id);
  await h.post({prompt:'A cat'},id,'FR');
  assert.equal(h.counts().generated,1);
});

test('a transport failure while polling keeps the original strict assessment',async()=>{
  const h=harness(null,'off');await h.post({prompt:'A cat'},'strict-poll-123456','IN');
  h.setDecision('throw');assert.equal((await h.post({prompt:'A cat'},'strict-poll-123456','IN')).status,503);
  assert.equal(h.rows[0].input_moderation_id,'mod_test');
  h.setDecision('allow');await h.post({prompt:'A cat'},'strict-poll-123456','IN');
  assert.equal(h.counts().generated,1);
});
