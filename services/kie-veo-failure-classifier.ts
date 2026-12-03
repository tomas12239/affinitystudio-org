export type KieVeoFailureClass =
  | "safety_blocked"
  | "audio_generation_failed"
  | "transient_500"
  | "transient_provider_failure"
  | "validation_failed"
  | "non_transient_failure";

const TRANSIENT_CODES = new Set([408, 429, 455]);

const SAFETY_FAILURE_PATTERN =
  /prominent public figure|safety filter|safety policy|content policy|content moderation|moderation|nsfw|flagged by safety|request blocked.*(?:safety|public figure)/i;

const AUDIO_GENERATION_FAILURE_PATTERN =
  /(?:unable|failed|failure|could not|couldn't|cannot|can't).*generate audio|audio generation (?:failed|failure|error)|unable to create audio/i;

const VALIDATION_FAILURE_PATTERN =
  /invalid duration|invalid parameter|validation failed|bad request|unsupported (?:parameter|resolution|duration|format)|missing required|required (?:field|parameter)/i;

const TRANSIENT_FAILURE_PATTERN =
  /internal.?error|internal.?server.?error|try.?again.?later|temporar|timeout|timed.?out|unavailable|bad.?gateway|gateway.?timeout|rate.?limit|too.?many.?requests|failed.?to.?enqueue.?generation|provider.?overload|server.?overload|service.?overload|over.?capacity|capacity.?exceeded|server.?busy|service.?busy|queue.?full|resource.?exhausted/i;

const TRANSIENT_NETWORK_FAILURE_PATTERN =
  /fetch.?failed|network.?error|network.?request.?failed|socket.?hang.?up|connection.?(?:reset|closed|refused|terminated)|econnreset|econnrefused|econnaborted|etimedout|enotfound|eai_again|und_err_(?:connect_timeout|headers_timeout|socket)|\bepipe\b|\bdns\b.*(?:fail|error|timeout)|aborterror|operation.?was.?aborted/i;

function isTransientServerCode(code: number) {
  // KIE 501 is an explicit capability/implementation failure. Other 5xx
  // responses, including Cloudflare 520-524, are treated as temporary.
  return code >= 500 && code <= 599 && code !== 501;
}

export function classifyKieVeoFailure(
  code: unknown,
  message: string
): KieVeoFailureClass {
  const normalizedMessage = String(message || "");
  const numericCode = Number(code);
  const searchableFailure = `${String(code || "")} ${normalizedMessage}`;

  if (SAFETY_FAILURE_PATTERN.test(normalizedMessage)) {
    return "safety_blocked";
  }

  if (AUDIO_GENERATION_FAILURE_PATTERN.test(normalizedMessage)) {
    return "audio_generation_failed";
  }

  // KIE 501 is a terminal provider/capability failure. Never spend the retry
  // budget on it or leave the local task waiting for another callback.
  if (numericCode === 501) {
    return "non_transient_failure";
  }

  // Kie can report a terminal generation timeout with code 400. Preserve
  // explicit validation errors and the safety/audio classifications above.
  if (numericCode === 400 && !VALIDATION_FAILURE_PATTERN.test(normalizedMessage) &&
      /\b(?:timeout|timed out)\b/i.test(normalizedMessage.replace(/_/g, " "))) {
    return "transient_provider_failure";
  }

  if (
    VALIDATION_FAILURE_PATTERN.test(normalizedMessage) ||
    (Number.isFinite(numericCode) && numericCode >= 400 && numericCode < 500 && !TRANSIENT_CODES.has(numericCode))
  ) {
    return "validation_failed";
  }

  if (
    numericCode === 500 ||
    (/internal error|internal server error|try again later/i.test(searchableFailure) && !Number.isFinite(numericCode))
  ) {
    return "transient_500";
  }

  if (
    TRANSIENT_CODES.has(numericCode) ||
    (Number.isFinite(numericCode) && isTransientServerCode(numericCode)) ||
    TRANSIENT_FAILURE_PATTERN.test(searchableFailure) ||
    TRANSIENT_NETWORK_FAILURE_PATTERN.test(searchableFailure)
  ) {
    return "transient_provider_failure";
  }

  return "non_transient_failure";
}

export function isTransientKieVeoFailureClass(failureClass: KieVeoFailureClass) {
  return failureClass === "transient_500" || failureClass === "transient_provider_failure";
}

export function isTransientKieVeoFailure(code: unknown, message: string) {
  return isTransientKieVeoFailureClass(classifyKieVeoFailure(code, message));
}

export function shouldFallbackKieVeoFailure(failureClass: KieVeoFailureClass) {
  return failureClass === "audio_generation_failed" || isTransientKieVeoFailureClass(failureClass);
}

export function isNewerActiveKieVeoRetry(
  task: {
    status?: string;
    apiFamily?: string;
    fallbackStatus?: string;
    activeExternalTaskId?: string | null;
    activeAttemptNo?: number;
    veoRetryClaimedAt?: string | null;
  },
  failedExternalTaskId: string,
  _fallbackAttemptNo: number
) {
  if (
    task.status !== "processing" ||
    !["kie_veo31", "kie_jobs_seedance"].includes(task.apiFamily || "") ||
    (task.fallbackStatus && task.fallbackStatus !== "none")
  ) {
    return false;
  }

  const activeAttemptNo = task.activeAttemptNo || 0;
  if (activeAttemptNo < 1) return false;

  const activeTaskChanged =
    Boolean(task.activeExternalTaskId) &&
    task.activeExternalTaskId !== failedExternalTaskId;
  const retryClaimInFlight = Boolean(task.veoRetryClaimedAt);
  return activeTaskChanged || retryClaimInFlight;
}
