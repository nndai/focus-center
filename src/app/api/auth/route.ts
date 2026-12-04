import { NextResponse } from "next/server";
import { z } from "zod";
import {
  OWNER_COOKIE_NAME,
  createOwnerSessionToken,
  getOwnerCookieOptions,
  isOwnerSession,
  verifyOwnerPassword,
} from "@/lib/auth";
import {
  checkAuthRateLimit,
  clearAuthFailures,
  getClientIp,
  recordAuthFailure,
} from "@/lib/rate-limit";

const UnlockSchema = z.object({
  password: z.string().min(1),
});

export async function GET() {
  const isOwner = await isOwnerSession();
  const aiConfigured = Boolean(process.env.AI_API_KEY?.trim());
  return NextResponse.json({
    mode: isOwner ? "owner" : "guest",
    aiConfigured,
  });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const limitStatus = checkAuthRateLimit(ip);
  if (!limitStatus.allowed) {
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
      return NextResponse.json(
        { error: "Mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    clearAuthFailures(ip);
    const token = createOwnerSessionToken();
    const response = NextResponse.json({ ok: true, mode: "owner" });
    response.cookies.set(OWNER_COOKIE_NAME, token, getOwnerCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ hoặc máy chủ chưa cấu hình bảo mật." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, mode: "guest" });
  response.cookies.set(OWNER_COOKIE_NAME, "", {
    ...getOwnerCookieOptions(),
    maxAge: 0,
  });
  return response;
}
