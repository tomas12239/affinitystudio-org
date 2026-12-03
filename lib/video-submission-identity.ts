/** Stored with the existing task, independently of the moderation switch. */
export function videoSubmissionIdentity(request: { headers: Headers; nextUrl: { pathname: string } }) {
  const requestId = request.headers.get("x-generation-request-id") || "";
  const endpoint = request.nextUrl.pathname.replace(/\/$/, "");
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId) ||
      !/^\/api\/(?:generate-video|agnes-video\/generate)$/.test(endpoint)) return undefined;
  return { requestId, endpoint };
}
