import Anthropic from "@anthropic-ai/sdk";
import speech from "@google-cloud/speech";
import { getSecret } from "../config/secrets";
import {
  AI_MAX_TOKENS,
  AI_TIMEOUT_MS,
  MAX_RETRIES,
} from "../config/constants";
import { CoachingScores, CoachingCorrection } from "../types";

let client: Anthropic | null = null;

async function getClient(): Promise<Anthropic> {
  if (!client) {
    const apiKey = await getSecret("ANTHROPIC_API_KEY");
    client = new Anthropic({ apiKey, timeout: AI_TIMEOUT_MS });
  }
  return client;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof Anthropic.APIError) {
    return err.status === 429 || err.status === 500 || err.status === 529;
  }
  if (err instanceof Error && err.name === "AbortError") {
    return true;
  }
  return false;
}

function getRetryAfterMs(err: unknown): number | null {
  if (err instanceof Anthropic.APIError && err.status === 429) {
    const header = (err.headers as Record<string, string>)?.["retry-after"];
    if (header) {
      const seconds = Number(header);
      if (!Number.isNaN(seconds)) {
        return seconds * 1000;
      }
    }
  }
  return null;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ChatCompletionResult {
  text: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
}

export async function chatCompletion(
  messages: Array<{ role: string; content: string }>,
  maxTokens?: number
): Promise<ChatCompletionResult> {
  const anthropic = await getClient();
  let lastError: unknown;

  // Separate system message from conversation messages
  const systemMessage = messages.find((m) => m.role === "system");
  const conversationMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-20250514",
        system: systemMessage?.content,
        messages: conversationMessages,
        max_tokens: maxTokens ?? AI_MAX_TOKENS,
        temperature: 0.7,
      });

      const textBlock = response.content.find((b) => b.type === "text");
      return {
        text: textBlock?.type === "text" ? textBlock.text : "",
        usage: {
          promptTokens: response.usage.input_tokens,
          completionTokens: response.usage.output_tokens,
        },
      };
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || attempt === MAX_RETRIES - 1) {
        break;
      }
      const retryAfter = getRetryAfterMs(err);
      const backoffMs = retryAfter ?? 1000 * Math.pow(2, attempt);
      await sleep(backoffMs);
    }
  }

  throw lastError;
}

// ── Coaching feedback via Tool Use ──

const COACHING_TOOL_NAME = "provide_coaching_feedback";

const COACHING_TOOL = {
  name: COACHING_TOOL_NAME,
  description:
    "Provide structured coaching feedback. The formatted_response field contains the user-visible Japanese text shown in LINE; the other fields capture machine-readable scoring and corrections for analytics.",
  input_schema: {
    type: "object" as const,
    properties: {
      formatted_response: {
        type: "string",
        description:
          "User-visible Japanese feedback in 400-500 characters following the format defined in the system prompt (✅ 良い点 / 📝 修正 / 💡 3層 / 🎯 場面 / 🔄 5軸スコア).",
      },
      scores: {
        type: "object",
        description:
          "Numeric 1-5 score per axis. fluency must be null for text input and 1-5 for voice input.",
        properties: {
          structure: { type: "integer", minimum: 1, maximum: 5 },
          depth: { type: "integer", minimum: 1, maximum: 5 },
          english: { type: "integer", minimum: 1, maximum: 5 },
          fluency: { type: ["integer", "null"], minimum: 1, maximum: 5 },
          hospitality: { type: "integer", minimum: 1, maximum: 5 },
        },
        required: ["structure", "depth", "english", "fluency", "hospitality"],
      },
      corrections: {
        type: "array",
        description:
          "Structured list of corrections made in the response. Empty array if no corrections.",
        items: {
          type: "object",
          properties: {
            before: { type: "string" },
            after: { type: "string" },
            reason: { type: "string" },
          },
          required: ["before", "after", "reason"],
        },
      },
      level_assessment: {
        type: ["string", "null"],
        enum: ["beginner", "intermediate", "advanced", null],
        description:
          "Assigned/updated level if the system prompt asked you to assess. Null otherwise.",
      },
    },
    required: ["formatted_response", "scores", "corrections"],
  },
};

export interface CoachingResult {
  text: string;
  scores: CoachingScores;
  corrections: CoachingCorrection[];
  levelAssessment: "beginner" | "intermediate" | "advanced" | null;
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
}

function isCoachingScores(value: unknown): value is CoachingScores {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const numAxes = ["structure", "depth", "english", "hospitality"] as const;
  for (const k of numAxes) {
    if (typeof v[k] !== "number") return false;
  }
  if (v.fluency !== null && typeof v.fluency !== "number") return false;
  return true;
}

function isCorrections(value: unknown): value is CoachingCorrection[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (c) =>
      c &&
      typeof c === "object" &&
      typeof (c as Record<string, unknown>).before === "string" &&
      typeof (c as Record<string, unknown>).after === "string" &&
      typeof (c as Record<string, unknown>).reason === "string"
  );
}

export async function chatCompletionWithCoaching(
  messages: Array<{ role: string; content: string }>,
  maxTokens?: number
): Promise<CoachingResult> {
  const anthropic = await getClient();
  let lastError: unknown;

  const systemMessage = messages.find((m) => m.role === "system");
  const conversationMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-20250514",
        system: systemMessage?.content,
        messages: conversationMessages,
        max_tokens: maxTokens ?? AI_MAX_TOKENS,
        temperature: 0.7,
        tools: [COACHING_TOOL] as never,
        tool_choice: { type: "tool", name: COACHING_TOOL_NAME } as never,
      });

      const toolBlock = response.content.find(
        (b) => b.type === "tool_use" && b.name === COACHING_TOOL_NAME
      );
      if (!toolBlock || toolBlock.type !== "tool_use") {
        throw new Error("Coaching tool was not invoked by the model");
      }

      const input = toolBlock.input as Record<string, unknown>;
      const formattedResponse = input.formatted_response;
      if (typeof formattedResponse !== "string") {
        throw new Error("formatted_response missing or not a string");
      }
      if (!isCoachingScores(input.scores)) {
        throw new Error("scores missing or malformed");
      }
      const corrections = isCorrections(input.corrections) ? input.corrections : [];
      const rawLevel = input.level_assessment;
      const levelAssessment =
        rawLevel === "beginner" || rawLevel === "intermediate" || rawLevel === "advanced"
          ? rawLevel
          : null;

      return {
        text: formattedResponse,
        scores: input.scores,
        corrections,
        levelAssessment,
        usage: {
          promptTokens: response.usage.input_tokens,
          completionTokens: response.usage.output_tokens,
        },
      };
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || attempt === MAX_RETRIES - 1) {
        break;
      }
      const retryAfter = getRetryAfterMs(err);
      const backoffMs = retryAfter ?? 1000 * Math.pow(2, attempt);
      await sleep(backoffMs);
    }
  }

  throw lastError;
}

export async function transcribeAudio(
  audioBuffer: Buffer,
  languageCode: string = "en-US"
): Promise<string> {
  const speechClient = new speech.SpeechClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const audioBytes = audioBuffer.toString("base64");
      const [response] = await speechClient.recognize({
        audio: { content: audioBytes },
        config: {
          encoding: "OGG_OPUS" as const,
          sampleRateHertz: 16000,
          languageCode,
          model: "latest_long",
          enableAutomaticPunctuation: true,
        },
      });

      const transcription = response.results
        ?.map((result) => result.alternatives?.[0]?.transcript)
        .filter(Boolean)
        .join(" ");

      return transcription ?? "";
    } catch (err) {
      lastError = err;
      if (attempt === MAX_RETRIES - 1) {
        break;
      }
      const backoffMs = 1000 * Math.pow(2, attempt);
      await sleep(backoffMs);
    }
  }

  throw lastError;
}
