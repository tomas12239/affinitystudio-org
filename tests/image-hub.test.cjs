const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(`(function(exports,require){${code}\n})`, {console, Date, AbortSignal, ...globals})(exports, name => {
    if (name.startsWith('node:')) return require(name);
    if (!(name in mocks)) throw Error('Unexpected import ' + name);
    return mocks[name];
  });
  return exports;
}
const policy = load('lib/image-hub-policy.ts', {});
test('canary requires explicit enable, secret, exact authenticated email', () => {
  const env = {IMAGE_HUB_ENABLED:'true', IMAGE_HUB_API_KEY:'test', IMAGE_HUB_TEST_EMAILS:'ruijiehua@gmail.com'};
  assert.equal(policy.imageHubCanary('ruijiehua@gmail.com',env),true);
  assert.equal(policy.imageHubCanary('other@gmail.com',env),false);
  assert.equal(policy.imageHubCanary('ruijiehua@gmail.com',{...env,IMAGE_HUB_ENABLED:'false'}),false);
  assert.equal(policy.imageHubCanary('ruijiehua@gmail.com',{...env,IMAGE_HUB_API_KEY:''}),false);
});
test('model aliases are explicit; video and unsupported tools never enter hub', () => {
  for (const mode of ['t2i','edit']) {
    for(const model of ['qwen-image','seedream-5-flash']) assert.equal(policy.imageHubModel({runtime:'selected-image-v1',requestedModel:model,mode}),`phototea-${model}-${mode}`);
    for(const paidUser of [false,true]) for(const requestedModel of ['z-image','nano-banana','nano-banana-2','nano-banana-pro','gpt-image-2'])
      assert.equal(policy.imageHubModel({runtime:'image-router-v1',requestedModel,mode,paidUser}),`phototea-${requestedModel==='z-image'?'':requestedModel+'-'}${paidUser?'paid':'free'}-${mode}`);
  }
  assert.equal(policy.imageHubModel({runtime:'image-router-v1',mode:'edit',requestedModel:'z-image',publicImageUrls:['a','b']}),'phototea-free-edit');
  assert.equal(policy.imageHubModel({runtime:'image-router-v1',mode:'video',requestedModel:'z-image'}),undefined);
  assert.equal(policy.imageHubModel({runtime:'image-router-v1',mode:'t2i',requestedModel:'unknown'}),undefined);
});
function fixture(options={}) {
  let record={uuid:'parent',user_uuid:'owner',status:'processing',updated_at:new Date(0).toISOString(),actual_provider:'gatehub',active_attempt_no:1,
    request_params:{hubModel:'phototea-free-t2i',prompt:'A cup',publicImageUrls:[],aspectRatio:'1:1',imageSize:'1K'}};
  if(options.params) Object.assign(record.request_params,options.params);
  if(options.uuid) record.uuid=options.uuid;
  if(options.fresh) record.updated_at=new Date().toISOString();
  let refunds=0,stored=0; const calls=[];
  const table=()=>{let patch,filters=[];const q={update:p=>(patch=p,q),eq:(k,v)=>(filters.push([k,v]),q),select:()=>q,maybeSingle:async()=>{
    if(filters.some(([k,v])=>(k==='request_params->>hubModel'?record.request_params.hubModel:record[k])!==v))return {data:null};
    record={...record,...patch};return {data:{...record}};
  }};return q;};
  const mocks={
    '@/models/db':{getSupabaseClient:()=>({from:table}),getTableName:x=>x},
    '@/models/image-generation':{findImageGenerationByUuid:async()=>({...record})},
    '@/lib/image-generation-finalizer':{reconcileImageGenerationRefund:async()=>{},failImageGenerationAndRefundOnce:async()=>{if(record.status==='processing'){record.status='failed';refunds++;}}},
    '@/lib/image-hub-assets':{storeImageHubOutput:async()=>{if(options.storageError)throw Error('R2');stored++;return {url:'https://r2.example/result.png'};}},
    '@/lib/content-moderation-output':{gateImageOutput:async()=>false,resumeModeratedOutput:async()=>{},readModeratedTask:async()=>({...record})},
  };
  const api=load('lib/image-hub.ts',mocks,{process:{env:{IMAGE_HUB_API_KEY:'test',IMAGE_HUB_ENABLED:'false'}},fetch:async(url,init)=>{
    calls.push({url,...init});if(options.transportError)throw Error('timeout');
    const task={id:'hub-task',model:'phototea-free-t2i',status:options.status||'succeeded',result:{images:[{url:'https://supplier.example/result.png'}]}};
    return {ok:true,json:async()=>task};
  }});
  return {api,calls,get record(){return {...record};},get refunds(){return refunds;},get stored(){return stored;},ready(){record.provider_next_poll_at=null;}};
}
test('success saves result once; concurrent polls and completed repeats do not resubmit',async()=>{
 const f=fixture(); await Promise.all([f.api.syncImageHub(f.record),f.api.syncImageHub(f.record)]);
 assert.equal(f.record.status,'completed');assert.equal(f.calls.length,1);assert.equal(f.stored,1);
 await f.api.syncImageHub(f.record);assert.equal(f.stored,1);assert.equal(f.refunds,0);
});
test('known final failure refunds once',async()=>{
 const f=fixture({status:'failed'});await f.api.syncImageHub(f.record);await f.api.syncImageHub(f.record);
 assert.equal(f.refunds,1);assert.equal(f.stored,0);
});
test('uncertain admission retries identical key and body; never refunds or falls back',async()=>{
 const f=fixture({transportError:true});await f.api.syncImageHub(f.record);f.ready();await f.api.syncImageHub(f.record);
 assert.equal(f.calls.length,2);assert.equal(f.calls[0].headers['Idempotency-Key'],f.calls[1].headers['Idempotency-Key']);
 assert.equal(f.calls[0].body,f.calls[1].body);assert.equal(f.refunds,0);assert.equal(f.record.status,'processing');
});
test('unknown upstream task only polls same ID despite rollout being off',async()=>{
 const f=fixture({status:'unknown'});await f.api.syncImageHub(f.record);f.ready();await f.api.syncImageHub(f.record);
 assert.equal(f.calls[1].method,'GET');assert.ok(f.calls[1].url.endsWith('/hub-task'));assert.equal(f.refunds,0);
});
test('storage failure queries same successful task instead of generating again',async()=>{
 const f=fixture({storageError:true});await f.api.syncImageHub(f.record);f.ready();await f.api.syncImageHub(f.record);
 assert.equal(f.calls[1].method,'GET');assert.equal(f.record.status,'processing');assert.equal(f.refunds,0);
});
test('parent reserves credits once and reuses original record across rollout rollback',async()=>{
 let row, reserves=0;
 const mocks={
  '@/lib/image-hub-policy':policy,
  '@/models/user':{findUserByUuid:async()=>({email:'ruijiehua@gmail.com'})},
  '@/lib/moderation-context':{moderatedTaskId:()=>undefined},
  '@/lib/generation-submission-context':{submittedTaskId:()=>undefined},
  '@/lib/hash':{getUuid:()=> 'parent'},
  '@/lib/time':{getOneYearLaterTimestr:()=> 'later'},
  '@/models/image-generation':{findImageGenerationByUuid:async()=>row,ImageGenerationStatus:{Processing:'processing'},insertImageGeneration:async r=>{row=r;}},
  '@/services/credit':{CreditsAmount:{GenerateCost:10},CreditsTransType:{Refund:'refund'},reserveGenerationCredits:async()=>{reserves++;return true;},increaseCredits:async()=>{throw Error('unexpected refund');}},
 };
 const env={IMAGE_HUB_ENABLED:'true',IMAGE_HUB_API_KEY:'test',IMAGE_HUB_TEST_EMAILS:'ruijiehua@gmail.com'};
 const api=load('lib/image-generation-submission.ts',mocks,{process:{env}});
 const input={generationId:'parent',userUuid:'owner',route:{key:'free_t2i_standard',primary:{provider:'siray',model:'z-image'}},params:{runtime:'image-router-v1',requestedModel:'z-image',mode:'t2i',prompt:'A cup',publicImageUrls:[]}};
 const a=await api.createImageGenerationParent(input);
 env.IMAGE_HUB_ENABLED='false';const b=await api.createImageGenerationParent(input);
 assert.equal(reserves,1);assert.equal(a.created,true);assert.equal(b.created,false);
 assert.equal(b.record.request_params.hubModel,'phototea-free-t2i');assert.equal(b.record.actual_provider,'gatehub');
 await assert.rejects(()=>api.createImageGenerationParent({...input,userUuid:'attacker'}),/generation_id_conflict/);
});

test('tool and direct routes map separately from frontend display names',()=>{
 for(const tool of ['background_remover','watermark_remover','upscayl'])
  assert.equal(policy.imageHubModel({tool}),`phototea-${tool.replaceAll('_','-')}`);
 for(const provider of ['kie','grsai']) for(const mode of ['t2i','edit'])
  assert.equal(policy.imageHubModel({runtime:'direct-image-v1',hubEntry:provider,mode}),`phototea-${provider === "kie" ? "kie-direct" : "grsai"}-${mode}`);
});
test('tool admission barrier prevents status/recovery from racing concurrency checks',async()=>{
 const f=fixture({fresh:true,params:{hubAdmissionReady:false}});
 await f.api.syncImageHub(f.record);assert.equal(f.calls.length,0);
 await f.api.admitImageHub(f.record);assert.equal(f.calls.length,1);
});
test('long tool ids stay within hub idempotency limit and preserve tool input',async()=>{
 const f=fixture({status:'pending',uuid:'tool-'.repeat(50),params:{tool:'upscayl',upscaleScale:8,faceEnhance:true,imageSize:'8x',aspectRatio:'auto',generationPrompt:'normalized'}});
 await f.api.syncImageHub(f.record);
 assert.ok(f.calls[0].headers['Idempotency-Key'].length<=128);
 const body=JSON.parse(f.calls[0].body).input;
 assert.equal(body.scale,8);assert.equal(body.faceEnhance,true);assert.equal(body.imageSize,undefined);
 assert.equal(body.aspectRatio,'auto');assert.equal(body.prompt,'normalized');
});
test('direct entry reuses frozen hub task after rollback and rejects conflicting payloads',async()=>{
 let row, canary=true, parents=0, queries=0;
 const api=load('lib/image-hub-direct.ts',{
  './image-hub-policy':policy,
  './image-hub-params':{isImageHubUser:async()=>canary},
  './image-generation-submission':{generationIdFromClientRequest:x=>x,createImageGenerationParent:async input=>{
   parents++;row={uuid:input.generationId,user_uuid:input.userUuid,request_params:input.params};return {record:row};
  }},
  '@/models/image-generation':{findImageGenerationByUuid:async()=>row},
  './image-hub':{syncImageHub:async r=>{queries++;return r;}},
 });
 const input={userUuid:'owner',clientRequestId:'stable',provider:'grsai',params:{mode:'edit',prompt:'cup',publicImageUrls:['https://example.com/a.png']}};
 await api.tryDirectImageHub(input);assert.equal(row.request_params.hubModel,'phototea-grsai-edit');
 canary=false;await api.tryDirectImageHub(input);assert.equal(parents,1);assert.equal(queries,2);
 await assert.rejects(api.tryDirectImageHub({...input,userUuid:'outsider'}),/conflict/);
 await assert.rejects(api.tryDirectImageHub({...input,params:{...input.params,prompt:'changed'}}),/conflict/);
});
test('hub media sends Replicate credentials only to the exact delivery host family',async()=>{
 const calls=[];
 const api=load('lib/image-hub-assets.ts',{
  '@/lib/image-generation-assets':{downloadValidateAndStoreGeneratedImage:async p=>{calls.push(p);return {url:'https://r2.example/a.png'};}},
  '@/lib/upscayl-output-download':{downloadUpscaylOutput:async()=>{throw Error('unexpected upscale');}},
  '@/lib/storage':{newStorage:()=>({})},
 },{URL,process:{env:{REPLICATE_API_TOKEN:'fixture-secret'}}});
 const r={uuid:'id',user_uuid:'owner',request_params:{}};
 await api.storeImageHubOutput(r,'https://replicate.delivery/a.png');
 await api.storeImageHubOutput(r,'https://replicate.delivery.evil.example/a.png');
 assert.equal(calls[0].headers.Authorization,'Bearer fixture-secret');
 assert.equal(calls[1].headers.Authorization,undefined);
 await assert.rejects(api.storeImageHubOutput(r,'https://user:pass@replicate.delivery/a.png'),/invalid/);
});
