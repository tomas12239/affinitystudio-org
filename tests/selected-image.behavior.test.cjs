const test=require('node:test');
const crypto=require('node:crypto').webcrypto;
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
function loader(mocks={},env={}) {
 const cache=new Map();
 const context=vm.createContext({process:{env},console,crypto,Buffer,URL,URLSearchParams,Request,Response,Headers,AbortSignal,Date,setTimeout,clearTimeout,fetch:async()=>{throw Error('UNMOCKED NETWORK');}});
 function load(file) {
  const full=path.resolve(root,file);if(cache.has(full))return cache.get(full);
  const exports={};cache.set(full,exports);
  const code=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInContext(`(function(exports,require){${code}\n})`,context)(exports,s=>{
   if(s==='server-only')return {};if(s in mocks)return mocks[s];if(s.startsWith('node:'))return require(s);
   const next=s.startsWith('@/')?path.join(root,s.slice(2)):path.resolve(path.dirname(full),s);
   return load(path.extname(next)?next:next+'.ts');
  });return exports;
 }
 return {load,context};
}
function fixture(options={}) {
 const l=loader();const catalog=l.load('lib/selected-image/catalog.ts');
 const model=options.model||'qwen-image',mode=options.mode||'t2i';
 const target=catalog.selectedImagePlan(model,mode)[0];
 let now=Date.now(),version=0;
 let record={uuid:crypto.randomUUID(),user_uuid:'owner',status:'processing',credits_used:10,generated_image_url:'',created_at:new Date(now).toISOString(),updated_at:'0',active_attempt_no:1,actual_provider:target.provider,actual_model:target.model,provider_last_state:'ready',request_params:{runtime:'selected-image-v1',requestedModel:model,mode,prompt:'A tea cup',aspectRatio:'1:1',publicImageUrls:mode==='edit'?['https://example.com/ref.png']:[]}};
 const submits=[],queries=[];let refunds=0,deliveries=0;
 const cas=async(r,p)=>{if(r.updated_at!==record.updated_at||r.active_attempt_no!==record.active_attempt_no||r.status!==record.status)return;record={...record,...p,updated_at:String(++version)};return {...record};};
 const deps={now:()=>now,taskId:()=>crypto.randomUUID(),get:async()=>({...record}),cas,
  submit:async(t,i,id,r)=>{submits.push({t,i,id,r});return options.submit?options.submit(t,i,id,r):{outcome:'accepted',taskId:id};},
  query:async(t,id)=>{queries.push({t,id});return options.query?options.query(t,id):{state:'succeeded',url:'https://example.com/output.png'};},
  deliver:async(r,url)=>{if(options.deliveryError)throw Error('R2 unavailable');const won=await cas(r,{status:'completed',generated_image_url:url});if(won)deliveries++;return record;},
  fail:async(r,code)=>{const won=await cas(r,{status:'failed',error_message:code,refund_status:'succeeded'});if(won)refunds++;return record;}};
 const engine=l.load('lib/selected-image/engine.ts').createSelectedImageEngine(deps);
 return {engine,get record(){return {...record};},submits,queries,get refunds(){return refunds;},get deliveries(){return deliveries;},advance:(ms=5000)=>{now+=ms;}};
}
for(const model of ['qwen-image','seedream-5-flash']) for(const mode of ['t2i','edit']) {
 test(`${model} ${mode}: selected primary actually submitted; duplicate start/poll/callback delivers once`,async()=>{
  const f=fixture({model,mode});await Promise.all([f.engine.start(f.record),f.engine.start(f.record)]);
  assert.equal(f.submits.length,1);assert.equal(f.submits[0].i.model,model);assert.equal(f.submits[0].i.mode,mode);
  assert.equal(f.submits[0].t.provider,model==='qwen-image'?'runware':'kie');
  f.advance();const r=f.record;
  await Promise.all([f.engine.sync(r),f.engine.webhook(r,1,r.actual_provider,r.active_external_task_id)]);
  assert.equal(f.record.status,'completed');assert.equal(f.deliveries,1);assert.equal(f.refunds,0);
 });
 test(`${model} ${mode}: bounded retry then same-model fallback, never Z-Image/Nano Banana`,async()=>{
  const f=fixture({model,mode,submit:(t,i,id,r)=>r.active_attempt_no<3?{outcome:'rejected',code:'capacity',retryable:true}:{outcome:'accepted',taskId:id}});
  await f.engine.start(f.record);assert.equal(f.submits.length,3);
  const final=f.submits[2].t;assert.equal(final.provider,model==='qwen-image'?'kie':'runware');
  assert.match(final.model,model==='qwen-image'?/^qwen\//:/seedream@5.0-flash/);
  f.advance();await f.engine.sync(f.record);assert.equal(f.record.status,'completed');assert.equal(f.refunds,0);
 });
}
test('all attempts fail: exactly one refund, late callback cannot resurrect task',async()=>{
 const f=fixture({submit:()=>({outcome:'rejected',code:'capacity',retryable:true})});await f.engine.start(f.record);
 assert.equal(f.refunds,1);assert.equal(f.submits.length,3);const r=f.record;
 await Promise.all([f.engine.sync(r),f.engine.webhook(r,3,'kie','late')]);assert.equal(f.refunds,1);assert.equal(f.record.status,'failed');
});
test('unknown Runware submission: retain persisted UUID, query it without resubmitting',async()=>{
 const f=fixture({submit:()=>({outcome:'unknown'})});await f.engine.start(f.record);const id=f.record.active_external_task_id;
 assert.ok(id);f.advance(15000);await f.engine.sync(f.record);assert.equal(f.queries[0].id,id);assert.equal(f.submits.length,1);assert.equal(f.record.status,'completed');
});
test('unknown KIE submission recovered by signed callback identity and provider query',async()=>{
 const f=fixture({model:'seedream-5-flash',submit:()=>({outcome:'unknown'})});await f.engine.start(f.record);
 assert.equal(f.record.active_external_task_id,null);await f.engine.webhook(f.record,1,'kie','recovered-task');
 assert.equal(f.record.status,'completed');assert.equal(f.submits.length,1);
});
test('unknown KIE submission deadline refunds without another provider task',async()=>{
 const f=fixture({model:'seedream-5-flash',submit:()=>({outcome:'unknown'})});await f.engine.start(f.record);f.advance(21*60000);await f.engine.sync(f.record);
 assert.equal(f.refunds,1);assert.equal(f.submits.length,1);
});
test('provider policy rejection never retries or falls back',async()=>{
 const f=fixture({query:()=>({state:'failed',code:'provider_policy_blocked',retryable:false})});await f.engine.start(f.record);f.advance();await f.engine.sync(f.record);
 assert.equal(f.submits.length,1);assert.equal(f.refunds,1);
});
test('stale/wrong task webhook ignored; R2 failure retries delivery without generation',async()=>{
 const options={deliveryError:true};const f=fixture(options);await f.engine.start(f.record);
 await f.engine.webhook(f.record,2,'runware','wrong');await f.engine.webhook(f.record,1,'runware','wrong');assert.equal(f.queries.length,0);
 f.advance();await f.engine.sync(f.record);assert.equal(f.submits.length,1);assert.equal(f.refunds,0);
 options.deliveryError=false;f.advance(15000);await f.engine.sync(f.record);assert.equal(f.record.status,'completed');assert.equal(f.submits.length,1);
});
test('network errors while polling do not cause a second generation; deadline refunds',async()=>{
 const f=fixture({query:()=>{throw Error('offline');}});await f.engine.start(f.record);f.advance();await f.engine.sync(f.record);assert.equal(f.submits.length,1);assert.equal(f.refunds,0);
 f.advance(21*60000);await f.engine.sync(f.record);assert.equal(f.refunds,1);
});
test('provider payloads preserve exact model, reference input, explicit size and callback',()=>{
 const l=loader();const {selectedImagePlan}=l.load('lib/selected-image/catalog.ts');const {providerBody}=l.load('lib/selected-image/providers.ts');
 for(const model of ['qwen-image','seedream-5-flash'])for(const mode of ['t2i','edit'])for(const t of [selectedImagePlan(model,mode)[0],selectedImagePlan(model,mode)[2]]) {
  const b=providerBody(t,{model,mode,prompt:'tea',aspectRatio:'1:1',images:mode==='edit'?['https://example.com/input.png']:[]},'id','https://example.com/callback');
  const p=Array.isArray(b)?b[0]:b;assert.equal(p.model,t.model);assert.equal(p.webhookURL||p.callBackUrl,'https://example.com/callback');
  if(mode==='edit') assert.ok(p.inputs?.referenceImages?.length||p.input?.image_url||p.input?.image_urls?.length);
  else assert.equal(p.inputs,undefined);
  if(t.provider==='runware' && model==='seedream-5-flash') {assert.equal(p.resolution,undefined);assert.equal(p.steps,undefined);}
 }
});
test('provider parser rejects unrelated task/model and malformed results',()=>{
 const {parseTask}=loader().load('lib/selected-image/providers.ts');const r={provider:'runware',model:'runware:108@1'},k={provider:'kie',model:'seedream/5-flash-text-to-image'};
 assert.throws(()=>parseTask(r,'ours',{data:[{taskUUID:'other',imageURL:'https://x.test/a.png'}]}),/identity/);
 assert.throws(()=>parseTask(k,'ours',{data:{taskId:'ours',model:'nano-banana'}}),/model_identity/);
 assert.equal(parseTask(r,'ours',{data:[{taskUUID:'ours',imageURL:'https://x.test/a.png'}]}).state,'succeeded');
 assert.throws(()=>parseTask(k,'ours',{data:{taskId:'ours',state:'success',resultJson:'oops'}}),/invalid_provider/);
});
test('transport: 5xx/lost response stays unknown; explicit 429 can retry',async()=>{
 const l=loader({}, {RUNWARE_API_KEY:'test',KIE_API_KEY:'test'});const {submitProvider}=l.load('lib/selected-image/providers.ts');
 for(const status of [503,408,429]){l.context.fetch=async()=>Response.json({code:status},{status});const result=await submitProvider({provider:'kie',model:'seedream/5-flash-text-to-image'},{model:'seedream-5-flash',mode:'t2i',prompt:'tea',aspectRatio:'1:1',images:[]},'id','https://example.com/cb');assert.equal(result.outcome,status===429?'rejected':'unknown');}
});
test('callback authentication binds family, generation, provider and attempt',()=>{
 const {callbackUrl,verifyCallback}=loader({}, {KIE_API_KEY:'test',NEXT_PUBLIC_WEB_URL:'https://www.phototea.art'}).load('lib/selected-image/signing.ts');
 const url=new URL(callbackUrl('qwen-image',crypto.randomUUID(),1,'runware'));assert.ok(verifyCallback('qwen-image',url));
 assert.equal(verifyCallback('seedream-5-flash',url),null);url.searchParams.set('attempt','2');assert.equal(verifyCallback('qwen-image',url),null);
});

function httpFixture() {
 const records=new Map(),debits=new Map(),refunds=new Map(); let owner='owner',starts=0,balance=100,insertFails=false;
 const modelDb={findImageGenerationByUuid:async id=>records.get(id),ImageGenerationStatus:{Processing:'processing'},insertImageGeneration:async r=>{if(insertFails)throw Error('db unavailable');if(records.has(r.uuid))throw Error('duplicate');records.set(r.uuid,r);}};
 const l=loader({
  'next/server':{NextResponse:{json:(body,options)=>Response.json(body,options)}},
  '@/lib/content-moderation':{withContentModeration:(r,k,p,h)=>h(r)},
  '@/lib/moderation-context':{moderatedTaskId:()=>undefined},
  '@/services/user':{getUserUuid:async()=>owner},
  '@/services/credit':{CreditsAmount:{GenerateCost:10},CreditsTransType:{Refund:'refund'},getUserCredits:async()=>({left_credits:balance}),reserveGenerationCredits:async r=>{debits.set(r.trans_no,r);return true;},increaseCredits:async r=>refunds.set(r.trans_no,r)},
  '@/lib/regional-delay':{applyGenerationWait:async()=>{}},
  '@/models/image-generation':modelDb,
  '@/models/image-generation-batch':{findImageGenerationBatchByUuid:async()=>undefined},
  '@/lib/image-generation-assets':{prepareGenerationInputUrls:async({urls})=>urls},
  '@/lib/hash':{getUuid:()=>crypto.randomUUID()},'@/lib/time':{getOneYearLaterTimestr:()=>new Date().toISOString()},
  './runtime':{selectedImageEngine:{start:async r=>{starts++;return r;},webhook:async()=>{}},syncSelectedImage:async r=>r,selectedImageStatus:r=>r},
 });
 const h=l.load('lib/selected-image/http.ts');
 const request=(body)=>new Request('https://example.com/api/qwen-image/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {h,records,debits,refunds,get starts(){return starts;},set owner(v){owner=v;},set balance(v){balance=v;},set insertFails(v){insertFails=v;},request};
}
test('HTTP concurrent duplicate submit shares real parent reservation and starts one upstream task',async()=>{
 const f=httpFixture(),body={model:'qwen-image',mode:'t2i',prompt:'Tea',client_request_id:crypto.randomUUID()};
 const results=await Promise.all([f.h.generateSelectedImage('qwen-image',f.request(body)),f.h.generateSelectedImage('qwen-image',f.request(body))]);
 assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(f.debits.size,1);assert.equal(f.records.size,1);assert.equal(f.starts,1);
 const record=[...f.records.values()][0];assert.equal(record.actual_provider,'runware');assert.equal(record.actual_model,'runware:108@1');assert.equal(record.provider_last_state,'ready');
 const retry=await f.h.generateSelectedImage('qwen-image',f.request(body));assert.equal(retry.status,200);assert.equal(f.starts,1);
 const conflict=await f.h.generateSelectedImage('qwen-image',f.request({...body,prompt:'Different'}));assert.equal(conflict.status,409);assert.equal(f.debits.size,1);
});
test('HTTP rejects unauthenticated, mismatched model, missing reference, excessive references and invalid ratios before debit',async()=>{
 const f=httpFixture(),body={model:'qwen-image',mode:'t2i',prompt:'Tea',client_request_id:crypto.randomUUID()};
 f.owner='';assert.equal((await f.h.generateSelectedImage('qwen-image',f.request(body))).status,401);f.owner='owner';
 for(const patch of [{model:'seedream-5-flash'},{mode:'edit'},{imageUrls:['x']},{mode:'edit',imageUrls:['x','y']},{aspect_ratio:'21:9'},{user_uuid:'intruder'},{client_request_id:'bad'}]) {
  const r=await f.h.generateSelectedImage('qwen-image',f.request({...body,...patch}));assert.ok(r.status>=400);
 }
 assert.equal(f.debits.size,0);assert.equal(f.starts,0);
});
test('HTTP status cannot cross model namespaces or owners; webhook needs its signature',async()=>{
 const f=httpFixture(),body={model:'qwen-image',mode:'t2i',prompt:'Tea',client_request_id:crypto.randomUUID()};
 await f.h.generateSelectedImage('qwen-image',f.request(body));
 const r={nextUrl:new URL(`https://example.com/status?generation_id=${body.client_request_id}`)};
 assert.equal((await f.h.getSelectedImageStatus('qwen-image',r)).status,200);
 assert.equal((await f.h.getSelectedImageStatus('seedream-5-flash',r)).status,404);
 f.owner='intruder';assert.equal((await f.h.getSelectedImageStatus('qwen-image',r)).status,403);
 assert.equal((await f.h.selectedImageWebhook('qwen-image',r)).status,401);
});
test('shared refund helper uses one deterministic ledger transaction after duplicate failure and reconciliation',async()=>{
 let record={uuid:crypto.randomUUID(),user_uuid:'owner',status:'processing',actual_provider:'runware',active_attempt_no:1,active_external_task_id:'task',credits_used:10};
 const ledger=new Map();let writes=0;
 const db={from:()=>{let patch,filters=[];const q={update:p=>{patch=p;return q;},eq:(k,v)=>{filters.push([k,v]);return q;},select:async()=>{if(filters.every(([k,v])=>record[k]===v)){record={...record,...patch};return {data:[{...record}]};}return {data:[]};}};return q;}};
 const l=loader({
  '@/models/db':{getSupabaseClient:()=>db,getTableName:n=>n},
  '@/models/image-generation':{ImageGenerationStatus:{Processing:'processing',Failed:'failed'},findImageGenerationByUuid:async()=>record,updateImageGeneration:async(id,p)=>{record={...record,...p};}},
  '@/models/credit':{findCreditByTransNo:async n=>ledger.get(n)},
  '@/lib/image-generation-common':{},
  '@/services/credit':{CreditsAmount:{GenerateCost:10},CreditsTransType:{Refund:'refund'},increaseCredits:async r=>{if(ledger.has(r.trans_no))throw Error('duplicate');ledger.set(r.trans_no,r);writes++;}},
  '@/lib/time':{getOneYearLaterTimestr:()=>new Date().toISOString()},
 });
 const h=l.load('lib/image-generation-finalizer.ts');const input={record:{...record},errorCode:'generation_failed_refunded',providerMessage:'failed',stage:'selected_image',provider:'runware',attemptNo:1,externalTaskId:'task'};
 await Promise.all([h.failImageGenerationAndRefundOnce(input),h.failImageGenerationAndRefundOnce(input)]);
 await h.reconcileImageGenerationRefund(record);
 assert.equal(writes,1);assert.equal(ledger.size,1);assert.equal(record.refund_status,'succeeded');assert.equal(ledger.get(`image-refund:${record.uuid}`).credits,10);
});

test('unexpected exception after POST keeps the task unknown rather than refunding or resubmitting',async()=>{
 const f=fixture({submit:()=>{throw Error('malformed accepted response');}});
 await f.engine.start(f.record);assert.equal(f.record.provider_last_state,'unknown');assert.equal(f.submits.length,1);assert.equal(f.refunds,0);
 f.advance(15000);await f.engine.sync(f.record);assert.equal(f.record.status,'completed');assert.equal(f.submits.length,1);
});

test('Seedream charges and persists 15 per image in both modes; Qwen remains 10',async()=>{
 for(const model of ['seedream-5-flash','qwen-image'])for(const mode of ['t2i','edit']){
  const f=httpFixture(),cost=model==='seedream-5-flash'?15:10;
  const body={model,mode,prompt:'Tea',client_request_id:crypto.randomUUID(),...(mode==='edit'?{imageUrls:['https://example.com/ref.png']}:{})};
  f.balance=cost-1;assert.equal((await f.h.generateSelectedImage(model,f.request(body))).status,402);assert.equal(f.debits.size,0);
  f.balance=cost;assert.equal((await f.h.generateSelectedImage(model,f.request(body))).status,200);
  assert.equal([...f.debits.values()][0].credits,cost);assert.equal([...f.records.values()][0].credits_used,cost);
  await f.h.generateSelectedImage(model,f.request(body));assert.equal(f.debits.size,1);
 }
});
test('failed Seedream record creation refunds its actual 15-credit reservation',async()=>{
 const f=httpFixture();f.insertFails=true;
 const body={model:'seedream-5-flash',mode:'t2i',prompt:'Tea',client_request_id:crypto.randomUUID()};
 assert.equal((await f.h.generateSelectedImage(body.model,f.request(body))).status,500);
 assert.equal([...f.debits.values()][0].credits,15);assert.equal([...f.refunds.values()][0].credits,15);
});
test('batch preflight requires 15 per Seedream image and keeps legacy models at 10',async()=>{
 let balance=29,inserts=0;
 const l=loader({
  'next/server':{NextResponse:{json:Response.json}},
  '@/lib/regional-delay':{applyGenerationWait:async()=>{}},
  '@/lib/hash':{getUuid:()=>crypto.randomUUID()},
  '@/models/image-generation-batch':{insertImageGenerationBatch:async b=>{inserts++;return b;}},
  '@/services/user':{getUserUuid:async()=> 'owner'},
  '@/services/credit':{getUserCredits:async()=>({left_credits:balance})},
  '@/lib/generation-content-safety':{generationCountryFromHeaders:()=> 'US',imageSafetyErrorForClient:x=>x,moderateGenerationPrompt:()=>({allowed:true}),videoBrowserSignalsFromHeaders:()=>({})},
 });
 const {POST}=l.load('app/api/generate-batch/route.ts');
 const req=model=>new Request('https://example.com/api/generate-batch',{method:'POST',body:JSON.stringify({prompt:'Tea',mode:'t2i',output_count:2,model})});
 assert.equal((await POST(req('seedream-5-flash'))).status,402);assert.equal(inserts,0);
 balance=30;assert.equal((await POST(req('seedream-5-flash'))).status,200);
 balance=20;assert.equal((await POST(req('qwen-image'))).status,200);assert.equal(inserts,2);
});
