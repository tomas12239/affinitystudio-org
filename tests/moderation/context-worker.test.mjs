import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const {Miniflare}=createRequire(require.resolve('wrangler'))('miniflare');
const source=ts.transpileModule(readFileSync(new URL('../../lib/moderation-context.ts',import.meta.url),'utf8'),
  {compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
test('Workers preserves distinct task IDs across concurrent asynchronous credit/generation scopes',async()=>{
  const mf=new Miniflare({modules:true,compatibilityDate:'2025-03-01',compatibilityFlags:['nodejs_compat'],
    script:source+`\nexport default {async fetch() {
      const tasks=await Promise.all(['task-a','task-b'].map(id=>runModeratedGeneration(id,async()=>{
        await Promise.resolve();return moderatedTaskId();
      })));
      return Response.json({tasks,outside:moderatedTaskId()??null});
    }}`});
  try {const response=await mf.dispatchFetch('http://localhost');assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{tasks:['task-a','task-b'],outside:null});
  }finally {await mf.dispose();}
});
