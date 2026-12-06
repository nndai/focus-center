import { describe, expect, it } from "vitest";
import {
  addDays,
  getMonthCalendarGrid,
  getWeekRange,
  getYearProgress,
  isLeapYear,
} from "@/lib/date";
import { parseYoutubeSearchHtml, parseYoutubeUrl } from "@/lib/youtube";

describe("Date helpers", () => {
  it("computes Monday-Sunday week range accurately", () => {
    // 2026-12-03 is Thursday
    const week = getWeekRange("2026-12-03");
    expect(week).toHaveLength(7);
    expect(week[0]).toBe("2026-11-30"); // Monday
    expect(week[3]).toBe("2026-12-03"); // Thursday
    expect(week[6]).toBe("2026-12-06"); // Sunday
  });

  it("handles Sunday correctly inside getWeekRange", () => {
    const week = getWeekRange("2026-12-06");
    expect(week[0]).toBe("2026-11-30");
    expect(week[6]).toBe("2026-12-06");
  });

  it("generates 42-cell Monday-first month calendar grid including Dec 31", () => {
    const grid = getMonthCalendarGrid(2026, 12);
    expect(grid).toHaveLength(42);
    expect(grid[0].dateStr).toBe("2026-11-30"); // Monday
    const decDays = grid.filter((c) => c.inCurrentMonth);
    expect(decDays).toHaveLength(31);
    expect(decDays[0].dateStr).toBe("2026-12-01");
    expect(decDays[30].dateStr).toBe("2026-12-31");
  });

  it("handles leap year and year progress bounds", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    const pct = getYearProgress(new Date("2026-07-02T12:00:00+07:00"));
    expect(pct).toBeGreaterThan(49);
    expect(pct).toBeLessThan(51);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("YouTube URL parser", () => {
  it("parses standard watch, short youtu.be, live, shorts, and embed URLs", () => {
    expect(
      parseYoutubeUrl("https://www.youtube.com/watch?v=jfKfPfyJRdk")?.videoId
    ).toBe("jfKfPfyJRdk");
    expect(parseYoutubeUrl("https://youtu.be/4xDzrJKXOOY?t=30")?.videoId).toBe(
      "4xDzrJKXOOY"
    );
    expect(
      parseYoutubeUrl("https://www.youtube.com/live/5qap5aO4i9A")?.videoId
    ).toBe("5qap5aO4i9A");
    expect(
      parseYoutubeUrl("https://youtube.com/shorts/abcdefghijk")?.videoId
    ).toBe("abcdefghijk");
    expect(
      parseYoutubeUrl("https://www.youtube.com/embed/jfKfPfyJRdk")?.videoId
    ).toBe("jfKfPfyJRdk");
  });

  it("preserves playlist list param when present", () => {
    const parsed = parseYoutubeUrl(
      "https://www.youtube.com/watch?v=jfKfPfyJRdk&list=PL12345"
    );
    expect(parsed?.listId).toBe("PL12345");
    expect(parsed?.embedUrl).toContain("list=PL12345");
  });

  it("returns null for invalid URLs", () => {
    expect(parseYoutubeUrl("")).toBeNull();
    expect(parseYoutubeUrl("https://example.com/video")).toBeNull();
    expect(parseYoutubeUrl("not a url")).toBeNull();
  });

  it("extracts real video results from YouTube search HTML", () => {
    const sampleHtml = `<script>var ytInitialData = {"contents":{"twoColumnSearchResultsRenderer":{"primaryContents":{"sectionListRenderer":{"contents":[{"itemSectionRenderer":{"contents":[{"videoRenderer":{"videoId":"jfKfPfyJRdk","title":{"runs":[{"text":"lofi hip hop radio"}]},"ownerText":{"runs":[{"text":"Lofi Girl"}]},"lengthText":{"simpleText":"LIVE"}}},{"videoRenderer":{"videoId":"4xDzrJKXOOY","title":{"runs":[{"text":"synthwave radio"}]},"ownerText":{"runs":[{"text":"Lofi Girl"}]},"lengthText":{"simpleText":"3:45"}}}]}}]}}}}};</script>`;
    const results = parseYoutubeSearchHtml(sampleHtml, 5);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      videoId: "jfKfPfyJRdk",
      title: "lofi hip hop radio",
      channel: "Lofi Girl",
      duration: "LIVE",
      url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    });
    expect(results[1].videoId).toBe("4xDzrJKXOOY");
  });
});
