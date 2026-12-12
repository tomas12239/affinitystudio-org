import { getSupabaseClient } from '@/models/db';
import { findCreditByTransNo } from '@/models/credit';
import { riskKey } from '@/lib/affinitystudio-guest';
import { trialNetwork } from '@/lib/guest-trial-network';
import { isTrialCreditBlockedIp } from '@/lib/trial-credit-blocklist';
import { getOneYearLaterTimestr } from '@/lib/time';
import { CreditsAmount, CreditsTransType, increaseCredits } from '@/services/credit';

export interface TrialGrantDecision {
  granted: boolean;
  credits: number;
  reason: 'eligible' | 'ip_limit_or_already_claimed' | 'lookup_failed_fail_open';
}

export async function claimDirectGoogleTrialCredits(input: {
  userUuid: string;
  signinIp?: string | null;
  credits?: number;
}): Promise<TrialGrantDecision> {
  const grantAmount = input.credits ?? CreditsAmount.NewUserGet;
  const userUuid = input.userUuid?.trim();
  if (!userUuid || grantAmount <= 0) {
    return { granted: false, credits: 0, reason: 'ip_limit_or_already_claimed' };
  }

  const rawIp = input.signinIp?.trim() || '';
  if (isTrialCreditBlockedIp(rawIp)) {
    return { granted: false, credits: 0, reason: 'ip_limit_or_already_claimed' };
  }

  let networkKey: string | null = null;
  if (rawIp) {
    const normalizedNetwork = trialNetwork(rawIp);
    if (normalizedNetwork) {
      try {
        networkKey = await riskKey('network', normalizedNetwork);
      } catch (err) {
        console.warn('[trial-credit-policy] riskKey failed, proceeding fail-open', err);
      }
    }
  }

  try {
    const { data, error } = await getSupabaseClient().rpc('affinitystudio_claim_registered_trial', {
      p_user: userUuid,
      p_network: networkKey,
      p_credits: grantAmount,
    });
    if (error) throw error;
    if (data === true) return { granted: true, credits: grantAmount, reason: 'eligible' };
    return { granted: false, credits: 0, reason: 'ip_limit_or_already_claimed' };
  } catch (error) {
    console.warn('[trial-credit-policy] affinitystudio_claim_registered_trial failed, applying fail-open grant', {
      user_uuid: userUuid,
      error,
    });
    const transNo = `affinitystudio-trial:${userUuid}`;
    try {
      const existing = await findCreditByTransNo(transNo);
      if (!existing) {
        await increaseCredits({
          user_uuid: userUuid,
          trans_no: transNo,
          trans_type: CreditsTransType.NewUser,
          credits: grantAmount,
          expired_at: getOneYearLaterTimestr(),
        });
      }
      return { granted: true, credits: grantAmount, reason: 'lookup_failed_fail_open' };
    } catch (fallbackErr) {
      console.error('[trial-credit-policy] fail-open grant also failed', {
        user_uuid: userUuid,
        fallbackErr,
      });
      return { granted: false, credits: 0, reason: 'lookup_failed_fail_open' };
    }
  }
}
