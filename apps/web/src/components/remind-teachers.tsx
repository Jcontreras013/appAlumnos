"use client";

import { useActionState, useEffect } from "react";
import { type RemindTeachersState, remindLateTeachersAction } from "@/app/panel/actions";
import { buzz } from "@/lib/haptics";
import { toast } from "@/lib/toast";

/** «Recordar a los atrasados»: un mensaje a cada maestro con notas pendientes del parcial. */
export function RemindTeachers({ count }: { count: number }) {
  const [state, action, pending] = useActionState<RemindTeachersState>(remindLateTeachersAction, {});
  useEffect(() => {
    if (!state.at) return;
    if (state.ok) {
      buzz("toque");
      toast(
        state.sent === 1
          ? "Recordatorio enviado a 1 maestro"
          : `Recordatorio enviado a ${state.sent} maestros`,
      );
    } else toast(state.error ?? "No se pudieron enviar los recordatorios", "error");
  }, [state]);
  return (
    <form action={action}>
      <button type="submit" disabled={pending} className="btn-primary px-3 py-1.5 text-sm">
        {pending ? "Enviando…" : `Recordar a los atrasados (${count})`}
      </button>
    </form>
  );
}
