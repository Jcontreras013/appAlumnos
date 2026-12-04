import { DEFAULT_GROQ_MODEL, groqText, type HttpModelOptions } from "./ai-models";
import {
  draftPrompt,
  type PlanDrafter,
  planJsonSchema,
  readDraftJson,
  systemPromptFor,
} from "./plan-assistant";

/*
 * Asistente de planificación con Groq, por su API compatible con OpenAI: la misma indicación y la
 * misma plantilla que con Claude y Gemini. Groq tiene capa gratuita sin tarjeta, con límites por
 * minuto y por día que alcanzan para un piloto. Al modelo nunca van datos de alumnos.
 * La llamada y sus fallas están en ai-models.ts (las comparten los asistentes de exámenes).
 */

export { DEFAULT_GROQ_MODEL };

export function groqPlanDrafter(options: HttpModelOptions): PlanDrafter {
  return {
    async draft(request) {
      const text = await groqText(options, {
        system: systemPromptFor(request.language),
        prompt: draftPrompt(request),
        name: "planificacion",
        // Alcanza para la plantilla completa con su razonamiento.
        maxTokens: 6000,
        schema: planJsonSchema(request.fields, { closed: true }),
      });
      return readDraftJson(text, request, "Groq");
    },
  };
}
