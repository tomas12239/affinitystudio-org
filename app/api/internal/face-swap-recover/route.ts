import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { recoverFaceSwaps } from '@/lib/face-swap/runtime';
export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  const expected = process.env.MODERATION_RECOVERY_KEY || '';
  const provided = req.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  const a = Buffer.from(expected), b = Buffer.from(provided);
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b))
    return NextResponse.json({ error: 'authentication_required' }, { status: 401 });
  try { return NextResponse.json(await recoverFaceSwaps()); }
  catch { return NextResponse.json({ error: 'recovery_unavailable' }, { status: 503 }); }
}
