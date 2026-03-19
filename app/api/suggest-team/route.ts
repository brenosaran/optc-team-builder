import { NextResponse } from "next/server";
import { suggestTeam } from "@/lib/teamSolver";

export async function POST(request: Request) {
  const body = await request.json();
  const { boxIds, counterIds, currentTeam } = body;

  if (!Array.isArray(boxIds)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const result = suggestTeam({
    boxIds,
    counterIds: Array.isArray(counterIds) ? counterIds : [],
    currentTeam: Array.isArray(currentTeam) ? currentTeam : Array(6).fill(null),
  });

  return NextResponse.json(result);
}
