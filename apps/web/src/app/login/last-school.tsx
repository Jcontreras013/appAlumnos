"use client";

import { useEffect, useState } from "react";
import { paintBrandColor } from "@/lib/brand-color";
import { useT } from "@/lib/i18n/client";
import { forgetLastSchool, type LastSchool, readLastSchool } from "@/lib/last-school";

/**
 * «Bienvenido de nuevo a …» con el escudo del colegio que se usó la última vez en este dispositivo.
 * En un equipo prestado, «No es mi colegio» lo olvida.
 */
export function LastSchoolBadge() {
  const [school, setSchool] = useState<LastSchool | null>(null);
  const t = useT().auth;
  useEffect(() => setSchool(readLastSchool()), []);
  // La pantalla de entrada toma el color del colegio (y lo suelta con «No es mi colegio»).
  useEffect(() => paintBrandColor(school?.brandColor), [school?.brandColor]);
  if (!school) return null;

  const initials = school.name
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      {school.logo ? (
        // biome-ignore lint/performance/noImgElement: logo guardado en el dispositivo (data:), no hay URL que optimizar
        <img src={school.logo} alt="" className="size-12 shrink-0 rounded-xl bg-white object-contain p-0.5" />
      ) : (
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-600 text-base font-bold text-white">
          {initials || "C"}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-slate-500">{t.welcomeBack}</p>
        <p className="line-clamp-2 font-semibold leading-snug text-slate-900">{school.name}</p>
        <button
          type="button"
          onClick={() => {
            forgetLastSchool();
            setSchool(null);
          }}
          className="mt-0.5 text-xs text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
        >
          {t.notMySchool}
        </button>
      </div>
    </div>
  );
}
