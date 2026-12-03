import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { getAppConfig, setSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

const UpdateSettingsSchema = z.object({
  ownerName: z.string().trim().min(1).max(60).optional(),
  weather: z
    .object({
      city: z.string().trim().min(1).max(60),
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
    })
    .optional(),
  pomodoro: z
    .object({
      focusMinutes: z.number().int().min(1).max(120),
      breakMinutes: z.number().int().min(1).max(60),
    })
    .optional(),
  ai: z
    .object({
      baseUrl: z.string().trim().url().optional(),
      model: z.string().trim().min(1).max(120).optional(),
      apiKey: z.string().trim().optional(),
    })
    .optional(),
});

export async function GET() {
  const isOwner = await isOwnerSession();
  const config = await getAppConfig();

  return NextResponse.json({
    mode: isOwner ? "owner" : "guest",
    ownerName: isOwner ? config.ownerName : "Khách",
    weather: config.weather,
    pomodoro: config.pomodoro,
    aiConfigured: Boolean(config.ai.apiKey),
    aiPublic: isOwner
      ? {
          baseUrl: config.ai.baseUrl,
          model: config.ai.model,
          hasApiKey: Boolean(config.ai.apiKey),
        }
      : null,
  });
}

export async function PATCH(request: Request) {
  const isOwner = await isOwnerSession();
  if (!isOwner) {
    return NextResponse.json(
      { error: "Chỉ Chủ sở hữu mới có quyền thay đổi cài đặt." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cài đặt không hợp lệ." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.ownerName !== undefined) {
      await setSetting("owner_name", data.ownerName);
    }
    if (data.weather !== undefined) {
      await setSetting("weather", data.weather);
    }
    if (data.pomodoro !== undefined) {
      await setSetting("pomodoro", data.pomodoro);
    }
    if (data.ai !== undefined) {
      const current = await getAppConfig();
      await setSetting("ai_config", {
        baseUrl: data.ai.baseUrl ?? current.ai.baseUrl,
        model: data.ai.model ?? current.ai.model,
        apiKey:
          data.ai.apiKey && data.ai.apiKey.length > 0
            ? data.ai.apiKey
            : current.ai.apiKey,
      });
    }

    const updated = await getAppConfig();
    return NextResponse.json({
      ok: true,
      ownerName: updated.ownerName,
      weather: updated.weather,
      pomodoro: updated.pomodoro,
      aiConfigured: Boolean(updated.ai.apiKey),
      aiPublic: {
        baseUrl: updated.ai.baseUrl,
        model: updated.ai.model,
        hasApiKey: Boolean(updated.ai.apiKey),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Không thể lưu cài đặt." },
      { status: 500 }
    );
  }
}
