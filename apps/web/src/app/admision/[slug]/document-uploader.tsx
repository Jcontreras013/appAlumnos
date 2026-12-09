"use client";

import {
  ADMISSION_DOC_KINDS,
  ADMISSION_DOC_LABELS,
  ADMISSION_DOC_MAX_BYTES,
  type AdmissionDocKind,
  formatFileSize,
} from "@escolar/shared";
import { useState } from "react";
import { readyToUpload } from "@/lib/photo";

interface Uploaded {
  id: string;
  kind: AdmissionDocKind;
  fileName: string;
}

function send(url: string, file: File, token: string, onProgress: (f: number) => void) {
  return new Promise<{ status: number; body: unknown }>((done) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    xhr.setRequestHeader("x-admission-token", token);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // sin JSON
      }
      done({ status: xhr.status, body });
    };
    xhr.onerror = () => done({ status: 0, body: null });
    xhr.send(file);
  });
}

/** Subir la partida, la identidad, la boleta… desde el teléfono (foto) o la computadora (PDF). */
export function DocumentUploader({
  slug,
  code,
  token,
  initial = [],
}: {
  slug: string;
  code: string;
  token: string;
  initial?: Uploaded[];
}) {
  const [kind, setKind] = useState<AdmissionDocKind>("partida");
  const [uploaded, setUploaded] = useState<Uploaded[]>(initial);
  const [progress, setProgress] = useState<number | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const busy = preparing || progress !== null;

  async function pick(picked: File | undefined) {
    if (!picked) return;
    setError("");
    setPreparing(true);
    const file = await readyToUpload(picked);
    setPreparing(false);
    if (file.size > ADMISSION_DOC_MAX_BYTES) {
      setError(
        `«${file.name}» pesa ${formatFileSize(file.size)}: el máximo es ${formatFileSize(ADMISSION_DOC_MAX_BYTES)}.`,
      );
      return;
    }
    setProgress(0);
    const res = await send(
      `/admision/${slug}/documento?${new URLSearchParams({ codigo: code, tipo: kind })}`,
      file,
      token,
      setProgress,
    );
    setProgress(null);
    if (res.status === 201) {
      setUploaded((list) => [...list, res.body as Uploaded]);
    } else {
      setError(
        res.status === 0
          ? "No se subió. Revisa tu conexión e intenta de nuevo."
          : ((res.body as { error?: { message?: string } } | null)?.error?.message ??
              "No se pudo subir el archivo."),
      );
    }
  }

  return (
    <div className="space-y-3">
      {uploaded.length > 0 && (
        <ul className="space-y-1 text-sm">
          {uploaded.map((d) => (
            <li key={d.id} className="flex items-center gap-2 text-slate-700">
              <span className="text-emerald-600" aria-hidden="true">
                ✓
              </span>
              <span className="shrink-0 font-medium">{ADMISSION_DOC_LABELS[d.kind]}:</span>
              <span className="min-w-0 truncate">{d.fileName}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="sm:w-64">
          <label htmlFor="doc-kind" className="label">
            ¿Qué documento es?
          </label>
          <select
            id="doc-kind"
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value as AdmissionDocKind)}
          >
            {ADMISSION_DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {ADMISSION_DOC_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <label className="btn-secondary cursor-pointer text-center">
          {preparing
            ? "Preparando la foto…"
            : progress === null
              ? "Elegir foto o PDF"
              : `Subiendo… ${Math.round(progress * 100)}%`}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <p className="text-xs text-slate-500">
        Fotos o PDF. Las fotos se achican solas antes de subirse; un PDF, hasta{" "}
        {formatFileSize(ADMISSION_DOC_MAX_BYTES)}.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
