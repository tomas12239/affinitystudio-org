/**
 * Shared moderation switch: change this value, push main, and wait for CI deployment.
 * false stops global review of NEW requests; regional image review remains required.
 * Existing reviews/refunds still drain.
 * Provider-side safety checks are not affected. Never put secrets in this file.
 */
export const MODERATION_ENABLED: boolean = false;
