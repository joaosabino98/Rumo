import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { aiJobs } from "@/db/schema";

export type AiJobType =
  | "full_plan"
  | "bootstrap_itinerary"
  | "reoptimize_day"
  | "discover_places"
  | "recommend_areas"
  | "parse_flight"
  | "trip_chat";

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type AiProviderKind = "gemini" | "openai-compatible";

export type GeminiThinkingLevel = "low" | "medium" | "high" | "xhigh";

export interface ResolvedAiConfig {
  provider: AiProviderKind;
  model: string;
  baseUrl: string;
  apiKey: string;
  isLocalEndpoint: boolean;
}

export interface AiJsonCallOptions {
  tripId?: string;
  jobType: AiJobType;
  systemPrompt: string;
  userPrompt: string;
  messages?: AiChatMessage[];
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
}

// Interactions API is GA on v1 (and v1beta with Api-Revision: 2026-05-20)
const DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1";
const DEFAULT_GEMINI_MODEL = "gemini-4-neon";
const DEFAULT_GEMINI_CHAT_MODEL = "gemini-4-hydrogen";
const DEFAULT_LOCAL_BASE_URL = "http://127.0.0.1:8080/v1";
const DEFAULT_LOCAL_MODEL = "Ternary-Bonsai-2.5-27B";

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "127.0.0.1" ||
      host === "localhost" ||
      host === "::1" ||
      host === "[::1]" ||
      host === "0.0.0.0"
    );
  } catch {
    return false;
  }
}

export function normalizeModelId(
  rawModel: string,
  provider: AiProviderKind,
  baseUrl: string
): string {
  const trimmed = rawModel.trim().replace(/^models\//i, "");
  const normalizedAlias = trimmed.toLowerCase().replace(/[\s_]+/g, "-");

  const isNeonAlias =
    normalizedAlias === "neon" ||
    normalizedAlias === "gemini-neon" ||
    normalizedAlias === "gemini-4-neon" ||
    normalizedAlias === "google/gemini-4-neon";

  if (isNeonAlias) {
    if (
      provider === "openai-compatible" &&
      baseUrl.toLowerCase().includes("openrouter.ai")
    ) {
      return "google/gemini-4-neon";
    }
    return "gemini-4-neon";
  }

  const isHydrogenAlias =
    normalizedAlias === "hydrogen" ||
    normalizedAlias === "gemini-hydrogen" ||
    normalizedAlias === "gemini-4-hydrogen" ||
    normalizedAlias === "google/gemini-4-hydrogen";

  if (isHydrogenAlias) {
    if (
      provider === "openai-compatible" &&
      baseUrl.toLowerCase().includes("openrouter.ai")
    ) {
      return "google/gemini-4-hydrogen";
    }
    return "gemini-4-hydrogen";
  }

  // Upgrade deprecated legacy Gemini 1.5 / 2.0 / 2.5 model IDs to gemini-4-hydrogen
  if (
    provider === "gemini" &&
    /^gemini-(1\.5|2\.0|2\.5)\b/i.test(normalizedAlias)
  ) {
    return "gemini-4-hydrogen";
  }

  return trimmed;
}

function normalizeProvider(raw: string | undefined): AiProviderKind | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (
    cleaned === "gemini" ||
    cleaned === "google" ||
    cleaned === "google-genai"
  ) {
    return "gemini";
  }
  if (
    cleaned === "openai" ||
    cleaned === "openai-compatible" ||
    cleaned === "compatible" ||
    cleaned === "custom" ||
    cleaned === "local" ||
    cleaned === "bonsai"
  ) {
    return "openai-compatible";
  }
  return null;
}

export function resolveAiConfig(jobType?: AiJobType): ResolvedAiConfig {
  const isDiscover = jobType === "discover_places";
  const isChat = jobType === "trip_chat";

  const rawProvider =
    (isChat ? process.env.CHAT_AI_PROVIDER : undefined) ||
    (isDiscover ? process.env.DISCOVER_AI_PROVIDER : undefined) ||
    process.env.AI_PROVIDER;
  const explicitProvider = normalizeProvider(rawProvider);

  const geminiKey = (
    (isChat ? process.env.CHAT_AI_API_KEY : undefined) ||
    (isDiscover ? process.env.DISCOVER_AI_API_KEY : undefined) ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ""
  ).trim();

  const provider: AiProviderKind =
    explicitProvider ?? (geminiKey ? "gemini" : "openai-compatible");

  if (provider === "gemini") {
    const baseUrl = (
      (isChat ? process.env.CHAT_AI_BASE_URL : undefined) ||
      (isDiscover ? process.env.DISCOVER_AI_BASE_URL : undefined) ||
      process.env.GEMINI_BASE_URL ||
      (explicitProvider === "gemini" ? process.env.AI_BASE_URL : undefined) ||
      DEFAULT_GEMINI_BASE_URL
    )
      .trim()
      .replace(/\/$/, "");

    const apiKey = (geminiKey || process.env.AI_API_KEY || "").trim();

    const rawModel = isChat
      ? process.env.CHAT_AI_MODEL || DEFAULT_GEMINI_CHAT_MODEL
      : (isDiscover ? process.env.DISCOVER_AI_MODEL : undefined) ||
        process.env.GEMINI_MODEL ||
        process.env.AI_MODEL ||
        DEFAULT_GEMINI_MODEL;

    const model = normalizeModelId(rawModel, "gemini", baseUrl);

    return {
      provider: "gemini",
      model,
      baseUrl,
      apiKey,
      isLocalEndpoint: isLoopbackUrl(baseUrl),
    };
  }

  const baseUrl = (
    (isChat ? process.env.CHAT_AI_BASE_URL : undefined) ||
    (isDiscover ? process.env.DISCOVER_AI_BASE_URL : undefined) ||
    process.env.AI_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    process.env.BONSAI_BASE_URL ||
    DEFAULT_LOCAL_BASE_URL
  )
    .trim()
    .replace(/\/$/, "");

  const apiKey = (
    (isChat ? process.env.CHAT_AI_API_KEY : undefined) ||
    (isDiscover ? process.env.DISCOVER_AI_API_KEY : undefined) ||
    process.env.AI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    (baseUrl.includes("generativelanguage.googleapis.com") ? geminiKey : "") ||
    ""
  ).trim();

  const rawModel =
    (isChat ? process.env.CHAT_AI_MODEL : undefined) ||
    (isDiscover ? process.env.DISCOVER_AI_MODEL : undefined) ||
    process.env.AI_MODEL ||
    process.env.OPENAI_MODEL ||
    process.env.BONSAI_MODEL ||
    (baseUrl.includes("generativelanguage.googleapis.com")
      ? isChat
        ? DEFAULT_GEMINI_CHAT_MODEL
        : DEFAULT_GEMINI_MODEL
      : DEFAULT_LOCAL_MODEL);

  const model = normalizeModelId(rawModel, "openai-compatible", baseUrl);

  return {
    provider: "openai-compatible",
    model,
    baseUrl,
    apiKey,
    isLocalEndpoint: isLoopbackUrl(baseUrl),
  };
}

interface QueueTask<T> {
  jobId: string;
  maxConcurrency: number;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

class AiJobCoordinator {
  private queue: QueueTask<unknown>[] = [];
  private activeJobIds = new Set<string>();

  getStatus() {
    const firstActive = this.activeJobIds.values().next().value ?? null;
    return {
      running: this.activeJobIds.size > 0,
      activeJobId: firstActive,
      activeCount: this.activeJobIds.size,
      queuedCount: this.queue.length,
    };
  }

  enqueue<T>(
    jobId: string,
    maxConcurrency: number,
    run: () => Promise<T>
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        jobId,
        maxConcurrency: Math.max(1, maxConcurrency),
        run,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  private drain() {
    while (this.queue.length > 0) {
      const next = this.queue[0];
      if (this.activeJobIds.size >= next.maxConcurrency) {
        return;
      }
      this.queue.shift();
      this.activeJobIds.add(next.jobId);

      next
        .run()
        .then((result) => next.resolve(result))
        .catch((err) => next.reject(err))
        .finally(() => {
          this.activeJobIds.delete(next.jobId);
          this.drain();
        });
    }
  }
}

const globalForCoordinator = globalThis as unknown as {
  rumoAiCoordinator?: AiJobCoordinator;
  rumoAiHealthCache?: Map<string, { online: boolean; checkedAt: number }>;
};

export const aiCoordinator =
  globalForCoordinator.rumoAiCoordinator ?? new AiJobCoordinator();
globalForCoordinator.rumoAiCoordinator = aiCoordinator;

const healthCache =
  globalForCoordinator.rumoAiHealthCache ??
  new Map<string, { online: boolean; checkedAt: number }>();
globalForCoordinator.rumoAiHealthCache = healthCache;

function stripMarkdownFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export interface GeminiInteractionPayload {
  output_text?: string | null;
  steps?: {
    type?: string;
    content?: {
      type?: string;
      text?: string;
    }[];
  }[];
  outputs?: {
    type?: string;
    text?: string;
  }[];
}

export function extractGeminiInteractionText(
  payload: GeminiInteractionPayload
): string {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  if (Array.isArray(payload.steps) && payload.steps.length > 0) {
    const chunks: string[] = [];
    let collectingModelOutput = false;

    for (let i = payload.steps.length - 1; i >= 0; i--) {
      const step = payload.steps[i];
      if (step?.type === "model_output") {
        collectingModelOutput = true;
        const stepText = (step.content ?? [])
          .filter((part) => part?.type === "text" && typeof part.text === "string")
          .map((part) => part.text as string)
          .join("");
        if (stepText) {
          chunks.unshift(stepText);
        }
      } else if (collectingModelOutput) {
        break;
      }
    }

    const joined = chunks.join("").trim();
    if (joined) return joined;
  }

  if (Array.isArray(payload.outputs) && payload.outputs.length > 0) {
    const text = payload.outputs
      .filter((o) => typeof o?.text === "string")
      .map((o) => o.text as string)
      .join("")
      .trim();
    if (text) return text;
  }

  return "";
}

function resolveGeminiThinkingLevel(jobType: AiJobType): GeminiThinkingLevel {
  const raw = (
    process.env.GEMINI_THINKING_LEVEL ||
    process.env.AI_THINKING_LEVEL ||
    ""
  )
    .trim()
    .toLowerCase();

  if (
    raw === "low" ||
    raw === "medium" ||
    raw === "high" ||
    raw === "xhigh"
  ) {
    return raw;
  }

  if (
    jobType === "discover_places" ||
    jobType === "recommend_areas" ||
    jobType === "parse_flight" ||
    jobType === "trip_chat"
  ) {
    return "low";
  }
  return "medium";
}

function buildGeminiInput(options: AiJsonCallOptions): string {
  if (!options.messages || options.messages.length === 0) {
    return options.userPrompt;
  }

  const transcript = options.messages
    .map((m) => `${m.role === "user" ? "Traveler" : "Guide"}: ${m.content}`)
    .join("\n\n");

  if (!options.userPrompt.trim()) {
    return transcript;
  }

  return `${options.userPrompt}\n\nConversation:\n${transcript}`;
}

function supportsThinkingLevels(model: string): boolean {
  return /^gemini-(4|3\.5|3\.6|3\.8|3\.1)\b/i.test(model);
}

function ignoresSamplingTemperature(model: string): boolean {
  return /^gemini-(4|3\.6|3\.8)\b/i.test(model);
}

async function callGeminiInteractionsJson<T>(
  config: ResolvedAiConfig,
  options: AiJsonCallOptions,
  signal: AbortSignal
): Promise<T> {
  if (!config.apiKey) {
    throw new Error("Missing GEMINI_API_KEY for Gemini provider.");
  }

  const generationConfig: Record<string, unknown> = {
    max_output_tokens: Math.max((options.maxTokens ?? 2048) * 8, 16384),
  };

  if (supportsThinkingLevels(config.model)) {
    generationConfig.thinking_level = resolveGeminiThinkingLevel(
      options.jobType
    );
  }

  if (!ignoresSamplingTemperature(config.model) && options.temperature !== undefined) {
    generationConfig.temperature = options.temperature;
  }

  const response = await fetch(`${config.baseUrl}/interactions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
      "Api-Revision": "2026-05-20",
    },
    signal,
    body: JSON.stringify({
      model: config.model,
      system_instruction: options.systemPrompt,
      input: buildGeminiInput(options),
      store: false,
      generation_config: generationConfig,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: options.jsonSchema,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Gemini Interactions API returned HTTP ${response.status}: ${errText.slice(0, 240)}`
    );
  }

  const json = (await response.json()) as GeminiInteractionPayload;
  const rawText = extractGeminiInteractionText(json);

  if (!rawText) {
    throw new Error("Empty response from Gemini Interactions API.");
  }

  return JSON.parse(stripMarkdownFences(rawText)) as T;
}

async function callOpenAiCompatibleJson<T>(
  config: ResolvedAiConfig,
  options: AiJsonCallOptions,
  signal: AbortSignal
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const endpoint = `${config.baseUrl}/chat/completions`;
  const buildBody = (useJsonObjectFallback: boolean) => {
    const baseSystem = useJsonObjectFallback
      ? `${options.systemPrompt}\n\nRespond ONLY with valid JSON conforming to this schema:\n${JSON.stringify(
          options.jsonSchema
        )}`
      : options.systemPrompt;

    const chatMessages =
      options.messages && options.messages.length > 0
        ? [
            {
              role: "system" as const,
              content: options.userPrompt.trim()
                ? `${baseSystem}\n\n${options.userPrompt}`
                : baseSystem,
            },
            ...options.messages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          ]
        : [
            { role: "system" as const, content: baseSystem },
            { role: "user" as const, content: options.userPrompt },
          ];

    return JSON.stringify({
      model: config.model,
      temperature: options.temperature ?? 0.35,
      max_tokens: options.maxTokens ?? 1800,
      messages: chatMessages,
      response_format: useJsonObjectFallback
        ? { type: "json_object" }
        : {
            type: "json_schema",
            json_schema: {
              name: options.schemaName,
              strict: true,
              schema: options.jsonSchema,
            },
          },
    });
  };

  let response = await fetch(endpoint, {
    method: "POST",
    headers,
    signal,
    body: buildBody(false),
  });

  if (response.status === 400) {
    const firstErr = await response.text().catch(() => "");
    if (/response_format|json_schema/i.test(firstErr)) {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        signal,
        body: buildBody(true),
      });
    } else {
      throw new Error(
        `AI endpoint returned HTTP 400: ${firstErr.slice(0, 240)}`
      );
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `AI endpoint returned HTTP ${response.status}: ${errText.slice(0, 240)}`
    );
  }

  const json = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const rawContent = json.choices?.[0]?.message?.content?.trim();
  if (!rawContent) {
    throw new Error("Empty response from AI endpoint.");
  }

  return JSON.parse(stripMarkdownFences(rawContent)) as T;
}

async function safeRecordJobCreate(values: {
  id: string;
  tripId: string;
  jobType: string;
  inputJson: string;
  createdAt: string;
}) {
  try {
    ensureSchema();
    await db.insert(aiJobs).values({
      ...values,
      status: "queued",
    });
  } catch {
    // Allow stateless / read-only deployments to continue serving AI responses
  }
}

async function safeRecordJobUpdate(
  jobId: string,
  patch: Partial<{
    status: string;
    resultJson: string;
    error: string;
    completedAt: string;
  }>
) {
  try {
    await db.update(aiJobs).set(patch).where(eq(aiJobs.id, jobId));
  } catch {
    // Ignore audit log write failures in stateless environments
  }
}

export async function runAiJob<T>(
  options: AiJsonCallOptions
): Promise<{ jobId: string; data: T }> {
  const config = resolveAiConfig(options.jobType);
  const jobId = `job-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  if (options.tripId) {
    await safeRecordJobCreate({
      id: jobId,
      tripId: options.tripId,
      jobType: options.jobType,
      inputJson: JSON.stringify({
        promptPreview: options.userPrompt.slice(0, 400),
        schemaName: options.schemaName,
        provider: config.provider,
      }),
      createdAt: now,
    });
  }

  const configuredConcurrency = Number(process.env.AI_CONCURRENCY);
  const maxConcurrency =
    Number.isFinite(configuredConcurrency) && configuredConcurrency >= 1
      ? Math.floor(configuredConcurrency)
      : config.isLocalEndpoint
      ? 1
      : 6;

  const data = await aiCoordinator.enqueue<T>(
    jobId,
    maxConcurrency,
    async () => {
      await safeRecordJobUpdate(jobId, { status: "running" });

      const controller = new AbortController();
      const timeoutMs = Number(process.env.AI_TIMEOUT_MS) || 180_000;
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const parsed =
          config.provider === "gemini"
            ? await callGeminiInteractionsJson<T>(
                config,
                options,
                controller.signal
              )
            : await callOpenAiCompatibleJson<T>(
                config,
                options,
                controller.signal
              );

        await safeRecordJobUpdate(jobId, {
          status: "completed",
          resultJson: JSON.stringify(parsed),
          completedAt: new Date().toISOString(),
        });

        return parsed;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown AI provider error";
        await safeRecordJobUpdate(jobId, {
          status: "failed",
          error: message,
          completedAt: new Date().toISOString(),
        });
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    }
  );

  return { jobId, data };
}

export async function checkAiHealth(
  jobType: AiJobType = "discover_places"
): Promise<{
  online: boolean;
  queue: ReturnType<AiJobCoordinator["getStatus"]>;
}> {
  const config = resolveAiConfig(jobType);
  const keyFingerprint = config.apiKey
    ? crypto
        .createHash("sha256")
        .update(config.apiKey)
        .digest("hex")
        .slice(0, 8)
    : "nokey";
  const cacheKey = `${config.provider}|${config.baseUrl}|${config.model}|${keyFingerprint}`;
  const ttlMs = config.isLocalEndpoint ? 3_000 : 60_000;

  const cached = healthCache.get(cacheKey);
  if (cached && Date.now() - cached.checkedAt < ttlMs) {
    return {
      online: cached.online,
      queue: aiCoordinator.getStatus(),
    };
  }

  let online = false;

  if (config.provider === "gemini") {
    if (!config.apiKey) {
      online = false;
    } else {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const modelRes = await fetch(
          `${config.baseUrl}/models/${encodeURIComponent(config.model)}`,
          {
            headers: { "x-goog-api-key": config.apiKey },
            signal: controller.signal,
          }
        );
        if (modelRes.ok) {
          online = true;
        } else if (modelRes.status === 404) {
          const listRes = await fetch(`${config.baseUrl}/models?pageSize=1`, {
            headers: { "x-goog-api-key": config.apiKey },
            signal: controller.signal,
          });
          online = listRes.ok;
        }
        clearTimeout(timeout);
      } catch {
        online = false;
      }
    }
  } else {
    const headers: Record<string, string> = {};
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        config.isLocalEndpoint ? 1500 : 3500
      );

      if (config.isLocalEndpoint) {
        const healthUrl = config.baseUrl.replace(/\/v1$/, "") + "/health";
        const res = await fetch(healthUrl, {
          headers,
          signal: controller.signal,
        });
        if (res.ok) {
          online = true;
        } else {
          const modelsRes = await fetch(`${config.baseUrl}/models`, {
            headers,
            signal: controller.signal,
          });
          online = modelsRes.ok;
        }
      } else {
        const modelsRes = await fetch(`${config.baseUrl}/models`, {
          headers,
          signal: controller.signal,
        });
        online = modelsRes.ok;
      }

      clearTimeout(timeout);
    } catch {
      online = false;
    }
  }

  healthCache.set(cacheKey, { online, checkedAt: Date.now() });

  return {
    online,
    queue: aiCoordinator.getStatus(),
  };
}
