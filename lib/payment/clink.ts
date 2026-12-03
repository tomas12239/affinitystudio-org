import { createHmac, timingSafeEqual } from "node:crypto";

const CLINK_SANDBOX_API = "https://uat-api.clinkbill.com/api";
const CLINK_PRODUCTION_API = "https://api.clinkbill.com/api";
const CLINK_REQUEST_TIMEOUT_MS = 15_000;
const CLINK_WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;

type ClinkMethod = "GET" | "POST";

type ClinkEnvelope<T> = {
  code?: number;
  msg?: string;
  data?: T;
};

export class ClinkApiError extends Error {
  readonly status?: number;
  readonly code?: number;

  constructor(
    message: string,
    status?: number,
    code?: number,
  ) {
    super(message);
    this.name = "ClinkApiError";
    this.status = status;
    this.code = code;
  }
}

function getClinkApiBaseUrl() {
  return process.env.CLINK_ENV === "production"
    ? CLINK_PRODUCTION_API
    : CLINK_SANDBOX_API;
}

function assertClinkPath(path: string) {
  let decoded = "";
  try {
    decoded = decodeURIComponent(path.split(/[?#]/, 1)[0]);
  } catch {
    throw new Error("Clink API path is invalid");
  }

  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    decoded.startsWith("//") ||
    decoded.split("/").includes("..")
  ) {
    throw new Error("Clink API path must stay under the configured API base");
  }
}

export async function clinkApiRequest<T>(
  path: string,
  options: { method?: ClinkMethod; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  assertClinkPath(path);
  const secretKey = process.env.CLINK_SECRET_KEY?.trim();
  if (!secretKey) throw new Error("Clink is not configured");

  const method = options.method || "GET";
  const timeoutSignal = AbortSignal.timeout(CLINK_REQUEST_TIMEOUT_MS);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${getClinkApiBaseUrl()}${path}`, {
      method,
      headers: {
        "X-API-Key": secretKey,
        "X-Timestamp": String(Date.now()),
        Accept: "application/json",
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: method === "POST" ? JSON.stringify(options.body || {}) : undefined,
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ClinkApiError(`Clink ${method} ${path} timed out`);
    }
    throw new ClinkApiError(`Clink ${method} ${path} request failed`);
  }

  let envelope: ClinkEnvelope<T>;
  try {
    envelope = (await response.json()) as ClinkEnvelope<T>;
  } catch {
    throw new ClinkApiError(
      `Clink ${method} ${path} returned invalid JSON`,
      response.status,
    );
  }

  if (
    !response.ok ||
    envelope.code !== 200 ||
    !envelope.data ||
    typeof envelope.data !== "object"
  ) {
    throw new ClinkApiError(
      `Clink ${method} ${path} failed`,
      response.status,
      Number.isInteger(envelope.code) ? envelope.code : undefined,
    );
  }

  return envelope.data;
}

export type ClinkCheckoutSession = {
  sessionId: string;
  url: string;
  status?: string;
  orderId?: string;
  merchantReferenceId?: string;
  subscriptionId?: string;
};

export function createClinkCheckoutSession(body: Record<string, unknown>) {
  return clinkApiRequest<ClinkCheckoutSession>("/checkout/session", {
    method: "POST",
    body,
  });
}

export function getClinkCheckoutSession(sessionId: string) {
  return clinkApiRequest<ClinkCheckoutSession>(
    `/checkout/session/${encodeURIComponent(sessionId)}`,
  );
}

export type ClinkSubscription = {
  subscriptionId: string;
  status?: string;
  currentPeriodStart?: number;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd?: boolean;
};

export function getClinkSubscription(subscriptionId: string) {
  return clinkApiRequest<ClinkSubscription>(
    `/subscription/${encodeURIComponent(subscriptionId)}`,
  );
}

export function cancelClinkSubscription(
  subscriptionId: string,
  reason: string,
  cancelImmediately = false,
) {
  return clinkApiRequest<ClinkSubscription>(
    `/subscription/${encodeURIComponent(subscriptionId)}/cancel`,
    {
      method: "POST",
      body: {
        reason: reason.slice(0, 255),
        cancelReasonCode: "other_reasons",
        cancelImmediately,
      },
    },
  );
}

function normalizeWebhookTimestamp(value: string) {
  if (!/^[0-9]+$/.test(value)) return undefined;
  const numeric = Number(value);
  if (!Number.isSafeInteger(numeric)) return undefined;
  const milliseconds = value.length <= 10 ? numeric * 1000 : numeric;
  return Math.abs(Date.now() - milliseconds) <= CLINK_WEBHOOK_TOLERANCE_MS
    ? milliseconds
    : undefined;
}

export function verifyClinkWebhook(params: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  signType: string | null;
}) {
  const signingKey = process.env.CLINK_WEBHOOK_SIGNING_KEY?.trim();
  if (!signingKey) throw new Error("Clink webhook signing key is not configured");
  if (params.signType !== "SHA256") return false;
  if (!params.timestamp || normalizeWebhookTimestamp(params.timestamp) === undefined) {
    return false;
  }
  if (!params.signature || !/^[0-9a-fA-F]{64}$/.test(params.signature)) {
    return false;
  }

  const expected = createHmac("sha256", signingKey)
    .update(`${params.timestamp}.${params.rawBody}`, "utf8")
    .digest();
  const received = Buffer.from(params.signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
