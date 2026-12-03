import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  assertPublicHttpsWebhookBaseUrl,
  postReplicateCreate,
} from '../lib/replicate-create-safety.ts';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function createInput() {
  return {
    endpoint: 'https://api.replicate.com/v1/predictions',
    headers: { Authorization: 'Bearer test' },
    body: '{}', timeoutMs: 1000, operation: 'test', generationId: 'generation-1',
  };
}

test('retries exactly two confirmed 5xx responses then accepts the prediction', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify(calls < 3 ? { detail: 'unavailable' } : { id: 'prediction-1' }),
      { status: calls < 3 ? 500 : 201, headers: { 'content-type': 'application/json' } });
  };
  const result = await postReplicateCreate(createInput());
  assert.equal(result.payload.id, 'prediction-1');
  assert.equal(calls, 3);
});

test('stops after three confirmed 5xx responses', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"detail":"unavailable"}', { status: 503 });
  };
  const result = await postReplicateCreate(createInput());
  assert.equal(result.status, 503);
  assert.equal(calls, 3);
});

test('respects the remaining request budget after a route-level retry', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"detail":"unavailable"}', { status: 500 });
  };
  const result = await postReplicateCreate({ ...createInput(), maxAttempts: 2 });
  assert.equal(result.status, 500);
  assert.equal(result.attempts, 2);
  assert.equal(calls, 2);
});

test('a 429 after a 5xx leaves only one request for the route retry', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"detail":"retry later"}', { status: calls === 1 ? 500 : 429 });
  };
  const first = await postReplicateCreate(createInput());
  assert.equal(first.status, 429);
  assert.equal(first.attempts, 2);
  const second = await postReplicateCreate({ ...createInput(), maxAttempts: 3 - first.attempts });
  assert.equal(second.status, 429);
  assert.equal(calls, 3);
});

test('uses an ID attached by the webhook before another submission', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"detail":"unavailable"}', { status: 500 });
  };
  const result = await postReplicateCreate({
    ...createInput(), existingPredictionId: async () => 'webhook-prediction',
  });
  assert.equal(result.payload.id, 'webhook-prediction');
  assert.equal(calls, 1);
});

test('does not resend when the network outcome is unknown', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('timeout'); };
  await assert.rejects(postReplicateCreate(createInput()), /timeout/);
  assert.equal(calls, 1);
});

test('keeps a prediction id returned with 5xx instead of retrying', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"id":"existing"}', { status: 500 });
  };
  const result = await postReplicateCreate(createInput());
  assert.equal(result.payload.id, 'existing');
  assert.equal(calls, 1);
});

test('records safe 403 non-JSON diagnostics without raw body', async () => {
  const raw = '<html>secret detail</html>';
  globalThis.fetch = async () => new Response(raw, {
    status: 403,
    headers: { 'x-request-id': 'req-123', 'cf-ray': 'ray-42', 'content-type': 'text/html' },
  });
  const result = await postReplicateCreate(createInput());
  assert.match(result.nonJsonMessage, /request_id=req-123/);
  assert.match(result.nonJsonMessage, /fingerprint=[a-f0-9]{16}/);
  assert.doesNotMatch(JSON.stringify(result), /secret detail/);
});

test('requires a public HTTPS webhook origin', () => {
  assert.equal(assertPublicHttpsWebhookBaseUrl('https://example.com/path'), 'https://example.com');
  for (const url of ['http://example.com', 'https://localhost', 'https://192.168.1.5', 'https://127.0.0.1']) {
    assert.throws(() => assertPublicHttpsWebhookBaseUrl(url), /public_https/);
  }
});

 test('keeps a routed creation to one network attempt', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"detail":"unavailable"}', { status: 500 });
  };
  const result = await postReplicateCreate({ ...createInput(), maxAttempts: 1 });
  assert.equal(result.status, 500);
  assert.equal(calls, 1);
});
