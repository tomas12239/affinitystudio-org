import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = new URL('../', import.meta.url);
function load(relative, extras = {}, modules = {}) {
  const exports = {};
  const source = fs.readFileSync(new URL(relative, root), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText,
    { exports, console, Headers, require: name => { if (!(name in modules)) throw new Error(`Unexpected import ${name}`); return modules[name]; }, ...extras });
  return exports;
}

test('paid users, insufficient-credit requests, and T1/non-high-risk countries wait 0ms; high-risk unpaid countries wait 50s', async () => {
  const timers = [];
  const policy = load('lib/regional-delay.ts', { setTimeout: (callback, ms) => timers.push({ callback, ms }) });
  const highRisk = new Set(['IN','PK','ID','NG','PH','EG']);
  for (const country of ['IN','PK','ID','NG','PH','EG','US','DE','SG','BN',null,' in ']) {
    for (const balance of [0, 10, 1000]) for (const paid of [false,true]) {
      const headers = new Headers(country ? { 'cf-ipcountry': country } : {});
      let completed = false;
      const promise = policy.applyGenerationWait(headers, { left_credits:balance, is_recharged:paid, is_pro:balance > 0 }, 10).then(ms => { completed=true; return ms; });
      await Promise.resolve();
      const norm = country ? country.trim().toUpperCase() : '';
      const shouldWait = !paid && balance >= 10 && highRisk.has(norm);
      if (!shouldWait) {
        assert.equal(await promise, 0);
        assert.equal(timers.length, 0);
      } else {
        assert.equal(completed, false, 'high-risk unpaid user with balance must wait');
        const timer = timers.shift();
        assert.equal(timer.ms, 50000);
        timer.callback();
        assert.equal(await promise, timer.ms);
      }
    }
  }
});

test('paid order lookup, not credit balance, controls is_recharged', async () => {
  let paidOrder;
  const credit = load('services/credit.ts', {}, {
    '@/models/credit': { getUserValidCredits: async () => [{credits:1000}] },
    '@/models/order': { getFirstPaidOrderByUserUuid: async () => paidOrder },
    '@/models/db': {
      getTableName: (n) => `affinitystudio_${n}`,
      getSupabaseClient: () => ({ rpc: async () => ({ data: 1000, error: null }) }),
    },
    '@/models/user': {}, '@/lib/time': {}, '@/lib/hash': {},
    '@/lib/new-user-trial': { NEW_USER_TRIAL_CREDITS: 150, IMAGE_GENERATION_CREDIT_COST: 10 },
  });
  let result = await credit.getUserCredits('test-user');
  assert.equal(result.left_credits,1000);
  assert.notEqual(result.is_recharged,true);
  paidOrder = {status:'paid'};
  result = await credit.getUserCredits('test-user');
  assert.equal(result.is_recharged,true);
  const orderSource=fs.readFileSync(new URL('models/order.ts',root),'utf8');
  assert.match(orderSource.slice(orderSource.indexOf('function getFirstPaidOrderByUserUuid')), /\.eq\("status", "paid"\)/);
});

test('fake-loading callback fires at the selected duration, and paid users finish immediately', () => {
  let now=0, tick, done=0;
  const flow=load('lib/insufficient-credits-flow.ts', { Date: {now:()=>now}, window: {setInterval:callback=>{tick=callback;return 1;},clearInterval:()=>{tick=undefined;}} });
  for(const durationMs of [50000,90000]) {
    now=0;done=0;
    flow.runInsufficientCreditsFakeLoading({durationMs,setGenerationProgress:()=>{},onComplete:()=>done++});
    now=durationMs-1;tick();assert.equal(done,0);
    now=durationMs;tick();assert.equal(done,1);assert.equal(tick,undefined);
  }
  done=0;
  flow.runInsufficientCreditsFakeLoading({durationMs:0,setGenerationProgress:()=>{},onComplete:()=>done++});
  assert.equal(done,1);assert.equal(tick,undefined);
});

test('all image/video submit routes wait before debit or provider submission', () => {
  for (const route of ['generate','generate-grsai','generate-video','generate-image','agnes-video/generate']) {
    const file=new URL(`app/api/${route}/route.ts`,root);
    if(!fs.existsSync(file)) continue;
    const source=fs.readFileSync(file,'utf8');
    const wait=source.indexOf('await applyGenerationWait(');
    assert.ok(wait>=0,route);
    const debit=source.search(/await (reserveGenerationCredits|decreaseCredits|createImageGenerationParent)\(/);
    assert.ok(debit>wait,`${route}: wait must precede debit/provider creation`);
  }
  const video=fs.readFileSync(new URL('components/blocks/upload-section-video/index.tsx',root),'utf8');
  const calls=video.match(/runInsufficientCreditsFakeLoading\(\{/g)||[];
  const durations=video.match(/durationMs: getGenerationWaitMs\(user\?\.generation_country_code, isPaidUser, false\)/g)||[];
  assert.equal(calls.length,durations.length);
});
