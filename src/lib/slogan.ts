import OpenAI from "openai";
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
    en: "Ship small, think clear, let deep work compound.",
    vi: "Làm gọn từng bước, giữ đầu óc sáng, để tập trung sâu tích lũy.",
  },
  {
    en: "One clean commit at a time beats ten unfinished plans.",
    vi: "Một commit chỉn chu đáng giá hơn mười kế hoạch dang dở.",
  },
  {
    en: "Protect your focus block like production uptime.",
    vi: "Bảo vệ giờ tập trung như bảo vệ uptime production.",
  },
  {
    en: "Simplicity is the highest form of engineering discipline.",
    vi: "Sự tối giản là đỉnh cao của kỷ luật kỹ thuật.",
  },
  {
    en: "Solve the root cause, not the noisy symptom.",
    vi: "Giải quyết tận gốc vấn đề, đừng chỉ vá triệu chứng.",
  },
  {
    en: "Progress comes from rhythm, not frantic sprints.",
    vi: "Tiến bộ đến từ nhịp độ bền bỉ, không phải chạy nước rút vội vã.",
  },
  {
    en: "Write code your future self will thank you for.",
    vi: "Viết những dòng code khiến chính bạn tương lai phải cảm ơn.",
  },
  {
    en: "Quiet the noise, finish the one thing that matters.",
    vi: "Tắt bớt ồn ào, làm trọn vẹn một việc quan trọng nhất.",
  },
  {
    en: "Consistency turns late-night ideas into lasting systems.",
    vi: "Sự kiên trì biến ý tưởng đêm khuya thành hệ thống bền vững.",
  },
  {
    en: "Rest is part of the build pipeline, not a bug.",
    vi: "Nghỉ ngơi là một phần của pipeline, không phải lỗi.",
  },
  {
    en: "Clarity before speed; correctness before cleverness.",
    vi: "Rõ ràng trước khi nhanh; đúng đắn trước khi cầu kỳ.",
  },
  {
    en: "Every focused hour today buys freedom tomorrow.",
    vi: "Mỗi giờ tập trung hôm nay mua thêm sự thảnh thơi ngày mai.",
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
        max_tokens: 120,
        messages: [
          {
            role: "system",
            content:
              "Generate one concise, meaningful daily focus slogan for a software engineer. Return strict JSON only: {\"en\":\"...\",\"vi\":\"...\"}. Max 14 words per language, no emojis, no surrounding quotes.",
          },
          {
            role: "user",
            content: `Date: ${dateStr}. Give a fresh, grounded motto about deep focus, craftsmanship, and steady progress.`,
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
        typeof parsed.en === "string" ? parsed.en.trim().slice(0, 140) : "";
      const vi =
        typeof parsed.vi === "string" ? parsed.vi.trim().slice(0, 140) : "";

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
