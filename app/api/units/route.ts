import { NextResponse } from "next/server";
import { getUnitsList } from "@/lib/optcData";

export async function GET() {
  const units = getUnitsList().slice(0, 10);
  return NextResponse.json(units);
}
