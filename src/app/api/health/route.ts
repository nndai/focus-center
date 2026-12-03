import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

export async function GET() {
  try {
    const farm = await queryOne<{ id: string }>(
      "SELECT id FROM farm_state WHERE id = 'main'"
    );
    return NextResponse.json({
      status: "ok",
      db: farm ? "connected" : "empty",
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
