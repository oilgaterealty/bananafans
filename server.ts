import type { Server } from "node:http";
import path from "node:path";
import type { RequestHandler } from "express";
import { createApplication } from "./src/server/app";
import { FileCounterStore } from "./src/server/counter-store";

const isProduction = process.env.NODE_ENV === "production";
const port = parsePort(process.env.PORT);
const host = process.env.HOST?.trim() || "0.0.0.0";
const dataDir =
  process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");

async function startServer(): Promise<void> {
  const counterStore = new FileCounterStore(
    path.join(dataDir, "visitor-count.json"),
  );
  await counterStore.initialize();

  let developmentMiddleware: RequestHandler | undefined;
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    developmentMiddleware = vite.middlewares;
  }

  const app = createApplication({
    counterStore,
    distDir: path.join(process.cwd(), "dist"),
    developmentMiddleware,
    enableDevelopmentUpload: !isProduction,
    developmentVideoPath: path.join(
      process.cwd(),
      "public",
      "videos",
      "bananafans-avatar-loop.mp4",
    ),
  });

  const server = await listen(app, port, host);
  console.log(`[server] BananaFans listening on ${host}:${port}`);

  const shutdown = (signal: NodeJS.Signals) => {
    console.log(`[server] ${signal} received; stopping`);
    server.close((error) => {
      if (error) {
        console.error("[server] graceful shutdown failed:", error.message);
        process.exitCode = 1;
      }
      process.exit();
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

function parsePort(value: string | undefined): number {
  if (!value) return 3000;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  return parsed;
}

function listen(
  app: ReturnType<typeof createApplication>,
  selectedPort: number,
  selectedHost: string,
): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(selectedPort, selectedHost, () => {
      server.off("error", reject);
      resolve(server);
    });
    server.once("error", reject);
  });
}

startServer().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "unknown startup error";
  console.error("[server] startup failed:", message);
  process.exitCode = 1;
});
