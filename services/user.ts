import { getVerifiedGuestCheckoutUuid, mergeGuestCheckoutAccountIntoUser } from "@/lib/guest-checkout-session";
import { CreditsAmount, CreditsTransType } from "./credit";
import { findUserByEmail, findUserByUuid, insertUser, findUserBySigninProviderOpenid } from "@/models/user";

import { User } from "@/types/user";
import { auth } from "@/auth";
import { getOneYearLaterTimestr } from "@/lib/time";
import { getUserUuidByApiKey } from "@/models/apikey";
import { headers } from "next/headers";
import { increaseCredits } from "./credit";
import { canonicalizeEmailForUniqueness } from "@/lib/utils";
import { resolveNewUserTrialCredits } from "./trial-credit-policy";
import { getTrialDeviceHashFromCurrentRequest } from "@/lib/trial-device";
import { recordAuthDiagnostic } from "@/models/auth-diagnostic";

function isDuplicateError(error: unknown) {
  const candidate = error as { code?: string; message?: string };
  return (
    candidate?.code === "23505" ||
    candidate?.message?.toLowerCase().includes("duplicate") === true
  );
}

async function findExistingSigninUser(user: User, canonicalEmail: string) {
  if (user.signin_provider && user.signin_openid) {
    const existing = await findUserBySigninProviderOpenid(
      user.signin_provider,
      user.signin_openid,
    );
    if (existing) return existing;
  }
  return findUserByEmail(canonicalEmail);
}

export async function saveUser(user: User) {
  if (!user.signup_device_hash) {
    user.signup_device_hash = await getTrialDeviceHashFromCurrentRequest();
  }
  try {
    // 步骤1: 优先用OpenID认人（同一个Google账户唯一）
    if (user.signin_provider && user.signin_openid) {
      const existUserByOpenid = await findUserBySigninProviderOpenid(
        user.signin_provider,
        user.signin_openid
      );
      
      if (existUserByOpenid) {
        // 找到相同OpenID的用户，直接复用
        console.info("[AuthUser] existing user recovered by provider identity");
        user.id = existUserByOpenid.id;
        user.uuid = existUserByOpenid.uuid;
        user.created_at = existUserByOpenid.created_at;
        if (user?.uuid) {
          await mergeGuestCheckoutAccountIntoUser(user.uuid).catch(() => {});
        }
        return user;
      }
    }

    // 步骤2: 用规范化邮箱合并Gmail别名
    const canonicalEmail = canonicalizeEmailForUniqueness(user.email);
    const existUserByEmail = await findUserByEmail(canonicalEmail);
    
    if (existUserByEmail) {
      // 找到规范化邮箱对应的用户，合并登录
      if (canonicalEmail !== user.email) {
        console.info("[AuthUser] canonical email matched an existing user");
      }
      user.id = existUserByEmail.id;
      user.uuid = existUserByEmail.uuid;
      user.created_at = existUserByEmail.created_at;
      if (user?.uuid) {
        await mergeGuestCheckoutAccountIntoUser(user.uuid).catch(() => {});
      }
      return user;
    }

    // 步骤3: 都没有命中，新建用户
    // 将邮箱规范化后存储（防止后续重复）
    const userToInsert = { ...user };
    userToInsert.email = canonicalEmail;
    
    try {
      await insertUser(userToInsert);
    } catch (insertError) {
      const existingUser = await findExistingSigninUser(user, canonicalEmail);
      if (!existingUser || !isDuplicateError(insertError)) throw insertError;

      await recordAuthDiagnostic({
        event_type: "duplicate_recovered",
        provider: user.signin_provider,
        user_uuid: existingUser.uuid,
        error_code: (insertError as any)?.code,
        error_message: (insertError as any)?.message,
      });
      if (existingUser?.uuid) {
        await mergeGuestCheckoutAccountIntoUser(existingUser.uuid).catch(() => {});
      }
      return existingUser;
    }

    // User persistence is the login-critical transaction. Trial-credit policy
    // and issuance are recoverable metadata work and must not break OAuth.
    try {
      const trialCreditDecision = await resolveNewUserTrialCredits({
        countryCode: user.country_code,
        signinIp: user.signin_ip,
        signupDeviceHash: user.signup_device_hash,
      });
      await increaseCredits({
        user_uuid: user.uuid || "",
        trans_type: CreditsTransType.NewUser,
        credits: trialCreditDecision.credits,
        expired_at: getOneYearLaterTimestr(),
      });
    } catch (creditError) {
      await recordAuthDiagnostic({
        event_type: "metadata_failed",
        provider: user.signin_provider,
        user_uuid: user.uuid,
        error_code: (creditError as any)?.code,
        error_message: (creditError as any)?.message,
        metadata: { step: "increase_new_user_credits" },
      });
    }
    
    console.info("[AuthUser] new user persisted", {
      provider: user.signin_provider,
      hasCanonicalizedEmail: user.email !== canonicalEmail,
    });
    
    // 返回规范化后的用户信息
    user.email = canonicalEmail;
    if (user?.uuid) {
      await mergeGuestCheckoutAccountIntoUser(user.uuid).catch(() => {});
    }
    return user;
  } catch (e) {
    console.log("save user failed: ", e);
    throw e;
  }
}

export async function getUserUuid() {
  let user_uuid = "";

  const token = await getBearerToken();

  if (token) {
    // api key
    if (token.startsWith("sk-")) {
      const user_uuid = await getUserUuidByApiKey(token);

      return user_uuid || "";
    }
  }

  const session = await auth();
  if (session && session.user && session.user.uuid) {
    user_uuid = session.user.uuid;
  }

  if (!user_uuid) {
    user_uuid = await getVerifiedGuestCheckoutUuid();
  }
  return user_uuid;
}

export async function getBearerToken() {
  const h = await headers();
  const auth = h.get("Authorization");
  if (!auth) {
    return "";
  }

  return auth.replace("Bearer ", "");
}

export async function getUserEmail() {
  let user_email = "";

  const session = await auth();
  if (session && session.user && session.user.email) {
    user_email = session.user.email;
  }

  if (!user_email) {
    const guestUuid = await getVerifiedGuestCheckoutUuid();
    if (guestUuid) {
      const guestUser = await findUserByUuid(guestUuid);
      if (guestUser?.email) user_email = guestUser.email;
    }
  }
  return user_email;
}

export async function getUserInfo() {
  let user_uuid = await getUserUuid();

  if (!user_uuid) {
    return;
  }

  const user = await findUserByUuid(user_uuid);

  return user;
}
