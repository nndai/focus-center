import { NextResponse } from "next/server";
import { withApiLog } from "@/lib/api-log";
import { getTodayDateStr } from "@/lib/date";
import { getAppConfig } from "@/lib/settings";
import { getDailySlogan } from "@/lib/slogan";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  return withApiLog("slogan", request, async () => {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date");
    const config = await getAppConfig();
    const targetDate =
      dateParam && DATE_RE.test(dateParam)
        ? dateParam
        : getTodayDateStr(new Date(), config.dayResetHour);

    const slogan = await getDailySlogan(targetDate);
    return NextResponse.json(slogan);
  });
}
