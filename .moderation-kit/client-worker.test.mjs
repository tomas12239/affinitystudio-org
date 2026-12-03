import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const require = createRequire(import.meta.url);
const {Miniflare} = createRequire(require.resolve('wrangler'))('miniflare');
const sdk = readFileSync(new URL('./client.mjs', import.meta.url), 'utf8');

test('native Workers fetch supports SDK submission and polling without network or credentials', async () => {
  const calls = [];
  const result = {id:'mod_runtime',business_request_id:'runtime-test',status:'queued',decision:null,policy:{version:1},reason_codes:[],items:[]};
  const mf = new Miniflare({
    modules:true,
    compatibilityDate:'2025-03-01',
    script:sdk + `\nexport default {async fetch() {
      const client = new ModerationClient({baseUrl:'https://moderation.example.com',apiKey:'test-only'});
      const submitted = await client.submit({business_request_id:'runtime-test',stage:'input'}, 'runtime-key');
      return Response.json(await client.get(submitted.id));
    }}`,
    outboundService:async request => {
      calls.push({method:request.method,url:request.url,key:request.headers.get('Idempotency-Key')});
      return Response.json(result, {status:request.method === 'POST' ? 202 : 200});
    },
  });
  try {
    const response = await mf.dispatchFetch('http://localhost');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), result);
    assert.deepEqual(calls, [
      {method:'POST',url:'https://moderation.example.com/v1/moderations',key:'runtime-key'},
      {method:'GET',url:'https://moderation.example.com/v1/moderations/mod_runtime',key:null},
    ]);
  } finally { await mf.dispose(); }
});
