import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_MAX_AGE_SEC,
  createOwnerSessionToken,
  verifyOwnerPassword,
  verifyOwnerSessionToken,
} from "@/lib/auth";
import {
  __resetRateLimitsForTests,
  checkAuthRateLimit,
  clearAuthFailures,
  consumeGuestQuota,
  getClientIp,
  getGuestRemaining,
  recordAuthFailure,
} from "@/lib/rate-limit";

describe("auth security", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("verifies valid session token and rejects expired or tampered tokens", () => {
    vi.stubEnv("SESSION_SECRET", "super-strong-test-secret-key-32-chars!!");
    const token = createOwnerSessionToken();
    expect(verifyOwnerSessionToken(token)).toBe(true);

    // Tampered signature
    expect(verifyOwnerSessionToken(`${token}x`)).toBe(false);

    // Expired token (> 30 days)
    const oldIssuedAt = Date.now() - (SESSION_MAX_AGE_SEC + 60) * 1000;
    const payload = `owner.${oldIssuedAt}.abcdef123456`;
    const sig = crypto
      .createHmac("sha256", "super-strong-test-secret-key-32-chars!!")
      .update(payload)
      .digest("hex");
    expect(verifyOwnerSessionToken(`${payload}.${sig}`)).toBe(false);
  });

  it("fails closed in production when OWNER_PASSWORD or SESSION_SECRET are missing or placeholder", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_PASSWORD", "change-me-strong-password");
    vi.stubEnv("SESSION_SECRET", "change-me-random-32-char-secret-key");

    expect(verifyOwnerPassword("change-me-strong-password")).toBe(false);
    expect(verifyOwnerPassword("admin123")).toBe(false);
    expect(() => createOwnerSessionToken()).toThrow();
  });

  it("accepts strong credentials in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_PASSWORD", "MyRealStr0ngP@ssword!");
    vi.stubEnv("SESSION_SECRET", "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6");

    expect(verifyOwnerPassword("MyRealStr0ngP@ssword!")).toBe(true);
    expect(verifyOwnerPassword("wrong")).toBe(false);

    const token = createOwnerSessionToken();
    expect(verifyOwnerSessionToken(token)).toBe(true);
  });
});

describe("rate-limit and tunnel IP detection", () => {
  afterEach(() => {
    __resetRateLimitsForTests();
    vi.unstubAllEnvs();
  });

  it("prioritizes cf-connecting-ip over x-forwarded-for", () => {
    const req = new Request("https://example.com", {
      headers: {
        "cf-connecting-ip": "203.0.113.9",
        "x-real-ip": "10.0.0.2",
        "x-forwarded-for": "198.51.100.1, 10.0.0.2",
      },
    });
    expect(getClientIp(req)).toBe("203.0.113.9");
  });

  it("blocks IP after 5 failed auth attempts and resets on success", () => {
    const ip = "203.0.113.50";
    for (let i = 0; i < 5; i++) {
      expect(checkAuthRateLimit(ip).allowed).toBe(true);
      recordAuthFailure(ip);
    }

    const blocked = checkAuthRateLimit(ip);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    clearAuthFailures(ip);
    expect(checkAuthRateLimit(ip).allowed).toBe(true);
  });

  it("enforces both per-IP and global daily guest AI quotas", () => {
    vi.stubEnv("GUEST_AI_DAILY_LIMIT", "3");
    vi.stubEnv("GUEST_AI_GLOBAL_DAILY_LIMIT", "4");

    expect(getGuestRemaining("1.1.1.1")).toBe(3);
    expect(consumeGuestQuota("1.1.1.1")).toBe(2);
    expect(consumeGuestQuota("1.1.1.1")).toBe(1);
    expect(consumeGuestQuota("1.1.1.1")).toBe(0);
    expect(getGuestRemaining("1.1.1.1")).toBe(0);

    // Different IP still bounded by remaining global quota (1 left)
    expect(getGuestRemaining("2.2.2.2")).toBe(1);
    expect(consumeGuestQuota("2.2.2.2")).toBe(0);
    expect(getGuestRemaining("3.3.3.3")).toBe(0);
  });
});
