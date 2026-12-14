import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("all provider, logs, and template APIs require local/operator authorization", () => {
  const routes = [
    "app/api/kimi/route.ts",
    "app/api/openai/route.ts",
    "app/api/kimi/stream/route.ts",
    "app/api/openai/stream/route.ts",
    "app/api/logs/route.ts",
    "app/api/templates/route.ts",
  ];
  for (const route of routes) {
    const source = read(route);
    assert.match(source, /isAuthorized\(req\)/, route);
  }
});

test("remote access requires a server-only access token and HttpOnly session", () => {
  const auth = read("lib/auth.ts");
  const route = read("app/api/auth/route.ts");
  const gate = read("components/AuthGate.tsx");
  assert.match(auth, /STARFIELD_DEV_ACCESS_TOKEN/);
  assert.match(auth, /timingSafeEqual/);
  assert.match(route, /httpOnly: true/);
  assert.match(route, /sameSite: "strict"/);
  assert.match(gate, /fetch\("\/api\/auth"/);
  assert.doesNotMatch(gate, /localStorage\s*\.|sessionStorage\s*\./);
});

test("hidden reasoning and raw provider payloads are not returned or persisted", () => {
  for (const path of ["lib/kimi.ts", "lib/openai.ts", "app/page.tsx", "app/chat/page.tsx", "app/compare/page.tsx"]) {
    const source = read(path);
    assert.doesNotMatch(source, /reasoningContent|reasoning_content|raw:\s*result/);
  }
  const logger = read("lib/logger.ts");
  assert.match(logger, /reasoningContent: _reasoningContent/);
  assert.match(logger, /reasoning_content: _reasoningContentSnake/);
  assert.match(logger, /raw: _raw/);
});

test("legacy logs are sanitized before the authenticated logs endpoint returns them", () => {
  assert.match(read("lib/logger.ts"), /sanitizeLogEntry\(JSON\.parse\(line\)\)/);
  assert.match(read("app/api/logs/route.ts"), /isAuthorized\(req\)/);
});

test("sandbox scripts bind to loopback and prompt templates are allowlisted", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts.dev, /127\.0\.0\.1/);
  assert.match(pkg.scripts.start, /127\.0\.0\.1/);
  assert.match(read("lib/prompts.ts"), /listTemplates\(\)\.includes\(name\)/);
  assert.equal(existsSync(new URL("../.env.example", import.meta.url)), true);
});
