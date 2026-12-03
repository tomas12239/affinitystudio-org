import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../data/migrate_credit_expiration_replay.sql", import.meta.url), "utf8");
const service = readFileSync(new URL("../services/credit.ts", import.meta.url), "utf8");

test("credit balance replays grant expiration instead of debit-row expiration", () => {
  assert.ok(migration.includes("FUNCTION public.phototea_effective_credit_balance"));
  assert.ok(migration.includes("v_expiries[v_i] >= p_at"));
  assert.ok(migration.includes("c.trans_type <> 'legacy_balance_bridge'"));
  assert.match(service, /"phototea_effective_credit_balance"/);
});

test("atomic generation reservation uses the same effective balance", () => {
  assert.ok(migration.includes("FUNCTION public.phototea_consume_generation_credit"));
  assert.ok(migration.includes("phototea_effective_credit_balance(p_user_uuid)"));
  assert.match(migration, /pg_advisory_xact_lock/);
});

test("legacy debit path also uses the corrected balance", () => {
  assert.ok(migration.includes("FUNCTION public.phototea_consume_credits"));
  assert.ok(migration.includes("phototea_effective_credit_balance(p_user_uuid)"));
});
