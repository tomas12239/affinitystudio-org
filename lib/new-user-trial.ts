export const NEW_USER_TRIAL_CREDITS = 30;
export const GUEST_TRIAL_CREDITS = 20;
export const IMAGE_GENERATION_CREDIT_COST = 10;
export const NEW_USER_TRIAL_IMAGE_ALLOWANCE =
  NEW_USER_TRIAL_CREDITS / IMAGE_GENERATION_CREDIT_COST;

export function getEligibleNewUserTrialCredits(_countryCode?: string | null) {
  return NEW_USER_TRIAL_CREDITS;
}
