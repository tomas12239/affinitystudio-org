import CredentialsProvider from "next-auth/providers/credentials";
import GitHubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import { NextAuthConfig } from "next-auth";
import { Provider } from "next-auth/providers/index";
import { User } from "@/types/user";
import { getClientIp } from "@/lib/ip";
import { getIsoTimestr } from "@/lib/time";
import { getUuid } from "@/lib/hash";
import { saveUser } from "@/services/user";
import { canonicalizeEmailForUniqueness } from "@/lib/utils";
import { getCountryFromCloudflare } from "@/lib/cloudflare-country";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import {
  normalizeAuthError,
  recordAuthDiagnostic,
} from "@/models/auth-diagnostic";

function buildProviders(): Provider[] {
  const providers: Provider[] = [];
  const googleClientId =
    process.env.AUTH_GOOGLE_ID || process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID;
  const googleClientSecret = process.env.AUTH_GOOGLE_SECRET;

  // Google One Tap Auth (aligned with Dola AI + strict audience verification)
  if (
    googleClientId &&
    process.env.NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED !== "false"
  ) {
    providers.push(
      CredentialsProvider({
        id: "google-one-tap",
        name: "google-one-tap",

        credentials: {
          credential: { type: "text" },
        },

        async authorize(credentials) {
          const expectedClientId =
            process.env.AUTH_GOOGLE_ID || process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID;
          if (!expectedClientId) {
            console.log("invalid google auth config");
            return null;
          }

          const token =
            typeof credentials?.credential === "string"
              ? credentials.credential.trim()
              : "";
          if (!token) {
            return null;
          }

          const response = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
          );
          if (!response.ok) {
            console.log("Failed to verify token");
            return null;
          }

          const payload = (await response.json()) as Record<string, any> | null;
          if (!payload) {
            console.log("invalid payload from token");
            return null;
          }

          if (payload.aud && payload.aud !== expectedClientId) {
            console.warn("[Auth][OneTap] token audience mismatch");
            return null;
          }

          const {
            email,
            sub,
            given_name,
            family_name,
            name,
            email_verified,
            picture: image,
          } = payload;
          if (!email || !sub) {
            console.log("invalid email in payload");
            return null;
          }

          const fullName =
            [given_name, family_name].filter(Boolean).join(" ").trim() ||
            (typeof name === "string" ? name.trim() : "") ||
            String(email).split("@")[0];

          return {
            id: String(sub),
            name: fullName,
            email: String(email),
            image: typeof image === "string" ? image : undefined,
            emailVerified:
              email_verified === true || email_verified === "true"
                ? new Date()
                : null,
          };
        },
      })
    );
  }

  // Google OAuth (aligned with Dola AI: active whenever ID + Secret exist)
  if (
    googleClientId &&
    googleClientSecret &&
    process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED !== "false"
  ) {
    providers.push(
      GoogleProvider({
        clientId: googleClientId,
        clientSecret: googleClientSecret,
      })
    );
  }

  // GitHub Auth (optional)
  if (
    process.env.NEXT_PUBLIC_AUTH_GITHUB_ENABLED === "true" &&
    process.env.AUTH_GITHUB_ID &&
    process.env.AUTH_GITHUB_SECRET
  ) {
    providers.push(
      GitHubProvider({
        clientId: process.env.AUTH_GITHUB_ID,
        clientSecret: process.env.AUTH_GITHUB_SECRET,
      })
    );
  }

  return providers;
}

export function getProviderMap() {
  return buildProviders()
    .map((provider) => {
      if (typeof provider === "function") {
        const providerData = provider();
        return { id: providerData.id, name: providerData.name };
      } else {
        return { id: provider.id, name: provider.name };
      }
    })
    .filter((provider) => provider.id !== "google-one-tap");
}

export const providerMap = getProviderMap();

function hashEmail(email?: string | null) {
  return email
    ? createHash("sha256").update(email.toLowerCase()).digest("hex")
    : undefined;
}

async function requestContext() {
  try {
    const requestHeaders = await headers();
    return {
      referer: requestHeaders.get("referer") || undefined,
      user_agent: requestHeaders.get("user-agent") || undefined,
      country: requestHeaders.get("cf-ipcountry") || undefined,
      request_path: requestHeaders.get("x-invoke-path") || undefined,
    };
  } catch {
    return {};
  }
}

async function optionalSigninMetadata() {
  const context = await requestContext();
  let countryInfo:
    | Awaited<ReturnType<typeof getCountryFromCloudflare>>
    | undefined;
  let signinIp = "";
  try {
    countryInfo = await getCountryFromCloudflare();
  } catch (error) {
    await recordAuthDiagnostic({
      event_type: "metadata_failed",
      ...normalizeAuthError(error),
      ...context,
      metadata: { step: "country_lookup" },
    });
  }
  try {
    signinIp = await getClientIp();
  } catch (error) {
    await recordAuthDiagnostic({
      event_type: "metadata_failed",
      ...normalizeAuthError(error),
      ...context,
      metadata: { step: "client_ip" },
    });
  }
  return { countryInfo, signinIp, context };
}

export function buildAuthOptions(): NextAuthConfig {
  return {
    // Evaluate runtime env lazily on Cloudflare Workers so Worker secrets are
    // read per-request rather than at cold module evaluation time.
    trustHost: true,
    secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
    providers: buildProviders(),
    pages: {
      signIn: "/auth/signin",
      error: "/auth/error",
    },
  logger: {
    error(error) {
      const normalized = normalizeAuthError(error);
      console.error("[AUTH_DIAG]", {
        event_type: "auth_logger_error",
        ...normalized,
      });
      void recordAuthDiagnostic({
        event_type: "auth_logger_error",
        ...normalized,
      });
    },
  },
  callbacks: {
    async signIn({ user, account, profile, email, credentials }) {
      const isAllowedToSignIn = true;
      if (isAllowedToSignIn) {
        return true;
      } else {
        // Return false to display a default error message
        return false;
        // Or you can return a URL to redirect to:
        // return '/unauthorized'
      }
    },
    async redirect({ url, baseUrl }) {
      // Allows relative callback URLs
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      // Allows callback URLs on the same origin
      else if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
    async session({ session, token, user }) {
      if (token && token.user && token.user) {
        session.user = token.user;
      }
      if (token?.email && !(token as any)?.user?.uuid) {
        void recordAuthDiagnostic({
          event_type: "session_missing_uuid",
          email_hash: hashEmail(token.email),
          metadata: { has_token_user: Boolean((token as any)?.user) },
        });
      }
      return session;
    },
    async jwt({ token, user, account }) {
      // Persist the OAuth access_token and or the user id to the token right after signin
      if (user && user.email && account) {
        try {
          // 规范化邮箱地址（用于存储和显示）
          const canonicalEmail = canonicalizeEmailForUniqueness(user.email);
          
          // 确定OpenID：优先使用providerAccountId，One Tap时用user.id兜底
          let signinOpenid = account.providerAccountId || user.id || "";
          
          const { countryInfo, signinIp, context } =
            await optionalSigninMetadata();
          
          const dbUser: User = {
            uuid: getUuid(),
            email: canonicalEmail, // 存储规范化后的邮箱
            nickname: user.name || "",
            avatar_url: user.image || "",
            signin_type: account.type,
            signin_provider: account.provider,
            signin_openid: signinOpenid, // Google的唯一ID
            created_at: getIsoTimestr(),
            signin_ip: signinIp,
            country_code: countryInfo?.country_code,
            country_name: countryInfo?.country_name,
          };

          try {
            const savedUser = await saveUser(dbUser);

            token.user = {
              uuid: savedUser.uuid,
              email: savedUser.email, // 返回规范化后的邮箱
              nickname: savedUser.nickname,
              avatar_url: savedUser.avatar_url,
              created_at: savedUser.created_at,
            };
            
            // 记录原始邮箱和规范化邮箱的映射（用于调试）
            if (user.email !== canonicalEmail) {
              console.info("[AuthUser] canonicalized provider email", {
                provider: account.provider,
              });
            }
          } catch (e) {
            const normalized = normalizeAuthError(e);
            await recordAuthDiagnostic({
              event_type: "save_user_failed",
              provider: account.provider,
              email_hash: hashEmail(canonicalEmail),
              ...normalized,
              ...context,
              metadata: {
                account_type: account.type,
                has_openid: Boolean(signinOpenid),
              },
            });
            throw e;
          }
        } catch (e) {
          const normalized = normalizeAuthError(e);
          await recordAuthDiagnostic({
            event_type: "auth_callback_error",
            provider: account.provider,
            email_hash: hashEmail(user.email),
            ...normalized,
            metadata: {
              account_type: account.type,
              has_provider_account_id: Boolean(account.providerAccountId),
            },
          });
          console.error("[AUTH_DIAG]", {
            event_type: "auth_callback_error",
            provider: account.provider,
            ...normalized,
          });
          throw e;
        }
      }
      return token;
    },
  },
  };
}

export const authOptions: NextAuthConfig = buildAuthOptions();
