// kie-video-callback-finalization:v1
export type KieVideoCallbackState = "completed" | "failed" | "processing";

function normalizedValue(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim().toLowerCase();
}

export function getKieVideoCallbackState(body: any): KieVideoCallbackState {
  const explicitStates = [
    body?.data?.state,
    body?.data?.successFlag,
    body?.data?.status,
    body?.state,
    body?.successFlag,
    body?.status,
  ]
    .map(normalizedValue)
    .filter(Boolean);

  if (
    explicitStates.some((state) =>
      ["success", "succeeded", "completed", "1"].includes(state)
    )
  ) {
    return "completed";
  }
  if (
    explicitStates.some((state) =>
      ["failed", "fail", "error", "2", "3"].includes(state)
    )
  ) {
    return "failed";
  }

  const callbackCode = Number(body?.code);
  if (Number.isFinite(callbackCode)) {
    if (callbackCode === 200) return "completed";
    if (callbackCode >= 400) return "failed";
  }

  return "processing";
}

export function getKieVideoCallbackCode(body: any) {
  const value =
    body?.data?.code ??
    body?.data?.errorCode ??
    body?.data?.failCode ??
    body?.code;
  return value === null || value === undefined ? "" : String(value);
}
