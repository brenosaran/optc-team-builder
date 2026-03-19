import { NextResponse } from "next/server";
import { getUnits } from "@/lib/optcData";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();

  if (!q) return NextResponse.json([]);

  const units = Object.values(getUnits())
    .filter((u) => u.id === q || u.name.toLowerCase().includes(q))
    .slice(0, 50);

  return NextResponse.json(units);
}
