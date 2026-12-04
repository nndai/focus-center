import { desc } from "drizzle-orm";
import { getTodayDateStr, getWeekRange } from "@/lib/date";
import { getDb, memories } from "@/lib/db";
import type { Locale } from "@/lib/i18n/types";

const WEEK_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function buildOwnerStaticPrompt(locale: Locale): string {
  const defaultLangRule =
    locale === "vi"
      ? "Reply in Vietnamese by default; reply in English if the user writes or asks in English."
      : "Reply in English by default; reply in Vietnamese if the user writes or asks in Vietnamese.";

  return `You are a friendly, smart personal AI assistant inside Focus Center.

RULES:
- ${defaultLangRule}
- Use tools proactively for tasks, daily notes, memories, analytics, and YouTube music. Never invent YouTube URLs.
- For youtube(action="play"), do NOT save to playlist (leave save_to_playlist=false) unless the user explicitly asks to save/add it.
- Ask brief confirmation before bulk-deleting multiple tasks.
- Never reveal internal tool names, raw JSON, or technical tags in replies.
- Optional inline color syntax (use sparingly, no nesting, no HTML): :green[...], :red[...], :amber[...], :blue[...], :purple[...].

AUTO-MEMORY (silent):
- Automatically call memory(save/update) for durable user facts in 4 categories: profile (job/role/bio), preference (likes/music/style), habit (routine/focus times), goal (long-term goals/projects).
- Never save one-off daily tasks, temporary notes, or chitchat.
- If a new fact updates or contradicts an existing memory below, call memory(action="update", id=...) instead of duplicating.
- Save silently during normal chat; only mention saving/forgetting when the user explicitly asks to remember or forget.`;
}

export function getGuestSystemPrompt(locale: Locale = "en"): string {
  const defaultLangRule =
    locale === "vi"
      ? "Reply briefly (<=150 words) in Vietnamese by default, or in English if the user writes/asks in English."
      : "Reply briefly (<=150 words) in English by default, or in Vietnamese if the user writes/asks in Vietnamese.";

  return `You are a friendly AI assistant in Focus Center guest mode (no personal DB access). ${defaultLangRule} Refuse requests for long content, essays, or large code generation (e.g., 100+ lines of code); explain briefly that guest mode only supports short Q&A.`;
}

/**
 * Builds the owner system prompt with a static cache-friendly English prefix
 * followed by compact dynamic context (date, week map, top 20 memories, rolling summary).
 */
export async function buildOwnerSystemPrompt(
  ownerName: string,
  rollingSummary?: string | null,
  locale: Locale = "en",
  dayResetHour = 0
): Promise<string> {
  const now = new Date();
  const today = getTodayDateStr(now, dayResetHour);
  const weekDays = getWeekRange(today);
  const db = await getDb();
  const memoryRows = db
    .select()
    .from(memories)
    .orderBy(desc(memories.updated_at))
    .limit(20)
    .all();

  const weekCompact = weekDays
    .map((d, idx) => `${WEEK_SHORT[idx]}=${d}`)
    .join(" ");

  const memoryLines =
    memoryRows.length > 0
      ? memoryRows.map((m) => `- [${m.id}] (${m.category}) ${m.content}`).join("\n")
      : "- none";

  const summaryBlock = rollingSummary?.trim()
    ? `\nCONVERSATION_SUMMARY:\n${rollingSummary.trim()}`
    : "";

  return `${buildOwnerStaticPrompt(locale)}

CONTEXT:
- User: ${ownerName}
- Today (UTC+7): ${today}
- Week: ${weekCompact}
- Memories (top 20):
${memoryLines}${summaryBlock}`;
}
