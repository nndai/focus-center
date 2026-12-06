import { describe, expect, it } from "vitest";
import { getTodayDateStr } from "@/lib/date";
import { getFallbackSlogan } from "@/lib/slogan";

describe("dayResetHour logical date rollover", () => {
  it("keeps previous logical date before dayResetHour and rolls over at dayResetHour", () => {
    const beforeReset = new Date("2026-12-05T02:59:59+07:00");
    const atReset = new Date("2026-12-05T03:00:00+07:00");

    expect(getTodayDateStr(beforeReset, 3)).toBe("2026-12-04");
    expect(getTodayDateStr(atReset, 3)).toBe("2026-12-05");
  });

  it("uses standard midnight rollover when dayResetHour is 0", () => {
    const afterMidnight = new Date("2026-12-05T00:05:00+07:00");
    expect(getTodayDateStr(afterMidnight, 0)).toBe("2026-12-05");
  });
});

describe("daily slogan fallback", () => {
  it("returns deterministic non-empty bilingual slogans by date", () => {
    const s1 = getFallbackSlogan("2026-12-04");
    const s2 = getFallbackSlogan("2026-12-04");
    const s3 = getFallbackSlogan("2026-12-05");

    expect(s1).toEqual(s2);
    expect(s1.en.length).toBeGreaterThan(5);
    expect(s1.vi.length).toBeGreaterThan(5);
    expect(s1.source).toBe("fallback");
    expect(s1.en).not.toBe(s3.en);
  });
});
