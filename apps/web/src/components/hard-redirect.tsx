"use client";

import { useEffect } from "react";

/** Navega con una carga completa de la página: empieza arriba y sin los avisos de la anterior. */
export function HardRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
}
