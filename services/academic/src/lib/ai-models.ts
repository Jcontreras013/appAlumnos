import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { DRAFT_MESSAGES, PlanDraftError } from "./ai-assistant-errors";

/*
 * Lo común de los asistentes con IA (planificación y exámenes): mandar una indicación a Claude, Gemini
 * o Groq pidiendo una respuesta JSON con un formato dado, y traducir sus fallas a PlanDraftError
 * ("ocupado", "llegó a su límite", "mal configurado", "rechazó el contenido", "salió incompleto").
 * A ningún proveedor van nombres ni datos que identifiquen a un alumno.
 */

export interface JsonPrompt {
  system: string;
  prompt: string;
  /** Nombre corto del formato (Groq lo pide). */
  name: string;
  /** El formato como JSON Schema (Gemini y Groq). `closed` prohíbe claves de más (modo estricto). */
  schema: (options: { closed: boolean }) => Record<string, unknown>;
  /** El mismo formato con zod (Claude lo valida con él). */
  zod: z.ZodType;
  /** Tope de la respuesta en Groq (su capa gratuita cuenta los tokens por minuto). */
  maxTokens?: number;
}

/** Un proveedor que responde JSON: devuelve lo que respondió, ya leído (sin validar el contenido). */
export interface JsonModel {
  json(request: JsonPrompt): Promise<unknown>;
}

/** Quita un cerco ```json … ``` si el modelo lo agregara (con respuesta JSON no debería). */
export const unfence = (text: string) =>
  text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();

/** Lee el JSON que un proveedor devolvió como texto; si no se puede, sale como incompleto. */
export function parseJsonText(text: string, provider: string): unknown {
  try {
    return JSON.parse(unfence(text));
  } catch (err) {
    throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete, {
      cause: new Error(`${provider} no devolvió JSON`, { cause: err }),
    });
  }
}

/**
 * Varios proveedores en fila: si uno falla porque está ocupado, llegó a su límite, está mal
 * configurado o devolvió algo incompleto, se intenta con el siguiente. Un rechazo por el contenido no
 * se reintenta con otro (se respeta). Tampoco se pasa al siguiente si ya se gastó más de `budgetMs`.
 */
export async function runWithFallback<T, R>(
  items: Array<{ name: string; value: T }>,
  call: (value: T) => Promise<R>,
  options: {
    budgetMs?: number;
    onFallback?: (from: string, to: string, err: unknown) => void;
    now?: () => number;
  } = {},
): Promise<R> {
  if (items.length === 0) throw new Error("Hace falta al menos un proveedor");
  const budgetMs = options.budgetMs ?? 30_000;
  const now = options.now ?? Date.now;
  const started = now();
  for (let i = 0; ; i++) {
    const current = items[i] as (typeof items)[number];
    try {
      return await call(current.value);
    } catch (err) {
      const next = items[i + 1];
      const refused = err instanceof PlanDraftError && err.reason === "refused";
      if (!next || refused || now() - started > budgetMs) throw err;
      options.onFallback?.(current.name, next.name, err);
    }
  }
}

// ───────────────────────────── Claude ─────────────────────────────

const CLAUDE_MODEL = "claude-opus-5-5";

export function claudeJsonModel(
  client: Anthropic = new Anthropic({ timeout: 120_000, maxRetries: 1 }),
): JsonModel {
  return {
    async json(request) {
      const parse = () =>
        client.beta.messages.parse({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          system: request.system,
          // Si el modelo declina, el servidor reintenta con el modelo que corresponda.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "medium", format: betaZodOutputFormat(request.zod) },
          messages: [{ role: "user", content: request.prompt }],
        });
      let response: Awaited<ReturnType<typeof parse>>;
      try {
        response = await parse();
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
          throw new PlanDraftError("unavailable", DRAFT_MESSAGES.misconfigured, { cause: err });
        }
        if (
          err instanceof Anthropic.RateLimitError ||
          err instanceof Anthropic.InternalServerError ||
          err instanceof Anthropic.APIConnectionError
        ) {
          throw new PlanDraftError("unavailable", DRAFT_MESSAGES.busy, { cause: err });
        }
        throw err;
      }
      if (response.stop_reason === "refusal") throw new PlanDraftError("refused", DRAFT_MESSAGES.refused);
      if (response.stop_reason === "max_tokens" || !response.parsed_output) {
        throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete);
      }
      return response.parsed_output;
    },
  };
}

// ───────────────────────────── Gemini ─────────────────────────────

/**
 * Por defecto, el Flash más reciente (alias que Google actualiza y avisa con dos semanas). En
 * producción conviene fijar una versión con GEMINI_MODEL, la que muestra AI Studio.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";

/** Por qué Gemini corta una respuesta sin terminarla por contenido (no por largo). */
const GEMINI_REFUSED = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "LANGUAGE",
]);

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

interface GeminiError {
  error?: { code?: number; message?: string; status?: string };
}

export interface HttpModelOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Pide a Gemini una respuesta JSON con el formato dado y devuelve el texto de la respuesta. */
export async function geminiText(
  options: HttpModelOptions,
  request: { system: string; prompt: string; schema: Record<string, unknown> },
): Promise<string> {
  const model = options.model?.trim() || DEFAULT_GEMINI_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;
  // Sin temperatura ni otros ajustes de muestreo: los modelos nuevos de Gemini los rechazan.
  const body = {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: [{ role: "user", parts: [{ text: request.prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: request.schema },
  };
  let response: Response;
  try {
    response = await fetchImpl(`${GEMINI_URL}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      // La llave va en un encabezado, no en la dirección: así no queda en registros de acceso.
      headers: { "content-type": "application/json", "x-goog-api-key": options.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 120_000),
    });
  } catch (err) {
    throw new PlanDraftError("unavailable", DRAFT_MESSAGES.busy, { cause: err });
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as GeminiError | null;
    const cause = new Error(
      `Gemini respondió ${response.status} ${data?.error?.status ?? ""}: ${data?.error?.message ?? "sin detalle"}`,
    );
    if (response.status === 429) throw new PlanDraftError("unavailable", DRAFT_MESSAGES.limit, { cause });
    if (response.status >= 500) throw new PlanDraftError("unavailable", DRAFT_MESSAGES.busy, { cause });
    // Llave inválida, modelo que no existe o una petición que Google no acepta: lo arregla quien
    // administra la plataforma; el motivo exacto queda en los registros del servicio.
    throw new PlanDraftError("unavailable", DRAFT_MESSAGES.misconfigured, { cause });
  }

  const data = (await response.json().catch(() => null)) as GeminiResponse | null;
  if (data?.promptFeedback?.blockReason) {
    throw new PlanDraftError("refused", DRAFT_MESSAGES.refused, {
      cause: new Error(`Gemini bloqueó la indicación: ${data.promptFeedback.blockReason}`),
    });
  }
  const candidate = data?.candidates?.[0];
  const finish = candidate?.finishReason;
  if (finish && GEMINI_REFUSED.has(finish)) {
    throw new PlanDraftError("refused", DRAFT_MESSAGES.refused, {
      cause: new Error(`Gemini cortó la respuesta: ${finish}`),
    });
  }
  if (!candidate || finish === "MAX_TOKENS") {
    throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete, {
      cause: new Error(`Gemini no terminó la respuesta: ${finish ?? "sin candidatos"}`),
    });
  }
  return (candidate.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

export const geminiJsonModel = (options: HttpModelOptions): JsonModel => ({
  async json(request) {
    const text = await geminiText(options, { ...request, schema: request.schema({ closed: false }) });
    return parseJsonText(text, "Gemini");
  },
});

// ───────────────────────────── Groq ─────────────────────────────

/**
 * Por defecto, GPT-OSS 120B: en Groq responde con el formato estricto (la respuesta siempre trae el
 * formato completo). GROQ_MODEL elige otro de los que muestra la consola de Groq.
 */
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Los modelos GPT-OSS razonan antes de responder y en Groq aceptan el formato estricto; a los demás
 * se les pide el formato sin ajustes de razonamiento (los rechazarían) y en modo de mejor esfuerzo.
 */
const isGptOss = (model: string) => model.startsWith("openai/gpt-oss");

interface GroqResponse {
  choices?: Array<{
    message?: { content?: string | null; refusal?: string | null };
    finish_reason?: string;
  }>;
}

interface GroqError {
  error?: { message?: string; type?: string; code?: string };
}

/** Pide a Groq una respuesta JSON con el formato dado (cerrado) y devuelve el texto de la respuesta. */
export async function groqText(
  options: HttpModelOptions,
  request: {
    system: string;
    prompt: string;
    schema: Record<string, unknown>;
    name: string;
    maxTokens?: number;
  },
): Promise<string> {
  const model = options.model?.trim() || DEFAULT_GROQ_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;
  const reasoning = isGptOss(model);
  const body = {
    model,
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.prompt },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: request.name, strict: reasoning, schema: request.schema },
    },
    max_completion_tokens: request.maxTokens ?? 6000,
    ...(reasoning ? { reasoning_effort: "medium", include_reasoning: false } : {}),
  };
  let response: Response;
  try {
    response = await fetchImpl(GROQ_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 120_000),
    });
  } catch (err) {
    throw new PlanDraftError("unavailable", DRAFT_MESSAGES.busy, { cause: err });
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as GroqError | null;
    const code = data?.error?.code ?? data?.error?.type ?? "";
    const cause = new Error(
      `Groq respondió ${response.status} ${code}: ${data?.error?.message ?? "sin detalle"}`,
    );
    if (response.status === 429) throw new PlanDraftError("unavailable", DRAFT_MESSAGES.limit, { cause });
    // El modelo escribió algo que no cumple el formato: otro intento suele salir bien.
    if (code === "json_validate_failed") {
      throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete, { cause });
    }
    // 498: Groq sin capacidad por el momento; 5xx: falla de su lado.
    if (response.status === 498 || response.status >= 500) {
      throw new PlanDraftError("unavailable", DRAFT_MESSAGES.busy, { cause });
    }
    // Llave inválida, modelo que no existe o una petición más grande que el límite por minuto:
    // lo arregla quien administra la plataforma; el motivo exacto queda en los registros.
    throw new PlanDraftError("unavailable", DRAFT_MESSAGES.misconfigured, { cause });
  }

  const data = (await response.json().catch(() => null)) as GroqResponse | null;
  const choice = data?.choices?.[0];
  const finish = choice?.finish_reason;
  if (choice?.message?.refusal || finish === "content_filter") {
    throw new PlanDraftError("refused", DRAFT_MESSAGES.refused, {
      cause: new Error(`Groq no respondió: ${choice?.message?.refusal ?? finish}`),
    });
  }
  if (!choice || finish === "length" || typeof choice.message?.content !== "string") {
    throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete, {
      cause: new Error(`Groq no terminó la respuesta: ${finish ?? "sin respuesta"}`),
    });
  }
  return choice.message.content;
}

export const groqJsonModel = (options: HttpModelOptions): JsonModel => ({
  async json(request) {
    const text = await groqText(options, { ...request, schema: request.schema({ closed: true }) });
    return parseJsonText(text, "Groq");
  },
});
