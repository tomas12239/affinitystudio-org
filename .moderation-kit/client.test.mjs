import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ModerationClient, siteUserRef } from './client.mjs';

const request = {business_request_id:'business-1',stage:'input'};
const pending = {id:'mod_test',business_request_id:'business-1',status:'queued',decision:null,policy:{version:1},reason_codes:[],items:[]};
const client = fetcher => new ModerationClient({baseUrl:'https://moderation.example.com',apiKey:'server-key',fetcher});

test('SDK does not pass its instance as the fetch receiver', async () => {
  const c = client(async function () {
    assert.equal(this, undefined);
    return Response.json(pending, {status:202});
  });
  assert.equal((await c.submit(request, 'receiver-regression')).id, 'mod_test');
});

test('SDK preserves idempotency and does not treat HTTP 202 as allow', async () => {
  const c = client(async (url, init) => {
    assert.equal(url,'https://moderation.example.com/v1/moderations');
    assert.equal(init.redirect,'manual');
    assert.equal(init.headers['Idempotency-Key'],'stable-key');
    return Response.json(pending,{status:202});
  });
  assert.equal((await c.submit(request,'stable-key')).decision,null);
});
test('SDK refuses inconsistent allow, wrong identity and unsafe origin', async () => {
  await assert.rejects(() => client(async()=>Response.json({...pending,decision:'allow'})).submit(request,'key'), /invalid_moderation_response/);
  await assert.rejects(() => client(async()=>Response.json({...pending,business_request_id:'other'})).submit(request,'key'), /moderation_identity_mismatch/);
  assert.throws(()=>new ModerationClient({baseUrl:'http://moderation.example.com',apiKey:'key'}),/invalid_moderation_origin/);
});
test('SDK rejects redirects without following them or forwarding credentials', async () => {
  let calls = 0;
  const c = client(async (url, init) => {
    calls++;
    assert.equal(init.redirect, 'manual');
    return new Response(null, {status:302, headers:{Location:'https://other.example.com'}});
  });
  await assert.rejects(() => c.submit(request, 'redirect-regression'), /moderation_redirect_rejected/);
  assert.equal(calls, 1);
});
test('SDK never retries unknown mutations or returns a synthetic allow', async () => {
  let calls=0;
  await assert.rejects(()=>client(async()=>{calls++;throw new Error('private upstream details');}).submit(request,'key'),/moderation_transport_unknown/);
  assert.equal(calls,1);
});
test('site identities remain stable locally but are not linkable across sites', async () => {
  const secret='x'.repeat(32);
  assert.equal(await siteUserRef('a','user',secret),await siteUserRef('a','user',secret));
  assert.notEqual(await siteUserRef('a','user',secret),await siteUserRef('b','user',secret));
});
