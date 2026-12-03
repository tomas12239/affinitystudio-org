interface DailyLimitRecord {
  count: number;
  expiresAt: number;
}

interface KvNamespace {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
}

export interface DailyLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
}

async function getKv(): Promise<KvNamespace | null> {
  const directBinding =
    (process.env as unknown as { VERIFICATION_CODES?: KvNamespace })
      .VERIFICATION_CODES ||
    (globalThis as unknown as { VERIFICATION_CODES?: KvNamespace })
      .VERIFICATION_CODES;

  if (
    directBinding &&
    typeof directBinding.get === "function" &&
    typeof directBinding.put === "function"
  ) {
    return directBinding;
  }

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = getCloudflareContext();
    const binding = (
      env as unknown as { VERIFICATION_CODES?: KvNamespace }
    ).VERIFICATION_CODES;

    return binding &&
      typeof binding.get === "function" &&
      typeof binding.put === "function"
      ? binding
      : null;
  } catch {
    return null;
  }
}

function getMemoryStore(): Map<string, DailyLimitRecord> {
  const globalStore = globalThis as typeof globalThis & {
    __freeToolDailyLimitStore?: Map<string, DailyLimitRecord>;
  };

  if (!globalStore.__freeToolDailyLimitStore) {
    globalStore.__freeToolDailyLimitStore = new Map();
  }

  return globalStore.__freeToolDailyLimitStore;
}

function getUtcDay(now: Date): {
  date: string;
  expiresAt: number;
  ttlSeconds: number;
} {
  const date = now.toISOString().slice(0, 10);
  const expiresAt = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );

  return {
    date,
    expiresAt,
    ttlSeconds: Math.max(60, Math.ceil((expiresAt - now.getTime()) / 1000)),
  };
}

async function hashIp(ip: string): Promise<string> {
  const bytes = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function consumeDailyLimit(
  ip: string,
  storePrefix: string,
  dailyLimit: number,
  now = new Date()
): Promise<DailyLimitResult> {
  const { date, expiresAt, ttlSeconds } = getUtcDay(now);
  const ipHash = await hashIp(ip);
  const key = `${storePrefix}:${date}:${ipHash}`;
  const kv = await getKv();
  const memoryStore = getMemoryStore();
  const memoryRecord = memoryStore.get(key);
  let count =
    memoryRecord && memoryRecord.expiresAt > now.getTime()
      ? memoryRecord.count
      : 0;

  if (kv) {
    const stored = await kv.get(key);
    if (stored) {
      const kvRecord = JSON.parse(stored) as DailyLimitRecord;
      count = Math.max(count, kvRecord.count);
    }
    count = Math.max(count, memoryStore.get(key)?.count || 0);
  } else if (memoryRecord && memoryRecord.expiresAt <= now.getTime()) {
    memoryStore.delete(key);
  }

  if (count >= dailyLimit) {
    return { allowed: false, limit: dailyLimit, remaining: 0 };
  }

  const nextRecord = { count: count + 1, expiresAt };
  memoryStore.set(key, nextRecord);

  if (kv) {
    await kv.put(key, JSON.stringify(nextRecord), {
      expirationTtl: ttlSeconds,
    });
  }

  return {
    allowed: true,
    limit: dailyLimit,
    remaining: dailyLimit - nextRecord.count,
  };
}

async function checkDailyLimit(
  ip: string,
  storePrefix: string,
  dailyLimit: number,
  now = new Date()
): Promise<DailyLimitResult> {
  const { date } = getUtcDay(now);
  const ipHash = await hashIp(ip);
  const key = `${storePrefix}:${date}:${ipHash}`;
  const kv = await getKv();
  const memoryStore = getMemoryStore();
  const memoryRecord = memoryStore.get(key);
  let count =
    memoryRecord && memoryRecord.expiresAt > now.getTime()
      ? memoryRecord.count
      : 0;

  if (kv) {
    const stored = await kv.get(key);
    if (stored) {
      const kvRecord = JSON.parse(stored) as DailyLimitRecord;
      count = Math.max(count, kvRecord.count);
    }
  } else if (memoryRecord && memoryRecord.expiresAt <= now.getTime()) {
    memoryStore.delete(key);
  }

  return {
    allowed: count < dailyLimit,
    limit: dailyLimit,
    remaining: Math.max(0, dailyLimit - count),
  };
}

export function consumeFreeImageDailyLimit(
  ip: string,
  now = new Date()
): Promise<DailyLimitResult> {
  return consumeDailyLimit(ip, "free-image-daily-limit", 10, now);
}

export function consumeFreeVideoDailyLimit(
  ip: string,
  now = new Date()
): Promise<DailyLimitResult> {
  return consumeDailyLimit(ip, "free-video-daily-limit", 10, now);
}

const FREE_MUSIC_DAILY_LIMIT = 2;
const FREE_MUSIC_LIMIT_PREFIX = "free-music-daily-limit";

export function checkFreeMusicDailyLimit(
  ip: string,
  now = new Date()
): Promise<DailyLimitResult> {
  return checkDailyLimit(
    ip,
    FREE_MUSIC_LIMIT_PREFIX,
    FREE_MUSIC_DAILY_LIMIT,
    now
  );
}

export function consumeFreeMusicDailyLimit(
  ip: string,
  now = new Date()
): Promise<DailyLimitResult> {
  return consumeDailyLimit(
    ip,
    FREE_MUSIC_LIMIT_PREFIX,
    FREE_MUSIC_DAILY_LIMIT,
    now
  );
}
