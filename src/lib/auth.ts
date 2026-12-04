import crypto from "node:crypto";
import { cookies } from "next/headers";

export const OWNER_COOKIE_NAME = "fc_owner_session";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 ngày
const CLOCK_SKEW_TOLERANCE_MS = 60_000;

const PLACEHOLDER_SECRETS = new Set([
  "change-me-strong-password",
  "change-me-random-32-char-secret-key",
  "focus-center-dev-secret-please-change-in-env",
  "admin123",
]);

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function getSessionSecret(): string | null {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    if (isProduction() && (PLACEHOLDER_SECRETS.has(configured) || configured.length < 16)) {
      return null;
    }
    return configured;
  }
  if (isProduction()) return null;
  return "focus-center-dev-secret-please-change-in-env";
}

function getExpectedPassword(): string | null {
  const configured = process.env.OWNER_PASSWORD?.trim();
  if (configured) {
    if (isProduction() && PLACEHOLDER_SECRETS.has(configured)) {
      return null;
    }
    return configured;
  }
  if (isProduction()) return null;
  return "admin123";
}

function signPayload(payload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");
}

/**
 * Compares the submitted password against OWNER_PASSWORD using timing-safe equality.
 * Fails closed in production if OWNER_PASSWORD is missing or still a placeholder.
 */
export function verifyOwnerPassword(inputPassword: string): boolean {
  const expected = getExpectedPassword();
  if (!expected) return false;
  const a = Buffer.from(inputPassword, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Signs an HMAC-SHA256 owner session token valid for 30 days.
 */
export function createOwnerSessionToken(): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET is not safely configured for production.");
  }
  const issuedAt = Date.now().toString();
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `owner.${issuedAt}.${nonce}`;
  const signature = signPayload(payload, secret);
  return `${payload}.${signature}`;
}

/**
 * Validates the signature and server-side expiration timestamp of an owner session token.
 */
export function verifyOwnerSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const secret = getSessionSecret();
  if (!secret) return false;

  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "owner") return false;

  const issuedAt = Number(parts[1]);
  const now = Date.now();
  if (
    !Number.isFinite(issuedAt) ||
    issuedAt <= 0 ||
    issuedAt > now + CLOCK_SKEW_TOLERANCE_MS ||
    now - issuedAt > SESSION_MAX_AGE_SEC * 1000
  ) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const providedSig = parts[3];
  const expectedSig = signPayload(payload, secret);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Checks whether the current Next.js request carries a valid owner session cookie.
 */
export async function isOwnerSession(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(OWNER_COOKIE_NAME)?.value;
  return verifyOwnerSessionToken(token);
}

export function getOwnerCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  };
}
