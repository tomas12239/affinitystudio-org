import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';

const COOKIE = 'affinitystudio_free_review';
const AGE = 86400;
function sign(value: string) {
  const key = process.env.MODERATION_USER_HASH_KEY || process.env.AUTH_SECRET;
  if (!key || key.length < 16) throw new Error('moderation_configuration_missing');
  return createHmac('sha256', key).update(`free-image:${value}`).digest('base64url');
}
export function readFreeReviewOwner(req: NextRequest): string | undefined {
  const token = req.cookies.get(COOKIE)?.value || '';
  const [id, expiry, signature] = token.split('.');
  if (!/^[a-f0-9-]{36}$/.test(id || '') || !/^\d+$/.test(expiry || '') || Number(expiry) <= Date.now()) return;
  const expected = Buffer.from(sign(`${id}.${expiry}`));
  const actual = Buffer.from(signature || '');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return;
  return `free:${id}`;
}
export function ensureFreeReviewSession(req: NextRequest, res: NextResponse) {
  if (readFreeReviewOwner(req)) return;
  const value = `${crypto.randomUUID()}.${Date.now() + AGE * 1000}`;
  res.cookies.set(COOKIE, `${value}.${sign(value)}`, {httpOnly:true, secure:req.nextUrl.protocol==='https:', sameSite:'lax', path:'/', maxAge:AGE});
}
