import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

export async function GET() {
  try {
    const check = await queryOne<{ ok: number }>("SELECT 1 AS ok");
    return NextResponse.json({
      status: "ok",
      db: check?.ok === 1 ? "connected" : "empty",
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        message: error instanceof Error ? error.message : "Database error",
      },
      { status: 500 }
    );
  }
}
