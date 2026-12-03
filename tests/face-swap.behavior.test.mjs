import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createFaceSwapEngine } from '../lib/face-swap/engine.ts';
import { faceSwapPlan, WAVESPEED_MODEL, REPLICATE_MODEL, REPLICATE_VERSION } from '../lib/face-swap/catalog.ts';
import { providerBody, parseTask, submitProvider, queryProvider, faceSwapConfigured } from '../lib/face-swap/providers.ts';
import { callbackUrl, verifyCallback } from '../lib/face-swap/signing.ts';
// No TypeScript compiler, Next server, browser, database, or paid provider calls.
const realFetch = globalThis.fetch;
const originalEnv = {...process.env};
test.afterEach(() => { globalThis.fetch = realFetch; for (const k of ['WAVESPEED_API_KEY','REPLICATE_API_TOKEN','NEXT_PUBLIC_WEB_URL','IMAGE_WEBHOOK_SIGNING_SECRET']) {
  if (originalEnv[k] === undefined) delete process.env[k]; else process.env[k] = originalEnv[k];
}});
function fixture(options = {}) {
  let now = Date.now(), version = 0, refunds = 0, deliveries = 0;
  const primary = faceSwapPlan()[0];
  let record = {uuid: randomUUID(), user_uuid:'owner', status:'processing', credits_used:10, generated_image_url:'',
    created_at:new Date(now).toISOString(), updated_at:'0', active_attempt_no:1, actual_provider:primary.provider, actual_model:primary.model, provider_last_state:'ready',
    request_params:{runtime:'face-swap-v1', requestedModel:'face-swap', mode:'edit', publicImageUrls:['https://example.com/target.png','https://example.com/donor.png']}};
  const submits = [], queries = [];
  const cas = async (r, patch) => {
    if (r.updated_at !== record.updated_at || r.status !== record.status || r.active_attempt_no !== record.active_attempt_no) return;
    record = {...record,...patch,updated_at:String(++version)}; return {...record};
  };
  const engine = createFaceSwapEngine({now:()=>now, taskId:randomUUID, get:async()=>({...record}), cas,
    submit:async (target,input,id,r) => {submits.push({target,input,id,r}); return options.submit ? options.submit(target,input,id,r) : {outcome:'accepted',taskId:id};},
    query:async (target,id) => {queries.push({target,id}); return options.query ? options.query(target,id) : {state:'succeeded',url:'https://example.com/output.png'};},
    deliver:async (r,url) => {if (options.deliveryError) throw Error('storage unavailable'); if (await cas(r,{status:'completed',generated_image_url:url})) deliveries++; return {...record};},
    fail:async (r,code) => {if (await cas(r,{status:'failed',error_message:code,refund_status:'succeeded'})) refunds++; return {...record};},
  });
  return {engine,cas,submits,queries,get record(){return {...record};},get refunds(){return refunds;},get deliveries(){return deliveries;},advance:(ms=5000)=>{now+=ms;}};
}
test('success: concurrent starts and callback/poll produce one job and one delivered image', async () => {
  const f=fixture(); await Promise.all([f.engine.start(f.record), f.engine.start(f.record)]);
  assert.equal(f.submits.length,1); assert.equal(f.submits[0].target.provider,'wavespeed');
  f.advance(); const r=f.record; await Promise.all([f.engine.sync(r),f.engine.webhook(r,1,'wavespeed',r.active_external_task_id)]);
  assert.equal(f.deliveries,1); assert.equal(f.refunds,0); assert.equal(f.record.status,'completed');
});
test('explicit failures retry WaveSpeed once then use Replicate with the same target/donor order', async () => {
  const f=fixture({submit:(t,i,id)=>t.provider==='wavespeed'?{outcome:'rejected',code:'capacity',retryable:true}:{outcome:'accepted',taskId:id}});
  await f.engine.start(f.record);
  assert.deepEqual(f.submits.map(s=>s.target.provider),['wavespeed','wavespeed','replicate']);
  assert.deepEqual(f.submits[2].input.images,f.submits[0].input.images);
  assert.equal(f.record.request_params.requestedModel,'face-swap'); assert.equal(f.record.actual_model,REPLICATE_MODEL);
  assert.equal(f.record.provider_attempts.at(-1).role,'fallback');
  f.advance(); await f.engine.sync(f.record); assert.equal(f.record.status,'completed'); assert.equal(f.refunds,0);
});
test('asynchronous task failures use the same bounded retry chain', async () => {
  const f=fixture({query:()=>({state:'failed',code:'capacity',retryable:true})});
  await f.engine.start(f.record); for(let i=0;i<3;i++){f.advance();await f.engine.sync(f.record);}
  assert.equal(f.submits.length,3); assert.equal(f.refunds,1);
});
test('exhaustion refunds once, stale callbacks cannot resurrect or charge', async () => {
  const f=fixture({submit:()=>({outcome:'rejected',code:'capacity',retryable:true})}); await f.engine.start(f.record);
  await Promise.all([f.engine.sync(f.record),f.engine.webhook(f.record,3,'replicate','late')]);
  assert.equal(f.submits.length,3); assert.equal(f.refunds,1); assert.equal(f.record.status,'failed');
});
test('unknown POST does not resubmit; a signed callback hint recovers through authenticated query', async () => {
  const f=fixture({submit:()=>({outcome:'unknown'})}); await f.engine.start(f.record);
  f.advance(15000); await f.engine.sync(f.record); assert.equal(f.submits.length,1); assert.equal(f.queries.length,0);
  await f.engine.webhook(f.record,1,'wavespeed','recovered'); assert.equal(f.queries[0].id,'recovered'); assert.equal(f.record.status,'completed');
});
test('callback concurrent with unknown-response persistence re-reads state and retains task identity', async () => {
  const f=fixture({submit:()=>({outcome:'unknown'})}); await f.engine.start(f.record);
  const stale=f.record; await f.cas(f.record,{provider_error_code:'state_changed'});
  await f.engine.webhook(stale,1,'wavespeed','recovered'); assert.equal(f.record.status,'completed'); assert.equal(f.submits.length,1);
});
test('unknown submission deadline refunds without fallback double spending', async () => {
  const f=fixture({submit:()=>({outcome:'unknown'})}); await f.engine.start(f.record); f.advance(21*60000); await f.engine.sync(f.record);
  assert.equal(f.refunds,1); assert.equal(f.submits.length,1);
});
test('policy rejection stops without retry or fallback', async () => {
  const f=fixture({query:()=>({state:'failed',code:'provider_policy_blocked',retryable:false})}); await f.engine.start(f.record); f.advance(); await f.engine.sync(f.record);
  assert.equal(f.submits.length,1); assert.equal(f.refunds,1);
});
test('wrong attempt/provider/identity is ignored; failed output storage retries delivery only', async () => {
  const options={deliveryError:true},f=fixture(options); await f.engine.start(f.record);
  await f.engine.webhook(f.record,2,'wavespeed','bad'); await f.engine.webhook(f.record,1,'replicate','bad'); await f.engine.webhook(f.record,1,'wavespeed','bad'); assert.equal(f.queries.length,0);
  f.advance(); await f.engine.sync(f.record); assert.equal(f.refunds,0);
  options.deliveryError=false; f.advance(15000); await f.engine.sync(f.record); assert.equal(f.deliveries,1); assert.equal(f.submits.length,1);
});
test('polling outages do not create duplicate work and eventually refund', async () => {
  const f=fixture({query:()=>{throw Error('offline');}}); await f.engine.start(f.record); f.advance(); await f.engine.sync(f.record);
  assert.equal(f.submits.length,1); f.advance(21*60000); await f.engine.sync(f.record); assert.equal(f.refunds,1);
});
test('both adapter payloads use exact models and target/donor roles', () => {
  const input={images:['https://example.com/target.png','https://example.com/donor.png']}; const [w,,r]=faceSwapPlan();
  const a=providerBody(w,input,'https://example.com/callback'),b=providerBody(r,input,'https://example.com/callback');
  assert.equal(a.image,input.images[0]); assert.equal(a.face_image,input.images[1]); assert.equal(a.enable_sync_mode,false); assert.equal(a.target_index,0);
  assert.equal(b.version,REPLICATE_VERSION); assert.equal(b.input.input_image,input.images[0]); assert.equal(b.input.swap_image,input.images[1]);
  assert.deepEqual(b.webhook_events_filter,['completed']);
});
test('HTTP adapters submit fixed endpoints, query independently, and never use legacy APIs', async () => {
  process.env.WAVESPEED_API_KEY='test-wave'; process.env.REPLICATE_API_TOKEN='test-replicate';
  for(const target of [faceSwapPlan()[0],faceSwapPlan()[2]]) {
    const calls=[]; globalThis.fetch=async(url,init)=>{calls.push({url:new URL(url),init});return Response.json(init.method==='POST'?{...(target.provider==='wavespeed'?{data:{id:'task'}}:{id:'task'})}:
      target.provider==='wavespeed'?{data:{id:'task',model:WAVESPEED_MODEL,status:'completed',outputs:['https://example.com/out.png']}}:{id:'task',model:REPLICATE_MODEL,version:REPLICATE_VERSION,status:'succeeded',output:'https://example.com/out.png'});};
    assert.equal((await submitProvider(target,{images:['a','b']},'id','https://example.com/cb')).outcome,'accepted');
    assert.equal((await queryProvider(target,'task')).state,'succeeded');
    if(target.provider==='wavespeed') {assert.equal(calls[0].url.searchParams.get('standard_webhook'),'https://example.com/cb');assert.equal(calls[1].url.pathname,'/api/v3/predictions/task/result');}
    else {assert.equal(JSON.parse(calls[0].init.body).version,REPLICATE_VERSION);assert.equal(calls[1].url.pathname,'/v1/predictions/task');}
  }
});
test('HTTP timeouts, malformed acceptance and server errors stay unknown; 429 is retryable', async () => {
  process.env.WAVESPEED_API_KEY='test'; const target=faceSwapPlan()[0],input={images:['a','b']};
  for(const status of [200,500,502,504,408]) {globalThis.fetch=async()=>Response.json({}, {status});assert.equal((await submitProvider(target,input,'id','https://example.com')).outcome,'unknown');}
  globalThis.fetch=async()=>{throw Error('network');}; assert.equal((await submitProvider(target,input,'id','https://example.com')).outcome,'unknown');
  globalThis.fetch=async()=>Response.json({}, {status:429}); assert.equal((await submitProvider(target,input,'id','https://example.com')).retryable,true);
  globalThis.fetch=async()=>Response.json({error:'Safety policy blocked'}, {status:403}); assert.equal((await submitProvider(target,input,'id','https://example.com')).retryable,false);
});
test('query parser rejects task/model/version mismatches and unsafe outputs', () => {
  const [w,,r]=faceSwapPlan();
  assert.throws(()=>parseTask(w,'id',{data:{id:'different',status:'completed',outputs:['https://example.com/a']}}));
  assert.throws(()=>parseTask(w,'id',{data:{id:'id',model:'other',status:'completed',outputs:['https://example.com/a']}}));
  assert.throws(()=>parseTask(r,'id',{id:'id',version:'other',status:'succeeded',output:'https://example.com/a'}));
  assert.throws(()=>parseTask(r,'id',{id:'id',status:'succeeded',output:'http://example.com/a'}));
  assert.equal(parseTask(w,'id',{data:{id:'id',status:'failed',error:'No face detected'}}).retryable,false);
});
test('missing primary is visibly unconfigured, and signed URLs bind job/provider/attempt', () => {
  delete process.env.WAVESPEED_API_KEY; process.env.REPLICATE_API_TOKEN='test'; process.env.NEXT_PUBLIC_WEB_URL='https://example.com'; process.env.IMAGE_WEBHOOK_SIGNING_SECRET='test-secret';
  assert.equal(faceSwapConfigured(),false); const id=randomUUID(),url=new URL(callbackUrl(id,1,'wavespeed'));
  assert.equal(verifyCallback(url).id,id);
  for(const [key,value] of [['id',randomUUID()],['provider','replicate'],['attempt','2'],['token','0'.repeat(64)]]) {
    const changed=new URL(url);changed.searchParams.set(key,value);assert.equal(verifyCallback(changed),null);
  }
});
test('legacy entry points explicitly dispatch face-swap jobs into their isolated runtime', () => {
  for(const file of ['lib/image-generation-status.ts','lib/moderation-provider-recovery.ts']) {
    const source=readFileSync(new URL(`../${file}`,import.meta.url),'utf8');assert.match(source,/face-swap-v1/);assert.match(source,/syncFaceSwap/);
  }
});
test('an abandoned ready job expires before a new paid submission',async()=>{
  const f=fixture();f.advance(21*60000);await f.engine.sync(f.record);assert.equal(f.submits.length,0);assert.equal(f.refunds,1);
});
test('callback acceptance is durable before asynchronous delivery or callback acknowledgement',async()=>{
  const f=fixture({submit:()=>({outcome:'unknown'})});await f.engine.start(f.record);
  const accepted=await f.engine.acceptWebhook(f.record,1,'wavespeed','durable-id');
  assert.equal(accepted.active_external_task_id,'durable-id');assert.equal(f.queries.length,0);
  await f.engine.sync(f.record);assert.equal(f.record.status,'completed');assert.equal(f.submits.length,1);
});
