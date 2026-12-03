import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Install @electric-sql/pglite in a temporary test directory, or in devDependencies.
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
after(() => db.close());
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE TABLE phototea_credits(id serial,trans_no text UNIQUE,user_uuid text,credits int,trans_type text,created_at timestamptz,expired_at timestamptz,order_no text);
CREATE TABLE phototea_image_generations(uuid text PRIMARY KEY,user_uuid text,status text,active_external_task_id text,active_attempt_no int,
 provider text,generated_image_url text,r2_url text,error_message text,provider_last_state text,updated_at timestamptz,created_at timestamptz,provider_next_poll_at timestamptz,
 credit_trans_no text,credits_used int,refund_trans_no text,refund_status text,refund_attempted_at timestamptz,refund_error text);
CREATE TABLE phototea_video_tasks(id uuid PRIMARY KEY,user_uuid text,status text CHECK(status IN ('pending','processing','completed','failed','canceled')),
 active_external_task_id text,active_attempt_no int,generated_video_url text,output_video_url text,error_message text,
 provider_last_state text,updated_at timestamptz,credits_used int,refund_status text,refund_attempted_at timestamptz,refund_error text);
`);
await db.exec(readFileSync(new URL('../../data/migrate_phototea_content_moderation.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../data/migrate_phototea_moderation_fail_open.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../data/migrate_phototea_regional_moderation.sql', import.meta.url), 'utf8'));
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
async function task(kind = 'image') {
  const id = crypto.randomUUID();
  await q(`INSERT INTO phototea_moderation_submissions(id,user_uuid,client_request_id,payload_hash,kind,endpoint,business_request_id,user_ref,context)
    VALUES($1::uuid,'user',$1::text,'hash',$2,'/generate',$1::text,'hmac','{}')`, [id, kind]);
  const reservation = kind === 'image' ? `image-reserve:${id}` : `video-reserve:${id}`;
  if (kind === 'image') await q(`INSERT INTO phototea_image_generations(uuid,user_uuid,status,active_external_task_id,active_attempt_no,credit_trans_no,credits_used)
    VALUES($1,'user','processing','external',1,$2,10)`, [id, reservation]);
  else await q(`INSERT INTO phototea_video_tasks(id,user_uuid,status,active_external_task_id,active_attempt_no,credits_used)
    VALUES($1,'user','processing','external',1,10)`, [id]);
  await q(`INSERT INTO phototea_credits(trans_no,user_uuid,credits,trans_type,expired_at) VALUES($1,'user',-10,'generate',now()+interval '30 days')`, [reservation]);
  return id;
}
const candidate = { originalUrl: 'https://media.example.com/private.png', provider: 'kie', model: 'image', externalTaskId: 'external', attemptNo: 1 };
const claim = (id, value = candidate) => q(`SELECT phototea_moderation_claim_output($1,$2,'revision') AS value`, [id, value]);
async function lease(id) {
  const owner = crypto.randomUUID();
  await q(`UPDATE phototea_moderation_outputs SET lease_owner=$2,lease_until=now()+interval '2 minutes' WHERE task_id=$1`, [id, owner]);
  return owner;
}
const finish = (id, owner, decision = 'block') => q(`SELECT phototea_moderation_finish_output($1,$2,$3,'mod_test',$4) AS value`,
  [id, owner, decision, decision !== 'block' ? 'https://media.example.com/approved.png' : null]);

test('duplicate logical input is unique and its enforcement receipt is atomic/idempotent', async () => {
  const id = await task();
  await assert.rejects(() => q(`INSERT INTO phototea_moderation_submissions(user_uuid,client_request_id,payload_hash,kind,endpoint,business_request_id,user_ref,context)
    VALUES('user',$1,'different','image','x','x','x','{}')`, [id]), /duplicate key/);
  for (let i = 0; i < 2; i++) await q(`SELECT phototea_moderation_finish_input($1,'mod_input','block','{"success":false}',422)`, [id]);
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_moderation_outbox WHERE id=$1`, [`input:${id}`]))[0].n, 1);
});
test('pre-output provider submission failure retains original refund ordering',async()=>{
  const id=await task();
  await q(`INSERT INTO phototea_credits(trans_no,user_uuid,credits) VALUES($1,'user',10)`,[`generation_refund:image:${id}`]);
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_credits WHERE trans_no=$1`,[`generation_refund:image:${id}`]))[0].n,1);
});

test('GRSAI uses its original refund key; an alternative legacy key cannot double-refund',async()=>{
  const id=await task(); await q("UPDATE phototea_image_generations SET provider='grsai' WHERE uuid=$1",[id]);
  await claim(id);await finish(id,await lease(id),'block');
  await q("INSERT INTO phototea_credits(trans_no,user_uuid,credits) VALUES($1,'user',10)",[`generation_refund:image:${id}`]);
  assert.equal((await q("SELECT count(*)::int AS n FROM phototea_credits WHERE trans_no IN ($1,$2)",[`image-refund:${id}`,`generation_refund:image:${id}`]))[0].n,1);
});
test('quarantine publishes no URL, blocks fallback and bypassed completion', async () => {
  const id = await task();
  await q(`UPDATE phototea_image_generations SET status='completed',generated_image_url='leak' WHERE uuid=$1`, [id]);
  assert.equal((await q(`SELECT status FROM phototea_image_generations WHERE uuid=$1`, [id]))[0].status, 'processing');
  await claim(id);
  await q(`UPDATE phototea_image_generations SET status='processing',active_attempt_no=2 WHERE uuid=$1`, [id]);
  await q(`UPDATE phototea_image_generations SET status='failed' WHERE uuid=$1`, [id]);
  const row = (await q(`SELECT * FROM phototea_image_generations WHERE uuid=$1`, [id]))[0];
  assert.equal(row.status, 'moderating'); assert.equal(row.active_attempt_no, 1); assert.equal(row.generated_image_url, null);
});
test('stale attempt cannot claim an output; a duplicate candidate cannot replace it', async () => {
  const id = await task();
  assert.equal((await claim(id, { ...candidate, attemptNo: 2 }))[0].value, null);
  await claim(id); await claim(id, { ...candidate, originalUrl: 'https://evil.example.com/changed.png' });
  assert.equal((await q(`SELECT candidate FROM phototea_moderation_outputs WHERE task_id=$1`, [id]))[0].candidate.originalUrl, candidate.originalUrl);
});
for (const kind of ['image', 'video']) test(`${kind}: block + refund + receipts commit exactly once, preserving expiry`, async () => {
  const id = await task(kind); await claim(id); const owner = await lease(id);
  assert.equal((await finish(id, owner))[0].value, true);
  assert.equal((await finish(id, owner))[0].value, false);
  const key = kind === 'image' ? `image-refund:${id}` : `generation_refund:video:${id}`;
  const refunds = await q(`SELECT * FROM phototea_credits WHERE trans_no=$1`, [key]);
  assert.equal(refunds.length, 1); assert.equal(refunds[0].credits, 10);
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_moderation_outbox WHERE id IN ($1,$2)`, [`output:${id}`, `refund:${id}`]))[0].n, 2);
  assert.deepEqual((await q(`SELECT candidate FROM phototea_moderation_outputs WHERE task_id=$1`, [id]))[0].candidate, {});
});
test('missing reservation rolls back decision, failure and receipts instead of inventing credits', async () => {
  const id = await task(); await claim(id); const owner = await lease(id);
  await q(`DELETE FROM phototea_credits WHERE trans_no=$1`, [`image-reserve:${id}`]);
  await assert.rejects(() => finish(id, owner), /moderation_refund_reservation_missing/);
  assert.equal((await q(`SELECT decision FROM phototea_moderation_outputs WHERE task_id=$1`, [id]))[0].decision, null);
  assert.equal((await q(`SELECT status FROM phototea_image_generations WHERE uuid=$1`, [id]))[0].status, 'moderating');
});
test('lease takeover fences the old worker; approved output publishes once and is not refunded later', async () => {
  const id = await task(); await claim(id); const stale = await lease(id); const current = await lease(id);
  assert.equal((await finish(id, stale, 'allow'))[0].value, false);
  assert.equal((await finish(id, current, 'allow'))[0].value, true);
  assert.equal((await finish(id, current, 'block'))[0].value, false);
  assert.equal((await q(`SELECT generated_image_url FROM phototea_image_generations WHERE uuid=$1`, [id]))[0].generated_image_url, 'https://media.example.com/approved.png');
});
test('stale failure callback cannot refund a quarantined or delivered video', async () => {
  const id=await task('video'); await claim(id);
  const refund=()=>q(`INSERT INTO phototea_credits(trans_no,user_uuid,credits) VALUES($1,'user',10) ON CONFLICT DO NOTHING`,[`generation_refund:video:${id}`]);
  await refund();
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_credits WHERE trans_no=$1`,[`generation_refund:video:${id}`]))[0].n,0);
  await finish(id,await lease(id),'allow'); await refund();
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_credits WHERE trans_no=$1`,[`generation_refund:video:${id}`]))[0].n,0);
});
test('anonymous/authenticated roles cannot read private candidate URLs or execute mutation RPCs', async () => {
  for (const role of ['anon', 'authenticated']) {
    assert.equal((await q(`SELECT has_table_privilege($1,'phototea_moderation_outputs','SELECT') AS allowed`, [role]))[0].allowed, false);
    assert.equal((await q(`SELECT has_function_privilege($1,'phototea_moderation_claim_output(uuid,jsonb,text)','EXECUTE') AS allowed`, [role]))[0].allowed, false);
  }
});

test('strict output technical failure refunds exactly once without publishing',async()=>{
  const id=await task();
  await q(`UPDATE phototea_moderation_submissions SET context='{"regional_strict":true}' WHERE id=$1`,[id]);
  await claim(id);const owner=await lease(id);
  await q(`SELECT phototea_moderation_finish_output($1,$2,'error',NULL,NULL)`,[id,owner]);
  await q(`SELECT phototea_moderation_finish_output($1,$2,'error',NULL,NULL)`,[id,owner]);
  const r=(await q(`SELECT * FROM phototea_image_generations WHERE uuid=$1`,[id]))[0];
  assert.equal(r.status,'failed');assert.equal(r.generated_image_url,null);
  assert.equal(r.error_message,'content_moderation_unavailable_refunded');
  assert.equal((await q(`SELECT count(*)::int AS n FROM phototea_credits WHERE trans_no=$1`,[`image-refund:${id}`]))[0].n,1);
});
test('strict database guard rejects direct completion after an error verdict',async()=>{
  const id=await task();
  await q(`UPDATE phototea_moderation_submissions SET context='{"regional_strict":true}' WHERE id=$1`,[id]);
  await claim(id);
  await q(`UPDATE phototea_moderation_outputs SET decision='error' WHERE task_id=$1`,[id]);
  await q(`UPDATE phototea_image_generations SET status='completed',generated_image_url='https://example.com/leak' WHERE uuid=$1`,[id]);
  const r=(await q(`SELECT * FROM phototea_image_generations WHERE uuid=$1`,[id]))[0];
  assert.equal(r.status,'moderating');assert.equal(r.generated_image_url,null);
});

test('free reviewed output failure issues no credits or refund receipt',async()=>{
  const id=await task();
  await q(`UPDATE phototea_moderation_submissions SET context='{"regional_strict":true}' WHERE id=$1`,[id]);
  await q(`DELETE FROM phototea_credits WHERE trans_no=$1`,[`image-reserve:${id}`]);
  await q(`UPDATE phototea_image_generations SET credits_used=0,credit_trans_no=NULL WHERE uuid=$1`,[id]);
  await claim(id);const owner=await lease(id);
  await q(`SELECT phototea_moderation_finish_output($1,$2,'error',NULL,NULL)`,[id,owner]);
  assert.equal((await q(`SELECT status FROM phototea_image_generations WHERE uuid=$1`,[id]))[0].status,'failed');
  assert.equal((await q(`SELECT * FROM phototea_credits WHERE trans_no=$1`,[`image-refund:${id}`])).length,0);
  assert.equal((await q(`SELECT * FROM phototea_moderation_outbox WHERE id=$1`,[`refund:${id}`])).length,0);
});
