import { getIsoTimestr } from "@/lib/time";
import { getSupabaseClient, getTableName } from "@/models/db";

export type AuthDiagnosticEventType =
  | "auth_callback_error"
  | "auth_logger_error"
  | "save_user_failed"
  | "duplicate_recovered"
  | "metadata_failed"
  | "session_missing_uuid";

export interface AuthDiagnosticInput {
  event_type: AuthDiagnosticEventType;
  provider?: string;
  error_type?: string;
  error_code?: string;
  error_message?: string;
  error_cause?: string;
  email_hash?: string;
  user_uuid?: string;
  request_path?: string;
  referer?: string;
  user_agent?: string;
  country?: string;
  metadata?: Record<string, unknown>;
}

const MAX_TEXT_LENGTH = 500;
let diagnosticsDisabled = false;

function truncate(value?: unknown, maxLength = MAX_TEXT_LENGTH) {
  if (value === undefined || value === null) return undefined;
  const text = String(value);
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function missingDiagnosticsTable(error: { code?: string; message?: string } | null) {
  return (
    error?.code === "PGRST205" ||
    error?.code === "42P01" ||
    /auth_diagnostics.*(not found|does not exist)/i.test(error?.message || "")
  );
}

function missingErrorCauseColumn(error: { code?: string; message?: string } | null) {
  return (
    error?.code === "PGRST204" ||
    error?.code === "42703" ||
    /error_cause/i.test(error?.message || "")
  );
}

export function normalizeAuthError(error: unknown) {
  const candidate = error as any;
  const cause = candidate?.cause?.err || candidate?.cause || candidate;
  return {
    error_type: truncate(candidate?.type || candidate?.name || cause?.name),
    error_code: truncate(candidate?.code || cause?.code),
    error_message: truncate(candidate?.message || cause?.message || error),
    error_cause: truncate(cause?.stack || cause?.message || cause, 1000),
  };
}

export async function recordAuthDiagnostic(input: AuthDiagnosticInput) {
  if (diagnosticsDisabled) return;

  const row = {
    event_type: input.event_type,
    provider: truncate(input.provider, 80),
    error_name: truncate(input.error_type, 120),
    error_type: truncate(input.error_type, 120),
    error_code: truncate(input.error_code, 80),
    error_message: truncate(input.error_message),
    error_stack: truncate(input.error_cause, 1000),
    error_cause: truncate(input.error_cause, 1000),
    email_hash: truncate(input.email_hash, 128),
    user_uuid: truncate(input.user_uuid, 128),
    request_path: truncate(input.request_path, 500),
    referer: truncate(input.referer, 500),
    user_agent: truncate(input.user_agent, 500),
    country: truncate(input.country, 20),
    metadata: input.metadata || null,
    created_at: getIsoTimestr(),
  };

  try {
    const table = getTableName("auth_diagnostics");
    let { error } = await getSupabaseClient().from(table).insert(row);
    if (missingErrorCauseColumn(error)) {
      const { error_cause: _errorCause, ...legacyRow } = row;
      ({ error } = await getSupabaseClient().from(table).insert(legacyRow));
    }
    if (!error) return;
    if (missingDiagnosticsTable(error)) diagnosticsDisabled = true;
    console.error("[AUTH_DIAG_WRITE_FAILED]", {
      code: error.code,
      message: truncate(error.message),
    });
  } catch (error) {
    const normalized = normalizeAuthError(error);
    console.error("[AUTH_DIAG_WRITE_FAILED]", normalized);
  }
}
