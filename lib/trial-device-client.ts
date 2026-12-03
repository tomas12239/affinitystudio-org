"use client";

let pendingRequest: Promise<boolean> | null = null;

export function ensureTrialDeviceCookie() {
  if (pendingRequest) return pendingRequest;
  pendingRequest = fetch("/api/trial-device", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
  })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => { pendingRequest = null; });
  return pendingRequest;
}
