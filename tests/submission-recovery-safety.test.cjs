const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('typescript'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
function runtime(overrides={},modules={}) {
 const cache=new Map(),memory=new Map();
 const context=vm.createContext({Response,Request,Headers,URL,URLSearchParams,AbortController,Event,crypto:crypto.webcrypto,console,process,structuredClone,Date,
 setTimeout:(fn,ms)=>setTimeout(fn,ms===8000?100:1),clearTimeout,
 sessionStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},window:{dispatchEvent(){}},...overrides});
 function load(p){const file=path.resolve(root,p);if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);
 const requireLocal=name=>{if(name in modules)return modules[name];if(name==='server-only')return {};if(name.startsWith('node:'))return require(name);return load((name.startsWith('@/')?name.slice(2):path.relative(root,path.resolve(path.dirname(file),name)))+'.ts');};
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInContext(`(function(exports,require){${code}\n})`,context)(exports,requireLocal);return exports;}
 return {load,memory};
}
function database(){const tables={generation_submissions:[],moderation_submissions:[],image_generations:[],video_tasks:[]};const queries=[];
 const db={from(name){const filters=[];let op='select',value,single=false;const q={name,filters,op};queries.push(q);
 const b={contains(k,v){filters.push([k,v]);return b},limit(){return b},select(){return b},eq(k,v){filters.push([k,v]);return b},single(){single=true;return b},maybeSingle(){single=true;return b},upsert(v){op=q.op='insert';value=v;return b},update(v){op=q.op='update';value=v;return b},then(resolve,reject){
 const all=tables[name];if(!all)return Promise.resolve({error:{code:'missing'}}).then(resolve,reject);
 if(op==='insert'&&!all.some(r=>r.user_uuid===value.user_uuid&&r.client_request_id===value.client_request_id))all.push({id:crypto.randomUUID(),state:'reserved',...value});
 const rows=all.filter(r=>filters.every(([k,v])=>(typeof v==='object'?JSON.stringify(r[k])===JSON.stringify(v):r[k]===v)));if(op==='update')rows.forEach(r=>Object.assign(r,value));
 return Promise.resolve({data:structuredClone(single?rows[0]||null:rows),error:null}).then(resolve,reject);}};return b;}};return {db,tables,queries};}
const request=(endpoint='/api/generate',id='request-stable-12345',body={prompt:'cat'})=>{const r=new Request('https://site.example'+endpoint,{method:'POST',headers:{'x-generation-request-id':id},body:JSON.stringify(body)});r.nextUrl=new URL(r.url);return r;};
function server(user='owner'){const d=database();return {...d,...runtime({}, {'next/server':{NextResponse:Response},'@/models/db':{getSupabaseClient:()=>d.db,getTableName:x=>x},'@/services/user':{getUserUuid:async()=>user}})};}
test('disabled-moderation envelope atomically claims once and keeps separate task context',async()=>{
 const r=server(),fn=r.load('lib/generation-submission.ts').withGenerationSubmission;let calls=0,release;const gate=new Promise(resolve=>release=resolve);
 const generate=async()=>{calls++;const id=r.load('lib/generation-submission-context.ts').submittedTaskId();assert.ok(id);await gate;return Response.json({success:true,generation_id:id});};
 const first=fn(request(),'owner','image',generate);await new Promise(resolve=>setTimeout(resolve,10));const second=await fn(request(),'owner','image',generate);assert.equal(second.status,202);assert.equal(calls,1);release();const original=await first;
 const replay=await fn(request(),'owner','image',generate);assert.deepEqual(await replay.json(),await original.json());assert.equal(calls,1);
 const changed=await fn(request('/api/generate','request-stable-12345',{prompt:'different'}),'owner','image',generate);assert.equal(changed.status,409);assert.equal(calls,1);
 assert.equal(r.tables.moderation_submissions.length,0);
});
test('lost backend response stays claimed; no second provider call',async()=>{
 const r=server(),fn=r.load('lib/generation-submission.ts').withGenerationSubmission;let calls=0;const gen=async()=>{calls++;throw Error('connection lost');};
 await assert.rejects(fn(request(),'owner','image',gen));assert.equal((await fn(request(),'owner','image',gen)).status,202);assert.equal(calls,1);
});
test('confirmed insufficient credits and provider failure are replayed without recharge',async()=>{
 for(const status of [402,500]){const r=server(),fn=r.load('lib/generation-submission.ts').withGenerationSubmission;let calls=0;const gen=async()=>{calls++;return Response.json({success:false,error:status===402?'insufficient_credits':'provider_failed'},{status});};
 assert.equal((await fn(request(),'owner','image',gen)).status,status);assert.equal((await fn(request(),'owner','image',gen)).status,status);assert.equal(calls,1);}
});
test('image and video lookups enforce owner, endpoint and kind, read only',async()=>{
 for(const kind of ['image','video'])for(const owner of ['owner','other','']){const r=server(owner),endpoint=kind==='image'?'/api/generate':'/api/generate-video';
 r.tables.generation_submissions.push({id:'task-original',user_uuid:'owner',client_request_id:'request-stable-12345',kind,endpoint});r.tables[kind==='image'?'image_generations':'video_tasks'].push({[kind==='image'?'uuid':'id']:'task-original',user_uuid:'owner',status:'processing'});
 const res=await r.load(`app/api/${kind}-submission/route.ts`).GET({nextUrl:new URL(`https://site.example/api/${kind}-submission?requestId=request-stable-12345&endpoint=${endpoint}`)});const body=await res.json();
 assert.equal(res.status,owner===''?401:owner==='owner'?200:202);assert.equal(Boolean(body.found),owner==='owner');assert.ok(r.queries.every(q=>q.op==='select'));assert.match(res.headers.get('cache-control'),/no-store/);
 if(owner==='owner')assert.equal(body.response[kind==='image'?'generation_id':'task_id'],'task-original');}
});
test('lost POST or response body and transient 5xx recover both image and video with GET only',async()=>{
 for(const endpoint of ['/api/generate','/api/generate-video','/api/qwen-image/generate','/api/seedream-5-flash/generate'])for(const mode of ['network','body',502]){let posts=0,gets=0;const r=runtime({fetch:async(url,init={})=>{if(init.method==='POST'){posts++;if(mode==='network')throw Error('lost');if(mode==='body')return new Response('not-json');return Response.json({},{status:mode});}gets++;assert.match(url,/submission\?/);if(gets===1)throw Error('temporary lookup failure');return Response.json({found:true,responseStatus:200,response:{success:true,generation_id:'original',task_id:'original'}});}});
 assert.equal((await (await r.load('lib/moderated-generation-fetch.ts').moderatedGenerationFetch(endpoint,{method:'POST',body:'{}'})).json()).task_id,'original');assert.equal(posts,1);assert.equal(gets,2);}
});
test('pending state survives helper reload, is owner scoped, and prevents another POST',async()=>{
 let posts=0;const r=runtime({}, {'./moderated-generation-fetch':{moderatedGenerationFetch:async()=>{posts++;throw Error('lost');}}});const f=r.load('lib/pending-generation.ts');
 await assert.rejects(f.pendingGenerationFetch('/api/generate',{method:'POST',body:'{}'},'owner'));
 assert.equal(f.pendingGenerations('owner',false).length,1);assert.equal(f.pendingGenerations('other').length,0);
 await assert.rejects(f.pendingGenerationFetch('/api/generate',{method:'POST',body:'{}'},'owner'),/unresolved/);assert.equal(posts,1);
 const record=f.pendingGenerations('owner')[0];f.forgetGeneration(record);assert.equal(f.pendingGenerations('owner').length,0);
});
test('video media retry is bounded, deduplicates errors and cancels on success/unmount',()=>{
 const r=runtime(),{createVideoRetry,videoSources}=r.load('lib/result-video-retry.ts');let scheduled=[],reloads=[],failed=0;const schedule=fn=>{scheduled.push(fn);return fn},cancel=fn=>{scheduled=scheduled.filter(x=>x!==fn)};
 const retry=createVideoRetry(2,n=>reloads.push(n),()=>failed++,schedule,cancel);retry.failed();retry.failed();assert.equal(scheduled.length,1);retry.succeeded();assert.equal(scheduled.length,0);
 retry.failed();scheduled.shift()();retry.failed();scheduled.shift()();retry.failed();retry.failed();assert.deepEqual(reloads,[1,2]);assert.equal(failed,1);retry.stop();assert.equal(scheduled.length,0);
 const sources=videoSources('https://provider.example/video?sig=unchanged','https://cdn.example/video?sig=original');assert.equal(sources[0].url,'https://cdn.example/video?sig=original');assert.equal(sources[1].url,'https://provider.example/video?sig=unchanged');assert.equal(sources.length,2);
});

test('actual moderation-off path persists independent mappings without moderation side effects',async()=>{
 const d=database();let calls=0;
 const r=runtime({process:{env:{CONTENT_MODERATION_MODE:'enforce'}}},{'next/server':{NextResponse:Response},'@/models/db':{getSupabaseClient:()=>d.db,getTableName:x=>x},'@/services/user':{getUserUuid:async()=> 'owner'},'@/config/moderation':{MODERATION_ENABLED:false},'@/config/content-moderation':{NEW_CONTENT_MODERATION_ENABLED:false},'./generation-content-safety':{generationCountryFromHeaders:()=> 'US',requiresRegionalImageModeration:()=>false,imageSafetyErrorForClient:x=>x,moderateGenerationPrompt:()=>({allowed:true}),videoBrowserSignalsFromHeaders:()=>({})},'./priority-nsfw-account':{isPriorityNsfwAccount:()=>false},'./image-generation-common':{ensurePublicUrls:()=>{throw Error('must not upload to moderation')}},'@/models/image-generation-batch':{},'@/.moderation-kit/client.mjs':{ModerationClient:class{constructor(){throw Error('must not invoke moderation')}},siteUserRef:()=>{throw Error('must not send identity')}}});
 const fn=r.load('lib/content-moderation.ts').withContentModeration;
 const generate=async()=>{calls++;return Response.json({success:true,generation_id:r.load('lib/generation-submission-context.ts').submittedTaskId()});};
 const a=await fn(request(),'image','test',generate),b=await fn(request(),'image','test',generate);
 assert.equal(a.status,200);assert.deepEqual(await a.json(),await b.json());assert.equal(calls,1);assert.equal(d.tables.generation_submissions.length,1);assert.equal(d.tables.moderation_submissions.length,0);
});
