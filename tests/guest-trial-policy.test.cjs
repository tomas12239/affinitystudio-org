const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadTsModule(relPath, mocks = {}, globals = {}) {
  const fullPath = path.resolve(__dirname, '..', relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const keys = Object.keys(globals);
  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname${keys.length ? ', ' + keys.join(', ') : ''}) {\n${outputText}\n})`,
    { filename: fullPath },
  );
  fn(
    mod.exports,
    (s) => (Object.prototype.hasOwnProperty.call(mocks, s) ? mocks[s] : require(s)),
    mod,
    fullPath,
    path.dirname(fullPath),
    ...keys.map((k) => globals[k]),
  );
  return mod.exports;
}

test('1) 11-dim client collector, Safari localStorage fallback, and SSR safety', () => {
  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceeded');
    },
  };
  const mod = loadTsModule('lib/affinitystudio-guest-client.ts', {}, {
    window: { localStorage: throwingStorage, devicePixelRatio: 3 },
    navigator: {
      userAgent: 'UA',
      platform: 'iPhone',
      language: 'en-US',
      hardwareConcurrency: 6,
      deviceMemory: 8,
      maxTouchPoints: 5,
    },
    screen: { width: 390, height: 844, colorDepth: 24 },
  });
  assert.equal(mod.collectDeviceSignalString().split('|').length, 11);
  const k1 = mod.getOrCreateBrowserKey();
  assert.match(k1, /^[a-f0-9]{64}$/);
  assert.equal(mod.getOrCreateBrowserKey(), k1);

  const ssr = loadTsModule('lib/affinitystudio-guest-client.ts', {}, {
    window: undefined,
    navigator: undefined,
    screen: undefined,
  });
  assert.equal(ssr.collectDeviceSignalString().split('|').length, 11);
  assert.equal(ssr.getOrCreateBrowserKey(), '');
});

test('2) claimDirectGoogleTrialCredits: eligible, clean denial, and Fail-Open on transient DB error', async () => {
  let mode = 'allow';
  const inserted = [];
  const policy = loadTsModule('lib/trial-credit-policy.ts', {
    '@/models/db': {
      getSupabaseClient: () => ({
        rpc: async () =>
          mode === 'allow'
            ? { data: true, error: null }
            : mode === 'deny'
              ? { data: false, error: null }
              : { data: null, error: new Error('timeout') },
      }),
    },
    '@/models/credit': { findCreditByTransNo: async (t) => inserted.find((c) => c.trans_no === t) },
    '@/lib/affinitystudio-guest': { riskKey: async (k, v) => `hmac:${k}:${v}` },
    '@/lib/guest-trial-network': { trialNetwork: (ip) => ip || null },
    '@/lib/trial-credit-blocklist': { isTrialCreditBlockedIp: () => false },
    '@/lib/time': { getOneYearLaterTimestr: () => '2027-12-11T00:00:00.000Z' },
    '@/services/credit': {
      CreditsAmount: { NewUserGet: 30 },
      CreditsTransType: { NewUser: 'new_user' },
      increaseCredits: async (x) => inserted.push(x),
    },
  });
  assert.equal((await policy.claimDirectGoogleTrialCredits({ userUuid: 'u1', signinIp: '203.0.113.10' })).reason, 'eligible');
  mode = 'deny';
  assert.equal((await policy.claimDirectGoogleTrialCredits({ userUuid: 'u2', signinIp: '203.0.113.10' })).granted, false);
  assert.equal(inserted.length, 0);
  mode = 'error';
  const r3 = await policy.claimDirectGoogleTrialCredits({ userUuid: 'u3', signinIp: '203.0.113.11' });
  assert.equal(r3.granted, true);
  assert.equal(r3.reason, 'lookup_failed_fail_open');
  assert.equal(inserted[0].trans_no, 'affinitystudio-trial:u3');
});

test('3) SQL migration enforces all 5 videoany.ai invariants', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '..', 'data/migrate_fix_guest_device_hash_scope.sql'), 'utf8');
  assert.match(sql, /PRIMARY KEY \(user_uuid\)/);
  assert.match(sql, /DELETE FROM public\.affinitystudio_identity_tombstones WHERE signal_type = 'device'/);
  assert.match(sql, /CHECK \(signal_type IN \('device_ip', 'browser'\)\)/);
  assert.match(sql, /interval '24 hours'[\s\S]*?>= 3/);
  assert.match(sql, /interval '30 days'[\s\S]*?>= 10/);
  assert.match(sql, /affinitystudio-trial:brw:/);
  assert.match(sql, /affinitystudio-trial:net:/);
  assert.match(sql, /affinitystudio-trial:user:/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.affinitystudio_claim_registered_trial\(text, text, integer\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.affinitystudio_claim_registered_trial\(text, text, integer\) TO service_role/);
});
