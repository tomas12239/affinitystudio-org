import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { recoverSelectedImages } from '@/lib/selected-image/runtime';
export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  const expected = process.env.MODERATION_RECOVERY_KEY || '';
  const provided = req.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  const a = Buffer.from(expected), b = Buffer.from(provided);
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b))
    return NextResponse.json({ error: 'authentication_required' }, { status: 401 });
  try {
    const hub = await (await import("@/lib/image-hub")).recoverImageHubJobs();
    return NextResponse.json({ ...await recoverSelectedImages(), hub });
  }
  catch { return NextResponse.json({ error: 'recovery_unavailable' }, { status: 503 }); }
}
