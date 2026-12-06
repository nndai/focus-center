import OpenAI from "openai";
import { addDays } from "@/lib/date";
import { logger } from "@/lib/logger";
import { getAppConfig, getSetting, setSetting } from "@/lib/settings";

export interface DailySlogan {
  date: string;
  en: string;
  vi: string;
  source: "ai" | "fallback";
}

const FALLBACK_SLOGANS: Array<{ en: string; vi: string }> = [
  {
    en: "You do not rise to the level of your goals. You fall to the level of your systems. — James Clear",
    vi: "Bạn không vươn tới tầm mục tiêu, mà rơi xuống tầm hệ thống thói quen của mình. — James Clear",
  },
  {
    en: "The impediment to action advances action. What stands in the way becomes the way. — Marcus Aurelius",
    vi: "Trở ngại của hành động lại thúc đẩy hành động. Điều cản đường chính là con đường. — Marcus Aurelius",
  },
  {
    en: "We suffer more often in imagination than in reality. — Seneca",
    vi: "Chúng ta thường đau khổ trong trí tưởng tượng nhiều hơn ngoài đời thực. — Seneca",
  },
  {
    en: "We are what we repeatedly do. Excellence, then, is not an act, but a habit. — Will Durant",
    vi: "Chúng ta là những gì mình lặp đi lặp lại. Sự xuất sắc là một thói quen, không phải hành động nhất thời. — Will Durant",
  },
  {
    en: "A journey of a thousand miles begins with a single step. — Lao Tzu",
    vi: "Hành trình vạn dặm bắt đầu từ một bước chân. — Lão Tử",
  },
  {
    en: "It is not that we have a short time to live, but that we waste a lot of it. — Seneca",
    vi: "Không phải chúng ta có ít thời gian để sống, mà là chúng ta lãng phí quá nhiều. — Seneca",
  },
  {
    en: "Focus is a matter of deciding what things you are not going to do. — John Carmack",
    vi: "Tập trung là việc quyết định những điều bạn sẽ không làm. — John Carmack",
  },
  {
    en: "He who has a why to live can bear almost any how. — Friedrich Nietzsche",
    vi: "Người có lý do để sống có thể chịu đựng hầu hết mọi nghịch cảnh. — Friedrich Nietzsche",
  },
];

const inFlightByDate = new Map<string, Promise<DailySlogan>>();

/**
 * Picks a deterministic curated bilingual slogan for `dateStr` when AI is unavailable.
 */
export function getFallbackSlogan(dateStr: string): DailySlogan {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  const picked = FALLBACK_SLOGANS[hash % FALLBACK_SLOGANS.length];
  return {
    date: dateStr,
    en: picked.en,
    vi: picked.vi,
    source: "fallback",
  };
}

/**
 * Fast DB-only snapshot of the daily slogan (never calls external AI).
 * Returns today's cached slogan (`stale: false`), or yesterday's cached slogan
 * (`stale: true`) so the UI can display immediately and revalidate in the background.
 */
export async function getCachedDailySloganSnapshot(
  dateStr: string
): Promise<{ data: DailySlogan | null; stale: boolean }> {
  const todayCached = await getSetting<{
    en?: string;
    vi?: string;
    source?: string;
  } | null>(`daily_slogan_${dateStr}`, null);
  if (todayCached?.en && todayCached?.vi) {
    return {
      data: {
        date: dateStr,
        en: todayCached.en,
        vi: todayCached.vi,
        source: todayCached.source === "ai" ? "ai" : "fallback",
      },
      stale: false,
    };
  }

  const yesterday = addDays(dateStr, -1);
  const yesterdayCached = await getSetting<{
    en?: string;
    vi?: string;
    source?: string;
  } | null>(`daily_slogan_${yesterday}`, null);
  if (yesterdayCached?.en && yesterdayCached?.vi) {
    return {
      data: {
        date: yesterday,
        en: yesterdayCached.en,
        vi: yesterdayCached.vi,
        source: yesterdayCached.source === "ai" ? "ai" : "fallback",
      },
      stale: true,
    };
  }

  return { data: null, stale: true };
}

/**
 * Returns the cached daily bilingual slogan for `dateStr`, generating it once via AI if configured.
 */
export async function getDailySlogan(dateStr: string): Promise<DailySlogan> {
  const cacheKey = `daily_slogan_${dateStr}`;
  const cached = await getSetting<{ en?: string; vi?: string; source?: string } | null>(
    cacheKey,
    null
  );
  if (cached?.en && cached?.vi) {
    return {
      date: dateStr,
      en: cached.en,
      vi: cached.vi,
      source: cached.source === "ai" ? "ai" : "fallback",
    };
  }

  const pending = inFlightByDate.get(dateStr);
  if (pending) return pending;

  const task = (async (): Promise<DailySlogan> => {
    try {
      const config = await getAppConfig();
      const aiCfg = config.ai.apiKey
        ? config.ai
        : config.guestAi.apiKey
          ? config.guestAi
          : null;

      if (!aiCfg) {
        return getFallbackSlogan(dateStr);
      }

      const client = new OpenAI({
        baseURL: aiCfg.baseUrl,
        apiKey: aiCfg.apiKey,
        timeout: Math.min(config.limits.aiTimeoutMs, 15000),
      });

      const resp = await client.chat.completions.create({
        model: aiCfg.model,
        max_tokens: 160,
        messages: [
          {
            role: "system",
            content:
              "Select a real, famous, meaningful quote from a well-known book, philosopher, or thinker that inspires daily motivation, wisdom, or discipline (never invent a quote). Include the author's name at the end (e.g. 'Quote text — Author'). Max 20 English words for the quote itself, with a natural Vietnamese translation. Return strict JSON only: {\"en\":\"...\",\"vi\":\"...\"}. No emojis, no surrounding quotes.",
          },
          {
            role: "user",
            content: `Date: ${dateStr}. Pick one timeless, inspiring quote from a real book or thinker for today.`,
          },
        ],
      });

      const raw = resp.choices[0]?.message?.content?.trim() ?? "";
      const jsonText = raw
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      const parsed = JSON.parse(jsonText) as { en?: unknown; vi?: unknown };

      const en =
        typeof parsed.en === "string" ? parsed.en.trim().slice(0, 220) : "";
      const vi =
        typeof parsed.vi === "string" ? parsed.vi.trim().slice(0, 220) : "";

      if (!en || !vi) {
        return getFallbackSlogan(dateStr);
      }

      const result: DailySlogan = { date: dateStr, en, vi, source: "ai" };
      await setSetting(cacheKey, { en, vi, source: "ai" });
      logger.info("slogan", "ai_slogan_generated", { date: dateStr });
      return result;
    } catch (err) {
      logger.warn("slogan", "ai_generation_failed", {
        date: dateStr,
        error: err,
      });
      return getFallbackSlogan(dateStr);
    } finally {
      inFlightByDate.delete(dateStr);
    }
  })();

  inFlightByDate.set(dateStr, task);
  return task;
}
