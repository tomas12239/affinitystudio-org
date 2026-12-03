import Stripe from "stripe";
import { getUserUuid } from "@/services/user";

export async function POST(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const userUuid = await getUserUuid();
    if (!userUuid) return Response.json({}, { status: 401, headers });
    const { session_id } = await req.json();
    if (typeof session_id !== "string" || !/^cs_[a-zA-Z0-9_]{1,240}$/.test(session_id)) {
      return Response.json({}, { status: 400, headers });
    }
    const stripe = new Stripe(process.env.STRIPE_PRIVATE_KEY || "", {
      httpClient: Stripe.createFetchHttpClient(),
    });
    const session = await stripe.checkout.sessions.retrieve(session_id);
    if (session.metadata?.user_uuid !== userUuid) {
      return Response.json({}, { status: 404, headers });
    }
    const resumable = session.status === "open" && session.payment_status === "unpaid" &&
      session.expires_at * 1000 > Date.now() && Boolean(session.url);
    return Response.json({ resumable, checkout_url: resumable ? session.url : undefined }, { headers });
  } catch {
    return Response.json({}, { status: 503, headers });
  }
}
