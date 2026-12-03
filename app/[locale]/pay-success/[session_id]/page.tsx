import type { Metadata } from "next";
import Stripe from "stripe";
import { handleOrderSession } from "@/services/order";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: true,
  },
};

export default async function PaySuccessPage({
  params,
}: {
  params: Promise<{ session_id: string }>;
}) {
  try {
    const { session_id } = await params;

    const stripe = new Stripe(process.env.STRIPE_PRIVATE_KEY || "", {
      httpClient: Stripe.createFetchHttpClient(),
    });
    const session = await stripe.checkout.sessions.retrieve(session_id);

    await handleOrderSession(session);

    const baseUrl =
      process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const successUrl = new URL(
      process.env.NEXT_PUBLIC_PAY_SUCCESS_URL || "/",
      baseUrl,
    );
    successUrl.searchParams.set("payment_success", "true");
    if (session.amount_total != null) {
      successUrl.searchParams.set("amount", String(session.amount_total));
    }
    if (session.currency) {
      successUrl.searchParams.set("currency", session.currency);
    }
    redirect(successUrl.toString());
  } catch (e) {
    redirect(process.env.NEXT_PUBLIC_PAY_FAIL_URL || "/");
  }
}
