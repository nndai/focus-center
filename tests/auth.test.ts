import { afterEach, describe, expect, it } from "vitest";
import {
  createOwnerSessionToken,
  verifyOwnerPassword,
  verifyOwnerSessionToken,
} from "@/lib/auth";

describe("Owner Auth helpers", () => {
  const originalPassword = process.env.OWNER_PASSWORD;
  const originalSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    if (originalPassword === undefined) delete process.env.OWNER_PASSWORD;
    else process.env.OWNER_PASSWORD = originalPassword;

    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  });

  it("verifies owner password accurately", () => {
    process.env.OWNER_PASSWORD = "super-secret-pass";
    expect(verifyOwnerPassword("super-secret-pass")).toBe(true);
    expect(verifyOwnerPassword("wrong-pass")).toBe(false);
    expect(verifyOwnerPassword("super-secret-pas")).toBe(false);
  });

  it("creates and verifies signed owner session tokens", () => {
    process.env.SESSION_SECRET = "test-session-secret-key-123456";
    const token = createOwnerSessionToken();
    expect(verifyOwnerSessionToken(token)).toBe(true);
  });

  it("rejects tampered or malformed tokens", () => {
    process.env.SESSION_SECRET = "test-session-secret-key-123456";
    const token = createOwnerSessionToken();
    const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

    expect(verifyOwnerSessionToken(tampered)).toBe(false);
    expect(verifyOwnerSessionToken(undefined)).toBe(false);
    expect(verifyOwnerSessionToken("guest.123.abc.def")).toBe(false);
    expect(verifyOwnerSessionToken("invalid-token")).toBe(false);
  });
});
