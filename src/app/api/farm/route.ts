import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSession } from "@/lib/auth";
import { getFarmState, updateFarmState } from "@/lib/farm";

export const dynamic = "force-dynamic";

const FarmPlotSchema = z.object({
  index: z.number().int().min(0).max(7),
  stage: z.enum(["empty", "planted", "watered", "ready"]),
  crop: z.string().min(1).max(30),
  growth: z.number().min(0).max(100),
  unlocked: z.boolean(),
});

const PatchFarmSchema = z.object({
  level: z.number().int().min(1).max(5).optional(),
  seeds: z.number().int().min(0).max(9999).optional(),
  water: z.number().int().min(0).max(9999).optional(),
  wood: z.number().int().min(0).max(9999).optional(),
  food: z.number().int().min(0).max(9999).optional(),
  energy: z.number().int().min(0).max(100).optional(),
  plots: z.array(FarmPlotSchema).length(8).optional(),
});

export async function GET() {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const farm = await getFarmState();
  return NextResponse.json({ farm });
}

export async function PATCH(request: Request) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = PatchFarmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu nông trại không hợp lệ." },
        { status: 400 }
      );
    }

    const farm = await updateFarmState(parsed.data);
    return NextResponse.json({ farm });
  } catch {
    return NextResponse.json(
      { error: "Không thể cập nhật nông trại." },
      { status: 500 }
    );
  }
}
