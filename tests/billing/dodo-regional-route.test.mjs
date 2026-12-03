import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";

function compile(path, dependencies = {}) {
  const exports = {};
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, URL, Response, Date, process: {env: {}}, console: {error() {}}, require(id) {
    if (!(id in dependencies)) throw new Error(`Unexpected dependency ${id}`);
    return dependencies[id];
  }});
  return exports;
}
const localization = compile("lib/payment/checkout-localization.ts");

function checkout(interval, quoteCurrency) {
  const calls = { quotes: [], sessions: [], orders: [] };
  const client = {checkoutSessions: {
    async preview(input) {
      calls.quotes.push(input);
      return {currency: quoteCurrency || input.billing_currency,
        product_cart: [{discounted_price: 123456}], current_breakup: {subtotal: 234567}};
    },
    async create(input) {
      calls.sessions.push(input);
      return {session_id: "test_session", checkout_url: "https://checkout.example/test"};
    },
  }};
  const deps = {
    "@/lib/device-info": {sanitizeDeviceInfo: () => ({})},
    "@/lib/first-touch-attribution": {resolveOrderUtmAttribution: () => ({})},
    "@/lib/hash": {getSnowId: () => "test_order"},
    "@/lib/payment/checkout-attempt": {
      normalizeCheckoutAttemptId: () => undefined,
      createCheckoutAttemptDetail: (_, data) => JSON.stringify(data),
    },
    "@/lib/payment/dodo": {
      getDodoClient: () => client, getDodoProjectSlug: () => "test_project",
      validateDodoProductConfiguration: async () => {},
      resolveDodoProduct: () => ({product_id: "test_product", product_name: "Test",
        dodoProductId: "pdt_test", amount: 1500, currency: "usd", credits: 200, interval}),
    },
    "@/lib/payment/provider-policy": {isPublicPaymentProviderEnabled: () => true},
    "@/lib/payment/checkout-localization": localization,
    "@/lib/resp": {respData: data => Response.json({code: 0, data}),
      respErr: message => Response.json({code: -1, message})},
    "@/models/order": {insertOrder: async order => calls.orders.push(order),
      updateOrderDodoSession: async () => {}},
    "@/models/user": {findUserByUuid: async () => ({email: "test@example.com", country_code: "US"})},
    "@/services/user": {getUserUuid: async () => "test_user", getUserEmail: async () => "test@example.com"},
  };
  return {calls, POST: compile("app/api/dodo/checkout/route.ts", deps).POST};
}
function request(country) {
  return new Request("https://site.example/api/dodo/checkout", {
    method: "POST", headers: {"cf-ipcountry": country, "Content-Type": "application/json"},
    body: JSON.stringify({product_id: "test_product", billing_currency: "USD"}),
  });
}

test("real route uses country policy for preview, checkout and stored order", async () => {
  for (const [country, currency] of Object.entries({IN:"INR",BR:"BRL",ID:"IDR",BD:"BDT",NL:"EUR",KR:"KRW",PH:"PHP",MY:"MYR",HK:"HKD",PL:"PLN",BE:"EUR",AT:"EUR",PT:"EUR"})) {
    for (const interval of ["month", "year", "one-time"]) {
      const {calls, POST} = checkout(interval);
      assert.equal((await (await POST(request(country))).json()).code, 0);
      assert.equal(calls.quotes[0].billing_currency, currency);
      assert.equal(calls.sessions[0].billing_currency, currency);
      assert.deepEqual(calls.sessions[0].allowed_payment_method_types, calls.quotes[0].allowed_payment_method_types);
      assert.equal(calls.orders[0].currency, currency.toLowerCase());
      assert.equal(calls.orders[0].amount, 123456);
      if (country === "NL") assert.equal(calls.sessions[0].allowed_payment_method_types.includes("ideal"), interval === "one-time");
    }
  }
});

test("unexpected quote currency fails before creating order or session", async () => {
  const {calls, POST} = checkout("month", "USD");
  assert.equal((await (await POST(request("IN"))).json()).code, -1);
  assert.equal(calls.orders.length, 0);
  assert.equal(calls.sessions.length, 0);
});

test("non-local countries keep base pricing without an unnecessary preview", async () => {
  const {calls, POST} = checkout("one-time");
  assert.equal((await (await POST(request("US"))).json()).code, 0);
  assert.equal(calls.quotes.length, 0);
  assert.equal(calls.orders[0].amount, 1500);
  assert.equal(calls.sessions[0].billing_currency, "USD");
});
