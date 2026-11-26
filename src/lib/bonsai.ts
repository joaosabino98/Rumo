import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { aiJobs } from "@/db/schema";

interface QueueTask<T> {
  jobId: string;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

class BonsaiFifoQueue {
  private queue: QueueTask<unknown>[] = [];
  private running = false;
  private activeJobId: string | null = null;

  getStatus() {
    return {
      running: this.running,
      activeJobId: this.activeJobId,
      queuedCount: this.queue.length,
    };
  }

  enqueue<T>(jobId: string, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        jobId,
        run,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  private async drain() {
    if (this.running) return;
    const next = this.queue.shift();
    if (!next) return;

    this.running = true;
    this.activeJobId = next.jobId;

    try {
      const result = await next.run();
      next.resolve(result);
    } catch (err) {
      next.reject(err);
    } finally {
      this.running = false;
      this.activeJobId = null;
      this.drain();
    }
  }
}

const globalForQueue = globalThis as unknown as {
  rumoBonsaiQueue?: BonsaiFifoQueue;
};

export const bonsaiQueue =
  globalForQueue.rumoBonsaiQueue ?? new BonsaiFifoQueue();
globalForQueue.rumoBonsaiQueue = bonsaiQueue;

export interface BonsaiJsonCallOptions {
  tripId: string;
  jobType: "full_plan" | "reoptimize_day" | "discover_places" | "parse_flight";
  systemPrompt: string;
  userPrompt: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
}

export async function runBonsaiJob<T>(
  options: BonsaiJsonCallOptions
): Promise<{ jobId: string; data: T }> {
  ensureSchema();
  const jobId = `job-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await db.insert(aiJobs).values({
    id: jobId,
    tripId: options.tripId,
    jobType: options.jobType,
    status: "queued",
    inputJson: JSON.stringify({
      promptPreview: options.userPrompt.slice(0, 400),
      schemaName: options.schemaName,
    }),
    createdAt: now,
  });

  const data = await bonsaiQueue.enqueue<T>(jobId, async () => {
    await db
      .update(aiJobs)
      .set({ status: "running" })
      .where(eq(aiJobs.id, jobId));

    const baseUrl = (
      process.env.BONSAI_BASE_URL || "http://127.0.0.1:8080/v1"
    ).replace(/\/$/, "");

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 180_000);

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "Ternary-Bonsai-2.5-27B",
          temperature: options.temperature ?? 0.35,
          max_tokens: options.maxTokens ?? 1800,
          messages: [
            { role: "system", content: options.systemPrompt },
            { role: "user", content: options.userPrompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: options.schemaName,
              strict: true,
              schema: options.jsonSchema,
            },
          },
        }),
      });
      clearTimeout(timeout);

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        throw new Error(
          `Bonsai server returned HTTP ${response.status}: ${errText.slice(0, 200)}`
        );
      }

      const json = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const rawContent = json.choices?.[0]?.message?.content?.trim();
      if (!rawContent) {
        throw new Error("Empty response from Bonsai server.");
      }

      const cleaned = rawContent
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/, "");

      const parsed = JSON.parse(cleaned) as T;

      await db
        .update(aiJobs)
        .set({
          status: "completed",
          resultJson: JSON.stringify(parsed),
          completedAt: new Date().toISOString(),
        })
        .where(eq(aiJobs.id, jobId));

      return parsed;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown Bonsai error";
      await db
        .update(aiJobs)
        .set({
          status: "failed",
          error: message,
          completedAt: new Date().toISOString(),
        })
        .where(eq(aiJobs.id, jobId));
      throw err;
    }
  });

  return { jobId, data };
}

export async function checkBonsaiHealth(): Promise<{
  online: boolean;
  baseUrl: string;
  queue: ReturnType<BonsaiFifoQueue["getStatus"]>;
}> {
  const baseUrl = (
    process.env.BONSAI_BASE_URL || "http://127.0.0.1:8080/v1"
  ).replace(/\/$/, "");
  const healthUrl = baseUrl.replace(/\/v1$/, "") + "/health";

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timeout);
    return {
      online: res.ok,
      baseUrl,
      queue: bonsaiQueue.getStatus(),
    };
  } catch {
    return {
      online: false,
      baseUrl,
      queue: bonsaiQueue.getStatus(),
    };
  }
}
