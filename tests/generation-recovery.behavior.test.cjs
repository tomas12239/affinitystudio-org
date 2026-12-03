const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function runtime(mocks = {}) {
  const cache = new Map();
  const memory = new Map();
  const storage = { getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v) };
  const context = vm.createContext({ process: {env:{}}, navigator: {userAgent:'Chrome'}, Response, Request, Headers, URL, URLSearchParams, AbortController,
    TypeError, Error, DOMException, File, Blob, FormData, TextEncoder, Uint8Array,
    performance, crypto, console, sessionStorage: storage, window: { sessionStorage: storage },
    setTimeout: (fn,ms) => setTimeout(fn, ms >= 30000 ? 30 : 1), clearTimeout,
    ...mocks });
  const load = relative => {
    const filename = path.resolve(root, relative);
    if (cache.has(filename)) return cache.get(filename);
    const exports = {}; cache.set(filename, exports);
    const output = ts.transpileModule(fs.readFileSync(filename,'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    const requireLocal = spec => {
      if(spec==='server-only')return {};
      if (mocks.modules && spec in mocks.modules) return mocks.modules[spec];
      let next = spec.startsWith('@/') ? path.join(root,spec.slice(2)) : path.resolve(path.dirname(filename),spec);
      if (!path.extname(next)) next += '.ts';
      return load(path.relative(root,next));
    };
    vm.runInContext(`(function(exports,require){${output}\n})`,context)(exports,requireLocal);
    return exports;
  };
  return { load, context };
}
const hasUpload = fs.existsSync(path.join(root,'lib/asset-upload-fetch.ts'));
if (hasUpload) {
  test('upload: network/timeout/temporary HTTP retry once; no generation POST', async () => {
    for (const mode of ['network','timeout',408,500,502,503,504]) {
      let calls = 0;
      const r=runtime({fetch: async (url,init) => {
        assert.match(url,/^\/api\/upload-/); calls++;
        if(calls===1) {
          if(mode==='network') throw new TypeError('offline');
          if(mode==='timeout') return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('timed out','AbortError'))));
          return new Response('{}',{status:mode});
        }
        return new Response('{}',{status:200});
      }});
      assert.equal((await r.load('lib/asset-upload-fetch.ts').fetchAssetUpload('/api/upload-image',{method:'POST'})).status,200);
      assert.equal(calls,2, String(mode));
    }
  });
  test('upload: lost response body is retried within the same budget',async()=>{
    let calls=0;const r=runtime({fetch:async()=>{calls++;return calls===1?new Response(new ReadableStream({start(c){c.error(new TypeError('body disconnected'));}})):Response.json({success:true});}});
    assert.equal((await r.load('lib/asset-upload-fetch.ts').fetchAssetUpload('/api/upload-image',{})).status,200);assert.equal(calls,2);
  });
  test('upload: permanent HTTP errors and 429 are not blindly retried; cancellation stops',async()=>{
    for (const status of [400,401,403,413,415,422,429]) {
      let calls=0;const r=runtime({fetch:async()=>{calls++;return new Response('{}',{status});}});
      assert.equal((await r.load('lib/asset-upload-fetch.ts').fetchAssetUpload('/api/upload-image',{})).status,status);
      assert.equal(calls,1);
    }
    let calls=0;const c=new AbortController();c.abort();
    const r=runtime({fetch:async()=>{calls++;throw new TypeError('offline');}});
    const fn=r.load('lib/asset-upload-fetch.ts').fetchAssetUpload;
    await assert.rejects(fn('/api/upload-image',{signal:c.signal}));assert.equal(calls,0);
    await assert.rejects(fn('/api/generate-video',{}),/invalid_upload_endpoint/);assert.equal(calls,0);
    await assert.rejects(fn('/api/upload-image',{}));assert.equal(calls,2);
  });
  test('upload: metrics/crypto/storage failure cannot fail upload; content keys do not collide', async()=>{
    const source=fs.existsSync(path.join(root,'lib/video-image-upload-client.ts'))?'lib/video-image-upload-client.ts':'lib/image-upload-client.ts';
    let calls=0;
    const r=runtime({ crypto:{subtle:{digest:async()=>{throw new Error('denied');}}},
      console:{info(){throw new Error('diagnostic down');},error(){throw new Error('diagnostic down');}},
      fetch:async()=>{calls++;return Response.json({success:true,url:'https://media.example.com/test.png',image_urls:['https://media.example.com/test.png']});},
      modules:{'@/lib/remote-media-url':{isRemoteMediaUrl:()=>true}} });
    const m=r.load(source);const fn=m.uploadGenerationImage||m.uploadImageWithCache||m.uploadVideoImageWithCache;
    const file=new File(['one'],'ref.png',{type:'image/png',lastModified:1});
    const [a,b]=await Promise.all([fn(file,'test'),fn(file,'test')]);assert.equal(a,b);assert.equal(calls,1);
    await fn(new File(['two'],'ref.png',{type:'image/png',lastModified:1}),'test');assert.equal(calls,2);
  });
}
if(fs.existsSync(path.join(root,'lib/video-submission-recovery.ts'))) {
  test('video lost POST: GET failure then original task found; exactly one POST',async()=>{
    const calls=[];let gets=0;
    const r=runtime({fetch:async(url,init={})=>{
      calls.push({url,method:init.method||'GET'});
      if(init.method==='POST') throw new TypeError('disconnected');
      gets++;if(gets===1) throw new TypeError('lookup disconnected');
      return Response.json({found:true,responseStatus:200,response:{success:true,taskId:'original'}});
    }});
    const response=await r.load('lib/moderated-generation-fetch.ts').moderatedGenerationFetch('/api/generate-video',{method:'POST',headers:{'x-generation-request-id':'original-request-123'},body:'{}'});
    assert.equal((await response.json()).taskId,'original');
    assert.equal(calls.filter(x=>x.method==='POST').length,1);assert.equal(gets,2);
    for(const call of calls.filter(x=>x.method==='GET'))assert.match(call.url,/original-request-123/);
  });
  test('unknown image/video outcomes: bounded GETs and no new generation',async()=>{
    let posts=0,gets=0;
    const r=runtime({fetch:async(url,init={})=>{if(init.method==='POST'){posts++;throw new TypeError('offline');}gets++;return Response.json({found:false});}});
    const fn=r.load('lib/moderated-generation-fetch.ts').moderatedGenerationFetch;
    await assert.rejects(fn('/api/generate-video',{method:'POST',body:'{}'}));assert.equal(posts,1);assert.equal(gets,8);
    await assert.rejects(fn('/api/generate',{method:'POST',body:'{}'}));assert.equal(posts,2);assert.equal(gets,16);
  });
  test('video lookup auth failure stops; caller abort never continues recovery',async()=>{
    let calls=0;const r=runtime({fetch:async()=>{calls++;return Response.json({}, {status:401});}});
    const fn=r.load('lib/video-submission-recovery.ts').recoverVideoSubmission;
    assert.equal(await fn('/api/generate-video','request-123456789'),null);assert.equal(calls,1);
    const c=new AbortController();c.abort();assert.equal(await fn('/api/generate-video','request-123456789',c.signal),null);assert.equal(calls,1);
  });
  test('GET route is owner/endpoint scoped and never writes; preserves original response',async()=>{
    for(const mode of ['task','saved','missing','wrong-endpoint','db-error','anonymous','invalid']) {
      const queries=[];let user=mode==='anonymous'?'':'owner';
      const db={from(table){const q={table,filters:[]};queries.push(q);const chain={select(){return chain;},eq(k,v){q.filters.push([k,v]);return chain;},contains(k,v){q.contains=[k,v];return chain;},async limit(){return {data:[]};},async maybeSingle(){
        if(mode==='db-error')return {error:{code:'offline'}};
        if(table==='generation_submissions')return {data:null};
        if(table==='moderation_submissions')return {data: (mode==='missing'||mode==='wrong-endpoint')?null:{id:'task-local',kind:'video',endpoint:mode==='wrong-endpoint'?'/api/other':'/api/generate-video',response_json:mode==='saved'?{success:false,error:'content_moderation_blocked'}:null,response_status:mode==='saved'?422:null}};
        return {data:{id:'task-local',status:'processing'}};
      }};return chain;}};
      const r=runtime({modules:{'next/server':{NextResponse:{json:Response.json}},'@/services/user':{getUserUuid:async()=>user},'@/models/db':{getSupabaseClient:()=>db,getTableName:x=>x}}});
      const res=await r.load('app/api/video-submission/route.ts').GET({nextUrl:new URL('https://site.example/api/video-submission?requestId='+ (mode==='invalid'?'x':'request-123456789') +'&endpoint=/api/generate-video')});
      const body=await res.json();
      if(mode==='anonymous')assert.equal(res.status,401);
      else if(mode==='invalid')assert.equal(res.status,400);
      else if(mode==='db-error')assert.equal(res.status,503);
      else if(mode==='missing'||mode==='wrong-endpoint')assert.equal(body.found,false);
      else {assert.equal(body.found,true);assert.equal(body.responseStatus,mode==='saved'?422:200);}
      for(const q of queries)assert.ok(q.filters.some(([k,v])=>k==='user_uuid'&&v==='owner'));
      assert.match(res.headers.get('cache-control'),/no-store/);
    }
  });
}

test('video request identity is normalized and bounded',()=>{
 const fn=runtime().load('lib/video-submission-identity.ts').videoSubmissionIdentity;
 const value=fn({headers:new Headers({'x-generation-request-id':'request-123456789'}),nextUrl:{pathname:'/api/generate-video/'}});
 assert.equal(value.endpoint,'/api/generate-video'); assert.equal(value.requestId,'request-123456789');
 assert.equal(fn({headers:new Headers(),nextUrl:{pathname:'/api/generate-video'}}),undefined);
 assert.equal(fn({headers:new Headers({'x-generation-request-id':'request-123456789'}),nextUrl:{pathname:'/api/other'}}),undefined);
});
test('video lookup works with moderation off; rejects ambiguity; user and exact request stay scoped',async()=>{
 for(const count of [1,2]) {
  let calls=0;const filters=[];let matching;
  const db={from(table){calls++;assert.equal(table,'video_tasks');const q={select(){return q},eq(k,v){filters.push([k,v]);return q},contains(k,v){matching=[k,v];return q},async limit(n){assert.equal(n,2);return {data:Array.from({length:count},()=>({id:'local-original',status:'processing'}))}}};return q;}};
  const r=runtime({modules:{'next/server':{NextResponse:{json:Response.json}},'@/services/user':{getUserUuid:async()=>'owner'},'@/models/db':{getSupabaseClient:()=>db,getTableName:x=>x}}});
  const response=await r.load('app/api/video-submission/route.ts').GET({nextUrl:new URL('https://site/api/video-submission?requestId=request-123456789&endpoint=/api/agnes-video/generate/')});
  assert.equal(response.status,count===1?200:409);assert.equal(calls,1);
  assert.deepEqual(filters,[['user_uuid','owner']]);assert.equal(matching[0],'request_params');
  assert.equal(matching[1].clientSubmission.requestId,'request-123456789');assert.equal(matching[1].clientSubmission.endpoint,'/api/agnes-video/generate');
  if(count===1)assert.equal((await response.json()).response.task_id,'local-original');
 }
});
test('upscaler upload retries network and body failure; same-file dedupe and per-user scope',async()=>{
 let calls=0;class Reader {readAsDataURL(){this.result='data:image/png;base64,dGVzdA==';queueMicrotask(()=>this.onload());}}
 const r=runtime({FileReader:Reader,queueMicrotask,fetch:async()=>{calls++;if(calls===1)throw new TypeError('offline');return Response.json({image_urls:['https://media.example/result.png']});}});
 const fn=r.load('lib/upscayl-upload-client.ts').uploadUpscaylImage;const file=new File(['one'],'image.png');
 await Promise.all([fn(file,'user-a'),fn(file,'user-a')]);assert.equal(calls,2);
 await fn(file,'user-b');assert.equal(calls,3);
 await fn(new File(['two'],'image.png'),'user-a');assert.equal(calls,4);
});
