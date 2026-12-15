"use client";

import { STUDENT_PHOTO_MAX_BYTES } from "@escolar/shared";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { StudentPhoto } from "@/components/student-photo";
import { studentPhotoFile } from "@/lib/photo";
import { toast } from "@/lib/toast";
import { uploadError, uploadFile } from "@/lib/upload-client";
import { removeStudentPhotoAction } from "../actions";

/**
 * La foto en la ficha del alumno, con lo necesario para la secretaría y la dirección: subirla (en el
 * teléfono se puede tomar con la cámara), cambiarla o quitarla. El servicio la deja cuadrada y liviana.
 */
export function StudentPhotoEditor({
  id,
  name,
  photoVersion,
}: {
  id: string;
  name: string;
  photoVersion: number | null;
}) {
  const inputId = useId();
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;

  async function pick(picked: File | null, input: HTMLInputElement) {
    setError(null);
    if (!picked) return;
    setProgress(0);
    const file = await studentPhotoFile(picked);
    input.value = "";
    if (!file) {
      setProgress(null);
      return setError("Elige una foto (JPG, PNG o WebP).");
    }
    if (file.size > STUDENT_PHOTO_MAX_BYTES) {
      setProgress(null);
      return setError("La foto pesa más de 10 MB. Prueba con otra.");
    }
    const res = await uploadFile(`/api/alumnos/${id}/foto`, file, file.type || "image/jpeg", setProgress);
    setProgress(null);
    if (res.status === 201) {
      toast(photoVersion ? "Foto cambiada" : "Foto guardada");
      return router.refresh();
    }
    if (res.status === 401) return window.location.reload();
    setError(uploadError(res));
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div className="relative">
        <StudentPhoto id={id} name={name} photoVersion={photoVersion} size="xl" />
        {busy && (
          <span
            role="status"
            className="absolute inset-0 grid place-items-center rounded-full bg-slate-900/55 text-sm font-semibold text-white"
          >
            {Math.round((progress ?? 0) * 100)} %
          </span>
        )}
        <label
          htmlFor={inputId}
          title={photoVersion ? "Cambiar foto" : "Subir foto"}
          className={`absolute -right-1 -bottom-1 grid size-9 cursor-pointer place-items-center rounded-full border-2 border-white bg-brand-600 text-white shadow hover:bg-brand-700 ${busy ? "pointer-events-none opacity-60" : ""}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          <span className="sr-only">{photoVersion ? "Cambiar foto" : "Subir foto"}</span>
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/*"
          disabled={busy}
          className="sr-only"
          onChange={(e) => void pick(e.target.files?.[0] ?? null, e.target)}
        />
      </div>
      {photoVersion ? (
        <form
          action={removeStudentPhotoAction}
          onSubmit={(e) => {
            if (!window.confirm(`¿Quitar la foto de ${name}?`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="studentId" value={id} />
          <button
            type="submit"
            className="text-xs font-semibold text-slate-500 hover:text-red-700"
            disabled={busy}
          >
            Quitar foto
          </button>
        </form>
      ) : (
        <label
          htmlFor={inputId}
          className="cursor-pointer text-xs font-semibold text-brand-700 hover:underline"
        >
          Subir foto
        </label>
      )}
      {error && (
        <p role="alert" className="max-w-36 text-center text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
