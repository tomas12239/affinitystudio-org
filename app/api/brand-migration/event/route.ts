import { recordBrandMigrationEvent } from "@/models/brand-migration-event";
import { getUserInfo } from "@/services/user";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES = new Set(["arrived", "signed_in"]);
const ENTRY_POINTS = new Set(["banner", "modal"]);

function cleanEntryPoint(value: unknown) {
  return typeof value === "string" && ENTRY_POINTS.has(value)
    ? (value as "banner" | "modal")
    : "unknown";
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const input =
      body && typeof body === "object"
        ? (body as Record<string, unknown>)
        : {};
    const migrationId =
      typeof input.migration_id === "string" &&
      UUID_PATTERN.test(input.migration_id)
        ? input.migration_id
        : undefined;
    const eventType =
      typeof input.event_type === "string" &&
      EVENT_TYPES.has(input.event_type)
        ? (input.event_type as "arrived" | "signed_in")
        : undefined;

    if (!migrationId || !eventType) {
      return Response.json(
        { code: -1, message: "invalid migration event" },
        { status: 400 }
      );
    }

    const user = await getUserInfo();
    if (eventType === "signed_in" && !user?.uuid) {
      return Response.json(
        { code: -2, message: "no auth" },
        { status: 401 }
      );
    }

    await recordBrandMigrationEvent({
      migration_id: migrationId,
      user_uuid: user?.uuid,
      entry_point: cleanEntryPoint(input.entry_point),
      event_type: eventType,
    });

    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[brand-migration] failed to record event", error);
    return Response.json(
      { code: -1, message: "migration tracking unavailable" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
