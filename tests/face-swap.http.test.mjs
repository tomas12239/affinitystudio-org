import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Native type erasure only. No Next/TS build or real network calls.
function loader(mocks, env={}) {
  const context=vm.createContext({process:{env},console:{info(){},error(){},warn(){}},crypto:webcrypto,Buffer,URL,URLSearchParams,Request,Response,Headers,AbortSignal,Date,
    fetch:async()=>{throw Error('UNMOCKED NETWORK');}});
  const cache=new Map();
  async function moduleFor(file) {
    if(cache.has(file))return cache.get(file);
    const code=stripTypeScriptTypes(readFileSync(file,'utf8'));
    const module=new vm.SourceTextModule(code,{context,identifier:file});cache.set(file,module);
    await module.link(async(specifier,parent)=>{
      if(specifier==='server-only' || specifier in mocks || specifier.startsWith('node:')) {
        const exports=specifier==='server-only'?{}:specifier in mocks?mocks[specifier]:await import(specifier);
        return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v]of Object.entries(exports))this.setExport(k,v);},{context});
      }
      let next=specifier.startsWith('@/')?path.join(root,specifier.slice(2)):path.resolve(path.dirname(parent.identifier),specifier);
      if(!existsSync(next))next+='.ts';return moduleFor(next);
    });return module;
  }
  return async(file)=>{const m=await moduleFor(path.join(root,file));if(m.status==='linked')await m.evaluate();return m.namespace;};
}
async function fixture() {
  const records=new Map(),charges=new Map(),refunds=new Map();let uploads=0,submits=0,owner='owner',configured=true,lookupError=false,moderatedInputs=[],balance=100,insertFails=false;
  const envelopeMap=new Map(),batches=new Map(),background=[];let defer=false;
  const copy=r=>r?structuredClone(r):undefined;
  const table=()=>{
    let id,requestId,matchOwner;
    const q={select(){return q;},eq(k,v){if(k==='uuid')id=v;if(k==='client_request_id')requestId=v;if(k==='user_uuid')matchOwner=v;return q;},
      maybeSingle:async()=>({data:envelopeMap.get(`${matchOwner}:${requestId}`)||null,error:lookupError?Error('db outage'):null})};return q;
  };
  const load=loader({
    'next/server':{NextRequest:Request,NextResponse:{json:Response.json},after:cb=>defer?background.push(cb):cb()},
    '@/lib/content-moderation':{withContentModeration:async(req,kind,provider,fn)=>{moderatedInputs.push((await req.clone().json()).imageUrls);return fn(req);}},
    '@/lib/moderation-context':{moderatedTaskId:()=>undefined},
    '@/lib/hash':{getUuid:()=>webcrypto.randomUUID()},
    '@/lib/time':{getOneYearLaterTimestr:()=>new Date(Date.now()+31536000000).toISOString()},
    '@/services/user':{getUserUuid:async()=>owner},
    '@/models/db':{getSupabaseClient:()=>({from:table}),getTableName:n=>n},
    '@/models/image-generation':{ImageGenerationStatus:{Processing:'processing'},findImageGenerationByUuid:async id=>copy(records.get(id)),
      insertImageGeneration:async r=>{if(insertFails)throw Error('db unavailable');if(records.has(r.uuid))throw Error('unique');records.set(r.uuid,copy(r));}},
    '@/services/credit':{CreditsAmount:{GenerateCost:10},CreditsTransType:{Refund:'refund'},getUserCredits:async()=>({left_credits:balance}),
      reserveGenerationCredits:async r=>{charges.set(r.trans_no,r);return true;},increaseCredits:async r=>refunds.set(r.trans_no,r)},
    '@/models/image-generation-batch':{findImageGenerationBatchByUuid:async id=>batches.get(id)},
    '@/lib/regional-delay':{applyGenerationWait:async()=>{}},
    '@/lib/image-generation-assets':{prepareGenerationInputUrls:async({urls})=>{uploads++;return urls;}},
    './runtime':{faceSwapEngine:{start:async r=>{submits++;return r;},webhook:async()=>{},acceptWebhook:async r=>r},faceSwapStatus:r=>r,syncFaceSwap:async r=>r},
    './providers':{faceSwapConfigured:()=>configured,callbackTaskId:(_provider,p)=>p.id},
  });
  const http=await load('lib/face-swap/http.ts');
  const body=(id=webcrypto.randomUUID())=>({client_request_id:id,model:'face-swap',mode:'edit',imageUrls:['https://example.com/target.png','https://example.com/donor.png']});
  const request=(b,url='https://example.com/api/face-swap/generate')=>{const r=new Request(url,{method:'POST',headers:{'content-type':'application/json','x-generation-request-id':b.client_request_id||''},body:JSON.stringify(b)});r.nextUrl=new URL(url);return r;};
  const status=async(query)=>{const r=new Request(`https://example.com/api/face-swap/status?${new URLSearchParams(query)}`);r.nextUrl=new URL(r.url);return http.getFaceSwapStatus(r);};
  return {http,body,request,status,records,charges,refunds,envelopeMap,batches,background,set defer(v){defer=v;},get uploads(){return uploads;},get submits(){return submits;},get moderatedInputs(){return moderatedInputs;},set balance(v){balance=v;},set insertFails(v){insertFails=v;},set owner(v){owner=v;},set configured(v){configured=v;},set lookupError(v){lookupError=v;}};
}
test('generate requires auth and exactly two images, and rejects alternate model selection',async()=>{
  const f=await fixture();f.owner='';assert.equal((await f.http.generateFaceSwap(f.request(f.body()))).status,401);f.owner='owner';
  for(const patch of [{imageUrls:['https://example.com/a']},{imageUrls:[]},{model:'qwen-image'},{client_request_id:'bad'}]) {
    assert.equal((await f.http.generateFaceSwap(f.request({...f.body(),...patch}))).status,400);
  }
  assert.equal(f.charges.size,0);assert.equal(f.submits,0);
});
test('unconfigured WaveSpeed returns an explicit error before any credit reservation',async()=>{
  const f=await fixture();f.configured=false;const result=await f.http.generateFaceSwap(f.request(f.body()));
  assert.equal(result.status,503);assert.equal((await result.json()).error,'face_swap_not_configured');assert.equal(f.charges.size,0);assert.equal(f.submits,0);
});
test('duplicate concurrent submit charges and starts once; persists ordered inputs and fixed model',async()=>{
  const f=await fixture(),b=f.body();const results=await Promise.all([f.http.generateFaceSwap(f.request(b)),f.http.generateFaceSwap(f.request(b))]);
  for(const r of results)assert.equal(r.status,200);
  assert.equal(f.charges.size,1);assert.equal(f.submits,1);assert.equal(f.records.size,1);
  const record=f.records.get(b.client_request_id);assert.equal(record.credits_used,20);assert.equal(record.actual_provider,'wavespeed');
  assert.equal(record.request_params.requestedModel,'face-swap');assert.equal(record.request_params.runtime,'face-swap-v1');
  assert.deepEqual(record.request_params.publicImageUrls,b.imageUrls);assert.deepEqual(f.moderatedInputs[0],b.imageUrls);
});
test('same request ID cannot change inputs or cross owners; status checks ownership',async()=>{
  const f=await fixture(),b=f.body();await f.http.generateFaceSwap(f.request(b));
  const changed={...b,imageUrls:[b.imageUrls[1],b.imageUrls[0]]};assert.equal((await f.http.generateFaceSwap(f.request(changed))).status,409);
  f.owner='other';assert.equal((await f.http.generateFaceSwap(f.request(b))).status,409);
  assert.equal((await f.status({generation_id:b.client_request_id})).status,403);assert.equal(f.submits,1);assert.equal(f.charges.size,1);
});
test('lost response resolves only the authenticated face-swap moderation envelope',async()=>{
  const f=await fixture(),b=f.body();await f.http.generateFaceSwap(f.request(b));
  const client='original-client';f.envelopeMap.set(`owner:${client}`,{id:b.client_request_id,endpoint:'/api/face-swap/generate/'});
  const r=await f.status({client_request_id:client});assert.equal(r.status,200);assert.equal((await r.json()).data.uuid,b.client_request_id);
  f.envelopeMap.set(`owner:${client}`,{id:b.client_request_id,endpoint:'/api/qwen-image/generate'});
  assert.equal((await f.status({client_request_id:client})).status,404);
  f.lookupError=true;assert.equal((await f.status({client_request_id:client})).status,503);
});
test('new client IDs create independent per-image charges for requested quantity',async()=>{
  const f=await fixture();await Promise.all(Array.from({length:4},()=>f.http.generateFaceSwap(f.request(f.body()))));
  assert.equal(f.charges.size,4);assert.equal(f.records.size,4);assert.equal(f.submits,4);
  assert.equal([...f.charges.values()].reduce((s,c)=>s+c.credits,0),80);
});
test('entry grouping uses the real gallery rule: IP first, then timezone aliases and Chinese browser language',async()=>{
  let country='FR';
  const load=loader({'server-only':{},'@opennextjs/cloudflare':{getCloudflareContext:()=>({cf:{country}})},'next/cache':{unstable_noStore:()=>{}},
    '@/data/portrait-gallery/assets.json':{default:JSON.parse(readFileSync(path.join(root,'data/portrait-gallery/assets.json'),'utf8'))}});
  const {getPortraitGallery}=await load('lib/portrait-gallery.server.ts');
  const resolveBrowserGalleryGroup = hints => getPortraitGallery(hints).length ? 'non-default' : 'default';
  assert.equal(await resolveBrowserGalleryGroup({timeZone:'Europe/Paris',languages:['fr-FR']}),'non-default');
  country='US';assert.equal(await resolveBrowserGalleryGroup({timeZone:'Europe/Paris',languages:['fr-FR']}),'default');
  country='FR';assert.equal(await resolveBrowserGalleryGroup({timeZone:'US/Pacific',languages:['en-US']}),'default');
  country='CN';assert.equal(await resolveBrowserGalleryGroup({timeZone:'US/Pacific',languages:['en-US']}),'default');
  country='FR';
  assert.equal(await resolveBrowserGalleryGroup({timeZone:'Europe/Paris',languages:['zh-CN']}),'default');
  country=undefined;assert.equal(await resolveBrowserGalleryGroup({timeZone:'Asia/Shanghai',languages:['en-US']}),'default');
});
test('shared finalizer refunds a face-swap task once and reconciles a transient credit-write failure',async()=>{
  let record={uuid:webcrypto.randomUUID(),user_uuid:'owner',status:'processing',credits_used:10,actual_provider:'wavespeed',active_attempt_no:1,active_external_task_id:'task'};
  const ledger=new Map();let unavailable=true;
  const table=()=>{let patch={},filters=[];const q={update(p){patch=p;return q;},eq(k,v){filters.push([k,v]);return q;},
    select:async()=>{if(filters.some(([k,v])=>record[k]!==v))return {data:[],error:null};record={...record,...patch};return {data:[{...record}],error:null};}};return q;};
  const load=loader({
    '@/models/db':{getSupabaseClient:()=>({from:table}),getTableName:n=>n},
    '@/types/image-generation':{ImageGeneration:undefined,ImageProviderAttemptEvent:undefined},
    '@/models/image-generation':{ImageGenerationStatus:{Processing:'processing',Failed:'failed',Completed:'completed'},appendImageProviderAttemptEvent:async()=>{},findImageGenerationByUuid:async()=>({...record}),updateImageGeneration:async(_id,p)=>{record={...record,...p};}},
    '@/models/credit':{findCreditByTransNo:async id=>ledger.get(id)},
    '@/lib/image-generation-common':{downloadAndUploadToR2:async()=>{throw Error('not used');}},
    '@/lib/time':{getOneYearLaterTimestr:()=>new Date(Date.now()+31536000000).toISOString()},
    '@/services/credit':{CreditsAmount:{GenerateCost:10},CreditsTransType:{Refund:'refund'},increaseCredits:async p=>{if(unavailable)throw Error('credits unavailable');ledger.set(p.trans_no,p);}},
  });
  const {failImageGenerationAndRefundOnce,reconcileImageGenerationRefund}=await load('lib/image-generation-finalizer.ts');
  const input={record:{...record},errorCode:'generation_failed_refunded',providerMessage:'provider_failed',stage:'face_swap',provider:'wavespeed',attemptNo:1,externalTaskId:'task',fallbackExhausted:true};
  await failImageGenerationAndRefundOnce(input);assert.equal(record.status,'failed');assert.equal(record.refund_status,'failed');assert.equal(ledger.size,0);
  unavailable=false;await Promise.all([reconcileImageGenerationRefund({...record}),failImageGenerationAndRefundOnce(input)]);
  assert.equal(ledger.size,1);assert.equal(record.refund_status,'succeeded');assert.equal([...ledger.values()][0].credits,10);
});

test('face swap requires 20 credits and ignores client-supplied lower prices',async()=>{
 const f=await fixture(),body={...f.body(),credits:1};f.balance=19;
 assert.equal((await f.http.generateFaceSwap(f.request(body))).status,402);assert.equal(f.charges.size,0);
 f.balance=20;assert.equal((await f.http.generateFaceSwap(f.request(body))).status,200);
 assert.equal([...f.charges.values()][0].credits,20);assert.equal([...f.records.values()][0].credits_used,20);
});
test('failed face-swap record creation refunds 20 credits',async()=>{
 const f=await fixture();f.insertFails=true;
 assert.equal((await f.http.generateFaceSwap(f.request(f.body()))).status,500);
 assert.equal([...f.charges.values()][0].credits,20);assert.equal([...f.refunds.values()][0].credits,20);
});

test('batch children reuse AI Image batch fields, owner validation, price and idempotency',async()=>{
 const f=await fixture(),batchId='qa-batch';f.batches.set(batchId,{user_uuid:'owner',prompt:'Image face swap',mode:'edit',output_count:2});
 const first={...f.body(),batch_id:batchId,batch_index:1},second={...f.body(),batch_id:batchId,batch_index:2};
 for(const b of [first,second,first])assert.equal((await f.http.generateFaceSwap(f.request(b))).status,200);
 assert.equal(f.charges.size,2);assert.equal(f.records.size,2);
 assert.equal(f.records.get(first.client_request_id).batch_id,batchId);assert.equal(f.records.get(second.client_request_id).batch_index,2);
 assert.equal([...f.charges.values()].reduce((sum,c)=>sum+c.credits,0),40);
 for(const patch of [{batch_index:3},{batch_index:0},{batch_id:'missing'}])assert.equal((await f.http.generateFaceSwap(f.request({...f.body(),...first,...patch}))).status,400);
 f.owner='another';assert.equal((await f.http.generateFaceSwap(f.request(first))).status,400);assert.equal(f.charges.size,2);
});
test('durable submit and status acknowledge before background provider/storage work',async()=>{
 const f=await fixture();f.defer=true;const b=f.body();
 assert.equal((await f.http.generateFaceSwap(f.request(b))).status,200);assert.equal(f.submits,0);assert.equal(f.charges.size,1);
 assert.equal((await f.status({generation_id:b.client_request_id})).status,200);assert.equal(f.submits,0);
 for(const task of f.background)await task();assert.equal(f.submits,1);
});
test('R2 failures preserve a completed provider result and retry storage without generating/refunding',async()=>{
 let row={uuid:'id',user_uuid:'owner',status:'processing',active_attempt_no:1,actual_provider:'wavespeed',active_external_task_id:'paid',updated_at:new Date(0).toISOString(),request_params:{runtime:'face-swap-v1',requestedModel:'face-swap'}};
 let uploads=0,refunds=0,storageError=true;
 const q=()=>{let patch;const filters=[];const query={update:p=>{patch=p;return query;},eq:(k,v)=>{filters.push([k,v]);return query;},is:(k,v)=>{filters.push([k,v]);return query;},select:()=>query,maybeSingle:async()=>{if(filters.some(([k,v])=>!k.includes('->')&&row[k]!==v&&!(row[k]==null&&v==null)))return {data:null};row={...row,...patch};return {data:row};}};return query;};
 const load=loader({
  '@/models/db':{getSupabaseClient:()=>({from:q}),getTableName:x=>x},'@/models/image-generation':{findImageGenerationByUuid:async()=>row},
  '@/lib/image-generation-finalizer':{failImageGenerationAndRefundOnce:async()=>{refunds++;},reconcileImageGenerationRefund:async()=>{}},
  '@/lib/image-generation-assets':{downloadValidateAndStoreGeneratedImage:async()=>{uploads++;assert.equal(row.status,'completed');assert.equal(row.generated_image_url,'https://provider.test/result.png');if(storageError)throw Error('R2 unavailable');return {url:'https://media.test/result.webp'};}},
  '@/lib/content-moderation-output':{gateImageOutput:async()=>false,resumeModeratedOutput:async()=>{},readModeratedTask:async()=>row},
  './engine':{createFaceSwapEngine:d=>d,isFaceSwapJob:()=>true},'./signing':{callbackUrl:()=>''},'./providers':{submitProvider:async()=>{throw Error('must not generate');},queryProvider:async()=>{}},
 });
 const runtime=await load('lib/face-swap/runtime.ts');await runtime.faceSwapEngine.deliver(row,'https://provider.test/result.png');
 assert.equal(row.status,'completed');assert.equal(runtime.faceSwapStatus(row).storage_pending,true);assert.equal(refunds,0);
 storageError=false;row={...row,provider_next_poll_at:null};await runtime.syncFaceSwap(row);
 assert.equal(runtime.faceSwapStatus(row).generated_image_url,'https://media.test/result.webp');assert.equal(runtime.faceSwapStatus(row).storage_pending,false);assert.equal(uploads,2);assert.equal(refunds,0);
});


test('regional submission gate rejects IP, timezone and any Chinese/Indian language before all side effects',async()=>{
  const cases = [
    ...['JP','KR','CN','HK','MO','TW','SG','US','GB','BG','BE','AE','BR','IN'].map(country=>({'cf-ipcountry':country})),
    ...['Asia/Kolkata','Asia/Calcutta','US/Pacific','Asia/Shanghai'].map(zone=>({'x-video-browser-timezone':zone})),
    ...['zh-CN','zh-TW','zh-Hans','zh-Hant','ZH_hAnT','hi','en-IN'].flatMap(tag=>[0,1,2].map(position=>{
      const list=['fr-FR','en-CA'];list.splice(position,0,tag);return {'x-video-browser-languages':list.join(',')};
    })),
    {'accept-language':'fr-FR,en-CA;q=0.9,zh;q=0.1'},
    {'x-video-browser-languages':'fr-FR','accept-language':'en-CA,zh-Hant;q=0.1'},
  ];
  for(const headers of cases){
    const f=await fixture(),req=f.request({...f.body(),country:'FR'});
    req.headers.set('cf-ipcountry','FR');
    for(const [k,v]of Object.entries(headers))req.headers.set(k,v);
    const result=await f.http.generateFaceSwap(req);
    assert.equal(result.status,403,JSON.stringify(headers));
    assert.equal((await result.json()).error,'face_swap_region_restricted');
    assert.equal(f.moderatedInputs.length,0);assert.equal(f.uploads,0);
    assert.equal(f.charges.size,0);assert.equal(f.records.size,0);assert.equal(f.submits,0);
  }
});
test('unrestricted IP with Japanese/Korean languages still submits; changing region blocks resubmission but preserves status access',async()=>{
  const f=await fixture(),body=f.body(),req=f.request(body);
  req.headers.set('cf-ipcountry','FR');req.headers.set('x-video-browser-languages','ja,ko,fr-FR');
  req.headers.set('x-video-browser-timezone','Europe/Paris');
  assert.equal((await f.http.generateFaceSwap(req)).status,200);
  const retry=f.request(body);retry.headers.set('cf-ipcountry','IN');
  assert.equal((await f.http.generateFaceSwap(retry)).status,403);
  assert.equal(f.charges.size,1);assert.equal(f.submits,1);
  assert.equal((await f.status({generation_id:body.client_request_id})).status,200);
});
