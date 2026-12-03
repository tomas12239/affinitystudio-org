import { respData, respErr } from "@/lib/resp";

export async function GET() {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  if (!clientId) return respErr("PayPal is not configured");

  const response = respData({
    client_id: clientId,
    mode: process.env.PAYPAL_MODE === "live" ? "live" : "sandbox",
  });
  response.headers.set(
    "Cache-Control",
    "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
  );
  return response;
}
