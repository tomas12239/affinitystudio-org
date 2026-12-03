export const REDDIT_REWARD_CREDITS = 20;

const REDDIT_POST_PATHS = [
  /^\/r\/[^/]+\/comments\/[a-z0-9]+(?:\/[^?#]*)?$/i,
  /^\/comments\/[a-z0-9]+(?:\/[^?#]*)?$/i,
  /^\/gallery\/[a-z0-9]+\/?$/i,
  /^\/r\/[^/]+\/s\/[a-z0-9]+\/?$/i,
];

export function normalizeRedditPostUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 2_048 || /[\u0000-\u001f\u007f]/.test(raw)) {
    return null;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;

    const hostname = url.hostname.toLowerCase();
    const isRedditHost =
      hostname === "reddit.com" || hostname.endsWith(".reddit.com");
    const isShortHost = hostname === "redd.it" || hostname === "www.redd.it";
    const validPath = isShortHost
      ? /^\/[a-z0-9]+\/?$/i.test(url.pathname)
      : REDDIT_POST_PATHS.some((pattern) => pattern.test(url.pathname));

    if ((!isRedditHost && !isShortHost) || !validPath) return null;

    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeCreationShareUrl(
  value: unknown,
  expectedOrigin: string,
): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 2_048 || /[\u0000-\u001f\u007f]/.test(raw)) {
    return null;
  }

  try {
    const url = new URL(raw);
    const origin = new URL(expectedOrigin).origin;
    if (
      url.protocol !== "https:" ||
      url.origin !== origin ||
      url.username ||
      url.password ||
      !/^\/s\/[A-Za-z0-9_-]{6,100}\/?$/.test(url.pathname)
    ) {
      return null;
    }
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
