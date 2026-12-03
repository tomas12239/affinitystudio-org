import { NextRequest, NextResponse } from "next/server";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const HF_CONNECTION_COOKIE = "seed_hf_connection";
export const HF_OAUTH_STATE_COOKIE = "seed_hf_oauth_state";
export const HF_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface HuggingFaceSession {
  accessToken: string;
  refreshToken?: string;
  tokenType: string;
  scope: string;
  expiresAt: number;
  connectedAt: number;
  hfUserId: string;
  username: string;
  avatarUrl?: string;
}

interface OAuthState {
  state: string;
  codeVerifier: string;
  createdAt: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_in?: number;
  id_token?: string;
}

interface UserInfoResponse {
  sub: string;
  preferred_username?: string;
  name?: string;
  picture?: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function getCookieSecret(): string {
  const secret =
    process.env.HF_OAUTH_COOKIE_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "";

  if (!secret) {
    throw new Error(
      "HF_OAUTH_COOKIE_SECRET, AUTH_SECRET, or NEXTAUTH_SECRET is required",
    );
  }

  return secret;
}

async function getEncryptionKey(): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(getCookieSecret()),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function sealHfCookie(value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await getEncryptionKey(),
    encoder.encode(JSON.stringify(value)),
  );
  const payload = new Uint8Array(iv.length + encrypted.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(encrypted), iv.length);
  return toBase64Url(payload);
}

export async function unsealHfCookie<T>(value: string): Promise<T | null> {
  try {
    const payload = fromBase64Url(value);
    if (payload.length <= 12) return null;
    const iv = payload.slice(0, 12);
    const ciphertext = payload.slice(12);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      await getEncryptionKey(),
      ciphertext,
    );
    return JSON.parse(decoder.decode(decrypted)) as T;
  } catch {
    return null;
  }
}

export function randomBase64Url(byteLength = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function createPkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

export function getHfPublicOrigin(request: NextRequest): string {
  const configured = process.env.HF_OAUTH_PUBLIC_ORIGIN?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return request.nextUrl.origin.replace(/\/+$/, "");
}

export function getHfRedirectUri(request: NextRequest): string {
  return (
    process.env.HF_OAUTH_REDIRECT_URI?.trim() ||
    `${getHfPublicOrigin(request)}/api/huggingface/oauth/callback`
  );
}

/**
 * Keep the CIMD client ID on the site's trailing-slash canonical URL.
 *
 * Next.js redirects the slashless metadata path when `trailingSlash` is
 * enabled. Hugging Face resolves a CIMD client ID as an exact URL, so giving
 * it the redirecting URL can make the authorization request fail before the
 * user reaches the consent screen.
 */
export function getHfCimdClientId(request: NextRequest): string {
  return `${getHfPublicOrigin(request)}/.well-known/oauth-cimd/`;
}

export function getHfClientId(request: NextRequest): string {
  return (
    process.env.HF_OAUTH_CLIENT_ID?.trim() ||
    getHfCimdClientId(request)
  );
}

export function isHfOAuthConfigured(): boolean {
  return Boolean(
    process.env.HF_OAUTH_COOKIE_SECRET ||
      process.env.AUTH_SECRET ||
      process.env.NEXTAUTH_SECRET,
  );
}

function secureCookie(request: NextRequest): boolean {
  return (
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:"
  );
}

export async function setOAuthStateCookie(
  request: NextRequest,
  response: NextResponse,
  state: OAuthState,
): Promise<void> {
  response.cookies.set(HF_OAUTH_STATE_COOKIE, await sealHfCookie(state), {
    httpOnly: true,
    secure: secureCookie(request),
    sameSite: "lax",
    path: "/api/huggingface/oauth",
    maxAge: 10 * 60,
  });
}

export async function readOAuthState(
  request: NextRequest,
): Promise<OAuthState | null> {
  const value = request.cookies.get(HF_OAUTH_STATE_COOKIE)?.value;
  if (!value) return null;
  const state = await unsealHfCookie<OAuthState>(value);
  if (!state || Date.now() - state.createdAt > 10 * 60 * 1000) return null;
  return state;
}

export function clearOAuthStateCookie(response: NextResponse): void {
  response.cookies.set(HF_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/huggingface/oauth",
    maxAge: 0,
  });
}

export async function readHfSession(
  request: NextRequest,
): Promise<HuggingFaceSession | null> {
  const value = request.cookies.get(HF_CONNECTION_COOKIE)?.value;
  if (!value) return null;
  return unsealHfCookie<HuggingFaceSession>(value);
}

export async function setHfSessionCookie(
  request: NextRequest,
  response: NextResponse,
  session: HuggingFaceSession,
): Promise<void> {
  response.cookies.set(HF_CONNECTION_COOKIE, await sealHfCookie(session), {
    httpOnly: true,
    secure: secureCookie(request),
    sameSite: "lax",
    path: "/",
    maxAge: HF_SESSION_MAX_AGE_SECONDS,
  });
}

export function clearHfSessionCookie(response: NextResponse): void {
  response.cookies.set(HF_CONNECTION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

function tokenEndpointHeaders(request: NextRequest): HeadersInit {
  const secret = process.env.HF_OAUTH_CLIENT_SECRET?.trim();
  if (!secret) {
    return { "Content-Type": "application/x-www-form-urlencoded" };
  }

  return {
    "Content-Type": "application/x-www-form-urlencoded",
    Authorization: `Basic ${btoa(`${getHfClientId(request)}:${secret}`)}`,
  };
}

async function requestToken(
  request: NextRequest,
  params: URLSearchParams,
): Promise<TokenResponse> {
  params.set("client_id", getHfClientId(request));
  const response = await fetch("https://huggingface.co/oauth/token", {
    method: "POST",
    headers: tokenEndpointHeaders(request),
    body: params,
    cache: "no-store",
  });

  const body = (await response.json().catch(() => null)) as
    | (TokenResponse & { error?: string; error_description?: string })
    | null;
  if (!response.ok || !body?.access_token) {
    throw new Error(
      body?.error_description || body?.error || "hf_token_exchange_failed",
    );
  }
  return body;
}

export async function exchangeHfAuthorizationCode(
  request: NextRequest,
  code: string,
  codeVerifier: string,
): Promise<TokenResponse> {
  return requestToken(
    request,
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: getHfRedirectUri(request),
      code_verifier: codeVerifier,
    }),
  );
}

async function fetchHfUserInfo(accessToken: string): Promise<UserInfoResponse> {
  const response = await fetch("https://huggingface.co/oauth/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const body = (await response.json().catch(() => null)) as UserInfoResponse | null;
  if (!response.ok || !body?.sub) {
    throw new Error("hf_userinfo_failed");
  }
  return body;
}

function getTokenExpiry(token: TokenResponse): number {
  if (typeof token.expires_in === "number" && token.expires_in > 0) {
    return Date.now() + token.expires_in * 1000;
  }

  if (token.id_token) {
    try {
      const payload = JSON.parse(
        decoder.decode(fromBase64Url(token.id_token.split(".")[1])),
      ) as { exp?: number };
      if (payload.exp) return payload.exp * 1000;
    } catch {
      // The token came from the trusted token endpoint; expiry decoding is optional.
    }
  }

  return Date.now() + 8 * 60 * 60 * 1000;
}

export async function createHfSession(
  token: TokenResponse,
): Promise<HuggingFaceSession> {
  const profile = await fetchHfUserInfo(token.access_token);
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    tokenType: token.token_type || "Bearer",
    scope: token.scope || "openid profile",
    expiresAt: getTokenExpiry(token),
    connectedAt: Date.now(),
    hfUserId: profile.sub,
    username: profile.preferred_username || profile.name || "Hugging Face user",
    avatarUrl: profile.picture,
  };
}

export async function getValidHfSession(
  request: NextRequest,
): Promise<{ session: HuggingFaceSession | null; refreshed: boolean }> {
  const session = await readHfSession(request);
  if (!session) return { session: null, refreshed: false };

  if (session.expiresAt > Date.now() + 60 * 1000) {
    return { session, refreshed: false };
  }
  if (!session.refreshToken) {
    return { session: null, refreshed: false };
  }

  try {
    const token = await requestToken(
      request,
      new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: session.refreshToken,
      }),
    );
    return {
      refreshed: true,
      session: {
        ...session,
        accessToken: token.access_token,
        refreshToken: token.refresh_token || session.refreshToken,
        tokenType: token.token_type || session.tokenType,
        scope: token.scope || session.scope,
        expiresAt: getTokenExpiry(token),
      },
    };
  } catch {
    return { session: null, refreshed: false };
  }
}
