import { NextResponse } from "next/server";
import { findCounters } from "@/lib/teamBuilder";

export async function POST(request: Request) {
  const body = await request.json();
  const { boxIds, requirements } = body;

  if (!Array.isArray(boxIds) || !Array.isArray(requirements) || requirements.length === 0) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const results = findCounters({ boxIds, requirements });
  return NextResponse.json({ results });
}
