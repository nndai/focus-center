import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { withApiLog } from "@/lib/api-log";
import { getDb } from "@/lib/db";
import { logger } from "@/lib/logger";

export async function GET(request: Request) {
  return withApiLog("health", request, async () => {
    try {
      const db = await getDb();
      const check = db.get<{ ok: number }>(sql`SELECT 1 AS ok`);
      return NextResponse.json({
        status: "ok",
        db: check?.ok === 1 ? "connected" : "empty",
        // Set by PM2 (ecosystem.config.cjs) so the updater can verify that the
        // process answering this request is the release it just deployed.
        release: process.env.APP_RELEASE || "dev",
        uptimeSec: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      logger.error("health", "healthcheck_failed", { error });
      const isProd = process.env.NODE_ENV === "production";
      return NextResponse.json(
        {
          status: "error",
          message: isProd
            ? "Database error"
            : error instanceof Error
              ? error.message
              : "Database error",
        },
        { status: 500 }
      );
    }
  });
}
