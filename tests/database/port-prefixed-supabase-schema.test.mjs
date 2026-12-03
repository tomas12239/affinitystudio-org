import assert from "node:assert/strict";
import test from "node:test";

import {
  parseArgs,
  renderMigration,
  renderRollback,
} from "../../scripts/port-prefixed-supabase-schema.mjs";

const source = {
  prefix: "seedance2_",
  tables: [
    { table_name: "seedance2_users", rls: true },
    { table_name: "seedance2_credit_rules", rls: true },
  ],
  columns: [
    {
      table_name: "seedance2_users",
      column_name: "id",
      data_type: "bigint",
      default_expression: "nextval('seedance2_users_id_seq'::regclass)",
      generated_kind: "",
      identity_kind: "",
      not_null: true,
    },
    {
      table_name: "seedance2_credit_rules",
      column_name: "id",
      data_type: "bigint",
      default_expression: "nextval('seedance2_credit_rules_id_seq'::regclass)",
      generated_kind: "",
      identity_kind: "",
      not_null: true,
    },
    {
      table_name: "seedance2_credit_rules",
      column_name: "credits",
      data_type: "integer",
      default_expression: null,
      generated_kind: "",
      identity_kind: "",
      not_null: true,
    },
  ],
  sequences: [
    {
      sequence_name: "seedance2_users_id_seq",
      data_type: "bigint",
      start_value: 1,
      min_value: 1,
      max_value: "9223372036854775807",
      increment_by: 1,
      cycle: false,
      cache_size: 1,
    },
    {
      sequence_name: "seedance2_credit_rules_id_seq",
      data_type: "bigint",
      start_value: 1,
      min_value: 1,
      max_value: "9223372036854775807",
      increment_by: 1,
      cycle: false,
      cache_size: 1,
    },
  ],
  ownership: [
    { sequence_name: "seedance2_users_id_seq", table_name: "seedance2_users", column_name: "id", deptype: "a" },
    { sequence_name: "seedance2_credit_rules_id_seq", table_name: "seedance2_credit_rules", column_name: "id", deptype: "a" },
  ],
  constraints: [
    { table_name: "seedance2_users", constraint_name: "seedance2_users_pkey", constraint_type: "p", definition: "PRIMARY KEY (id)" },
  ],
  indexes: [],
  functions: [],
  triggers: [],
  creditRules: [{ id: 1, credits: 10 }],
};

test("requires different source and target projects", () => {
  assert.throws(() => parseArgs([
    "--source-project-ref", "same",
    "--target-project-ref", "same",
    "--source-prefix", "seedance2_",
    "--target-prefix", "phototea_",
  ]), /two different projects/);
});

test("migration renames the namespace and copies configuration rows only", () => {
  const sql = renderMigration(source, "phototea_");
  const executableSql = sql
    .split("\n")
    .filter((line) => !line.startsWith("--"))
    .join("\n");

  assert.doesNotMatch(executableSql, /seedance2_/);
  assert.match(sql, /CREATE TABLE public\."phototea_users"/);
  assert.match(sql, /ALTER SEQUENCE public\."phototea_users_id_seq" OWNED BY public\."phototea_users"\."id"/);
  assert.match(sql, /INSERT INTO public\."phototea_credit_rules"/);
  assert.doesNotMatch(sql, /INSERT INTO public\."phototea_users"/);
  assert.match(sql, /REVOKE ALL ON TABLE public\."phototea_users" FROM PUBLIC,anon,authenticated/);
});

test("rollback is target-prefix scoped and avoids CASCADE", () => {
  const sql = renderRollback("phototea_");

  assert.match(sql, /phototea_/);
  assert.doesNotMatch(sql, /seedance2_/);
  assert.doesNotMatch(sql, /CASCADE/i);
  assert.doesNotMatch(sql, /DROP SCHEMA/i);
});
