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
  growthStage: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
  ]),
  fertilizedCount: z.number().int().min(0).max(2),
  unlocked: z.boolean(),
});

const FarmAnimalSchema = z.object({
  id: z.string().min(1).max(60),
  kind: z.enum(["chicken", "duck"]),
  stage: z.enum(["chick", "adult"]),
  growth: z.number().min(0).max(100),
  energy: z.number().min(0).max(100),
  eggProgress: z.number().min(0).max(100),
  lastEggDate: z.string().nullable(),
});

const FarmEggSchema = z.object({
  id: z.string().min(1).max(60),
  kind: z.enum(["chicken", "duck"]),
  x: z.number(),
  y: z.number(),
  hatchProgress: z.number().min(0).max(100),
  inCoop: z.boolean(),
});

const SeedBagSchema = z.object({
  wheat: z.number().int().min(0).max(9999),
  carrot: z.number().int().min(0).max(9999),
  tomato: z.number().int().min(0).max(9999),
  strawberry: z.number().int().min(0).max(9999),
  sunflower: z.number().int().min(0).max(9999),
  pumpkin: z.number().int().min(0).max(9999),
});

const PatchFarmSchema = z.object({
  level: z.number().int().min(1).max(5).optional(),
  seeds: z.number().int().min(0).max(99999).optional(),
  feed: z.number().int().min(0).max(9999).optional(),
  fertilizer: z.number().int().min(0).max(9999).optional(),
  wood: z.number().int().min(0).max(9999).optional(),
  food: z.number().int().min(0).max(9999).optional(),
  energy: z.number().int().min(0).max(100).optional(),
  plots: z.array(FarmPlotSchema).length(8).optional(),
  animals: z.array(FarmAnimalSchema).max(25).optional(),
  eggs: z.array(FarmEggSchema).max(20).optional(),
  seedBag: SeedBagSchema.optional(),
  compostProgress: z.number().min(0).max(100).optional(),
  lastTickAt: z.string().optional(),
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
