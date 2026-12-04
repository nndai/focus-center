import { getTodayDateStr } from "@/lib/date";

const AUTH_MAX_ATTEMPTS = 5;
const AUTH_WINDOW_MS = 15 * 60 * 1000; // 15 phút

interface AuthAttemptEntry {
  count: number;
  resetAt: number;
}

interface GuestQuotaEntry {
  date: string;
  count: number;
}

const authAttempts = new Map<string, AuthAttemptEntry>();
const guestIpQuota = new Map<string, GuestQuotaEntry>();
let guestGlobalQuota: GuestQuotaEntry = { date: "", count: 0 };

/**
 * Extracts the client IP address, prioritizing trusted tunnel/proxy headers such as `cf-connecting-ip`.
 */
export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }

  return "local-client";
}

function pruneExpiredAuthAttempts(now: number): void {
  if (authAttempts.size < 500) return;
  for (const [key, entry] of authAttempts.entries()) {
    if (entry.resetAt <= now) {
      authAttempts.delete(key);
    }
  }
}

/**
 * Checks whether an IP is currently allowed to attempt owner login.
 */
export function checkAuthRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };

  if (entry.resetAt <= now) {
    authAttempts.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= AUTH_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Records a failed owner login attempt for the given IP.
 */
export function recordAuthFailure(ip: string): void {
  const now = Date.now();
  pruneExpiredAuthAttempts(now);
  const existing = authAttempts.get(ip);
  if (!existing || existing.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    return;
  }
  existing.count += 1;
  authAttempts.set(ip, existing);
}

/**
 * Clears failed login attempts for an IP after a successful login.
 */
export function clearAuthFailures(ip: string): void {
  authAttempts.delete(ip);
}

function readPositiveIntEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * Returns remaining daily guest AI messages for an IP, bounded by both per-IP and server-wide limits.
 */
export function getGuestRemaining(ip: string): number {
  const today = getTodayDateStr();
  const perIpLimit = readPositiveIntEnv("GUEST_AI_DAILY_LIMIT", 5);
  const globalLimit = readPositiveIntEnv("GUEST_AI_GLOBAL_DAILY_LIMIT", 50);

  const ipEntry = guestIpQuota.get(ip);
  const ipRemaining =
    !ipEntry || ipEntry.date !== today
      ? perIpLimit
      : Math.max(0, perIpLimit - ipEntry.count);

  const globalRemaining =
    guestGlobalQuota.date !== today
      ? globalLimit
      : Math.max(0, globalLimit - guestGlobalQuota.count);

  return Math.min(ipRemaining, globalRemaining);
}

/**
 * Consumes one guest AI quota unit for the IP and server-wide counter, returning remaining messages.
 */
export function consumeGuestQuota(ip: string): number {
  const today = getTodayDateStr();
  const perIpLimit = readPositiveIntEnv("GUEST_AI_DAILY_LIMIT", 5);
  const globalLimit = readPositiveIntEnv("GUEST_AI_GLOBAL_DAILY_LIMIT", 50);

  if (guestIpQuota.size > 2000) {
    for (const [k, v] of guestIpQuota.entries()) {
      if (v.date !== today) guestIpQuota.delete(k);
    }
  }

  const ipEntry = guestIpQuota.get(ip);
  if (!ipEntry || ipEntry.date !== today) {
    guestIpQuota.set(ip, { date: today, count: 1 });
  } else {
    ipEntry.count += 1;
    guestIpQuota.set(ip, ipEntry);
  }

  if (guestGlobalQuota.date !== today) {
    guestGlobalQuota = { date: today, count: 1 };
  } else {
    guestGlobalQuota.count += 1;
  }

  const ipRemaining = Math.max(0, perIpLimit - (guestIpQuota.get(ip)?.count ?? 0));
  const globalRemaining = Math.max(0, globalLimit - guestGlobalQuota.count);
  return Math.min(ipRemaining, globalRemaining);
}

/**
 * Resets in-memory rate-limit counters (intended for unit tests).
 */
export function __resetRateLimitsForTests(): void {
  authAttempts.clear();
  guestIpQuota.clear();
  guestGlobalQuota = { date: "", count: 0 };
}
