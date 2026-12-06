import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiLog } from "@/lib/api-log";
import {
  OWNER_COOKIE_NAME,
  createOwnerSessionToken,
  getOwnerCookieOptions,
  isOwnerSession,
  verifyOwnerPassword,
} from "@/lib/auth";
import { logger } from "@/lib/logger";
import {
  checkAuthRateLimit,
  clearAuthFailures,
  getClientIp,
  recordAuthFailure,
} from "@/lib/rate-limit";

const UnlockSchema = z.object({
  password: z.string().min(1),
});

export async function GET(request: Request) {
  return withApiLog("auth", request, async () => {
    const isOwner = await isOwnerSession();
    const aiConfigured = Boolean(process.env.AI_API_KEY?.trim());
    return NextResponse.json({
      mode: isOwner ? "owner" : "guest",
      aiConfigured,
    });
  });
}

export async function POST(request: Request) {
  return withApiLog("auth", request, async () => {
    const ip = getClientIp(request);
    const limitStatus = checkAuthRateLimit(ip);
    if (!limitStatus.allowed) {
      logger.warn("auth", "login_rate_limited", {
        ip,
        retryAfterSec: limitStatus.retryAfterSec,
      });
      const minutes = Math.max(1, Math.ceil(limitStatus.retryAfterSec / 60));
      return NextResponse.json(
        {
          error: `Bạn đã thử sai quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limitStatus.retryAfterSec) },
        }
      );
    }

    try {
      const body = await request.json();
      const parsed = UnlockSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Vui lòng nhập mật khẩu." },
          { status: 400 }
        );
      }

      if (!verifyOwnerPassword(parsed.data.password)) {
        recordAuthFailure(ip);
        logger.warn("auth", "login_failed", { ip });
        return NextResponse.json(
          { error: "Mật khẩu không chính xác." },
          { status: 401 }
        );
      }

      clearAuthFailures(ip);
      const token = createOwnerSessionToken();
      logger.info("auth", "login_success", { ip });
      const response = NextResponse.json({ ok: true, mode: "owner" });
      response.cookies.set(OWNER_COOKIE_NAME, token, getOwnerCookieOptions());
      return response;
    } catch (err) {
      logger.error("auth", "login_error", { ip, error: err });
      return NextResponse.json(
        { error: "Yêu cầu không hợp lệ hoặc máy chủ chưa cấu hình bảo mật." },
        { status: 400 }
      );
    }
  });
}

export async function DELETE(request: Request) {
  return withApiLog("auth", request, async () => {
    logger.info("auth", "logout", { ip: getClientIp(request) });
    const response = NextResponse.json({ ok: true, mode: "guest" });
    response.cookies.set(OWNER_COOKIE_NAME, "", {
      ...getOwnerCookieOptions(),
      maxAge: 0,
    });
    return response;
  });
}
