import assert from 'node:assert/strict';
import test from 'node:test';
import { getRunwareCreateRetryDelayMs, shouldWaitForRunwareTaskRegistration } from '../lib/runware-retry-policy.ts';

test('only a rejected 429 submission can be retried', () => {
  assert.equal(getRunwareCreateRetryDelayMs(429, 1, '1', undefined), 1000);
  assert.equal(getRunwareCreateRetryDelayMs(429, 3, '1', undefined), null);
  assert.equal(getRunwareCreateRetryDelayMs(500, 1, null, undefined), null);
  assert.equal(getRunwareCreateRetryDelayMs(429, 1, '10', undefined), null);
});

test('task registration has a bounded grace period', () => {
  const now = Date.now();
  assert.equal(shouldWaitForRunwareTaskRegistration('taskNotFound', new Date(now - 1000).toISOString(), now), true);
  assert.equal(shouldWaitForRunwareTaskRegistration('taskNotFound', new Date(now - 60_000).toISOString(), now), false);
  assert.equal(shouldWaitForRunwareTaskRegistration('other', new Date(now).toISOString(), now), false);
});
