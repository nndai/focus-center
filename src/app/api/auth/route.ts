import { NextResponse } from "next/server";
import { z } from "zod";
import {
  OWNER_COOKIE_NAME,
  createOwnerSessionToken,
  getOwnerCookieOptions,
  isOwnerSession,
  verifyOwnerPassword,
} from "@/lib/auth";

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
      return NextResponse.json(
        { error: "Mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    const token = createOwnerSessionToken();
    const response = NextResponse.json({ ok: true, mode: "owner" });
    response.cookies.set(OWNER_COOKIE_NAME, token, getOwnerCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ." },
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
