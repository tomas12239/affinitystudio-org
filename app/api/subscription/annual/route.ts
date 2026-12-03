export const runtime = "nodejs";
import { getUserUuid } from "@/services/user";
import {
  annualStorageReady,
  previewAnnual,
  confirmAnnual,
  cancelAnnual,
  getAnnualState,
} from "@/services/billing/annual-change";

function errorResponse(error: unknown) {
  const code = error instanceof Error ? error.message : "BILLING_ERROR";
  const known = [
    "NOT_FOUND",
    "NOT_ELIGIBLE",
    "FEATURE_DISABLED",
    "QUOTE_EXPIRED",
    "CHANGE_IN_PROGRESS",
    "SUBSCRIPTION_CHANGED",
    "SWITCH_ALREADY_STARTED",
    "RECONCILIATION_REQUIRED",
  ];
  if (!known.includes(code)) console.error("annual switch failed", { code });
  return Response.json(
    { error: known.includes(code) ? code : "BILLING_TEMPORARILY_UNAVAILABLE" },
    { status: code === "NOT_FOUND" ? 404 : known.includes(code) ? 409 : 503 },
  );
}
export async function GET(req: Request) {
  const user = await getUserUuid();
  if (!user) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!annualStorageReady())
    return Response.json({ enabled: false, change: null });
  try {
    return Response.json(
      await getAnnualState(
        user,
        new URL(req.url).searchParams.get("subscriptionId") || "",
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const user = await getUserUuid();
  if (!user) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!annualStorageReady())
    return Response.json({ error: "FEATURE_DISABLED" }, { status: 409 });
  try {
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
      body = parsed as Record<string, unknown>;
    } catch {
      return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
    }
    if (
      body.action === "preview" &&
      typeof body.subscriptionId === "string" &&
      /^sub_[A-Za-z0-9]+$/.test(body.subscriptionId)
    )
      return Response.json(await previewAnnual(user, body.subscriptionId));
    if (
      typeof body.changeId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        body.changeId,
      )
    )
      return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
    if (body.action === "confirm")
      return Response.json(await confirmAnnual(user, body.changeId));
    if (body.action === "cancel")
      return Response.json(await cancelAnnual(user, body.changeId));
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  } catch (error) {
    return errorResponse(error);
  }
}
