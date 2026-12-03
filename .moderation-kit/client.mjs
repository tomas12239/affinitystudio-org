/** Server-side only. Never put a site API key in browser code or NEXT_PUBLIC_*.
 * This SDK only obtains decisions. The caller owns charging, generation and delivery.
 */
export class ModerationError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export class ModerationClient {
  constructor({ baseUrl, apiKey, fetcher = fetch, timeoutMs = 10000 }) {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
      throw new ModerationError('invalid_moderation_origin');
    }
    if (!apiKey || !Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) {
      throw new ModerationError('invalid_client_configuration');
    }
    this.baseUrl = url.origin;
    this.apiKey = apiKey;
    // Workers' native fetch rejects a ModerationClient receiver (Illegal invocation).
    // Invoke the captured function directly instead of as an instance method.
    this.fetcher = (...args) => fetcher(...args);
    this.timeoutMs = timeoutMs;
  }

  async request(path, body, idempotencyKey) {
    if (body !== undefined && (typeof idempotencyKey !== 'string' || !idempotencyKey || idempotencyKey.length > 255)) {
      throw new ModerationError('idempotency_key_required');
    }
    let response;
    try {
      response = await this.fetcher(this.baseUrl + path, {
        method: body === undefined ? 'GET' : 'POST',
        // Workers supports manual, not error. Never forward credentials to redirects.
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...(body !== undefined ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      // A timed-out POST may have been accepted. Persist and reuse the SAME key/body.
      throw new ModerationError('moderation_transport_unknown');
    }
    if (response.status >= 300 && response.status < 400) {
      throw new ModerationError('moderation_redirect_rejected', response.status);
    }
    let data;
    try { data = await response.json(); }
    catch { throw new ModerationError('invalid_moderation_response', response.status); }
    if (!response.ok) {
      const code = typeof data?.error === 'string' && /^[a-z0-9_]{1,100}$/.test(data.error)
        ? data.error : 'moderation_http_error';
      throw new ModerationError(code, response.status);
    }
    return data;
  }

  async submit(body, idempotencyKey) {
    const result = validateDecision(await this.request('/v1/moderations', body, idempotencyKey));
    if (result.business_request_id !== body.business_request_id ||
        (body.stage === 'output' && (result.output_id !== body.output_id || result.output_revision !== body.output_revision))) {
      throw new ModerationError('moderation_identity_mismatch');
    }
    return result;
  }

  async get(id) {
    if (!/^mod_[a-zA-Z0-9_-]+$/.test(id)) throw new ModerationError('invalid_moderation_id');
    const result = validateDecision(await this.request(`/v1/moderations/${encodeURIComponent(id)}`));
    if (result.id !== id) throw new ModerationError('moderation_identity_mismatch');
    return result;
  }

  reportOutcome(event, idempotencyKey) {
    return this.request('/v1/business-outcomes', event, idempotencyKey);
  }
}

function validateDecision(data) {
  if (!data || typeof data.id !== 'string' || typeof data.business_request_id !== 'string' ||
      !data.policy || !Number.isInteger(data.policy.version) || !Array.isArray(data.reason_codes) ||
      !Array.isArray(data.items) || ![null, 'allow', 'block', 'error'].includes(data.decision)) {
    throw new ModerationError('invalid_moderation_response');
  }
  const pending = ['queued', 'processing'].includes(data.status);
  if ((data.decision === null && !pending) || (data.decision !== null && pending) ||
      (['allow', 'block'].includes(data.decision) && data.status !== 'completed') ||
      (data.decision === 'error' && !['failed', 'expired'].includes(data.status))) {
    throw new ModerationError('invalid_moderation_response');
  }
  return data;
}

/** Stable per-site identity, NOT a global user tracker. Keep the secret stable.
 * Rotating this secret intentionally breaks distinct-user continuity.
 */
export async function siteUserRef(siteId, userId, secret) {
  if (!siteId || !userId || typeof secret !== 'string' || secret.length < 32) {
    throw new ModerationError('invalid_user_reference_configuration');
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(JSON.stringify([siteId, userId])));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
}
