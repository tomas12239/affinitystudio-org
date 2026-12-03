#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const target = path.resolve(args.find((item) => !item.startsWith("--")) || ".");
const apply = args.includes("--apply");
const confirmLive = args.includes("--confirm-live");
const verifyOnly = args.includes("--verify-only");
const manifestArg = valueAfter(args, "--manifest");
const manifestPath = manifestArg
  ? path.resolve(manifestArg)
  : path.join(target, "data/paypal-plan-catalog.json");

if (!fs.existsSync(manifestPath)) throw new Error(`PayPal Plan manifest not found: ${manifestPath}`);
const catalog = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
validateCatalog(catalog);
const env = loadEnv(target);
const mode = env.PAYPAL_MODE === "live" ? "live" : "sandbox";
if (mode === "live" && apply && !confirmLive) throw new Error("Live provisioning requires --confirm-live");
if (verifyOnly && apply) throw new Error("--verify-only cannot be combined with --apply");

const clientId = env.PAYPAL_CLIENT_ID;
const clientSecret = env.PAYPAL_CLIENT_SECRET;
const supabaseUrl = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const prefix = env.DB_TABLE_PREFIX || "";
if (!clientId || !clientSecret) throw new Error("PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are required");
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
if (!/^[A-Za-z0-9_]*$/.test(prefix)) throw new Error("Unsafe DB_TABLE_PREFIX");
const table = `${prefix}paypal_plan_catalog`;
const paypalApi = mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const transient = new Set([408, 425, 429, 500, 502, 503, 504]);
const report = { skill: "paypal-fixed-plan-provision", mode, operation: verifyOnly ? "verify" : apply ? "apply" : "dry-run", productId: "", plans: [] };
let token = "";

await ensureTable();
const productId = await ensureProduct();
report.productId = productId;
const listedPlans = productId.startsWith("DRY_RUN") ? [] : await listPlans(productId);

for (const definition of catalog.plans) {
  const rows = await supabaseGet({ paypal_mode: `eq.${mode}`, plan_key: `eq.${definition.planKey}`, select: "*" });
  const row = rows[0] || null;
  if (row) {
    try {
      assertRow(row, definition, productId);
      const remote = await getPlan(row.paypal_plan_id);
      assertPlan(remote, definition, productId);
      report.plans.push({ planKey: definition.planKey, planId: remote.id, action: "verified" });
      continue;
    } catch (error) {
      if (!apply) throw error;
      // Repair an old row only after resolving a Plan that belongs to this
      // exact PayPal Product. Never keep a cross-site Plan reference.
    }
  }

  if (verifyOnly) throw new Error(`Database Plan row is missing: ${definition.planKey}`);
  let plan = productId.startsWith("DRY_RUN") ? null : await findPlan(productId, definition, listedPlans);
  if (!plan && !apply) {
    report.plans.push({ planKey: definition.planKey, action: "would-create" });
    continue;
  }
  if (!plan) {
    plan = await createPlan(productId, definition);
    plan = await getPlan(plan.id);
    assertPlan(plan, definition, productId);
    listedPlans.push(plan);
  }
  if (apply) await upsertRow(productId, plan, definition);
  report.plans.push({
    planKey: definition.planKey,
    planId: plan.id,
    action: apply ? (row ? "repaired" : "stored") : "would-store",
  });
}

if (apply || verifyOnly) {
  const rows = await supabaseGet({ paypal_mode: `eq.${mode}`, enabled: "eq.true", select: "plan_key" });
  const enabledPlanKeys = new Set(rows.map((row) => row.plan_key));
  const missingPlanKeys = catalog.plans
    .map((plan) => plan.planKey)
    .filter((planKey) => !enabledPlanKeys.has(planKey));
  if (missingPlanKeys.length > 0) {
    throw new Error(`Missing enabled Plans: ${missingPlanKeys.join(", ")}`);
  }
}
report.passed = true;
console.log(JSON.stringify(report, null, 2));

async function ensureTable() {
  await supabaseGet({ select: "plan_key", limit: "1" });
}

async function accessToken() {
  if (token) return token;
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await request(`${paypalApi}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const payload = await json(response);
  if (!response.ok || !payload.access_token) throw new Error(`PayPal authentication failed (${response.status})`);
  token = payload.access_token;
  return token;
}

async function paypal(endpoint, init = {}) {
  const response = await request(`${paypalApi}${endpoint}`, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...init.headers },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const payload = await json(response);
  if (!response.ok) throw new Error(`PayPal ${init.method || "GET"} ${endpoint} failed (${response.status}): ${payload.message || payload.name || "unknown"}`);
  return payload;
}

async function ensureProduct() {
  const products = [];
  for (let page = 1; page <= 50; page += 1) {
    const payload = await paypal(`/v1/catalogs/products?page=${page}&page_size=20&total_required=true`);
    products.push(...(payload.products || []));
    if (!payload.total_pages || page >= payload.total_pages) break;
  }
  const matches = products.filter((item) => item.name === catalog.paypalProductName);
  if (matches.length > 1) throw new Error(`Multiple Products match ${catalog.paypalProductName}`);
  if (matches[0]) return matches[0].id;
  if (verifyOnly) throw new Error(`PayPal Product is missing: ${catalog.paypalProductName}`);
  if (!apply) return "DRY_RUN_PRODUCT";
  const created = await paypal("/v1/catalogs/products", {
    method: "POST",
    headers: { "PayPal-Request-Id": stableId("product", `${mode}:${catalog.paypalProductName}`) },
    body: { name: catalog.paypalProductName, description: catalog.paypalProductDescription, type: "SERVICE", category: "SOFTWARE" },
  });
  return created.id;
}

async function listPlans(productId) {
  const all = [];
  for (let page = 1; page <= 50; page += 1) {
    const payload = await paypal(`/v1/billing/plans?product_id=${encodeURIComponent(productId)}&page=${page}&page_size=20&total_required=true`);
    all.push(...(payload.plans || []));
    if (!payload.total_pages || page >= payload.total_pages) break;
  }
  return all;
}

async function getPlan(planId) {
  return paypal(`/v1/billing/plans/${encodeURIComponent(planId)}`);
}

async function findPlan(productId, definition, listed) {
  for (const summary of listed.filter((item) => item.name === definition.name)) {
    const detail = await getPlan(summary.id);
    try { assertPlan(detail, definition, productId); return detail; } catch { /* old mismatched Plan */ }
  }
  return null;
}

async function createPlan(productId, definition) {
  return paypal("/v1/billing/plans", {
    method: "POST",
    headers: { "PayPal-Request-Id": stableId("plan", `${mode}:${productId}:${definition.planKey}`) },
    body: {
      product_id: productId,
      name: definition.name,
      description: `${definition.name} fixed subscription Plan`,
      billing_cycles: [{
        frequency: { interval_unit: definition.interval, interval_count: definition.intervalCount },
        tenure_type: "REGULAR",
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: (definition.amount / 100).toFixed(2), currency_code: definition.currency.toUpperCase() } },
      }],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: "CONTINUE", payment_failure_threshold: 3 },
    },
  });
}

function assertPlan(plan, definition, productId) {
  const cycle = plan.billing_cycles?.find((item) => item.tenure_type === "REGULAR");
  const price = cycle?.pricing_scheme?.fixed_price;
  const amount = Number(price?.value);
  const valid = plan.status === "ACTIVE" && plan.product_id === productId && plan.name === definition.name &&
    cycle?.frequency?.interval_unit === definition.interval &&
    Number(cycle?.frequency?.interval_count) === definition.intervalCount &&
    price?.currency_code?.toLowerCase() === definition.currency.toLowerCase() &&
    Number.isFinite(amount) && Math.round(amount * 100) === definition.amount;
  if (!valid) throw new Error(`PayPal Plan does not match manifest: ${definition.planKey}`);
}

function assertRow(row, definition, productId) {
  const valid = row.catalog_version === catalog.catalogVersion && row.business_product_id === definition.productId &&
    row.price_tier === definition.priceTier && row.amount === definition.amount && row.credits === definition.credits &&
    row.currency.toLowerCase() === definition.currency.toLowerCase() && row.billing_interval === definition.interval &&
    row.interval_count === definition.intervalCount && row.paypal_product_id === productId &&
    row.paypal_plan_status === "ACTIVE" && row.enabled === true;
  if (!valid) throw new Error(`Database row does not match manifest: ${definition.planKey}`);
}

async function upsertRow(productId, plan, definition) {
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  url.searchParams.set("on_conflict", "paypal_mode,plan_key");
  const response = await request(url, {
    method: "POST",
    headers: supabaseHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({
      paypal_mode: mode, plan_key: definition.planKey, catalog_version: catalog.catalogVersion,
      business_product_id: definition.productId, price_tier: definition.priceTier, amount: definition.amount,
      credits: definition.credits, currency: definition.currency, billing_interval: definition.interval,
      interval_count: definition.intervalCount, paypal_product_id: productId, paypal_plan_id: plan.id,
      paypal_plan_status: plan.status, enabled: true, updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) throw new Error(`Supabase upsert failed (${response.status}): ${await response.text()}`);
}

async function supabaseGet(filters) {
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  const response = await request(url, { headers: supabaseHeaders() });
  if (!response.ok) throw new Error(`Supabase catalog query failed (${response.status}): ${await response.text()}`);
  return response.json();
}

function supabaseHeaders(extra = {}) {
  return { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...extra };
}

async function request(url, init) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (!transient.has(response.status) || attempt === 3) return response;
      await wait(delay(attempt, response.headers.get("retry-after")));
    } catch (error) {
      if (attempt === 3) throw error;
      await wait(delay(attempt));
    }
  }
  throw new Error("Request retry loop ended unexpectedly");
}

function validateCatalog(value) {
  if (!Number.isInteger(value.catalogVersion) || value.catalogVersion < 1) throw new Error("catalogVersion must be a positive integer");
  if (!value.paypalProductName || !Array.isArray(value.plans) || value.plans.length === 0) throw new Error("Invalid PayPal Plan catalog");
  const keys = new Set();
  for (const plan of value.plans) {
    if (!plan.planKey || keys.has(plan.planKey)) throw new Error(`Duplicate or missing planKey: ${plan.planKey || ""}`);
    keys.add(plan.planKey);
    if (!Number.isInteger(plan.amount) || plan.amount <= 0 || !Number.isInteger(plan.credits) || plan.credits <= 0) throw new Error(`Invalid amount/credits: ${plan.planKey}`);
    if (!['WEEK', 'MONTH', 'YEAR'].includes(plan.interval) || !Number.isInteger(plan.intervalCount) || plan.intervalCount < 1) throw new Error(`Invalid interval: ${plan.planKey}`);
  }
}

function stableId(prefixValue, value) {
  return `${prefixValue}_${createHash("sha256").update(value).digest("hex").slice(0, 22)}`.slice(0, 38);
}
function delay(attempt, retryAfter = "") {
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 10_000);
  return Math.min(500 * 2 ** attempt, 4_000);
}
function wait(ms) { return new Promise((resolvePromise) => setTimeout(resolvePromise, ms)); }
async function json(response) { const text = await response.text(); try { return text ? JSON.parse(text) : {}; } catch { return { message: text.slice(0, 300) }; } }
function valueAfter(items, flag) { const index = items.indexOf(flag); return index >= 0 ? items[index + 1] || "" : ""; }
function loadEnv(root) {
  const out = { ...process.env };
  for (const name of [".env.production", ".env.local", ".env", ".dev.vars", "wrangler.toml"]) {
    const file = path.join(root, name); if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = raw.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/); if (!match || out[match[1]]) continue;
      let value = match[2].trim(); if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1); out[match[1]] = value;
    }
  }
  return out;
}
