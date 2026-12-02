"use client";

import { useEffect } from "react";
import { readLastSchool, saveLastSchool } from "@/lib/last-school";

/**
 * Dentro del panel: guarda en este dispositivo el nombre y el logo del colegio, para que la próxima
 * vez la pantalla de inicio de sesión lo muestre. El logo se baja solo cuando cambia.
 */
export function RememberSchool({
  school,
}: {
  school: { id: string; name: string; logoVersion: number | null; brandColor: string | null };
}) {
  useEffect(() => {
    const prev = readLastSchool();
    if (
      prev &&
      prev.id === school.id &&
      prev.name === school.name &&
      prev.logoVersion === school.logoVersion
    ) {
      // Solo cambió el color: se actualiza sin volver a bajar el logo.
      if ((prev.brandColor ?? null) !== school.brandColor)
        saveLastSchool({ ...prev, brandColor: school.brandColor });
      return;
    }
    const brandColor = school.brandColor;
    if (!school.logoVersion) {
      saveLastSchool({ id: school.id, name: school.name, logo: null, logoVersion: null, brandColor });
      return;
    }
    let alive = true;
    fetch(`/panel/logo?v=${school.logoVersion}`)
      .then((r) => (r.ok ? r.blob() : null))
      .then(async (blob) => {
        if (!alive) return;
        // Logos muy pesados no se guardan: se muestran las iniciales.
        const logo = blob && blob.size < 200_000 ? await aDataUrl(blob) : null;
        saveLastSchool({
          id: school.id,
          name: school.name,
          logo,
          logoVersion: school.logoVersion,
          brandColor,
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [school.id, school.name, school.logoVersion, school.brandColor]);
  return null;
}

const aDataUrl = (blob: Blob) =>
  new Promise<string | null>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
