import { NextResponse } from "next/server";
import { buildBasket } from "../../../lib/engine";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const body = await req.json();
    const result = await buildBasket(body);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e.message || "Could not build the basket." }, { status: 500 });
  }
}
