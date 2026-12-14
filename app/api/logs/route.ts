import { isAuthorized } from "@/lib/auth";
import { NextResponse } from "next/server";
import { readLogs, getLogStats } from "@/lib/logger";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!isAuthorized(req)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const stats = searchParams.get("stats") === "true";
  const requestedLimit = Number.parseInt(searchParams.get("limit") || "50", 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;

  if (stats) {
    return NextResponse.json({ ok: true, ...getLogStats() });
  }

  const logs = readLogs(limit);
  return NextResponse.json({ ok: true, logs, count: logs.length });
}
