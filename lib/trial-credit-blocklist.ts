const TRIAL_CREDIT_BLOCKED_IPS = new Set(
  `
  `
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((ip) => ip.toLowerCase())
);

export function normalizeTrialCreditIp(ip?: string | null) {
  return ip?.trim().toLowerCase() || "";
}

export function isTrialCreditBlockedIp(ip?: string | null) {
  const normalizedIp = normalizeTrialCreditIp(ip);
  return Boolean(normalizedIp && TRIAL_CREDIT_BLOCKED_IPS.has(normalizedIp));
}
