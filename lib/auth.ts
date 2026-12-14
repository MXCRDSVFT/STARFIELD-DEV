import { createHmac, timingSafeEqual } from "node:crypto";

export const AUTH_COOKIE = "starfield_dev_session";
const SESSION_LABEL = "starfield-dev-session-v1";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isLoopback(request: Request): boolean {
  try {
    const hostname = new URL(request.url).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

export function sessionCookieValue(secret: string): string {
  return createHmac("sha256", secret).update(SESSION_LABEL).digest("hex");
}

function cookieValue(request: Request): string {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === AUTH_COOKIE) return rest.join("=");
  }
  return "";
}

export function isAuthorized(request: Request): boolean {
  if (!sameOrigin(request)) return false;
  const secret = process.env.STARFIELD_DEV_ACCESS_TOKEN ?? "";
  if (!secret) return isLoopback(request);
  if (secret.length < 32) return false;
  const presented = cookieValue(request);
  if (!presented) return false;
  const expectedBytes = Buffer.from(sessionCookieValue(secret), "utf8");
  const presentedBytes = Buffer.from(presented, "utf8");
  if (expectedBytes.length !== presentedBytes.length) return false;
  return timingSafeEqual(expectedBytes, presentedBytes);
}
