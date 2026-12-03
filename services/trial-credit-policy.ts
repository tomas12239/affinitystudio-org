import { normalizeTrialCreditIp, isTrialCreditBlockedIp } from "@/lib/trial-credit-blocklist";
import { getEligibleNewUserTrialCredits } from "@/lib/new-user-trial";
import {
  countRecentUsersBySigninIp,
  countRecentUsersBySignupDeviceHash,
} from "@/models/user";
const IP_SIGNUP_LOOKBACK_DAYS = 30;
const DEVICE_SIGNUP_LOOKBACK_DAYS = 180;
const MAX_TRIAL_CREDIT_SIGNUPS = 2;

export interface NewUserTrialCreditDecision {
  credits: number;
  reason:
    | "eligible"
    | "blocked_ip"
    | "ip_signup_limit"
    | "device_signup_limit"
    | "lookup_failed";
  recentSignupCount?: number;
  recentDeviceSignupCount?: number;
}

function getSignupLookbackStart(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export async function resolveNewUserTrialCredits({
  countryCode,
  signinIp,
  signupDeviceHash,
}: {
  countryCode?: string | null;
  signinIp?: string | null;
  signupDeviceHash?: string | null;
}): Promise<NewUserTrialCreditDecision> {
  const eligibleCredits = getEligibleNewUserTrialCredits(countryCode);
  const normalizedIp = normalizeTrialCreditIp(signinIp);
  if (isTrialCreditBlockedIp(normalizedIp)) return { credits: 0, reason: "blocked_ip" };

  try {
    const [recentSignupCount, recentDeviceSignupCount] = await Promise.all([
      normalizedIp
        ? countRecentUsersBySigninIp({
            signinIp: normalizedIp,
            since: getSignupLookbackStart(IP_SIGNUP_LOOKBACK_DAYS),
            limit: MAX_TRIAL_CREDIT_SIGNUPS + 1,
          })
        : Promise.resolve(0),
      signupDeviceHash
        ? countRecentUsersBySignupDeviceHash({
            signupDeviceHash,
            since: getSignupLookbackStart(DEVICE_SIGNUP_LOOKBACK_DAYS),
            limit: MAX_TRIAL_CREDIT_SIGNUPS + 1,
          })
        : Promise.resolve(0),
    ]);

    if (recentSignupCount > MAX_TRIAL_CREDIT_SIGNUPS) {
      return { credits: 0, reason: "ip_signup_limit", recentSignupCount };
    }
    if (recentDeviceSignupCount > MAX_TRIAL_CREDIT_SIGNUPS) {
      return {
        credits: 0,
        reason: "device_signup_limit",
        recentSignupCount,
        recentDeviceSignupCount,
      };
    }
    return {
      credits: eligibleCredits,
      reason: "eligible",
      recentSignupCount,
      recentDeviceSignupCount,
    };
  } catch (error) {
    console.warn("[trial-credit-policy] failed to check signup limits", {
      signin_ip: normalizedIp,
      error,
    });
    return { credits: eligibleCredits, reason: "lookup_failed" };
  }
}
