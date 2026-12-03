import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
const plan = {
  product_id: "starter_yearly",
  product_name: "Starter Yearly",
  currency: "usd",
  amount: 28680,
  credits: 13200,
};
const valid = () => ({
  id: "price_year",
  active: true,
  livemode: false,
  currency: "usd",
  unit_amount: 28680,
  recurring: { interval: "year", interval_count: 1, usage_type: "licensed" },
  billing_scheme: "per_unit",
  metadata: { project: "phototea", credits: "13200" },
});
const exports = {};
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(
      new URL("../../services/billing/annual-price.ts", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports, require: () => ({ getPaymentProduct: () => plan }) },
);
const resolve = exports.resolveAnnualPrice;
test("existing catalog price is reused without creating Stripe resources", async () => {
  let creates = 0;
  const result = await resolve(
    {
      prices: {
        list: async () => ({ data: [valid()] }),
        create: async () => {
          creates++;
        },
      },
    },
    false,
  );
  assert.equal(result.id, "price_year");
  assert.equal(creates, 0);
});
test("new annual price uses Checkout catalog and a stable idempotency key", async () => {
  let params, options;
  await resolve(
    {
      prices: {
        list: async () => ({ data: [] }),
        create: async (p, o) => {
          params = p;
          options = o;
          return valid();
        },
      },
    },
    false,
  );
  assert.equal(params.unit_amount, 28680);
  assert.equal(params.metadata.credits, "13200");
  assert.equal(params.recurring.interval, "year");
  assert.equal(params.product_data.metadata.project, "phototea");
  assert.ok(options.idempotencyKey.includes(params.lookup_key));
});
test("lost creation response or concurrent creation reuses lookup result", async () => {
  let reads = 0,
    creates = 0;
  const result = await resolve(
    {
      prices: {
        list: async () => ({ data: ++reads === 1 ? [] : [valid()] }),
        create: async () => {
          creates++;
          throw new Error("timeout");
        },
      },
    },
    false,
  );
  assert.equal(result.id, "price_year");
  assert.equal(creates, 1);
});
test("unknown creation result without a price propagates failure", async () => {
  await assert.rejects(
    resolve(
      {
        prices: {
          list: async () => ({ data: [] }),
          create: async () => {
            throw new Error("timeout");
          },
        },
      },
      false,
    ),
    /timeout/,
  );
});
test("misconfigured price and mode are rejected, never silently replaced", async () => {
  for (const patch of [
    { unit_amount: 1 },
    { active: false },
    { livemode: true },
    { metadata: { project: "other", credits: "13200" } },
    { metadata: { project: "phototea", credits: "1" } },
    {
      recurring: {
        interval: "month",
        interval_count: 1,
        usage_type: "licensed",
      },
    },
    { transform_quantity: { divide_by: 2, round: "up" } },
  ]) {
    await assert.rejects(
      resolve(
        {
          prices: { list: async () => ({ data: [{ ...valid(), ...patch }] }) },
        },
        false,
      ),
      /INVALID_TARGET_PRICE/,
    );
  }
});
