import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

function harness(userUuid: string | null, session: Record<string, unknown>, failure = false) {
  let reads = 0;
  class Stripe {
    static createFetchHttpClient() { return {}; }
    checkout = { sessions: { retrieve: async () => {
      reads++;
      if (failure) throw new Error("Provider unavailable");
      return session;
    } } };
  }
  const mocks: Record<string, unknown> = {
    stripe: Stripe,
    "@/services/user": { getUserUuid: async () => userUuid },
  };
  const source = readFileSync(resolve("app/api/checkout/return-status/route.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} as { POST: (request: Request) => Promise<Response> } };
  new Function("require", "module", "exports", js)((id: string) => {
    if (!(id in mocks)) throw new Error(`Unexpected dependency: ${id}`);
    return mocks[id];
  }, module, module.exports);
  return {
    reads: () => reads,
    post: (id = "cs_test_fixture") => module.exports.POST(new Request("https://example.com/api/checkout/return-status", {
      method: "POST", body: JSON.stringify({ session_id: id }),
    })),
  };
}

const openSession = () => ({
  metadata: { user_uuid: "owner" }, status: "open", payment_status: "unpaid",
  expires_at: Math.floor(Date.now() / 1000) + 3600, url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
});

test("only the authenticated owner can resume an open unpaid checkout", async () => {
  const h = harness("owner", openSession());
  const response = await h.post();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ resumable: true, checkout_url: openSession().url });
  expect(h.reads()).toBe(1);
});

test("rejects unauthenticated, malformed, and other-owner lookups", async () => {
  const anonymous = harness(null, openSession());
  expect((await anonymous.post()).status).toBe(401);
  expect(anonymous.reads()).toBe(0);
  const malformed = harness("owner", openSession());
  expect((await malformed.post("invalid")).status).toBe(400);
  expect(malformed.reads()).toBe(0);
  const other = await harness("other-user", openSession()).post();
  expect(other.status).toBe(404);
  expect(await other.json()).toEqual({});
});

for (const change of [
  { status: "complete" }, { payment_status: "paid" }, { status: "expired" },
  { expires_at: 1 }, { url: null }, { payment_status: "no_payment_required" },
]) {
  test(`suppresses non-resumable payment: ${JSON.stringify(change)}`, async () => {
    const response = await harness("owner", { ...openSession(), ...change }).post();
    expect(await response.json()).toEqual({ resumable: false });
  });
}

test("provider failure never supplies a checkout link", async () => {
  const response = await harness("owner", openSession(), true).post();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({});
});
