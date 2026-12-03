type PayPalResponse = Record<string, any>;

async function readPayPalResponse(response: Response, operation: string) {
  const body = await response.text();
  let data: PayPalResponse = {};

  if (body) {
    try {
      data = JSON.parse(body) as PayPalResponse;
    } catch {
      throw new Error(`PayPal ${operation} returned an invalid response (HTTP ${response.status})`);
    }
  }

  if (!response.ok) {
    throw new Error(data.message || data.error_description || `PayPal ${operation} failed (HTTP ${response.status})`);
  }
  if (!body) {
    throw new Error(`PayPal ${operation} returned an empty response`);
  }

  return data;
}

const getConfig = () => {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("PayPal is not configured");
  return {
    clientId,
    clientSecret,
    baseUrl: process.env.PAYPAL_MODE === "live"
      ? "https://api-m.paypal.com"
      : "https://api-m.sandbox.paypal.com",
  };
};

export async function getPayPalAccessToken() {
  const { clientId, clientSecret, baseUrl } = getConfig();
  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await readPayPalResponse(response, "authentication");
  if (!data.access_token) throw new Error("PayPal authentication did not return an access token");
  return data.access_token as string;
}

async function paypalFetch(path: string, init: RequestInit = {}) {
  const { baseUrl } = getConfig();
  const token = await getPayPalAccessToken();
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  return readPayPalResponse(response, "request");
}

export async function createPayPalOrder(body: PayPalResponse): Promise<PayPalResponse> {
  const payment = await paypalFetch("/v2/checkout/orders", {
    method: "POST",
    headers: { "PayPal-Request-Id": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  const approval_url = payment.links?.find((link: PayPalResponse) => link.rel === "payer-action")?.href
    || payment.links?.find((link: PayPalResponse) => link.rel === "approve")?.href;
  return { ...payment, approval_url } as PayPalResponse;
}

export async function capturePayPalOrder(id: string) {
  return paypalFetch(`/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {
    method: "POST",
    headers: { "PayPal-Request-Id": `capture_${id}`.slice(0, 38) },
    body: "{}",
  });
}

export function getPayPalOrder(id: string) {
  return paypalFetch(`/v2/checkout/orders/${encodeURIComponent(id)}`);
}

export function createPayPalSubscription(body: PayPalResponse, requestId: string) {
  return paypalFetch("/v1/billing/subscriptions", {
    method: "POST",
    headers: { "PayPal-Request-Id": requestId.slice(0, 38) },
    body: JSON.stringify(body),
  });
}

export function getPayPalSubscription(id: string) {
  return paypalFetch(`/v1/billing/subscriptions/${encodeURIComponent(id)}`);
}

export async function cancelPayPalSubscription(id: string, reason: string) {
  const current = await getPayPalSubscription(id);
  if (["CANCELLED", "EXPIRED"].includes(String(current.status || "").toUpperCase())) {
    return;
  }
  try {
    await paypalFetch(`/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      headers: { "PayPal-Request-Id": `cancel_${id}`.slice(0, 38) },
      body: JSON.stringify({ reason: reason.slice(0, 128) }),
    });
  } catch (error) {
    const refreshed = await getPayPalSubscription(id);
    if (["CANCELLED", "EXPIRED"].includes(String(refreshed.status || "").toUpperCase())) {
      return;
    }
    throw error;
  }
}

export function approvalUrl(payment: PayPalResponse) {
  return (payment.approval_url
    || payment.links?.find((link: PayPalResponse) => link.rel === "payer-action")?.href
    || payment.links?.find((link: PayPalResponse) => link.rel === "approve")?.href) as string | undefined;
}

export function mapPayPalSubscriptionStatus(status: string) {
  return ["APPROVED", "ACTIVE"].includes(status) ? "active" : status.toLowerCase();
}

export async function verifyPayPalWebhook(headers: Headers, event: PayPalResponse) {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  if (!webhookId) throw new Error("PayPal webhook is not configured");
  const verification = await paypalFetch("/v1/notifications/verify-webhook-signature", {
    method: "POST",
    body: JSON.stringify({
      auth_algo: headers.get("paypal-auth-algo"),
      cert_url: headers.get("paypal-cert-url"),
      transmission_id: headers.get("paypal-transmission-id"),
      transmission_sig: headers.get("paypal-transmission-sig"),
      transmission_time: headers.get("paypal-transmission-time"),
      webhook_id: webhookId,
      webhook_event: event,
    }),
  });
  return verification.verification_status === "SUCCESS";
}
