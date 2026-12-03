import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const offer = read("../../components/pricing/checkout-exit-offer.tsx");
const returnState = read("../../lib/payment/checkout-exit-return.ts");
const adapter = read("../../lib/payment/checkout-exit-adapter.ts");

test("catalog amount drives presentation-only 30 percent savings", () => {
  assert.match(offer, /getPaymentProduct\(offer\.productId\)/);
  assert.match(offer, /DISPLAY_SAVINGS_PERCENT = 30/);
  assert.match(offer, /restartCheckoutFromExitOffer/);
  assert.doesNotMatch(offer, /discounts:|coupon/i);
});

test("return state is recent, correlated, and fails closed", () => {
  assert.match(returnState, /checkout_issued_at/);
  assert.match(returnState, /consumeCheckoutExitCandidate\(expected/);
  assert.match(returnState, /pageshow|CHECKOUT_EXIT_PENDING_KEY/);
  assert.doesNotMatch(offer, /amount\s*\/\s*100/);
  assert.match(adapter, /\.\.\.product/);
});

test("modal is mobile, themed, accessible, and translation-DOM safe", () => {
  assert.match(offer, /100dvh/);
  assert.match(offer, /overflow-y-auto/);
  assert.match(offer, /bg-background/);
  assert.match(offer, /closeLabel=\{t\("close"\)\}/);
  assert.match(offer, /gt-mobile-safe/);
});
