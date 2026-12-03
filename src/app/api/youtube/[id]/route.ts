import { NextResponse } from "next/server";
import { isOwnerSession } from "@/lib/auth";
import { runMutation } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isOwnerSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await runMutation("DELETE FROM youtube_tracks WHERE id = ?", [id]);
  return NextResponse.json({ ok: true });
}
