import assert from "node:assert/strict";
import test from "node:test";
import {
  consumeCheckoutExitCandidate,
  parseCheckoutExitReturn,
  prepareCheckoutExitReturn,
  type CheckoutExitProvider,
} from "../../lib/payment/checkout-exit-return";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { dispatchEvent() {} },
});
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: storage,
});

function runReturn(provider: CheckoutExitProvider) {
  const prepared = prepareCheckoutExitReturn({
    currentUrl: "https://example.com/pricing",
    productId: "starter_monthly",
    provider,
  });
  const returned = parseCheckoutExitReturn(new URL(prepared.cancelUrl).search);
  assert.ok(returned);
  assert.equal(returned.provider, provider);
  assert.deepEqual(consumeCheckoutExitCandidate(returned), returned);
  assert.equal(consumeCheckoutExitCandidate(returned), null);
}

test("checkout return consumes the exact recorded attempt once", () => {
  runReturn("stripe");
});
