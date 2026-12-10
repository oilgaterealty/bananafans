import fs from "node:fs";
import path from "node:path";
import express, { type Express, type RequestHandler } from "express";
import type { FileCounterStore } from "./counter-store";

const RESET_KEY = "oilgate-private-count";

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "connect-src 'self'",
    "font-src 'self' https://fonts.gstatic.com data:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "img-src 'self' data: https://oilgateai.com",
    "media-src 'self'",
    "object-src 'none'",
    "script-src 'self'",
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

export type ApplicationOptions = {
  counterStore: FileCounterStore;
  distDir: string;
  developmentMiddleware?: RequestHandler;
  enableDevelopmentUpload?: boolean;
  developmentVideoPath?: string;
};

export function createApplication(options: ApplicationOptions): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use((_request, response, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.setHeader(name, value);
    }
    next();
  });

  app.get("/live", (_request, response) => {
    noStore(response);
    response.status(200).json({ service: "bananafans", status: "live" });
  });

  const handleReadiness = async (
    _request: express.Request,
    response: express.Response,
  ) => {
    noStore(response);
    try {
      await options.counterStore.checkReady();
      response.status(200).json({ service: "bananafans", status: "ready" });
    } catch (error: unknown) {
      logError("readiness check failed", error);
      response.status(503).json({ service: "bananafans", status: "not_ready" });
    }
  };

  app.get("/ready", handleReadiness);
  app.get("/healthz", handleReadiness);

  app.post("/api/visit", async (request, response) => {
    noStore(response);
    try {
      if (request.query.reset === RESET_KEY) {
        const count = await options.counterStore.reset();
        response.status(200).json({ count, reset: true });
        return;
      }
      const count = await options.counterStore.increment();
      response.status(200).json({ count });
    } catch (error: unknown) {
      logError("counter increment failed", error);
      response.status(500).json({ error: "Failed to update counter" });
    }
  });

  app.get("/api/visit-count", async (_request, response) => {
    noStore(response);
    try {
      const count = await options.counterStore.read();
      response.status(200).json({ count });
    } catch (error: unknown) {
      logError("counter read failed", error);
      response.status(500).json({ error: "Failed to read counter" });
    }
  });

  if (options.enableDevelopmentUpload && options.developmentVideoPath) {
    app.post(
      "/api/dev-upload",
      express.raw({ type: "application/octet-stream", limit: "100mb" }),
      createDevelopmentUploadHandler(options.developmentVideoPath),
    );
  }

  app.use("/api", (_request, response) => {
    noStore(response);
    response.status(404).json({ error: "Not found" });
  });

  if (options.developmentMiddleware) {
    app.use(options.developmentMiddleware);
  } else {
    app.use(
      express.static(options.distDir, {
        dotfiles: "deny",
        index: false,
        redirect: false,
        setHeaders(response, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            response.setHeader(
              "Cache-Control",
              "public, max-age=31536000, immutable",
            );
          } else if (filePath.endsWith(".html")) {
            response.setHeader("Cache-Control", "no-cache");
          } else {
            response.setHeader("Cache-Control", "public, max-age=3600");
          }
        },
      }),
    );

    app.get("*", (_request, response) => {
      response.setHeader("Cache-Control", "no-cache");
      response.sendFile(path.join(options.distDir, "index.html"));
    });
  }

  app.use(((error, _request, response, _next) => {
    logError("unhandled request error", error);
    if (!response.headersSent) {
      noStore(response);
      response.status(500).json({ error: "Internal server error" });
    }
  }) as express.ErrorRequestHandler);

  return app;
}

function createDevelopmentUploadHandler(targetPath: string): RequestHandler {
  return (request, response) => {
    try {
      if (
        !Buffer.isBuffer(request.body) ||
        request.body.length < 12 ||
        request.body.subarray(4, 8).toString() !== "ftyp"
      ) {
        response.status(400).json({ error: "A valid MP4 payload is required" });
        return;
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, request.body, { mode: 0o600 });
      noStore(response);
      response.status(200).json({ success: true, size: request.body.length });
    } catch (error: unknown) {
      logError("development upload failed", error);
      noStore(response);
      response.status(500).json({ error: "Failed to save upload" });
    }
  };
}

function noStore(response: express.Response): void {
  response.setHeader("Cache-Control", "no-store");
}

function logError(context: string, error: unknown): void {
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`[server] ${context}: ${message}`);
}
