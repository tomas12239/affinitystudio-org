"use client";

const STORAGE_KEY = "seed_imagine_brand_migration";
const LEGACY_STORAGE_KEYS = ["seedance2_brand_migration"];
const MIGRATION_SOURCES = new Set(["seedance2", "geminiaiphotoeditor"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface MigrationContext {
  migration_id: string;
  entry_point: "banner" | "modal" | "unknown";
}

function cleanEntryPoint(value: string | null): MigrationContext["entry_point"] {
  return value === "banner" || value === "modal" ? value : "unknown";
}

function readStoredContext(): MigrationContext | undefined {
  for (const key of [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const value = JSON.parse(raw) as Partial<MigrationContext>;
      if (
        typeof value.migration_id !== "string" ||
        !UUID_PATTERN.test(value.migration_id)
      ) {
        continue;
      }
      return {
        migration_id: value.migration_id,
        entry_point: cleanEntryPoint(value.entry_point || null),
      };
    } catch {
      continue;
    }
  }

  return undefined;
}

function reportEvent(
  eventType: "arrived" | "signed_in",
  context: MigrationContext
) {
  void fetch("/api/brand-migration/event/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...context,
      event_type: eventType,
    }),
    keepalive: true,
  }).catch(() => undefined);
}

export function reportBrandMigrationArrival() {
  try {
    const url = new URL(window.location.href);
    const migrationId = url.searchParams.get("migration_id");
    const source =
      url.searchParams.get("migration_source") ||
      url.searchParams.get("utm_source");

    if (
      !source ||
      !MIGRATION_SOURCES.has(source) ||
      !migrationId ||
      !UUID_PATTERN.test(migrationId)
    ) {
      return;
    }

    const context: MigrationContext = {
      migration_id: migrationId,
      entry_point: cleanEntryPoint(url.searchParams.get("utm_content")),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(context));
    reportEvent("arrived", context);
  } catch {
    // Migration analytics must never affect the page.
  }
}

export function reportBrandMigrationSignin() {
  try {
    const context = readStoredContext();
    if (context) reportEvent("signed_in", context);
  } catch {
    // Migration analytics must never affect sign-in.
  }
}
