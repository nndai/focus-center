import { describe, expect, it } from "vitest";
import { getToolStatusLabel } from "@/lib/ai/tools";
import { formatDisplayDate, getGreetingByHour } from "@/lib/date";
import {
  DEFAULT_LOCALE,
  getMessages,
  normalizeLocale,
} from "@/lib/i18n";

describe("i18n package", () => {
  it("defaults to English and normalizes unknown locales safely", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(normalizeLocale(undefined)).toBe("en");
    expect(normalizeLocale(null)).toBe("en");
    expect(normalizeLocale("fr")).toBe("en");
    expect(normalizeLocale("vi")).toBe("vi");
  });

  it("provides matching section keys for en and vi dictionaries", () => {
    const en = getMessages("en");
    const vi = getMessages("vi");
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    expect(en.tasks.title).toBe("TASKS");
    expect(vi.tasks.title).toBe("NHIỆM VỤ");
    expect(en.calendar.weekdays).toHaveLength(7);
    expect(vi.calendar.weekdays).toHaveLength(7);
  });

  it("formats display dates and greetings per locale", () => {
    const sample = new Date("2026-12-04T09:30:00+07:00");
    expect(formatDisplayDate(sample, "en")).toBe("Friday, December 04, 2026");
    expect(formatDisplayDate(sample, "vi")).toBe("Thứ Sáu, 04 Tháng 12, 2026");

    expect(getGreetingByHour(9, "en").text).toBe("Good morning");
    expect(getGreetingByHour(9, "vi").text).toBe("Chào buổi sáng");
  });

  it("returns localized AI tool status labels", () => {
    expect(getToolStatusLabel("tasks", { action: "create" }, "en")).toBe(
      "Creating tasks"
    );
    expect(getToolStatusLabel("tasks", { action: "create" }, "vi")).toBe(
      "Đang tạo nhiệm vụ"
    );
  });
});
