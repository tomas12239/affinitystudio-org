import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const catalog = JSON.parse(
  fs.readFileSync("data/waffo-product-catalog.json", "utf8"),
);
const paymentCatalog = fs.readFileSync("lib/payment/catalog.ts", "utf8");
const compiledCatalog = { exports: {} };
vm.runInNewContext(ts.transpileModule(paymentCatalog, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, compiledCatalog);
const canonicalProducts = compiledCatalog.exports.PAYMENT_PRODUCTS;
const checkout = fs.readFileSync("app/api/waffo/checkout/route.ts", "utf8");
const webhook = fs.readFileSync("app/api/waffo/webhook/route.ts", "utf8");
const button = fs.readFileSync(
  "components/waffo/waffo-pricing-checkout.tsx",
  "utf8",
);

test("Waffo catalog mirrors the ten trusted Photo Tea products", () => {
  assert.equal(catalog.storeId, "STO_2Yh5EQyHKdK7Ss0082XnNJ");
  assert.equal(catalog.products.length, 10);
  assert.equal(catalog.environment, "prod");
  assert.equal(
    new Set(catalog.products.map((product) => product.businessProductId)).size,
    10,
  );
  assert.equal(
    new Set(catalog.products.map((product) => product.waffoProductId)).size,
    10,
  );

  for (const product of catalog.products) {
    assert.match(product.waffoProductId, /^PROD_[A-Za-z0-9]+$/);
    const canonical = canonicalProducts.find(p => p.product_id === product.businessProductId);
    assert.ok(canonical);
    assert.equal(product.amount, canonical.amount);
    assert.equal(product.credits, canonical.credits);
    assert.equal(product.currency, canonical.currency);
    assert.equal(product.validMonths, canonical.valid_months);
    assert.equal(product.type, canonical.interval === "one-time" ? "onetime" : "subscription");
    assert.equal(product.billingPeriod, canonical.interval === "month" ? "monthly" : canonical.interval === "year" ? "yearly" : null);
  }
});

test("Waffo checkout only exposes published catalog products", () => {
  assert.match(button, /Boolean\(product\.waffoProductId\)/);
  assert.match(button, /if \(!isPublished\) return null/);
  assert.match(checkout, /getWaffoProduct/);
  assert.match(checkout, /invalid product_id/);
});

test("Waffo webhook verifies the raw request body before processing", () => {
  assert.match(webhook, /const rawBody = await request\.text\(\)/);
  assert.match(webhook, /verifyWaffoWebhook\(rawBody/);
  assert.match(webhook, /handleWaffoEvent\(event\)/);
});
