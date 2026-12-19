export const dynamic = "force-dynamic";

import { isAnywayCheckoutReady } from "@/lib/payment/anyway";
import { isWhopConfigured } from "@/lib/payment/whop";

export async function GET() {
  return Response.json(
    {
      code: 0,
      message: "ok",
      data: {
        anyway: isAnywayCheckoutReady(),
        whop: isWhopConfigured(),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
