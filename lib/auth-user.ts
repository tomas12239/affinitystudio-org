import type { User } from "@/types/user";

const GUEST_EMAIL_RE = /^g_[a-f0-9]+@guest\./i;

export function isGuestUser(
  user:
    | Pick<User, "email" | "signin_type" | "signin_provider">
    | null
    | undefined,
): boolean {
  if (!user) return false;
  return (
    user.signin_type === "guest" ||
    user.signin_provider === "guest" ||
    GUEST_EMAIL_RE.test((user.email || "").trim())
  );
}

export function isAuthenticatedUser(
  user:
    | Pick<User, "email" | "signin_type" | "signin_provider">
    | null
    | undefined,
): user is User {
  return Boolean(user && !isGuestUser(user));
}
