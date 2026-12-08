import crypto from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { z } from "zod";
import {
  buildOwnerSystemPrompt,
  getGuestSystemPrompt,
} from "@/lib/ai/system-prompt";
import {
  AI_DB_TOOLS,
  executeAiTool,
  getToolStatusLabel,
  type AiClientAction,
} from "@/lib/ai/tools";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { chatMessages, getDb, memories, tasks, withWrite } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  consumeGuestQuota,
  getClientIp,
  getGuestRemaining,
} from "@/lib/rate-limit";
import { getAppConfig, getSetting, setSetting } from "@/lib/settings";
import type { ChatMessage } from "@/lib/types";

export const dynamic = "force-dynamic";

const RECENT_HISTORY_WINDOW = 10;
const SUMMARY_BATCH_THRESHOLD = 6;

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err instanceof Error) {
    return err.name === "AbortError" || err.name === "APIUserAbortError";
  }
  return false;
}

function safeEnqueue(
  controller: ReadableStreamDefaultController,
  chunk: Uint8Array
): void {
  try {
    controller.enqueue(chunk);
  } catch {
    // Client already disconnected / stream closed
  }
}

function safeClose(controller: ReadableStreamDefaultController): void {
  try {
    controller.close();
  } catch {
    // Already closed
  }
}

interface CachedEpochSummary {
  upToId: string;
  summary: string;
}

/**
 * Compresses older messages in the current epoch into a concise English rolling summary
 * and extracts any missed durable user memories (hybrid auto-memory).
 */
async function compactHistoryWithSummary(
  client: OpenAI,
  model: string,
  summaryMaxTokens: number,
  epoch: number,
  epochRows: ChatMessage[],
  mutatedSet: Set<string>
): Promise<{ recentRows: ChatMessage[]; summary: string | null }> {
  if (epochRows.length <= RECENT_HISTORY_WINDOW) {
    return { recentRows: epochRows, summary: null };
  }

  const recentRows = epochRows.slice(-RECENT_HISTORY_WINDOW);
  const olderRows = epochRows.slice(0, -RECENT_HISTORY_WINDOW);
  const cacheKey = `chat_summary_epoch_${epoch}`;
  const cached = await getSetting<CachedEpochSummary | null>(cacheKey, null);

  let unsummarized = olderRows;
  if (cached?.upToId) {
    const idx = olderRows.findIndex((m) => m.id === cached.upToId);
    if (idx !== -1) {
      unsummarized = olderRows.slice(idx + 1);
    }
  }

  const shouldRefresh =
    (!cached && olderRows.length >= 2) ||
    unsummarized.length >= SUMMARY_BATCH_THRESHOLD;

  if (!shouldRefresh) {
    return { recentRows, summary: cached?.summary ?? null };
  }

  try {
    const db = await getDb();
    const existingMemories = db
      .select()
      .from(memories)
      .orderBy(desc(memories.updated_at))
      .limit(20)
      .all();
    const memText =
      existingMemories.length > 0
        ? existingMemories
            .map((m) => `[${m.id}] (${m.category}) ${m.content}`)
            .join("\n")
        : "none";

    const transcript = unsummarized
      .map((m) => `${m.role}: ${m.content.slice(0, 400)}`)
      .join("\n");

    const prompt = `Compress this conversation into a concise English summary (<=150 words) preserving key context, decisions, and pending topics.
Also extract ONLY durable user facts (categories: profile, preference, habit, goal) NOT already in EXISTING_MEMORIES. Never extract one-off tasks, daily notes, or chitchat. Use action="update" with existing id if a fact updates/contradicts one.

EXISTING_MEMORIES:
${memText}

PREVIOUS_SUMMARY:
${cached?.summary || "none"}

NEW_MESSAGES:
${transcript}

Return strict JSON only:
{"summary":"...","memories":[{"action":"save","category":"habit","content":"..."}]}`;

    const resp = await client.chat.completions.create({
      model,
      max_tokens: summaryMaxTokens,
      messages: [
        {
          role: "system",
          content: "You are a concise summarizer and memory extractor. Output valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "";
    const jsonText = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const parsed = JSON.parse(jsonText) as {
      summary?: string;
      memories?: Array<{
        action?: string;
        id?: string;
        category?: string;
        content?: string;
      }>;
    };

    const nextSummary =
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : cached?.summary ?? "";

    if (nextSummary) {
      await setSetting(cacheKey, {
        upToId: olderRows[olderRows.length - 1].id,
        summary: nextSummary,
      });
    }

    if (Array.isArray(parsed.memories)) {
      for (const item of parsed.memories.slice(0, 5)) {
        const content = typeof item.content === "string" ? item.content.trim() : "";
        if (!content) continue;
        const category =
          item.category &&
          ["profile", "preference", "habit", "goal"].includes(item.category)
            ? item.category
            : "general";
        if (item.action === "update" && typeof item.id === "string" && item.id) {
          const res = await executeAiTool("memory", {
            action: "update",
            id: item.id,
            category,
            content,
          });
          res.mutated.forEach((m) => mutatedSet.add(m));
        } else if (item.action === "save") {
          const res = await executeAiTool("memory", {
            action: "save",
            category,
            content,
          });
          res.mutated.forEach((m) => mutatedSet.add(m));
        }
      }
    }

    return { recentRows, summary: nextSummary || cached?.summary || null };
  } catch {
    return { recentRows, summary: cached?.summary ?? null };
  }
}

function sseEncode(event: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function GET(request: Request) {
  return withApiLog("chat", request, async () => {
    const isOwner = await isOwnerSession();
    const config = await getAppConfig();

    if (!isOwner) {
      const ip = getClientIp(request);
      return NextResponse.json({
        mode: "guest",
        remainingMessages: getGuestRemaining(ip),
        aiConfigured: Boolean(config.guestAi.apiKey),
      });
    }

    const aiConfigured = Boolean(config.ai.apiKey);

    const today = getTodayDateStr(new Date(), config.dayResetHour);
    const db = await getDb();
    const messages = db
      .select()
      .from(chatMessages)
      .orderBy(desc(chatMessages.created_at))
      .limit(100)
      .all()
      .reverse();

    const memRow = db.select({ cnt: count() }).from(memories).get();
    const todayTasks = db
      .select({ status: tasks.status })
      .from(tasks)
      .where(and(eq(tasks.is_deleted, 0), eq(tasks.task_date, today)))
      .all();

    const todayTotal = todayTasks.length;
    const todayDone = todayTasks.filter((t) => t.status === "done").length;

    return NextResponse.json({
      mode: "owner",
      messages,
      contextEpoch: config.chatContextEpoch,
      memoryCount: memRow?.cnt ?? 0,
      todayDone,
      todayTotal,
      aiConfigured,
    });
  });
}

export async function PATCH(request: Request) {
  return withApiLog("chat", request, async () => {
    if (!(await isOwnerSession())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
      const body = await request.json();
      if (body?.action === "reset_context") {
        const config = await getAppConfig();
        const nextEpoch = config.chatContextEpoch + 1;
        await setSetting("chat_context_epoch", nextEpoch);
        logger.info("chat", "owner_context_reset", { contextEpoch: nextEpoch });
        return NextResponse.json({ contextEpoch: nextEpoch });
      }
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    } catch {
      return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }
  });
}

const PostChatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  locale: z.enum(["en", "vi"]).optional(),
  guestHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .max(12)
    .optional(),
});

export async function POST(request: Request) {
  return withApiLog("chat", request, async () => {
    const isOwner = await isOwnerSession();
    const config = await getAppConfig();
    const ip = getClientIp(request);
    const chatStart = Date.now();

    let parsedBody: z.infer<typeof PostChatSchema>;
    try {
      const json = await request.json();
      parsedBody = PostChatSchema.parse(json);
    } catch {
      return NextResponse.json(
        { error: "Invalid message." },
        { status: 400 }
      );
    }

    const locale = parsedBody.locale ?? "en";

    // GUEST MODE (rate-limited, zero DB access, separate GUEST_AI_API_KEY)
    if (!isOwner) {
      if (parsedBody.message.length > config.limits.guestMaxInputChars) {
        return NextResponse.json(
          {
            error:
              locale === "vi"
                ? `Chế độ thử giới hạn tối đa ${config.limits.guestMaxInputChars} ký tự mỗi tin nhắn.`
                : `Guest mode limits messages to ${config.limits.guestMaxInputChars} characters.`,
          },
          { status: 400 }
        );
      }

      if (getGuestRemaining(ip) <= 0) {
        logger.warn("chat", "guest_quota_exceeded", { ip });
        return NextResponse.json(
          {
            error:
              locale === "vi"
                ? "Bạn đã dùng hết lượt chat thử hôm nay. Mở Settings (Ctrl + ,) để đăng nhập chế độ Chủ sở hữu."
                : "Daily guest message limit reached. Open Settings (Ctrl + ,) to unlock Owner mode.",
          },
          { status: 429 }
        );
      }
      const remaining = consumeGuestQuota(ip);

    const stream = new ReadableStream({
      async start(controller) {
        let reply = "";
        if (!config.guestAi.apiKey) {
          reply =
            locale === "vi"
              ? `Bạn đang ở **Chế độ dùng thử** (còn ${remaining} lượt hôm nay, hiện chưa cấu hình \`GUEST_AI_API_KEY\` trên máy chủ).\n\nMở khóa **Chế độ Chủ sở hữu** trong Settings (\`Ctrl + ,\`) để sử dụng đầy đủ Trợ lý AI với dữ liệu cá nhân.`
              : `You are in **Guest Mode** (${remaining} messages left today; \`GUEST_AI_API_KEY\` is not configured on the server).\n\nUnlock **Owner Mode** in Settings (\`Ctrl + ,\`) to use the full AI Assistant with your personal data.`;
          controller.enqueue(sseEncode({ type: "delta", content: reply }));
        } else {
          try {
            const client = new OpenAI({
              baseURL: config.guestAi.baseUrl,
              apiKey: config.guestAi.apiKey,
              timeout: config.limits.aiTimeoutMs,
            });
            const completion = await client.chat.completions.create(
              {
                model: config.guestAi.model,
                max_tokens: config.limits.guestMaxOutputTokens,
                stream: true,
                messages: [
                  {
                    role: "system",
                    content: getGuestSystemPrompt(locale),
                  },
                  ...(parsedBody.guestHistory ?? []).slice(-6),
                  { role: "user", content: parsedBody.message },
                ],
              },
              { signal: request.signal }
            );
            const maxGuestChars = config.limits.guestMaxOutputTokens * 4;
            for await (const chunk of completion) {
              if (request.signal.aborted) break;
              const delta = chunk.choices[0]?.delta?.content ?? "";
              if (delta) {
                const remainingChars = maxGuestChars - reply.length;
                if (remainingChars <= 0) {
                  completion.controller.abort();
                  break;
                }
                const slice =
                  delta.length > remainingChars
                    ? delta.slice(0, remainingChars)
                    : delta;
                reply += slice;
                safeEnqueue(controller, sseEncode({ type: "delta", content: slice }));
                if (reply.length >= maxGuestChars) {
                  completion.controller.abort();
                  break;
                }
              }
            }
          } catch (err) {
            if (!isAbortError(err, request.signal)) {
              logger.error("chat", "guest_ai_error", {
                ip,
                model: config.guestAi.model,
                durationMs: Date.now() - chatStart,
                error: err,
              });
              reply =
                "Không thể kết nối tới AI Provider lúc này. Vui lòng thử lại sau.";
              safeEnqueue(controller, sseEncode({ type: "delta", content: reply }));
            }
          }
        }

        logger.info("chat", "guest_chat_done", {
          ip,
          model: config.guestAi.model,
          remainingMessages: remaining,
          replyChars: reply.length,
          aborted: request.signal.aborted,
          durationMs: Date.now() - chatStart,
        });

        safeEnqueue(
          controller,
          sseEncode({
            type: "done",
            message: {
              id: `guest-reply-${Date.now()}`,
              role: "assistant",
              content: reply,
              context_epoch: 1,
              created_at: new Date().toISOString(),
            },
            mutated: [],
            remainingMessages: remaining,
          })
        );
        safeClose(controller);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  // OWNER MODE (full DB CRUD tools + continuous DB chat history)
  const epoch = config.chatContextEpoch;
  const userMsgId = crypto.randomUUID();
  const userCreatedAt = new Date().toISOString();

  await withWrite((db) => {
    db.insert(chatMessages)
      .values({
        id: userMsgId,
        role: "user",
        content: parsedBody.message,
        context_epoch: epoch,
        created_at: userCreatedAt,
      })
      .run();
  });

  const stream = new ReadableStream({
    async start(controller) {
      let finalReply = "";
      const mutatedSet = new Set<string>();
      let clientAction: AiClientAction | undefined;

      if (!config.ai.apiKey) {
        finalReply =
          "Chưa cấu hình **AI_API_KEY** trong tệp `.env` của máy chủ. Vui lòng thiết lập biến môi trường `AI_API_KEY` và khởi động lại ứng dụng.";
        controller.enqueue(sseEncode({ type: "delta", content: finalReply }));
      } else {
        try {
          const client = new OpenAI({
            baseURL: config.ai.baseUrl,
            apiKey: config.ai.apiKey,
            timeout: config.limits.aiTimeoutMs,
          });

          const db = await getDb();
          const epochRows = db
            .select()
            .from(chatMessages)
            .where(eq(chatMessages.context_epoch, epoch))
            .orderBy(desc(chatMessages.created_at))
            .limit(60)
            .all()
            .reverse();

          const { recentRows, summary } = await compactHistoryWithSummary(
            client,
            config.ai.model,
            config.limits.summaryMaxTokens,
            epoch,
            epochRows,
            mutatedSet
          );

          const systemPrompt = await buildOwnerSystemPrompt(
            config.ownerName,
            summary,
            locale,
            config.dayResetHour
          );
          const messages: ChatCompletionMessageParam[] = [
            { role: "system", content: systemPrompt },
            ...recentRows.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          ];

          let totalToolCalls = 0;

          // Tool-calling loop with real SSE streaming & graceful stop support
          const maxToolCalls = config.limits.maxToolCalls;
          const maxRounds = Math.max(6, maxToolCalls);
          for (let round = 0; round < maxRounds; round++) {
            if (request.signal.aborted) break;

            const completion = await client.chat.completions.create(
              {
                model: config.ai.model,
                max_tokens: config.limits.ownerMaxOutputTokens,
                messages,
                tools: AI_DB_TOOLS,
                tool_choice: "auto",
                stream: true,
              },
              { signal: request.signal }
            );

            let roundContent = "";
            const needsRoundSeparator = finalReply.length > 0;
            let emittedSeparator = false;
            const toolCallMap = new Map<
              number,
              { id: string; name: string; arguments: string }
            >();
            let lastToolIdx = -1;

            for await (const chunk of completion) {
              if (request.signal.aborted) break;
              const delta = chunk.choices[0]?.delta;
              if (!delta) continue;

              if (delta.content) {
                if (needsRoundSeparator && !emittedSeparator) {
                  emittedSeparator = true;
                  finalReply += "\n\n";
                  safeEnqueue(
                    controller,
                    sseEncode({ type: "delta", content: "\n\n" })
                  );
                }
                roundContent += delta.content;
                finalReply += delta.content;
                safeEnqueue(
                  controller,
                  sseEncode({ type: "delta", content: delta.content })
                );
              }

              if (Array.isArray(delta.tool_calls)) {
                for (const tc of delta.tool_calls) {
                  const idx =
                    typeof tc.index === "number"
                      ? tc.index
                      : tc.id
                        ? toolCallMap.size
                        : Math.max(0, lastToolIdx);
                  lastToolIdx = idx;
                  const existing = toolCallMap.get(idx) ?? {
                    id: "",
                    name: "",
                    arguments: "",
                  };
                  if (tc.id) existing.id = tc.id;
                  if (tc.function?.name) existing.name += tc.function.name;
                  if (tc.function?.arguments) {
                    existing.arguments += tc.function.arguments;
                  }
                  toolCallMap.set(idx, existing);
                }
              }
            }

            if (request.signal.aborted) break;

            const toolCalls = Array.from(toolCallMap.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([idx, tc]) => ({
                id: tc.id || `call_${round}_${idx}`,
                type: "function" as const,
                function: {
                  name: tc.name,
                  arguments: tc.arguments || "{}",
                },
              }))
              .filter((tc) => tc.function.name);

            if (toolCalls.length > 0) {
              messages.push({
                role: "assistant",
                content: roundContent || null,
                tool_calls: toolCalls,
              });
              for (const tc of toolCalls) {
                // Skip unstarted tools if the user already pressed Stop.
                if (request.signal.aborted) break;
                if (totalToolCalls >= maxToolCalls) {
                  messages.push({
                    role: "tool",
                    tool_call_id: tc.id,
                    content: JSON.stringify({
                      error: "Tool call limit reached for this turn. Reply now.",
                    }),
                  });
                  continue;
                }
                totalToolCalls += 1;
                let args: Record<string, unknown> = {};
                try {
                  args = JSON.parse(tc.function.arguments || "{}");
                } catch {
                  args = {};
                }
                safeEnqueue(
                  controller,
                  sseEncode({
                    type: "tool",
                    name: tc.function.name,
                    label: getToolStatusLabel(tc.function.name, args, locale),
                  })
                );
                // Let an in-flight tool finish atomically so DB writes never half-complete.
                const { result, mutated, clientAction: nextAction } =
                  await executeAiTool(tc.function.name, args);
                mutated.forEach((m) => mutatedSet.add(m));
                if (nextAction) clientAction = nextAction;
                messages.push({
                  role: "tool",
                  tool_call_id: tc.id,
                  content: JSON.stringify(result),
                });
                // If user stopped while this tool was executing, stop right after it finishes.
                if (request.signal.aborted) break;
              }
              if (request.signal.aborted) break;
              continue;
            }

            break;
          }

          finalReply = finalReply.trim();
          if (!request.signal.aborted && !finalReply) {
            finalReply = "Mình đã cập nhật dữ liệu xong cho bạn rồi nhé!";
            safeEnqueue(
              controller,
              sseEncode({ type: "delta", content: finalReply })
            );
          }
          logger.info("chat", "owner_chat_done", {
            model: config.ai.model,
            epoch,
            toolCalls: totalToolCalls,
            mutated: Array.from(mutatedSet),
            aborted: request.signal.aborted,
            durationMs: Date.now() - chatStart,
          });
        } catch (err) {
          if (!isAbortError(err, request.signal)) {
            logger.error("chat", "owner_ai_error", {
              model: config.ai.model,
              epoch,
              durationMs: Date.now() - chatStart,
              error: err,
            });
            finalReply = `Không thể kết nối AI Provider: ${
              err instanceof Error ? err.message : "Lỗi không xác định"
            }`;
            safeEnqueue(
              controller,
              sseEncode({ type: "delta", content: finalReply })
            );
          }
        }
      }

      finalReply = finalReply.trim();
      if (finalReply) {
        const assistantId = crypto.randomUUID();
        const assistantCreatedAt = new Date().toISOString();
        await withWrite((db) => {
          db.insert(chatMessages)
            .values({
              id: assistantId,
              role: "assistant",
              content: finalReply,
              context_epoch: epoch,
              created_at: assistantCreatedAt,
            })
            .run();
        });

        safeEnqueue(
          controller,
          sseEncode({
            type: "done",
            message: {
              id: assistantId,
              role: "assistant",
              content: finalReply,
              context_epoch: epoch,
              created_at: assistantCreatedAt,
            },
            mutated: Array.from(mutatedSet),
            ...(clientAction ? { clientAction } : {}),
          })
        );
      }
      safeClose(controller);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
  });
}
