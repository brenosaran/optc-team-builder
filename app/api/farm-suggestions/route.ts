import { NextResponse } from "next/server";
import { findFarmSuggestions } from "@/lib/teamBuilder";

export async function POST(request: Request) {
  const body = await request.json();
  const { boxIds, requirements, captainId } = body;

  if (!Array.isArray(boxIds) || !Array.isArray(requirements)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const suggestions = findFarmSuggestions({
    boxIds,
    requirements,
    captainId: typeof captainId === "string" ? captainId : undefined,
  });
  return NextResponse.json({ suggestions });
}
