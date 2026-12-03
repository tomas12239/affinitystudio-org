import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import * as policy from "../../lib/billing/annual-policy.ts";
const src = ts.transpileModule(
  readFileSync(
    new URL("../../services/billing/annual-immediate.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
function fixture({ paid = false, lost = false, old = false } = {}) {
  const sub = {
    id: "sub_1",
    status: "active",
    current_period_start: 1,
    current_period_end: 9999999999,
    items: {
      data: [{ id: "si_1", price: { id: "price_month" }, quantity: 1 }],
    },
  };
  const c = {
    id: "change1",
    mode: "immediate",
    subscription_id: sub.id,
    state: "submitting",
    to_plan: { price_id: "price_year" },
    from_plan: { price_id: "price_month" },
    fingerprint: policy.subscriptionFingerprint(sub),
    expires_at: new Date(Date.now() + (old ? -86400000 : 600000)).toISOString(),
  };
  let invoice = null,
    updates = 0,
    grants = 0,
    requests = 0,
    lose = lost;
  const stripe = {
    subscriptions: {
      retrieve: async () => sub,
      update: async (id, p, opts) => {
        requests++;
        assert.equal(id, sub.id);
        assert.equal(p.proration_behavior, "none");
        assert.equal(p.payment_behavior, "pending_if_incomplete");
        assert.equal(p.billing_cycle_anchor, "now");
        assert.equal(p.items[0].id, "si_1");
        assert.equal(p.items[0].price, "price_year");
        assert.equal(opts.idempotencyKey, "phototea:annual-immediate:change1");
        if (!invoice) {
          updates++;
          invoice = {
            id: "in_1",
            subscription: sub.id,
            billing_reason: "subscription_update",
            status: paid ? "paid" : "open",
            hosted_invoice_url: "https://invoice.stripe.com/i/test",
            metadata: {},
          };
        }
        if (lose) {
          lose = false;
          throw Error("network timeout");
        }
        return { ...sub, latest_invoice: invoice.id };
      },
    },
    invoices: {
      list: async () => ({ data: invoice ? [invoice] : [] }),
      retrieve: async () => invoice,
      update: async (id, p) => Object.assign(invoice, p),
      voidInvoice: async () => {
        invoice.status = "void";
      },
    },
  };
  const exports = {};
  vm.runInNewContext(src, {
    exports,
    Date,
    Error,
    require(name) {
      if (name === "@/lib/billing/annual-policy") return policy;
      if (name === "./annual-change") return { billingStripe: () => stripe };
      if (name === "./annual-store")
        return {
          saveChange: async (id, p) => {
            if (c.state !== "applied" || p.state === "applied")
              Object.assign(c, p);
          },
          getChange: async () => c,
        };
      if (name === "./annual-invoice")
        return {
          fulfillAnnualInvoice: async () => {
            if (c.state !== "applied") grants++;
            c.state = "applied";
          },
        };
      throw Error(name);
    },
  });
  return {
    api: exports,
    c,
    sub,
    get invoice() {
      return invoice;
    },
    counts: () => ({ updates, grants, requests }),
  };
}
test("immediate full charge updates same item and only grants after paid", async () => {
  const h = fixture();
  await h.api.submitImmediate(h.c);
  assert.equal(h.c.state, "awaiting_payment");
  assert.equal(h.counts().grants, 0);
  assert.equal(h.c.payment_url, "https://invoice.stripe.com/i/test");
  h.invoice.status = "paid";
  await h.api.syncImmediate(h.c);
  await h.api.syncImmediate(h.c);
  assert.equal(h.counts().grants, 1);
  assert.equal(h.counts().updates, 1);
});
test("unknown response retries same payment attempt without a second charge", async () => {
  const h = fixture({ lost: true });
  await assert.rejects(() => h.api.submitImmediate(h.c));
  await h.api.submitImmediate(h.c);
  assert.equal(h.counts().updates, 1);
  assert.equal(h.c.invoice_id, "in_1");
});
test("paid response fulfills immediately", async () => {
  const h = fixture({ paid: true });
  await h.api.submitImmediate(h.c);
  assert.equal(h.c.state, "applied");
  assert.equal(h.counts().grants, 1);
});
test("pending payment can be canceled without canceling monthly subscription", async () => {
  const h = fixture();
  await h.api.submitImmediate(h.c);
  await h.api.cancelImmediate(h.c);
  assert.equal(h.invoice.status, "void");
  assert.equal(h.c.state, "cancelled");
  assert.equal(h.sub.items.data[0].price.id, "price_month");
  assert.equal(h.counts().grants, 0);
});
test("expired pending invoice becomes retryable and never grants", async () => {
  const h = fixture();
  await h.api.submitImmediate(h.c);
  h.invoice.status = "void";
  await h.api.syncImmediate(h.c);
  assert.equal(h.c.state, "expired");
  assert.equal(h.c.payment_url, null);
  assert.equal(h.counts().grants, 0);
});
test("unknown attempt beyond idempotency window requires review instead of charging", async () => {
  const h = fixture({ old: true });
  await h.api.submitImmediate(h.c);
  assert.equal(h.c.state, "review");
  assert.equal(h.counts().updates, 0);
});
