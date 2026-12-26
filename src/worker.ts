const BASELINE = -1;
const COUNTER_KEY = "count";
const RESET_KEY = "oilgate-private-count";

interface CounterKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface StaticAssets {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  VISITOR_COUNTER: CounterKV;
  ASSETS: StaticAssets;
}

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://qapbcjvcslablonfpuyd.supabase.co",
    "font-src 'self' https://fonts.gstatic.com data:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "img-src 'self' data: https://oilgateai.com https://*.google-analytics.com https://*.analytics.google.com",
    "media-src 'self'",
    "object-src 'none'",
    "script-src 'self' https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  ].join("; "),
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy":
    "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    },
  });
}

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function safeCount(raw: string | null): number {
  if (raw === null) return BASELINE;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : BASELINE;
}

async function readCount(env: Env): Promise<number> {
  return safeCount(await env.VISITOR_COUNTER.get(COUNTER_KEY));
}

async function visitCount(env: Env): Promise<Response> {
  try {
    return jsonResponse({ count: await readCount(env) });
  } catch (error) {
    console.error("[visit-count] failed", error);
    return jsonResponse({ error: "Failed to read counter" }, 500);
  }
}

async function visit(request: Request, env: Env): Promise<Response> {
  try {
    const url = new URL(request.url);
    if (url.searchParams.get("reset") === RESET_KEY) {
      await env.VISITOR_COUNTER.put(COUNTER_KEY, String(BASELINE));
      return jsonResponse({ count: BASELINE, reset: true });
    }

    const current = await readCount(env);
    if (current >= Number.MAX_SAFE_INTEGER) {
      return jsonResponse({ error: "Counter reached the maximum safe integer" }, 500);
    }

    const next = current + 1;
    await env.VISITOR_COUNTER.put(COUNTER_KEY, String(next));
    return jsonResponse({ count: next });
  } catch (error) {
    console.error("[visit] failed", error);
    return jsonResponse({ error: "Failed to update counter" }, 500);
  }
}

async function health(env: Env, status: "live" | "ready"): Promise<Response> {
  if (status === "live") {
    return jsonResponse({ service: "bananafans", status: "live" });
  }

  try {
    await env.VISITOR_COUNTER.get(COUNTER_KEY);
    return jsonResponse({ service: "bananafans", status: "ready" });
  } catch (error) {
    console.error("[ready] failed", error);
    return jsonResponse({ service: "bananafans", status: "not_ready" }, 503);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/live" && request.method === "GET") {
      return health(env, "live");
    }
    if (
      (url.pathname === "/ready" || url.pathname === "/healthz") &&
      request.method === "GET"
    ) {
      return health(env, "ready");
    }
    if (url.pathname === "/api/visit-count" && request.method === "GET") {
      return visitCount(env);
    }
    if (url.pathname === "/api/visit" && request.method === "POST") {
      return visit(request, env);
    }
    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
};
