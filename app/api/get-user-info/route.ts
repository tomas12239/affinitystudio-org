import { getCountryCodeFromHeaders } from "@/lib/regional-delay";

import { respData, respErr, respJson } from "@/lib/resp";
import { isLocalFreeRoutingTestUser } from "@/lib/image-generation-test-routing";

import { findUserByUuid } from "@/models/user";
import { getUserUuid } from "@/services/user";
import { getUserCredits } from "@/services/credit";
import { reconcileStaleUserImageGenerations } from "@/lib/image-generation-status";

export async function POST(req: Request) {
  try {
    const user_uuid = await getUserUuid();
    if (!user_uuid) {
      return respJson(-2, "no auth");
    }

    const user = await findUserByUuid(user_uuid);
    if (!user) {
      return respErr("user not exist");
    }

    await reconcileStaleUserImageGenerations(user_uuid);
    user.credits = await getUserCredits(user_uuid);
    if (isLocalFreeRoutingTestUser(user_uuid)) {
      user.credits.is_recharged = false;
    }

    return respData({ ...user, generation_country_code: getCountryCodeFromHeaders(req.headers) });
  } catch (e) {
    console.log("get user info failed: ", e);
    return respErr("get user info failed");
  }
}
