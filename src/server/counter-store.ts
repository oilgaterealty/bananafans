import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  open,
  readFile,
  rename,
  rm,
} from "node:fs/promises";
import path from "node:path";

const DEFAULT_BASELINE = -1;

type CounterDocument = {
  count: number;
  updatedAt: string;
};

export class FileCounterStore {
  private readonly baseline: number;
  private cachedCount: number | null = null;
  private initialization: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    baseline = DEFAULT_BASELINE,
  ) {
    if (!Number.isSafeInteger(baseline)) {
      throw new Error("Counter baseline must be a safe integer");
    }
    this.baseline = baseline;
  }

  initialize(): Promise<void> {
    if (!this.initialization) {
      this.initialization = this.enqueue(async () => {
        await mkdir(path.dirname(this.filePath), {
          recursive: true,
          mode: 0o700,
        });
        try {
          this.cachedCount = await this.readFileStrict();
        } catch (error: unknown) {
          if (!isMissingFile(error)) throw error;
          await this.writeAtomic(this.baseline);
          this.cachedCount = this.baseline;
        }
      });
    }
    return this.initialization;
  }

  async read(): Promise<number> {
    await this.initialize();
    return this.enqueue(async () => this.requireCachedCount());
  }

  async increment(): Promise<number> {
    await this.initialize();
    return this.enqueue(async () => {
      const current = this.requireCachedCount();
      if (current >= Number.MAX_SAFE_INTEGER) {
        throw new Error("Counter reached the maximum safe integer");
      }
      const next = current + 1;
      await this.writeAtomic(next);
      this.cachedCount = next;
      return next;
    });
  }

  async reset(): Promise<number> {
    await this.initialize();
    return this.enqueue(async () => {
      await this.writeAtomic(this.baseline);
      this.cachedCount = this.baseline;
      return this.baseline;
    });
  }

  async checkReady(): Promise<void> {
    await this.initialize();
    await this.enqueue(async () => {
      await access(
        path.dirname(this.filePath),
        fsConstants.R_OK | fsConstants.W_OK,
      );
      const persisted = await this.readFileStrict();
      if (persisted !== this.requireCachedCount()) {
        throw new Error("Counter file changed outside this process");
      }
    });
  }

  private requireCachedCount(): number {
    if (this.cachedCount === null) {
      throw new Error("Counter store is not initialized");
    }
    return this.cachedCount;
  }

  private async readFileStrict(): Promise<number> {
    const raw = await readFile(this.filePath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Counter file is not valid JSON");
    }

    const count = (parsed as Partial<CounterDocument> | null)?.count;
    if (typeof count !== "number" || !Number.isSafeInteger(count)) {
      throw new Error("Counter file does not contain a safe integer");
    }
    return count;
  }

  private async writeAtomic(count: number): Promise<void> {
    const tempPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    const document: CounterDocument = {
      count,
      updatedAt: new Date().toISOString(),
    };
    let handle: Awaited<ReturnType<typeof open>> | null = null;

    try {
      handle = await open(tempPath, "wx", 0o600);
      await handle.writeFile(`${JSON.stringify(document, null, 2)}\n`, "utf8");
      await handle.sync();
      await handle.close();
      handle = null;
      await rename(tempPath, this.filePath);
      await chmod(this.filePath, 0o600);
    } catch (error) {
      if (handle) await handle.close().catch(() => undefined);
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
