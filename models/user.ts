import { User, UserAttributionUpdate } from "@/types/user";
import { getIsoTimestr } from "@/lib/time";
import { getSupabaseClient, getTableName } from "./db";

export async function insertUser(user: User) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from(getTableName("users")).insert(user);

  if (error) {
    throw error;
  }

  return data;
}

export async function findUserByEmail(
  email: string
): Promise<User | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .eq("email", email)
    .limit(1)
    .maybeSingle();

  if (error) {
    return undefined;
  }

  return data;
}

export async function findUserByUuid(uuid: string): Promise<User | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .eq("uuid", uuid)
    .maybeSingle();

  if (error) {
    return undefined;
  }

  return data;
}

export async function getUsers(
  page: number = 1,
  limit: number = 50
): Promise<User[] | undefined> {
  if (page < 1) page = 1;
  if (limit <= 0) limit = 50;

  const offset = (page - 1) * limit;
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return undefined;
  }

  return data;
}

export async function updateUserInviteCode(
  user_uuid: string,
  invite_code: string
) {
  const supabase = getSupabaseClient();
  const updated_at = getIsoTimestr();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .update({ invite_code, updated_at })
    .eq("uuid", user_uuid);

  if (error) {
    throw error;
  }

  return data;
}

export async function updateUserInvitedBy(
  user_uuid: string,
  invited_by: string
) {
  const supabase = getSupabaseClient();
  const updated_at = getIsoTimestr();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .update({ invited_by, updated_at })
    .eq("uuid", user_uuid);

  if (error) {
    throw error;
  }

  return data;
}

export async function updateUserUtmSource(
  user_uuid: string,
  utm_source: string
) {
  const supabase = getSupabaseClient();
  const updated_at = getIsoTimestr();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .update({ utm_source, updated_at })
    .eq("uuid", user_uuid);

  if (error) {
    throw error;
  }

  return data;
}

export async function getUsersByUuids(user_uuids: string[]): Promise<User[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .in("uuid", user_uuids);
  if (error) {
    return [];
  }

  return data as User[];
}

export async function findUserByInviteCode(invite_code: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .eq("invite_code", invite_code)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function getUserUuidsByEmail(email: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("uuid")
    .eq("email", email);
  if (error) {
    return [];
  }

  return data.map((user) => user.uuid);
}

/**
 * 根据登录提供商和OpenID查找用户
 * 用于防止Gmail别名薅羊毛，优先通过Google的唯一ID识别用户
 * 
 * @param provider 登录提供商 (如: "google", "google-one-tap")
 * @param openid 提供商的唯一ID (如: Google的sub/providerAccountId)
 * @returns 找到的用户或undefined
 */
export async function countRecentUsersBySigninIp({
  signinIp,
  since,
  limit = 3,
}: {
  signinIp: string;
  since: string;
  limit?: number;
}) {
  if (!signinIp) {
    return 0;
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("uuid")
    .eq("signin_ip", signinIp)
    .gte("created_at", since)
    .limit(limit);

  if (error) {
    throw error;
  }

  return data?.length || 0;
}

export async function countRecentUsersBySignupDeviceHash({
  signupDeviceHash,
  since,
  limit = 3,
}: {
  signupDeviceHash: string;
  since: string;
  limit?: number;
}) {
  if (!signupDeviceHash) return 0;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("uuid")
    .eq("signup_device_hash", signupDeviceHash)
    .gte("created_at", since)
    .limit(limit);

  if (error) throw error;
  return data?.length || 0;
}

export async function findUserBySigninProviderOpenid(
  provider: string,
  openid: string
): Promise<User | undefined> {
  if (!provider || !openid) {
    return undefined;
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("users"))
    .select("*")
    .eq("signin_provider", provider)
    .eq("signin_openid", openid)
    .limit(1)
    .maybeSingle();

  if (error) {
    return undefined;
  }

  return data;
}

function isMissingAttributionColumnError(error: unknown) {
  const candidate = error as { code?: string; message?: string; details?: string };
  const text = `${candidate?.message || ""} ${candidate?.details || ""}`.toLowerCase();
  return (
    candidate?.code === "42703" ||
    candidate?.code === "PGRST204" ||
    /column|schema cache|not found/.test(text)
  );
}

export async function updateUserAttribution(
  user_uuid: string,
  attribution: UserAttributionUpdate
) {
  const supabase = getSupabaseClient();
  const updated_at = getIsoTimestr();
  let { data, error } = await supabase
    .from(getTableName("users"))
    .update({ ...attribution, updated_at })
    .eq("uuid", user_uuid);

  if (error && isMissingAttributionColumnError(error)) {
    const legacyAttribution: UserAttributionUpdate = {};
    for (const field of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "device_type",
      "device_os",
      "device_browser",
      "device_model",
      "screen_resolution",
    ] as const) {
      if (attribution[field]) legacyAttribution[field] = attribution[field];
    }
    if (Object.keys(legacyAttribution).length === 0) {
      console.warn("user attribution columns are not available yet", {
        user_uuid,
        error: error.message,
      });
      return undefined;
    }
    const retry = await supabase
      .from(getTableName("users"))
      .update({ ...legacyAttribution, updated_at })
      .eq("uuid", user_uuid);
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  return data;
}
