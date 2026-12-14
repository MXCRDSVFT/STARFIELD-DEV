import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthorized, sessionCookieValue } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (isAuthorized(request)) return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ ok: false, authRequired: true }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "same_origin_required" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json({ ok: false, error: "request_too_large" }, { status: 413, headers: { "Cache-Control": "no-store" } });
  }
  const secret = process.env.STARFIELD_DEV_ACCESS_TOKEN ?? "";
  if (secret.length < 32) {
    return NextResponse.json({ ok: false, error: "server_access_token_not_configured" }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const token = (body as { token?: unknown } | null)?.token;
  if (typeof token !== "string" || token.length !== secret.length) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const expected = Buffer.from(secret, "utf8");
  const supplied = Buffer.from(token, "utf8");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE, sessionCookieValue(secret), {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "strict",
    path: "/",
    maxAge: 3600,
  });
  return response;
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "same_origin_required" }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return response;
}
