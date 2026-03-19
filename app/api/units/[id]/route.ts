import { NextResponse } from "next/server";
import { getUnits, getDetails, getDrops } from "@/lib/optcData";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const unit = getUnits()[id];
  if (!unit) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const detail = getDetails()[id] ?? {};
  const dropLocation = getDrops()[id] ?? null;
  return NextResponse.json({ unit, detail, dropLocation });
}
