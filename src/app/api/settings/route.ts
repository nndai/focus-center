import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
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
  dayResetHour: z.number().int().min(0).max(6).optional(),
});

export async function GET(request: Request) {
  return withApiLog("settings", request, async () => {
    const isOwner = await isOwnerSession();
    const config = await getAppConfig();

    return NextResponse.json({
      mode: isOwner ? "owner" : "guest",
      ownerName: isOwner ? config.ownerName : "Khách",
      weather: isOwner
        ? config.weather
        : { city: config.weather.city, lat: 0, lon: 0 },
      pomodoro: config.pomodoro,
      dayResetHour: config.dayResetHour,
      aiConfigured: isOwner
        ? Boolean(config.ai.apiKey)
        : Boolean(config.guestAi.apiKey),
      appRelease: process.env.APP_RELEASE?.trim() || "dev",
    });
  });
}

export async function PATCH(request: Request) {
  return withApiLog("settings", request, async () => {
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
      if (data.dayResetHour !== undefined) {
        await setSetting("day_reset_hour", data.dayResetHour);
      }

      const updated = await getAppConfig();
      return NextResponse.json({
        ok: true,
        ownerName: updated.ownerName,
        weather: updated.weather,
        pomodoro: updated.pomodoro,
        dayResetHour: updated.dayResetHour,
        aiConfigured: Boolean(updated.ai.apiKey),
      });
    } catch {
      return NextResponse.json(
        { error: "Không thể lưu cài đặt." },
        { status: 500 }
      );
    }
  });
}
