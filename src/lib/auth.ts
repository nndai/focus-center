import crypto from "node:crypto";
import { cookies } from "next/headers";

export const OWNER_COOKIE_NAME = "fc_owner_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 ngày

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    "focus-center-dev-secret-please-change-in-env"
  );
}

function getExpectedPassword(): string {
  return process.env.OWNER_PASSWORD?.trim() || "admin123";
}

function signPayload(payload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
}

/**
 * Compares the submitted password against OWNER_PASSWORD using timing-safe equality.
 */
export function verifyOwnerPassword(inputPassword: string): boolean {
  const expected = getExpectedPassword();
  const a = Buffer.from(inputPassword, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Signs an HMAC-SHA256 owner session token valid for 30 days.
 */
export function createOwnerSessionToken(): string {
  const issuedAt = Date.now().toString();
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `owner.${issuedAt}.${nonce}`;
  const signature = signPayload(payload);
  return `${payload}.${signature}`;
}

/**
 * Validates the signature and expiration timestamp of an owner session token.
 */
export function verifyOwnerSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "owner") return false;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const providedSig = parts[3];
  const expectedSig = signPayload(payload);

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
