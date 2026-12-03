const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function source(file) {
  // Lets maintenance verify the exact fetched main implementation without
  // including unrelated changes in a developer's working directory.
  if (process.env.VEO_TEST_BASE_REF && (process.env.VEO_TEST_BASE_CLASSIFIER === '1' || file !== 'services/kie-veo-failure-classifier.ts')) {
    return execFileSync('git', ['show', `${process.env.VEO_TEST_BASE_REF}:${file}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  return fs.readFileSync(path.join(root, file), 'utf8');
}
function load(file, mocks = {}, suffix = '') {
  const exports = {};
  const code = ts.transpileModule(source(file) + suffix, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(`(function(exports,require){${code}\n})`, { console, process: { env: {} }, Buffer, URL, setTimeout, clearTimeout })(exports, name => {
    if (name.startsWith('node:')) return require(name);
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected dependency: ${name}`);
  });
  return exports;
}
const classifier = load('services/kie-veo-failure-classifier.ts');
for (const message of ['PUBLIC_ERROR_VIDEO_GENERATION_TIMED_OUT', 'Video generation timed out', 'Generation timeout']) {
  test(`terminal 400 timeout is retryable: ${message}`, () => {
    const kind = classifier.classifyKieVeoFailure(400, message);
    assert.equal(kind, 'transient_provider_failure');
    assert.equal(classifier.isTransientKieVeoFailureClass(kind), true);
    assert.equal(classifier.shouldFallbackKieVeoFailure(kind), true);
  });
}
test('safety, invalid input, and unrelated 400 errors remain terminal', () => {
  for (const [message, expected] of [['safety filter timed out', 'safety_blocked'], ['Invalid parameter timeout', 'validation_failed'], ['public error unsafe image upload.', 'validation_failed'], ['Invalid duration', 'validation_failed']]) {
    const kind = classifier.classifyKieVeoFailure(400, message);
    assert.equal(kind, expected);
    assert.equal(classifier.shouldFallbackKieVeoFailure(kind), false);
  }
});
test('audio capability failures stay immediately fallbackable without Kie retries', () => {
  const kind = classifier.classifyKieVeoFailure(400, 'The Google model was unable to generate audio for this request. Please try a different prompt.');
  assert.equal(kind, 'audio_generation_failed');
  assert.equal(classifier.isTransientKieVeoFailureClass(kind), false);
  assert.equal(classifier.shouldFallbackKieVeoFailure(kind), true);
});
test('existing 500 and ordinary 501 classifications are preserved', () => {
  assert.equal(classifier.classifyKieVeoFailure(500, 'Internal Error, Please try again later.'), 'transient_500');
  assert.equal(classifier.classifyKieVeoFailure(501, 'Capability not supported'), 'non_transient_failure');
});
test('actual fallback eligibility accepts audio immediately but requires two retries for timeouts', () => {
  const fallback = load('services/video-provider-fallback.ts', {
    '@/models/video-task': {},
    '@/services/kie-video': { resolveKieVideoApiFamily: () => 'kie_veo31', KIE_SEEDANCE_1_5_PRO_MODEL: 'bytedance/seedance-1.5-pro' },
    '@/services/kie-grok-imagine-video': {},
    '@/services/kie-veo-failure-classifier': classifier,
    '@/services/video-fallback-observability': {},
    '@/services/seed-fast-video-fallback-policy': {},
  }, '\nexport { checkGrokEligibility as testEligibility };');
  for (const billing_context of ['default', 'flow_studio']) {
    const task = { provider: 'kie', model_type: 'veo3_lite', resolution: '720p', generation_type: 'text_to_video', veo_retry_attempt_count: 0, billing_context };
    assert.equal(fallback.testEligibility(task, 400, 'Unable to generate audio'), undefined);
    for (const retries of [0, 1, 2]) {
      assert.equal(fallback.testEligibility({ ...task, veo_retry_attempt_count: retries }, 400, 'PUBLIC_ERROR_VIDEO_GENERATION_TIMED_OUT'), retries < 2 ? 'primary_retries_not_exhausted' : undefined);
    }
    assert.equal(fallback.testEligibility({ ...task, veo_retry_attempt_count: 2 }, 400, 'safety filter timed out'), 'safety_blocked');
  }
});
