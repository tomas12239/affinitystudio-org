import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const catalog = JSON.parse(fs.readFileSync("dodo-products.json", "utf8"));
const mapping = JSON.parse(fs.readFileSync("dodo-products.live.json", "utf8"));
const source = fs.readFileSync("lib/payment/catalog.ts", "utf8");
const policy = fs.readFileSync("lib/payment/provider-policy.ts", "utf8");

test("Dodo live catalog maps every trusted Photo Tea product exactly once", () => {
  assert.equal(catalog.project, "phototea");
  assert.equal(catalog.taxCategory, "saas");
  assert.equal(catalog.products.length, 10);
  assert.equal(new Set(catalog.products.map((item) => item.key)).size, 10);
  assert.deepEqual(
    Object.keys(mapping).sort(),
    catalog.products.map((item) => item.key).sort(),
  );
  for (const item of catalog.products) {
    assert.match(mapping[item.key], /^pdt_[A-Za-z0-9]+$/);
    assert.match(source, new RegExp(`product_id:\\s*"${item.key}"`));
    assert.match(source, new RegExp(`amount:\\s*${item.amount}`));
    assert.match(source, new RegExp(`credits:\\s*${item.credits}`));
  }
});

test("Dodo public provider policy remains a literal open gate", () => {
  assert.match(policy, /dodo:\s*true/);
  assert.doesNotMatch(policy, /process\.env/);
});
