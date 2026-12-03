import {
  findCreditByOrderNo,
  getUserValidCredits,
  insertCredit,
  insertCreditOnce,
  consumeGenerationCreditAtomically,
} from "@/models/credit";

import { Credit } from "@/types/credit";
import { Order } from "@/types/order";
import { UserCredits } from "@/types/user";
import { findUserByUuid } from "@/models/user";
import { getFirstPaidOrderByUserUuid } from "@/models/order";
import { getSupabaseClient, getTableName } from "@/models/db";
import { getIsoTimestr, getOneYearLaterTimestr } from "@/lib/time";
import { getSnowId } from "@/lib/hash";
import {
  IMAGE_GENERATION_CREDIT_COST,
  NEW_USER_TRIAL_CREDITS,
} from "@/lib/new-user-trial";

export enum CreditsTransType {
  NewUser = "new_user", // initial credits for new user
  OrderPay = "order_pay", // user pay for credits
  SystemAdd = "system_add", // system add credits
  Ping = "ping", // cost for ping api
  Generate = "generate", // cost for image generation
  Refund = "refund", // refund credits for failed operations
}

export enum CreditsAmount {
  NewUserGet = NEW_USER_TRIAL_CREDITS, // 新用户赠送30积分（可生成3张AI图）
  PingCost = 10,
  GenerateCost = IMAGE_GENERATION_CREDIT_COST, // 生成图片消耗10积分
}

export async function getUserCredits(user_uuid: string): Promise<UserCredits> {
  let user_credits: UserCredits = {
    left_credits: 0,
  };

  try {
    const first_paid_order = await getFirstPaidOrderByUserUuid(user_uuid);
    if (first_paid_order) {
      user_credits.is_recharged = true;
    }

    const { data: balance, error: balanceError } = await getSupabaseClient().rpc(
      getTableName("effective_credit_balance"),
      { p_user_uuid: user_uuid },
    );
    if (balanceError) {
      if (balanceError.code !== "PGRST202") throw balanceError;
      // Allow an application deploy before the database migration finishes.
      const credits = await getUserValidCredits(user_uuid);
      user_credits.left_credits = (credits || []).reduce(
        (sum: number, credit: Credit) => sum + credit.credits,
        0,
      );
    } else {
      user_credits.left_credits = Number(balance || 0);
    }

    if (user_credits.left_credits < 0) {
      user_credits.left_credits = 0;
    }

    if (user_credits.left_credits > 0) {
      user_credits.is_pro = true;
    }

    return user_credits;
  } catch (e) {
    console.log("get user credits failed: ", e);
    return user_credits;
  }
}

export async function decreaseCredits({
  user_uuid,
  trans_type,
  credits,
}: {
  user_uuid: string;
  trans_type: CreditsTransType;
  credits: number;
}) {
  if (!Number.isSafeInteger(credits) || credits <= 0) {
    throw new RangeError("Credits to deduct must be a positive integer");
  }

  try {
    const { data: reserved, error } = await getSupabaseClient().rpc(
      getTableName("consume_credits"),
      {
        p_user_uuid: user_uuid,
        p_trans_no: String(getSnowId()),
        p_trans_type: trans_type,
        p_credits: credits,
      },
    );
    if (error) throw error;
    if (!reserved) throw new Error("insufficient_credits");
  } catch (e) {
    console.log("decrease credits failed: ", e);
    throw e;
  }
}

export async function reserveGenerationCredits({
  user_uuid,
  credits,
  trans_no,
}: {
  user_uuid: string;
  credits: number;
  trans_no: string;
}) {
  if (!Number.isSafeInteger(credits) || credits <= 0) {
    throw new RangeError("Credits to reserve must be a positive integer");
  }

  return consumeGenerationCreditAtomically({
    user_uuid,
    credits,
    trans_no,
    expired_at: getOneYearLaterTimestr(),
  });
}

export async function increaseCredits({
  user_uuid,
  trans_type,
  credits,
  expired_at,
  order_no,
  trans_no,
}: {
  user_uuid: string;
  trans_type: string;
  credits: number;
  expired_at?: string;
  order_no?: string;
  // Optional caller-owned id keeps a refund traceable to its generation task.
  trans_no?: string;
}) {
  try {
    const new_credit: Credit = {
      trans_no: trans_no || getSnowId(),
      created_at: getIsoTimestr(),
      user_uuid: user_uuid,
      trans_type: trans_type,
      credits: credits,
      order_no: order_no || "",
      expired_at: expired_at || "",
    };
    await insertCredit(new_credit);
  } catch (e) {
    console.log("increase credits failed: ", e);
    throw e;
  }
}

export async function refundGenerationCreditsOnce({
  user_uuid,
  generation_id,
  credits,
  expired_at,
  order_no,
}: {
  user_uuid: string;
  generation_id: string;
  credits: number;
  expired_at?: string;
  order_no?: string;
}) {
  if (!generation_id) throw new Error("generation_id_required_for_refund");
  return insertCreditOnce({
    trans_no: `generation_refund:${generation_id}`,
    created_at: getIsoTimestr(),
    user_uuid,
    trans_type: CreditsTransType.Refund,
    credits,
    order_no: order_no || "",
    expired_at: expired_at || getOneYearLaterTimestr(),
  });
}

export async function updateCreditForOrder(order: Order) {
  try {
    const credit = await findCreditByOrderNo(order.order_no);
    if (credit) {
      return false;
    }

    // Payment redirects and webhooks can finalize the same order concurrently.
    // The existing UNIQUE constraint on credits.trans_no arbitrates the race.
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(order.order_no),
    );
    const trans_no = `order_pay:${Array.from(
      new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("")}`;
    return await insertCreditOnce({
      trans_no,
      created_at: getIsoTimestr(),
      user_uuid: order.user_uuid,
      trans_type: CreditsTransType.OrderPay,
      credits: order.credits,
      expired_at: order.expired_at,
      order_no: order.order_no,
    });
  } catch (e) {
    console.log("update credit for order failed: ", e);
    throw e;
  }
}
