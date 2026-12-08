"use client";

import { useActionState, useState } from "react";
import { FormAlert } from "@/components/form-controls";
import { reviewExcuseAction } from "./actions";

/** Aceptar con un toque; para «No aceptar» se puede dejar una nota a la familia. */
export function ReviewButtons({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewExcuseAction, {});
  const [rejecting, setRejecting] = useState(false);
  return (
    <form action={action} className="space-y-2">
      <FormAlert state={state} />
      <input type="hidden" name="id" value={id} />
      {rejecting && (
        <input
          name="note"
          maxLength={300}
          className="input"
          placeholder="Nota para la familia (opcional): por ejemplo, «traigan la constancia»"
          aria-label="Nota para la familia"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {rejecting ? (
          <>
            <button
              type="submit"
              name="decision"
              value="rechazar"
              className="btn-secondary"
              disabled={pending}
            >
              No aceptar
            </button>
            <button type="button" className="btn-secondary" onClick={() => setRejecting(false)}>
              Volver
            </button>
          </>
        ) : (
          <>
            <button type="submit" name="decision" value="aceptar" className="btn-primary" disabled={pending}>
              {pending ? "Guardando…" : "Aceptar"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setRejecting(true)}>
              No aceptar
            </button>
          </>
        )}
      </div>
    </form>
  );
}
