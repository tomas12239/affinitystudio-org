import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../lib/payment/checkout-localization.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const exports = {};
vm.runInNewContext(compiled, { exports });

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("only India, Brazil, and Indonesia use localized checkout", () => {
  assert.equal(exports.usesLocalizedCheckout("in"), true);
  assert.equal(exports.usesLocalizedCheckout("BR"), true);
  assert.equal(exports.usesLocalizedCheckout("id"), true);
  assert.equal(exports.usesLocalizedCheckout("GB"), false);
  assert.equal(exports.usesLocalizedCheckout("JP"), false);
  assert.equal(exports.usesLocalizedCheckout("DE"), false);
});

test("trusted edge country headers take precedence over the stored country", () => {
  const headers = new Headers({ "cf-ipcountry": "BR" });
  assert.equal(exports.resolveCheckoutCountry(headers, "IN"), "BR");
});

test("Stripe adaptive pricing is enabled only for the three target countries", () => {
  assert.deepEqual(
    plain(exports.stripeAdaptivePricing("IN")),
    { adaptive_pricing: { enabled: true } },
  );
  assert.deepEqual(plain(exports.stripeAdaptivePricing("US")), {});
});

test("Dodo exposes only verified regional rails", () => {
  assert.deepEqual(
    plain(exports.resolveDodoRegionalCheckout("IN")),
    {
      billingCurrency: "INR",
      billingAddress: { country: "IN" },
      forceLanguage: "en",
      paymentMethods: ["upi_intent", "credit", "debit"],
      minimalAddress: true,
      adaptiveCurrency: true,
    },
  );
  assert.deepEqual(
    plain(exports.resolveDodoRegionalCheckout("BR")),
    {
      billingCurrency: "BRL",
      billingAddress: { country: "BR" },
      forceLanguage: "pt",
      paymentMethods: ["pix", "credit", "debit"],
      minimalAddress: true,
      adaptiveCurrency: true,
    },
  );
  assert.deepEqual(
    plain(exports.resolveDodoRegionalCheckout("ID")),
    {
      billingCurrency: "IDR",
      billingAddress: { country: "ID" },
      forceLanguage: "id",
      paymentMethods: ["credit", "debit", "apple_pay", "google_pay"],
      minimalAddress: true,
      adaptiveCurrency: true,
    },
  );
  assert.deepEqual(
    plain(exports.resolveDodoRegionalCheckout("US")),
    { billingCurrency: "USD" },
  );
});

const localCurrencies = {
  IN: "INR", BR: "BRL", ID: "IDR", BD: "BDT", NL: "EUR", BE: "EUR",
  AT: "EUR", PL: "PLN", PT: "EUR", KR: "KRW", PH: "PHP", MY: "MYR", HK: "HKD",
};

test("all Flow local markets request local quotes for packs, monthly and annual plans", () => {
  for (const [country, currency] of Object.entries(localCurrencies)) {
    for (const interval of ["one-time", "month", "year"]) {
      const result = exports.resolveDodoRegionalCheckout(country, interval);
      assert.equal(result.billingCurrency, currency);
      assert.equal(result.billingAddress.country, country);
      assert.equal(result.adaptiveCurrency, true);
      if (country !== "BD") {
        assert.ok(result.paymentMethods.includes("credit"));
        assert.ok(result.paymentMethods.includes("debit"));
      } else assert.equal(result.paymentMethods, undefined);
    }
  }
});

test("one-time-only methods never leak into subscriptions", () => {
  const methods = {NL: "ideal", BE: "bancontact_card", AT: "eps", PL: "blik",
    PT: "multibanco", KR: "payco", PH: "gcash", MY: "touch_n_go", HK: "fps"};
  for (const [country, method] of Object.entries(methods)) {
    assert.ok(exports.resolveDodoRegionalCheckout(country, "one-time").paymentMethods.includes(method));
    for (const interval of ["month", "year"]) {
      assert.ok(!exports.resolveDodoRegionalCheckout(country, interval).paymentMethods.includes(method));
    }
  }
});

test("country normalization and unknown-country fallback stay predictable", () => {
  assert.equal(exports.resolveDodoRegionalCheckout(" br ").billingCurrency, "BRL");
  for (const country of [null, undefined, "XX", "USA", "US", "GB", "__proto__"]) {
    assert.deepEqual(plain(exports.resolveDodoRegionalCheckout(country)), {billingCurrency: "USD"});
  }
  assert.equal(exports.resolveCheckoutCountry(new Headers({"cf-ipcountry":"XX"}), "IN"), "IN");
});
