"use client";

import { formatNationalId, STUDENT_PHOTO_MAX_BYTES, type StudentPhotoMatchDto } from "@escolar/shared";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { isPhoto, studentPhotoFile } from "@/lib/photo";
import { toast } from "@/lib/toast";
import { uploadError, uploadFile } from "@/lib/upload-client";
import { matchStudentPhotosAction } from "../actions";

/** Fotos que se suben a la vez (más no acelera y le pesa a un teléfono). */
const AT_ONCE = 3;
const MAX_FILES = 3000;

type Status =
  | { kind: "ready" }
  | { kind: "uploading" }
  | { kind: "done" }
  | { kind: "error"; message: string }
  | { kind: "skipped"; reason: "sin-identidad" | "no-encontrado" | "repetida" | "no-es-foto" | "ya-tiene" };

interface Row {
  key: number;
  file: File;
  nationalId: string | null;
  match: StudentPhotoMatchDto | null;
  preview: string | null;
  status: Status;
}

/** «0801-2011-05555.jpg» → «0801201105555»; null si el nombre no trae una identidad de 13 dígitos. */
function nationalIdFromName(name: string): string | null {
  const digits = name.replace(/\.[^.]+$/, "").replace(/\D/g, "");
  return digits.length === 13 ? digits : null;
}

const SKIP_TEXT: Record<Extract<Status, { kind: "skipped" }>["reason"], string> = {
  "sin-identidad": "El nombre del archivo no es una identidad",
  "no-encontrado": "No hay un alumno con esa identidad",
  repetida: "Repetida: se usa la primera foto con esta identidad",
  "no-es-foto": "No es una foto",
  "ya-tiene": "Ya tiene foto (no se cambia)",
};

export function BulkPhotos() {
  const inputId = useId();
  const [rows, setRows] = useState<Row[]>([]);
  const [replace, setReplace] = useState(true);
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const previews = useRef<string[]>([]);

  // Al salir de la página se sueltan las vistas previas de la memoria.
  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  function clear() {
    for (const url of previews.current) URL.revokeObjectURL(url);
    previews.current = [];
    setRows([]);
    setError(null);
  }

  async function choose(list: FileList | File[]) {
    clear();
    const files = [...list].slice(0, MAX_FILES);
    if (!files.length) return;
    setChecking(true);
    const seen = new Set<string>();
    const draft: Row[] = files.map((file, key) => {
      const nationalId = isPhoto(file) ? nationalIdFromName(file.name) : null;
      let status: Status = { kind: "ready" };
      if (!isPhoto(file)) status = { kind: "skipped", reason: "no-es-foto" };
      else if (!nationalId) status = { kind: "skipped", reason: "sin-identidad" };
      else if (seen.has(nationalId)) status = { kind: "skipped", reason: "repetida" };
      if (nationalId) seen.add(nationalId);
      return { key, file, nationalId, match: null, preview: null, status };
    });
    const ids = [...seen];
    const found = ids.length ? await matchStudentPhotosAction(ids) : { matches: [] };
    setChecking(false);
    if ("error" in found) {
      setError(found.error);
      return;
    }
    const byId = new Map(found.matches.map((m) => [m.nationalId, m]));
    for (const row of draft) {
      row.match = row.nationalId ? (byId.get(row.nationalId) ?? null) : null;
      if (row.status.kind === "ready" && !row.match)
        row.status = { kind: "skipped", reason: "no-encontrado" };
      if (row.match && row.status.kind === "ready") {
        row.preview = URL.createObjectURL(row.file);
        previews.current.push(row.preview);
      }
    }
    // Primero las que se van a subir, luego las que no se encontraron.
    draft.sort((a, b) => Number(!a.match) - Number(!b.match) || a.file.name.localeCompare(b.file.name));
    setRows(draft);
  }

  const willUpload = (row: Row) =>
    row.status.kind === "ready" && row.match !== null && (replace || !row.match.hasPhoto);
  const pending = rows.filter(willUpload);
  const done = rows.filter((r) => r.status.kind === "done").length;
  const failed = rows.filter((r) => r.status.kind === "error").length;
  const notFound = rows.filter(
    (r) =>
      r.status.kind === "skipped" &&
      (r.status.reason === "no-encontrado" || r.status.reason === "sin-identidad"),
  );

  const setStatus = (key: number, status: Status) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, status } : r)));

  async function uploadAll() {
    setError(null);
    setRunning(true);
    const queue = [...pending];
    let ok = 0;
    let sessionLost = false;
    async function worker() {
      for (let row = queue.shift(); row && !sessionLost; row = queue.shift()) {
        setStatus(row.key, { kind: "uploading" });
        const file = await studentPhotoFile(row.file);
        if (!file || file.size > STUDENT_PHOTO_MAX_BYTES) {
          setStatus(row.key, { kind: "error", message: !file ? "No es una foto" : "Pesa más de 10 MB" });
          continue;
        }
        const res = await uploadFile(
          `/api/alumnos/${row.match?.studentId}/foto`,
          file,
          file.type || "image/jpeg",
        );
        if (res.status === 201) {
          ok++;
          setStatus(row.key, { kind: "done" });
        } else {
          if (res.status === 401) sessionLost = true;
          setStatus(row.key, { kind: "error", message: uploadError(res) });
        }
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    setRunning(false);
    if (sessionLost) setError("Tu sesión venció. Vuelve a entrar y sube las que faltan.");
    if (ok) toast(ok === 1 ? "1 foto subida" : `${ok} fotos subidas`);
  }

  const total = pending.length + done + failed;

  return (
    <div className="space-y-4">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!running) void choose(e.dataTransfer.files);
        }}
        className={`card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed p-8 text-center ${
          dragging ? "border-brand-500 bg-brand-50" : "border-slate-300"
        } ${running ? "pointer-events-none opacity-60" : ""}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-8 text-brand-600"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          aria-hidden="true"
        >
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
        <span className="font-semibold text-slate-900">Elegir fotos</span>
        <span className="text-sm text-slate-500">
          o arrástralas aquí (JPG, PNG o WebP; hasta {MAX_FILES} a la vez)
        </span>
        <input
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          disabled={running}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) void choose(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      {checking && (
        <p role="status" className="text-sm text-slate-500">
          Buscando a los alumnos…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {rows.length > 0 && (
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span>
              <strong className="text-slate-900">{rows.filter((r) => r.match).length}</strong>{" "}
              <span className="text-slate-500">con alumno</span>
            </span>
            <span>
              <strong className={notFound.length ? "text-amber-700" : "text-slate-900"}>
                {notFound.length}
              </strong>{" "}
              <span className="text-slate-500">no encontradas</span>
            </span>
            {done > 0 && (
              <span>
                <strong className="text-emerald-700">{done}</strong>{" "}
                <span className="text-slate-500">subidas</span>
              </span>
            )}
            {failed > 0 && (
              <span>
                <strong className="text-red-700">{failed}</strong>{" "}
                <span className="text-slate-500">con error</span>
              </span>
            )}
          </div>

          {rows.some((r) => r.match?.hasPhoto && r.status.kind === "ready") && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={replace}
                disabled={running}
                onChange={(e) => setReplace(e.target.checked)}
                className="size-4 rounded border-slate-300"
              />
              Cambiar también las fotos de los alumnos que ya tienen una
            </label>
          )}

          {running && (
            <div className="space-y-1" role="status">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-brand-600 transition-all"
                  style={{ width: `${total ? Math.round(((done + failed) / total) * 100) : 0}%` }}
                />
              </div>
              <p className="text-xs text-slate-500">
                Subiendo {done + failed} de {total}…
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {(pending.length > 0 || running) && (
              <button
                type="button"
                className="btn-primary"
                disabled={running}
                onClick={() => void uploadAll()}
              >
                {running
                  ? "Subiendo…"
                  : pending.length === 1
                    ? "Subir 1 foto"
                    : `Subir ${pending.length} fotos`}
              </button>
            )}
            <button type="button" className="btn-secondary" disabled={running} onClick={clear}>
              {done > 0 && pending.length === 0 ? "Subir otras fotos" : "Empezar de nuevo"}
            </button>
          </div>

          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center gap-3 py-2">
                {row.preview ? (
                  // biome-ignore lint/performance/noImgElement: vista previa local de la foto elegida
                  <img
                    src={row.preview}
                    alt=""
                    loading="lazy"
                    className="size-10 shrink-0 rounded-full bg-slate-100 object-cover"
                  />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-400">
                    ?
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  {row.match ? (
                    <Link
                      href={`/panel/alumnos/${row.match.studentId}`}
                      className="font-medium text-slate-900 hover:underline"
                    >
                      {row.match.name}
                    </Link>
                  ) : (
                    <span className="font-medium text-slate-500">{row.file.name}</span>
                  )}
                  <p className="truncate text-xs text-slate-500">
                    {row.match
                      ? [
                          row.match.sectionLabel ?? "Sin matrícula este año",
                          formatNationalId(row.match.nationalId),
                          row.file.name,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : row.nationalId
                        ? `Identidad ${formatNationalId(row.nationalId)}`
                        : ""}
                  </p>
                </div>
                <RowStatus row={row} replace={replace} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RowStatus({ row, replace }: { row: Row; replace: boolean }) {
  const { status } = row;
  const tag = (text: string, tone: string) => (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-right text-xs font-medium ${tone}`}>{text}</span>
  );
  if (status.kind === "uploading") return tag("Subiendo…", "bg-brand-50 text-brand-700");
  if (status.kind === "done") return tag("✓ Subida", "bg-emerald-50 text-emerald-700");
  if (status.kind === "error") return tag(status.message, "bg-red-50 text-red-700");
  if (status.kind === "skipped") return tag(SKIP_TEXT[status.reason], "bg-amber-50 text-amber-800");
  if (row.match?.hasPhoto) {
    return replace
      ? tag("Cambia la foto actual", "bg-slate-100 text-slate-600")
      : tag(SKIP_TEXT["ya-tiene"], "bg-slate-100 text-slate-500");
  }
  return tag("Lista para subir", "bg-slate-100 text-slate-600");
}
