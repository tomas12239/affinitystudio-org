import assert from "node:assert/strict";
import test from "node:test";
import {
  assertSimpleMonthly,
  resolveInvoicePlan,
  subscriptionFingerprint,
} from "../../lib/billing/annual-policy.ts";
const from = {
  product_id: "starter_monthly",
  product_name: "Starter Monthly",
  amount: 2990,
  currency: "usd",
  credits: 1100,
  interval: "month",
  valid_months: 1,
  price_id: "price_month",
};
const to = {
  ...from,
  product_id: "starter_yearly",
  amount: 28680,
  credits: 13200,
  interval: "year",
  valid_months: 12,
  price_id: "price_year",
};
const change = {
  id: "c1",
  from_plan: from,
  to_plan: to,
  state: "scheduled",
  effective_at: 2000,
};
const sub = () => ({
  status: "active",
  collection_method: "charge_automatically",
  currency: "usd",
  discounts: [],
  current_period_start: 1,
  current_period_end: 2000,
  items: {
    data: [
      {
        id: "si_1",
        quantity: 1,
        price: {
          id: "price_month",
          billing_scheme: "per_unit",
          unit_amount: 2990,
          recurring: {
            usage_type: "licensed",
            interval: "month",
            interval_count: 1,
          },
        },
      },
    ],
  },
});
const invoice = {
  status: "paid",
  billing_reason: "subscription_cycle",
  currency: "usd",
};
const line = (price = "price_year", start = 2000) => ({
  type: "subscription",
  quantity: 1,
  price: { id: price },
  period: { start, end: start + 1000 },
});
test("standard monthly eligible, boundary excluded", () => {
  assert.doesNotThrow(() => assertSimpleMonthly(sub(), from, 100));
  assert.throws(() => assertSimpleMonthly(sub(), from, 1700));
});
for (const patch of [
  { status: "past_due" },
  { cancel_at_period_end: true },
  { pending_update: {} },
  { discounts: ["di_1"] },
  { automatic_tax: { enabled: true } },
  { trial_end: 4 },
  { pause_collection: {} },
  { currency: "eur" },
]) {
  test(`reject ${Object.keys(patch)[0]}`, () =>
    assert.throws(() =>
      assertSimpleMonthly({ ...sub(), ...patch }, from, 100),
    ));
}
test("quantity, price and item changes invalidate eligibility", () => {
  for (const mutate of [
    (s) => (s.items.data[0].quantity = 2),
    (s) => (s.items.data[0].price.unit_amount = 1),
    (s) => s.items.data.push(s.items.data[0]),
  ]) {
    const s = sub();
    mutate(s);
    assert.throws(() => assertSimpleMonthly(s, from, 100));
  }
});
test("fingerprint changes with cycle/payment terms", () => {
  assert.notEqual(
    subscriptionFingerprint(sub()),
    subscriptionFingerprint({ ...sub(), current_period_end: 3000 }),
  );
});
test("annual and delayed monthly invoices use their own snapshots", () => {
  assert.equal(
    resolveInvoicePlan(invoice, [line()], change).plan.credits,
    13200,
  );
  assert.equal(
    resolveInvoicePlan(invoice, [line("price_month", 1000)], change).plan
      .credits,
    1100,
  );
});
test("modern invoice line price shape works", () => {
  const l = line();
  delete l.price;
  delete l.type;
  l.pricing = { price_details: { price: "price_year" } };
  l.parent = { subscription_item_details: { proration: false } };
  assert.equal(resolveInvoicePlan(invoice, [l], change).plan.credits, 13200);
});
test("unpaid, initial, prorated, multi-line, unknown and canceled annual fail closed", () => {
  for (const [inv, lines, c] of [
    [{ ...invoice, status: "open" }, [line()], change],
    [{ ...invoice, billing_reason: "subscription_create" }, [line()], change],
    [invoice, [{ ...line(), proration: true }], change],
    [invoice, [line(), line()], change],
    [invoice, [line("price_other")], change],
    [invoice, [line()], { ...change, state: "cancelled" }],
    [invoice, [line("price_month", 2100)], change],
  ])
    assert.throws(() => resolveInvoicePlan(inv, lines, c));
});
test("cancelled switch continues monthly, later annual renewals remain annual", () => {
  assert.equal(
    resolveInvoicePlan(invoice, [line("price_month", 2200)], {
      ...change,
      state: "cancelled",
    }).plan.credits,
    1100,
  );
  assert.equal(
    resolveInvoicePlan(invoice, [line("price_year", 4000)], {
      ...change,
      state: "applied",
    }).plan.credits,
    13200,
  );
});
