import { DEFAULT_GEMINI_MODEL, geminiText, type HttpModelOptions } from "./ai-models";
import {
  draftPrompt,
  type PlanDrafter,
  planJsonSchema,
  readDraftJson,
  systemPromptFor,
} from "./plan-assistant";

/*
 * Asistente de planificación con Gemini (Google), por su API REST: la misma indicación y la misma
 * plantilla que con Claude. La capa gratuita de Gemini sirve para el piloto; en ella Google puede
 * usar lo que se le envía para mejorar sus productos (por eso al modelo nunca van datos de alumnos).
 * La llamada y sus fallas están en ai-models.ts (las comparten los asistentes de exámenes).
 */

export { DEFAULT_GEMINI_MODEL };

export function geminiPlanDrafter(options: HttpModelOptions): PlanDrafter {
  return {
    async draft(request) {
      const text = await geminiText(options, {
        system: systemPromptFor(request.language),
        prompt: draftPrompt(request),
        schema: planJsonSchema(request.fields),
      });
      return readDraftJson(text, request, "Gemini");
    },
  };
}
