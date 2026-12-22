"use client";

import { useState } from "react";

/**
 * La foto de un alumno, redonda. Si todavía no tiene, un círculo con sus iniciales en un color que es
 * siempre el mismo para ese alumno. La imagen la entrega el panel después de revisar la sesión: nunca
 * hay un enlace público. La dirección lleva la versión (?v=), así que el navegador la guarda y, si la
 * foto cambia, pide la nueva. Si no carga (sin internet al pasar asistencia, por ejemplo), se ven las
 * iniciales en vez de una imagen rota.
 */

const SIZES = {
  xs: "size-7 text-[0.65rem]",
  sm: "size-9 text-xs",
  md: "size-11 text-sm",
  lg: "size-16 text-lg",
  xl: "size-28 text-3xl",
} as const;

const PIXELS: Record<keyof typeof SIZES, number> = { xs: 28, sm: 36, md: 44, lg: 64, xl: 112 };

const COLORS = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-indigo-100 text-indigo-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
  "bg-violet-100 text-violet-800",
  "bg-teal-100 text-teal-800",
];

function colorOf(id: string) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

/**
 * El primer nombre y el primer apellido de un alumno. Acepta «Nombres Apellidos» («María Fernanda Aguilar
 * Reyes»: con tres palabras o más se toman los dos últimos como apellidos, lo común en Honduras) y también
 * «Apellidos, Nombres» («Aguilar Reyes, María Fernanda»).
 */
function nameParts(name: string): { first: string; last: string } {
  const [before = "", after] = name.split(",").map((part) => part.trim());
  if (after) return { first: after.split(/\s+/)[0] ?? "", last: before.split(/\s+/)[0] ?? "" };
  const words = before.split(/\s+/).filter(Boolean);
  if (words.length >= 3) return { first: words[0] ?? "", last: words[words.length - 2] ?? "" };
  return { first: words[0] ?? "", last: words[1] ?? "" };
}

/** «María Fernanda Aguilar Reyes» → «María Aguilar»: lo justo para la tarjeta con la foto. */
export function shortStudentName(name: string): string {
  const { first, last } = nameParts(name);
  return `${first} ${last}`.trim() || name;
}

/** «María Fernanda Aguilar Reyes» → «MA». */
export function studentInitials(name: string): string {
  const { first, last } = nameParts(name);
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export const studentPhotoUrl = (id: string, version: number) => `/panel/alumnos/foto/${id}?v=${version}`;

export function StudentPhoto({
  id,
  name,
  photoVersion,
  size = "md",
  className = "",
}: {
  id: string;
  name: string;
  photoVersion: number | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failed, setFailed] = useState<number | null>(null);
  if (photoVersion && failed !== photoVersion) {
    return (
      // biome-ignore lint/performance/noImgElement: imagen privada servida por el panel (requiere sesión)
      <img
        src={studentPhotoUrl(id, photoVersion)}
        alt=""
        width={PIXELS[size]}
        height={PIXELS[size]}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(photoVersion)}
        className={`${SIZES[size]} shrink-0 rounded-full bg-slate-100 object-cover ring-1 ring-slate-200 ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`grid ${SIZES[size]} shrink-0 select-none place-items-center rounded-full font-semibold ${colorOf(id)} ${className}`}
    >
      {studentInitials(name) || "?"}
    </span>
  );
}
