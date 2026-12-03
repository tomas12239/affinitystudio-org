import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
function harness(user = "u", enabled = true) {
  const calls = [];
  const exports = {};
  const src = readFileSync(
    new URL("../../app/api/subscription/annual/route.ts", import.meta.url),
    "utf8",
  );
  vm.runInNewContext(
    ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      Response,
      URL,
      Error,
      console,
      require: (n) => {
        if (n === "@/services/user") return { getUserUuid: async () => user };
        return {
          annualStorageReady: () => enabled,
          previewAnnual: async (u, s) => {
            calls.push(["preview", u, s]);
            return {};
          },
          confirmAnnual: async (u, id) => {
            calls.push(["confirm", u, id]);
            return {};
          },
          cancelAnnual: async (u, id) => {
            calls.push(["cancel", u, id]);
            return {};
          },
          getAnnualState: async () => ({ enabled: true }),
        };
      },
    },
  );
  const post = (body, origin = "https://phototea.test") =>
    exports.POST(
      new Request("https://phototea.test/api/subscription/annual", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body,
      }),
    );
  return { post, calls, exports };
}
test("unauthenticated and cross-origin requests never mutate billing", async () => {
  const h = harness(null);
  assert.equal((await h.post("{}")).status, 401);
  assert.equal(h.calls.length, 0);
  const other = harness();
  assert.equal((await other.post("{}", "https://other.test")).status, 403);
  assert.equal(other.calls.length, 0);
});
test("malformed payloads are 400 with no Stripe call", async () => {
  const h = harness();
  for (const body of [
    "{",
    "null",
    "[]",
    JSON.stringify({
      action: "confirm",
      changeId: "------------------------------------",
    }),
    JSON.stringify({ action: "preview", subscriptionId: "" }),
  ])
    assert.equal((await h.post(body)).status, 400);
  assert.equal(h.calls.length, 0);
});
test("feature storage disabled never reaches mutation handler", async () => {
  const h = harness("u", false);
  assert.equal(
    (
      await h.post(
        JSON.stringify({ action: "preview", subscriptionId: "sub_1" }),
      )
    ).status,
    409,
  );
  assert.equal(h.calls.length, 0);
});
test("client supplied prices and credits never reach confirm service", async () => {
  const h = harness();
  const id = "00000000-0000-4000-8000-000000000001";
  assert.equal(
    (
      await h.post(
        JSON.stringify({
          action: "confirm",
          changeId: id,
          amount: 0,
          credits: 99999999,
        }),
      )
    ).status,
    200,
  );
  assert.deepEqual(h.calls, [["confirm", "u", id]]);
});
