import 'server-only';

const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), (b) => b.toString(16).padStart(2, '0')).join('');
const encode = (value: string) => new TextEncoder().encode(value);

export async function riskKey(kind: string, value: string): Promise<string> {
  const secret =
    process.env.AFFINITYSTUDIO_GUEST_HMAC_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('Guest identity unavailable');
  const key = await crypto.subtle.importKey(
    'raw',
    encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, encode('affinitystudio-guest-v1|' + kind + '|' + value)));
}
