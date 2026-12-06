import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/lib/logger";

describe("structured logger", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("emits single-line JSON in json mode and redacts sensitive fields", () => {
    vi.stubEnv("LOG_FORMAT", "json");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    logger.info("auth", "login_attempt", {
      ip: "1.2.3.4",
      password: "secret-password",
      token: "owner.123.abc",
      nested: {
        apiKey: "sk-12345",
        content: "private message",
      },
    });

    expect(logSpy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(logSpy.mock.calls[0][0]));
    expect(parsed.level).toBe("info");
    expect(parsed.scope).toBe("auth");
    expect(parsed.msg).toBe("login_attempt");
    expect(parsed.ip).toBe("1.2.3.4");
    expect(parsed.password).toBe("[REDACTED]");
    expect(parsed.token).toBe("[REDACTED]");
    expect(parsed.nested.apiKey).toBe("[REDACTED]");
    expect(parsed.nested.content).toBe("[REDACTED]");
  });

  it("respects LOG_LEVEL filtering and routes errors to console.error", () => {
    vi.stubEnv("LOG_FORMAT", "pretty");
    vi.stubEnv("LOG_LEVEL", "warn");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    logger.info("api", "ignored_info");
    logger.warn("api", "kept_warn", { status: 429 });
    logger.error("api", "kept_error", { status: 500 });

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0][0])).toContain("WARN [api] kept_warn");
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain("ERROR [api] kept_error");
  });
});
