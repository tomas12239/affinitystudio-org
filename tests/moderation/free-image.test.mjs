import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import * as crypto from 'node:crypto';
function load(file,modules,globals={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../../${file}`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,require:n=>{if(!(n in modules))throw Error(n);return modules[n]},Buffer,Headers,File,URL,Date,TextEncoder,crypto:crypto.webcrypto,...globals});
  return exports;
}
class Req extends Request { constructor(url,init){super(url,init);this.nextUrl=new URL(url);this.cookies={get:()=>undefined};} }
function freeHarness({decision='allow',verdict='allow',providerFails=false}={}) {
  const calls={provider:0,quota:0,gate:0};let record;
  const id=crypto.randomUUID();
  const table=()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id,status:'finished',endpoint:'/api/free-image/generate',decision:verdict}})};return q;};
  const modules={
    'next/server':{NextRequest:Req,NextResponse:Response},
    './free-image-review-session':{readFreeReviewOwner:()=> 'free:owner'},
    './free-tool-daily-limit':{consumeFreeImageDailyLimit:async()=>{calls.quota++;return {allowed:true}}},
    './huggingface-oauth':{getValidHfSession:async()=>({session:null})},
    './huggingface-free-image':{isConnectedFreeImageModelId:x=>x==='zimage',isConnectedFreeImageAspectRatio:x=>x==='1:1',isConnectedFreeImageMode:x=>x==='text-to-image',
      generateConnectedHfImage:async()=>{calls.provider++;if(providerFails)throw Error('provider');return {imageUrl:'https://provider.example/private.png',modelId:'zimage'}}},
    '@/models/image-generation':{insertImageGeneration:async r=>{record=r},updateImageGeneration:async(_id,p)=>Object.assign(record,p)},
    './content-moderation':{moderationTable:table,withContentModeration:async(req,kind,provider,fn,options)=>{
      assert.equal(kind,'image');assert.equal(options.forceStrict,true);assert.equal(options.trustedUserUuid,'free:owner');
      const body=await req.json();assert.equal(body.prompt,'A cat');
      return decision==='allow'?fn(req,id):Response.json({success:false,error:'content_moderation_unavailable'},{status:503});
    }},
    './content-moderation-output':{gateImageOutput:async()=>{calls.gate++;record.status='moderating';return true},readModeratedTask:async()=>record,resumeModeratedOutput:async()=>{}},
  };
  const m=load('lib/free-image-reviewed.ts',modules);
  const request=()=>{const form=new FormData();for(const [k,v] of Object.entries({prompt:'A cat',modelId:'zimage',aspectRatio:'1:1',mode:'text-to-image'}))form.set(k,v);
    return new Req('https://example.com/api/free-image/generate',{method:'POST',headers:{'x-generation-request-id':'free-request-123456'},body:form});};
  return {m,calls,request,record:()=>record,status:()=>m.reviewedFreeImageStatus(new Req('https://example.com/api/free-image/status?client_request_id=free-request-123456'))};
}
test('free generation input error consumes no quota and makes no provider call',async()=>{
  const h=freeHarness({decision:'error'});assert.equal((await h.m.generateReviewedFreeImage(h.request())).status,503);
  assert.deepEqual(h.calls,{provider:0,quota:0,gate:0});
});
test('free output stays private until a persisted allow, including direct status queries',async()=>{
  const h=freeHarness();const r=await h.m.generateReviewedFreeImage(h.request());
  assert.equal(r.status,200);assert.doesNotMatch(JSON.stringify(await r.json()),/private.png/);
  assert.equal((await h.status()).status,202);
  h.record().status='completed';h.record().generated_image_url='https://stored.example/approved.png';
  assert.equal((await (await h.status()).json()).imageUrl,'https://stored.example/approved.png');
  assert.deepEqual(h.calls,{provider:1,quota:1,gate:1});
});
test('free task completed by an error fallback still cannot be returned',async()=>{
  const h=freeHarness({verdict:'error'});await h.m.generateReviewedFreeImage(h.request());
  h.record().status='completed';h.record().generated_image_url='https://provider.example/unreviewed.png';
  const r=await h.status();assert.equal(r.status,503);assert.doesNotMatch(JSON.stringify(await r.json()),/unreviewed/);
});
test('free provider failure never enters output delivery',async()=>{
  const h=freeHarness({providerFails:true});assert.equal((await h.m.generateReviewedFreeImage(h.request())).status,502);
  assert.equal(h.record().status,'failed');assert.equal(h.calls.gate,0);
});
test('anonymous review identity uses a signed expiring HTTP-only session',()=>{
  const m=load('lib/free-image-review-session.ts',{'node:crypto':crypto},{process:{env:{MODERATION_USER_HASH_KEY:'unit-test-only-secret-0123456789'}}});
  const req=new Req('https://example.com');let cookie;
  m.ensureFreeReviewSession(req,{cookies:{set:(name,value,options)=>{cookie={name,value,options}}}});
  assert.equal(cookie.options.httpOnly,true);assert.equal(cookie.options.secure,true);
  req.cookies.get=()=>({value:cookie.value});assert.match(m.readFreeReviewOwner(req),/^free:/);
  req.cookies.get=()=>({value:cookie.value.slice(0,-1)+'!'});assert.equal(m.readFreeReviewOwner(req),undefined);
});
test('lost free submission response queries status without another provider submission',async()=>{
  const calls=[];
  const m=load('lib/reviewed-free-image-fetch.ts',{'./video-browser-signal-headers':{videoBrowserSignalHeaders:()=>({})}},
    {fetch:async(url,options)=>{calls.push({url,options});if(calls.length===1)throw Error('network');return Response.json({success:true,imageUrl:'https://stored.example/a.png',modelId:'zimage'})},setTimeout:fn=>fn()});
  const result=await m.generateReviewedFreeImage(new FormData());
  assert.equal(result.modelId,'zimage');assert.equal(calls.filter(x=>x.options?.method==='POST').length,1);
  assert.match(calls[1].url,/status\?client_request_id=/);
});

test('an explicit retry after an uncertain free request reuses the same id',async()=>{
  const ids=[];let fail=true;
  const m=load('lib/reviewed-free-image-fetch.ts',{'./video-browser-signal-headers':{videoBrowserSignalHeaders:()=>({})}},
    {fetch:async(_url,options)=>{ids.push(options.headers['x-generation-request-id']);return fail?Response.json({error:'content_moderation_unavailable'},{status:503}):Response.json({success:true,imageUrl:'https://stored.example/a.png',modelId:'zimage'})},setTimeout:fn=>fn()});
  const form=new FormData();form.set('prompt','A cat');
  await assert.rejects(()=>m.generateReviewedFreeImage(form),/content_moderation_unavailable/);
  fail=false;await m.generateReviewedFreeImage(form);assert.equal(ids[0],ids[1]);
  await m.generateReviewedFreeImage(form);assert.notEqual(ids[1],ids[2]);
});
