export const dynamic = "force-dynamic";

import { isAnywayCheckoutReady } from "@/lib/payment/anyway";

export async function GET() {
  return Response.json(
    {
      code: 0,
      message: "ok",
      data: {
        anyway: isAnywayCheckoutReady(),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
