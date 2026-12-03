#!/usr/bin/env node

import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

function fail(message) {
  throw new Error(message);
}

export function parseArgs(argv) {
  const args = { mode: "plan", outDir: "reports/database-port", maxBackupAgeHours: 48 };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--source-project-ref") args.sourceProjectRef = argv[++index];
    else if (arg === "--target-project-ref") args.targetProjectRef = argv[++index];
    else if (arg === "--source-prefix") args.sourcePrefix = argv[++index];
    else if (arg === "--target-prefix") args.targetPrefix = argv[++index];
    else if (arg === "--target-env-file") args.targetEnvFile = argv[++index];
    else if (arg === "--out-dir") args.outDir = argv[++index];
    else if (arg === "--max-backup-age-hours") args.maxBackupAgeHours = Number(argv[++index]);
    else if (["--plan", "--apply", "--verify", "--rollback-plan"].includes(arg)) args.mode = arg.slice(2);
    else fail(`unknown argument: ${arg}`);
  }
  for (const key of ["sourceProjectRef", "targetProjectRef", "sourcePrefix", "targetPrefix"]) {
    if (!args[key]) fail(`missing --${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`);
  }
  if (!/^[a-z0-9]+_$/.test(args.sourcePrefix) || !/^[a-z0-9]+_$/.test(args.targetPrefix)) {
    fail("prefixes must match ^[a-z0-9]+_$");
  }
  if (args.sourceProjectRef === args.targetProjectRef) fail("this tool requires two different projects");
  if (args.mode === "apply" && !args.targetEnvFile) fail("--apply requires --target-env-file for the REST canary");
  return args;
}

function accessToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  let token = execFileSync(
    "security",
    ["find-generic-password", "-a", "supabase", "-s", "Supabase CLI", "-w"],
    { encoding: "utf8" },
  ).trim();
  if (token.startsWith("go-keyring-base64:")) {
    token = Buffer.from(token.slice("go-keyring-base64:".length), "base64").toString();
  }
  if (!token) fail("Supabase access token is unavailable");
  return token;
}

async function management(token, path, init = {}) {
  const response = await fetch(`https://api.supabase.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) {
    fail(`Supabase management API ${response.status}: ${typeof body === "string" ? body.slice(0, 300) : JSON.stringify(body)}`);
  }
  return body;
}

async function sql(token, projectRef, query) {
  return management(token, `/v1/projects/${projectRef}/database/query`, {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function blueprint(token, projectRef, prefix) {
  const prefixLiteral = literal(prefix);
  const tables = await sql(token, projectRef, `
    SELECT relation.relname table_name, relation.relrowsecurity rls
    FROM pg_class relation JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace
    WHERE namespace.nspname='public' AND relation.relkind IN ('r','p')
      AND left(relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY relation.relname;`);
  const columns = await sql(token, projectRef, `
    SELECT relation.relname table_name, attribute.attnum ordinal_position, attribute.attname column_name,
      format_type(attribute.atttypid,attribute.atttypmod) data_type, attribute.attnotnull not_null,
      attribute.attidentity identity_kind, attribute.attgenerated generated_kind,
      pg_get_expr(default_row.adbin,default_row.adrelid) default_expression
    FROM pg_class relation JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace
    JOIN pg_attribute attribute ON attribute.attrelid=relation.oid AND attribute.attnum>0 AND NOT attribute.attisdropped
    LEFT JOIN pg_attrdef default_row ON default_row.adrelid=relation.oid AND default_row.adnum=attribute.attnum
    WHERE namespace.nspname='public' AND relation.relkind IN ('r','p')
      AND left(relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY relation.relname,attribute.attnum;`);
  const sequences = await sql(token, projectRef, `
    SELECT sequence.sequencename sequence_name, sequence.data_type, sequence.start_value, sequence.min_value,
      sequence.max_value, sequence.increment_by, sequence.cycle, sequence.cache_size
    FROM pg_sequences sequence
    WHERE sequence.schemaname='public' AND left(sequence.sequencename,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY sequence.sequencename;`);
  const ownership = await sql(token, projectRef, `
    SELECT sequence_relation.relname sequence_name, table_relation.relname table_name,
      attribute.attname column_name, dependency.deptype
    FROM pg_class sequence_relation JOIN pg_namespace namespace ON namespace.oid=sequence_relation.relnamespace
    JOIN pg_depend dependency ON dependency.objid=sequence_relation.oid AND dependency.deptype IN ('a','i')
    JOIN pg_class table_relation ON table_relation.oid=dependency.refobjid
    JOIN pg_attribute attribute ON attribute.attrelid=table_relation.oid AND attribute.attnum=dependency.refobjsubid
    WHERE namespace.nspname='public' AND sequence_relation.relkind='S'
      AND left(sequence_relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY sequence_relation.relname;`);
  const constraints = await sql(token, projectRef, `
    SELECT table_relation.relname table_name, constraint_row.conname constraint_name,
      constraint_row.contype constraint_type, pg_get_constraintdef(constraint_row.oid,true) definition
    FROM pg_constraint constraint_row JOIN pg_class table_relation ON table_relation.oid=constraint_row.conrelid
    JOIN pg_namespace namespace ON namespace.oid=table_relation.relnamespace
    WHERE namespace.nspname='public' AND left(table_relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY table_relation.relname,constraint_row.contype,constraint_row.conname;`);
  const indexes = await sql(token, projectRef, `
    SELECT table_relation.relname table_name, index_relation.relname index_name,
      pg_get_indexdef(index_row.indexrelid) definition
    FROM pg_index index_row JOIN pg_class table_relation ON table_relation.oid=index_row.indrelid
    JOIN pg_class index_relation ON index_relation.oid=index_row.indexrelid
    JOIN pg_namespace namespace ON namespace.oid=table_relation.relnamespace
    LEFT JOIN pg_constraint constraint_row ON constraint_row.conindid=index_row.indexrelid
    WHERE namespace.nspname='public' AND constraint_row.oid IS NULL
      AND left(table_relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY table_relation.relname,index_relation.relname;`);
  const functions = await sql(token, projectRef, `
    SELECT procedure.proname function_name, pg_get_function_identity_arguments(procedure.oid) identity_arguments,
      pg_get_functiondef(procedure.oid) definition
    FROM pg_proc procedure JOIN pg_namespace namespace ON namespace.oid=procedure.pronamespace
    WHERE namespace.nspname='public' AND left(procedure.proname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY procedure.proname,pg_get_function_identity_arguments(procedure.oid);`);
  const triggers = await sql(token, projectRef, `
    SELECT table_relation.relname table_name, trigger_row.tgname trigger_name,
      pg_get_triggerdef(trigger_row.oid,true) definition
    FROM pg_trigger trigger_row JOIN pg_class table_relation ON table_relation.oid=trigger_row.tgrelid
    JOIN pg_namespace namespace ON namespace.oid=table_relation.relnamespace
    WHERE namespace.nspname='public' AND NOT trigger_row.tgisinternal
      AND left(table_relation.relname,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY table_relation.relname,trigger_row.tgname;`);
  const policies = await sql(token, projectRef, `
    SELECT tablename,policyname,roles,cmd,qual,with_check
    FROM pg_policies WHERE schemaname='public' AND left(tablename,length(${prefixLiteral}))=${prefixLiteral}
    ORDER BY tablename,policyname;`);
  const rowCounts = await sql(token, projectRef, `
    CREATE TEMP TABLE port_row_counts(table_name text,row_count bigint) ON COMMIT DROP;
    DO $audit$ DECLARE item record; count_value bigint; BEGIN
      FOR item IN SELECT relation.relname table_name FROM pg_class relation
        JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace
        WHERE namespace.nspname='public' AND relation.relkind IN ('r','p')
          AND left(relation.relname,length(${prefixLiteral}))=${prefixLiteral}
      LOOP
        EXECUTE format('SELECT count(*) FROM public.%I',item.table_name) INTO count_value;
        INSERT INTO port_row_counts VALUES(item.table_name,count_value);
      END LOOP;
    END $audit$;
    SELECT table_name,row_count FROM port_row_counts ORDER BY table_name;`);
  const creditRulesTable = `${prefix}credit_rules`;
  const creditRules = tables.some((table) => table.table_name === creditRulesTable)
    ? await sql(token, projectRef, `SELECT * FROM public.${identifier(creditRulesTable)} ORDER BY id;`)
    : [];
  return { prefix, tables, columns, sequences, ownership, constraints, indexes, functions, triggers, policies, rowCounts, creditRules };
}

function replacePrefix(value, sourcePrefix, targetPrefix) {
  return value == null ? value : String(value).replaceAll(sourcePrefix, targetPrefix);
}

export function renderMigration(source, targetPrefix) {
  const sourcePrefix = source.prefix;
  const target = (value) => replacePrefix(value, sourcePrefix, targetPrefix);
  const lines = [
    `-- Cross-project live schema port: ${sourcePrefix} -> ${targetPrefix}`,
    "-- Only credit_rules configuration rows are copied. All business/user tables start empty.",
    "BEGIN;",
  ];
  const identitySequences = new Set(source.ownership.filter((row) => row.deptype === "i").map((row) => row.sequence_name));
  for (const sequence of source.sequences.filter((row) => !identitySequences.has(row.sequence_name))) {
    lines.push(`CREATE SEQUENCE public.${identifier(target(sequence.sequence_name))} AS ${sequence.data_type} INCREMENT BY ${sequence.increment_by} MINVALUE ${sequence.min_value} MAXVALUE ${sequence.max_value} START WITH ${sequence.start_value} CACHE ${sequence.cache_size} ${sequence.cycle ? "CYCLE" : "NO CYCLE"};`);
  }
  for (const table of source.tables) {
    const tableColumns = source.columns.filter((column) => column.table_name === table.table_name);
    const definitions = tableColumns.map((column) => {
      let definition = `${identifier(column.column_name)} ${column.data_type}`;
      if (column.generated_kind) {
        definition += ` GENERATED ALWAYS AS (${target(column.default_expression)}) STORED`;
      } else if (column.identity_kind) {
        definition += ` GENERATED ${column.identity_kind === "a" ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY`;
      } else if (column.default_expression != null) {
        definition += ` DEFAULT ${target(column.default_expression)}`;
      }
      if (column.not_null) definition += " NOT NULL";
      return definition;
    });
    lines.push(`CREATE TABLE public.${identifier(target(table.table_name))} (\n  ${definitions.join(",\n  ")}\n);`);
  }
  for (const owned of source.ownership.filter((row) => row.deptype === "a")) {
    lines.push(`ALTER SEQUENCE public.${identifier(target(owned.sequence_name))} OWNED BY public.${identifier(target(owned.table_name))}.${identifier(owned.column_name)};`);
  }
  const orderedConstraints = [
    ...source.constraints.filter((constraint) => constraint.constraint_type !== "f"),
    ...source.constraints.filter((constraint) => constraint.constraint_type === "f"),
  ];
  for (const constraint of orderedConstraints) {
    lines.push(`ALTER TABLE public.${identifier(target(constraint.table_name))} ADD CONSTRAINT ${identifier(target(constraint.constraint_name))} ${target(constraint.definition)};`);
  }
  for (const index of source.indexes) lines.push(`${target(index.definition)};`);
  for (const fn of source.functions) lines.push(target(fn.definition).trimEnd() + ";");
  for (const trigger of source.triggers) lines.push(`${target(trigger.definition)};`);
  if (source.creditRules.length) {
    const json = JSON.stringify(source.creditRules).replaceAll("'", "''");
    lines.push(`INSERT INTO public.${identifier(`${targetPrefix}credit_rules`)} SELECT * FROM json_populate_recordset(NULL::public.${identifier(`${targetPrefix}credit_rules`)}, '${json}'::json);`);
    lines.push(`SELECT setval(pg_get_serial_sequence('public.${targetPrefix}credit_rules','id'),COALESCE((SELECT max(id) FROM public.${identifier(`${targetPrefix}credit_rules`)}),1),EXISTS(SELECT 1 FROM public.${identifier(`${targetPrefix}credit_rules`)}));`);
  }
  for (const table of source.tables) {
    const tableName = identifier(target(table.table_name));
    lines.push(`ALTER TABLE public.${tableName} ENABLE ROW LEVEL SECURITY;`);
    lines.push(`REVOKE ALL ON TABLE public.${tableName} FROM PUBLIC,anon,authenticated;`);
    lines.push(`GRANT ALL ON TABLE public.${tableName} TO service_role;`);
  }
  for (const sequence of source.sequences) {
    const sequenceName = identifier(target(sequence.sequence_name));
    lines.push(`REVOKE ALL ON SEQUENCE public.${sequenceName} FROM PUBLIC,anon,authenticated;`);
    lines.push(`GRANT USAGE,SELECT,UPDATE ON SEQUENCE public.${sequenceName} TO service_role;`);
  }
  for (const fn of source.functions) {
    const signature = `public.${identifier(target(fn.function_name))}(${fn.identity_arguments})`;
    lines.push(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC,anon,authenticated;`);
    lines.push(`GRANT EXECUTE ON FUNCTION ${signature} TO service_role;`);
  }
  lines.push("COMMIT;", "");
  return lines.join("\n");
}

export function renderRollback(targetPrefix) {
  return `-- REVIEW ONLY: destructive rollback for ${targetPrefix}\nBEGIN;\nDO $rollback$\nDECLARE item record; table_list text;\nBEGIN\n  FOR item IN SELECT procedure.oid::regprocedure::text signature FROM pg_proc procedure JOIN pg_namespace namespace ON namespace.oid=procedure.pronamespace WHERE namespace.nspname='public' AND left(procedure.proname,length(${literal(targetPrefix)}))=${literal(targetPrefix)} ORDER BY procedure.proname LOOP EXECUTE 'DROP FUNCTION ' || item.signature; END LOOP;\n  SELECT string_agg(format('%I.%I',namespace.nspname,relation.relname),', ' ORDER BY relation.relname) INTO table_list FROM pg_class relation JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace WHERE namespace.nspname='public' AND relation.relkind IN ('r','p') AND left(relation.relname,length(${literal(targetPrefix)}))=${literal(targetPrefix)};\n  IF table_list IS NOT NULL THEN EXECUTE 'DROP TABLE ' || table_list; END IF;\n  FOR item IN SELECT format('%I.%I',namespace.nspname,relation.relname) qualified_name FROM pg_class relation JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace WHERE namespace.nspname='public' AND relation.relkind='S' AND left(relation.relname,length(${literal(targetPrefix)}))=${literal(targetPrefix)} ORDER BY relation.relname LOOP EXECUTE 'DROP SEQUENCE ' || item.qualified_name; END LOOP;\nEND $rollback$;\nCOMMIT;\n`;
}

function normalize(value, prefix) {
  if (Array.isArray(value)) return value.map((item) => normalize(item, prefix));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item, prefix)]));
  }
  return typeof value === "string" ? value.replaceAll(prefix, "<prefix>_") : value;
}

export function comparable(schema) {
  const { creditRules: _creditRules, rowCounts: _rowCounts, prefix, ...structure } = schema;
  const normalized = normalize(structure, prefix);
  const normalizeParsedExpression = (value) => value
    .replace(/::(?:character varying|text|integer|bigint|smallint|boolean|uuid|jsonb|timestamp with time zone)(?:\[\])?/gi, "")
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  normalized.constraints = normalized.constraints.map((row) => ({
    ...row,
    definition: normalizeParsedExpression(row.definition),
  }));
  normalized.indexes = normalized.indexes.map((row) => ({
    ...row,
    definition: normalizeParsedExpression(row.definition),
  }));
  return normalized;
}

function parseEnvFile(path) {
  const values = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

async function canary(env, prefix, expectedProjectRef) {
  const url = new URL(env.SUPABASE_URL);
  if (url.hostname !== `${expectedProjectRef}.supabase.co`) fail("canary URL points at the wrong Supabase project");
  if (!env.SUPABASE_SERVICE_ROLE_KEY) fail("target env lacks SUPABASE_SERVICE_ROLE_KEY");
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" };
  const marker = `codex-db-canary-${randomUUID()}`;
  const endpoint = `${env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${prefix}feedbacks`;
  const markerFilter = `content=eq.${encodeURIComponent(marker)}`;
  let failure;
  try {
    const insert = await fetch(endpoint, { method: "POST", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify({ status: "canary", content: marker }) });
    if (!insert.ok) fail(`canary insert failed (${insert.status})`);
    const rows = await insert.json();
    const id = rows[0]?.id;
    const read = await fetch(`${endpoint}?id=eq.${encodeURIComponent(id)}&select=id,content`, { headers });
    const found = read.ok ? await read.json() : [];
    if (found.length !== 1 || found[0].content !== marker) fail("canary read failed");
  } catch (error) {
    failure = error;
  } finally {
    const remove = await fetch(`${endpoint}?${markerFilter}`, { method: "DELETE", headers });
    const gone = await fetch(`${endpoint}?${markerFilter}&select=id`, { headers });
    const remaining = gone.ok ? await gone.json() : ["read-error"];
    if (!remove.ok || remaining.length) fail("canary cleanup failed");
  }
  if (failure) throw failure;
  console.log("canary_write_read_delete=PASS");
}

async function projectEvidence(token, projectRef) {
  const [project, backupInfo] = await Promise.all([
    management(token, `/v1/projects/${projectRef}`),
    management(token, `/v1/projects/${projectRef}/database/backups`),
  ]);
  const backups = (backupInfo.backups || [])
    .filter((backup) => backup.status === "COMPLETED" && backup.is_physical_backup)
    .sort((left, right) => new Date(right.inserted_at) - new Date(left.inserted_at));
  return { project, latestBackup: backups[0] };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = accessToken();
  const outDir = resolve(args.outDir);
  mkdirSync(outDir, { recursive: true });
  const migrationPath = resolve(outDir, `${args.targetPrefix}migration.sql`);
  const rollbackPath = resolve(outDir, `${args.targetPrefix}rollback.sql`);
  const manifestPath = resolve(outDir, `${args.targetPrefix}manifest.json`);
  const [sourceEvidence, targetEvidence] = await Promise.all([
    projectEvidence(token, args.sourceProjectRef),
    projectEvidence(token, args.targetProjectRef),
  ]);
  for (const [label, evidence] of [["source", sourceEvidence], ["target", targetEvidence]]) {
    console.log(`${label}_project=${evidence.project.ref || evidence.project.id} region=${evidence.project.region} status=${evidence.project.status}`);
    console.log(`${label}_backup=${evidence.latestBackup ? `${evidence.latestBackup.id} ${evidence.latestBackup.inserted_at}` : "NONE"}`);
  }

  if (args.mode === "plan") {
    const [source, target] = await Promise.all([
      blueprint(token, args.sourceProjectRef, args.sourcePrefix),
      blueprint(token, args.targetProjectRef, args.targetPrefix),
    ]);
    if (!source.tables.length) fail("source prefix has no tables");
    if (target.tables.length || target.functions.length || target.sequences.length) fail("target prefix is not empty");
    const migration = renderMigration(source, args.targetPrefix);
    const rollback = renderRollback(args.targetPrefix);
    const manifest = {
      sourceProjectRef: args.sourceProjectRef,
      targetProjectRef: args.targetProjectRef,
      sourcePrefix: args.sourcePrefix,
      targetPrefix: args.targetPrefix,
      sourceBackup: sourceEvidence.latestBackup || null,
      targetBackup: targetEvidence.latestBackup || null,
      migrationSha256: sha256(migration),
      rollbackSha256: sha256(rollback),
      source,
    };
    writeFileSync(migrationPath, migration);
    writeFileSync(rollbackPath, rollback);
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    console.log(`source_tables=${source.tables.length} source_columns=${source.columns.length} source_functions=${source.functions.length}`);
    console.log(`target_objects=0`);
    console.log(`migration_path=${migrationPath} migration_sha256=${manifest.migrationSha256}`);
    console.log(`rollback_path=${rollbackPath} rollback_sha256=${manifest.rollbackSha256}`);
    return;
  }

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const migration = readFileSync(migrationPath, "utf8");
  if (sha256(migration) !== manifest.migrationSha256) fail("migration checksum mismatch");
  if (args.mode === "rollback-plan") {
    const rollback = readFileSync(rollbackPath, "utf8");
    console.log(`rollback_path=${rollbackPath} rollback_sha256=${sha256(rollback)}`);
    return;
  }
  if (args.mode === "apply") {
    if (!targetEvidence.latestBackup) fail("target has no completed physical backup");
    const ageHours = (Date.now() - new Date(targetEvidence.latestBackup.inserted_at).getTime()) / 3_600_000;
    if (ageHours > args.maxBackupAgeHours) fail(`target backup is ${ageHours.toFixed(1)} hours old`);
    const targetBefore = await blueprint(token, args.targetProjectRef, args.targetPrefix);
    if (targetBefore.tables.length || targetBefore.functions.length || targetBefore.sequences.length) fail("target prefix is not empty");
    await sql(token, args.targetProjectRef, migration);
    console.log("migration_apply=PASS");
  }

  const target = await blueprint(token, args.targetProjectRef, args.targetPrefix);
  const sourceStructure = comparable(manifest.source);
  const targetStructure = comparable(target);
  const structureChecks = Object.fromEntries(
    Object.keys(sourceStructure).map((key) => [
      key,
      JSON.stringify(sourceStructure[key]) === JSON.stringify(targetStructure[key]),
    ]),
  );
  const structureMatches = Object.values(structureChecks).every(Boolean);
  const sourceCounts = new Map(manifest.source.rowCounts.map((row) => [row.table_name.slice(args.sourcePrefix.length), Number(row.row_count)]));
  const targetCounts = new Map(target.rowCounts.map((row) => [row.table_name.slice(args.targetPrefix.length), Number(row.row_count)]));
  const rowProblems = [];
  for (const [suffix, count] of targetCounts) {
    const expected = suffix === "credit_rules" ? sourceCounts.get(suffix) : 0;
    if (count !== expected) rowProblems.push({ suffix, expected, actual: count });
  }
  const securityOk = target.tables.every((table) => table.rls) && target.policies.length === 0;
  console.log(`verification_structure=${structureMatches ? "PASS" : "FAIL"}`);
  for (const [key, matches] of Object.entries(structureChecks)) {
    console.log(`verification_${key}=${matches ? "PASS" : "FAIL"}`);
    if (!matches) {
      const sourceRows = sourceStructure[key] || [];
      const targetRows = targetStructure[key] || [];
      const mismatchAt = Math.max(sourceRows.length, targetRows.length) > 0
        ? Array.from({ length: Math.max(sourceRows.length, targetRows.length) }, (_, index) => index)
          .find((index) => JSON.stringify(sourceRows[index]) !== JSON.stringify(targetRows[index]))
        : undefined;
      console.log(`verification_${key}_counts=source:${sourceRows.length} target:${targetRows.length} first_mismatch:${mismatchAt ?? "n/a"}`);
      if (mismatchAt !== undefined) {
        console.log(`verification_${key}_source=${JSON.stringify(sourceRows[mismatchAt])}`);
        console.log(`verification_${key}_target=${JSON.stringify(targetRows[mismatchAt])}`);
      }
    }
  }
  console.log(`verification_rows=${rowProblems.length ? `FAIL ${JSON.stringify(rowProblems)}` : "PASS"}`);
  console.log(`verification_security=${securityOk ? "PASS" : "FAIL"}`);
  if (!structureMatches || rowProblems.length || !securityOk) fail("schema verification failed");
  if (args.targetEnvFile) await canary(parseEnvFile(args.targetEnvFile), args.targetPrefix, args.targetProjectRef);
}

const isDirectInvocation = process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectInvocation) {
  main().catch((error) => {
    console.error(`FAILED: ${error.message}`);
    process.exit(1);
  });
}
