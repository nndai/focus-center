import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { isOwnerSession } from "@/lib/auth";
import { withWrite, youtubeTracks } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await withWrite((db) => {
    db.delete(youtubeTracks).where(eq(youtubeTracks.id, id)).run();
  });
  return NextResponse.json({ ok: true });
}
