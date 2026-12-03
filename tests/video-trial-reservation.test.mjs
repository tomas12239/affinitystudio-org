// Standalone PostgreSQL regression check (no production connection):
// npm install --prefix /tmp/seed-trial-test --no-audit --no-fund @electric-sql/pglite
// node tests/video-trial-reservation.test.mjs /tmp/seed-trial-test/node_modules/@electric-sql/pglite/dist/index.js
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE seedance2_video_tasks (id uuid PRIMARY KEY, user_uuid text, status text, requested_model_id text, credits_used integer);
CREATE TABLE seedance2_credits (trans_no text UNIQUE, created_at timestamptz, user_uuid text, trans_type text, credits integer, order_no text, expired_at timestamptz);`);
const original = readFileSync('data/migrate_seedance2_image_generation_runtime.sql', 'utf8');
await db.exec(original.slice(original.indexOf('CREATE OR REPLACE FUNCTION public.seedance2_consume_generation_credit('), original.indexOf('CREATE OR REPLACE FUNCTION public.seedance2_append_image_provider_attempt_event(')));
await db.exec(readFileSync('data/migrate_seedance2_video_trial_reservation.sql', 'utf8'));
await db.exec(readFileSync('data/migrate_seedance2_video_trial_lite.sql', 'utf8'));
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
async function task(n, user, model='veo-3-1-lite') { await db.query('INSERT INTO seedance2_video_tasks VALUES ($1,$2,\'processing\',$3,0)',[id(n),user,model]); }
async function grant(user, amount) { await db.query("INSERT INTO seedance2_credits VALUES ($1,now(),$2,'new_user',$3,'',now()+interval '1 year')",['grant-'+user,user,amount]); }
async function reserve(n,user,cost=30,limit=1) { return (await db.query('SELECT seedance2_reserve_video_trial($1,$2,$3,$4) AS result',[id(n),user,cost,limit])).rows[0].result; }
async function balance(user) { return Number((await db.query('SELECT sum(credits) AS balance FROM seedance2_credits WHERE user_uuid=$1',[user])).rows[0].balance); }
try {
  // Give more than starter credits to prove quota is independent of balance.
  await grant('veo',120); await task(1,'veo'); await task(2,'veo');
  assert.deepEqual(await Promise.all([reserve(1,'veo'),reserve(2,'veo')]), ['reserved','trial_video_in_progress']);
  assert.equal(await reserve(1,'veo'),'trial_video_in_progress');
  assert.equal(await balance('veo'),90);
  await db.query("UPDATE seedance2_video_tasks SET status='completed' WHERE id=$1",[id(1)]);
  assert.equal(await reserve(2,'veo'),'trial_video_limit_reached');
  // Failed provider task + actual refund restores the opportunity; failure does not consume quota.
  await db.query("UPDATE seedance2_video_tasks SET status='failed' WHERE id=$1",[id(1)]);
  await db.query("INSERT INTO seedance2_credits VALUES ('refund-1',now(),'veo','refund',30,'',now()+interval '1 year')");
  assert.equal(await reserve(2,'veo'),'reserved'); assert.equal(await balance('veo'),90);
  // A previously used Seed Fast trial cannot be used to claim a fresh Veo trial.
  await grant('legacy',60); await task(3,'legacy','seed-fast-video-1-0');
  await db.query("UPDATE seedance2_video_tasks SET status='completed', credits_used=15 WHERE id=$1",[id(3)]);
  await task(4,'legacy'); assert.equal(await reserve(4,'legacy'),'trial_video_limit_reached');
  // Historical Fast usage must also consume the new Lite trial quota.
  await grant('old-fast',60); await task(10,'old-fast','veo-3-1-fast');
  await db.query("UPDATE seedance2_video_tasks SET status='completed', credits_used=30 WHERE id=$1",[id(10)]);
  await task(11,'old-fast'); assert.equal(await reserve(11,'old-fast'),'trial_video_limit_reached');
  await grant('seed',30); await task(5,'seed','seed-fast-video-1-0');
  assert.equal(await reserve(5,'seed',15,2),'reserved');
  await db.query("UPDATE seedance2_video_tasks SET status='completed' WHERE id=$1",[id(5)]);
  await task(6,'seed','seed-fast-video-1-0'); assert.equal(await reserve(6,'seed',15,2),'reserved'); assert.equal(await balance('seed'),0);
  await grant('poor',15); await task(7,'poor'); assert.equal(await reserve(7,'poor'),'insufficient_credits'); assert.equal(await balance('poor'),15);
  // Cleanup first: a terminal zero-credit row must never be charged later.
  await grant('orphan',30); await task(8,'orphan','seed-fast-video-1-0');
  await db.query("UPDATE seedance2_video_tasks SET status='failed' WHERE id=$1 AND status='processing' AND credits_used=0",[id(8)]);
  await assert.rejects(reserve(8,'orphan',15,2), /trial_task_not_found/);
  assert.equal(await balance('orphan'),30);
  // Reservation first: compare-and-set cleanup cannot terminate a charged row.
  await task(9,'orphan','seed-fast-video-1-0'); assert.equal(await reserve(9,'orphan',15,2),'reserved');
  const cleaned = await db.query("UPDATE seedance2_video_tasks SET status='failed' WHERE id=$1 AND status='processing' AND credits_used=0 RETURNING id",[id(9)]);
  assert.equal(cleaned.rows.length,0); assert.equal(await balance('orphan'),15);
  console.log('PASS: trial quota, concurrent reservation, duplicate reservation, success, failure/refund/retry, legacy usage, Seed Fast two trials and insufficient balance');
} finally { await db.close(); }
