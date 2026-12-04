import { NextResponse } from "next/server";
import { computeAnalytics } from "@/lib/analytics";
import { withApiLog } from "@/lib/api-log";
import { isOwnerSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/date";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApiLog("analytics", request, async () => {
    if (!(await isOwnerSession())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const periodParam = searchParams.get("period");
    const period = periodParam === "month" ? "month" : "week";
    const dateParam =
      searchParams.get("date") ||
      getTodayDateStr(new Date(), (await getAppConfig()).dayResetHour);

    const report = await computeAnalytics(period, dateParam);
    return NextResponse.json({ report });
  });
}
