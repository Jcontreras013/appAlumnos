import "server-only";
import type { PublicSchoolDto } from "@escolar/shared";
import { cache } from "react";
import { ServiceError } from "@/lib/api";
import { identity } from "@/lib/identity";

/** El centro de la página pública (null si no existe o no está activo). Una consulta por petición. */
export const findPublicSchool = cache(async (slug: string): Promise<PublicSchoolDto | null> => {
  if (!/^[a-z0-9-]{2,63}$/.test(slug)) return null;
  try {
    return await identity.publicSchool(slug);
  } catch (err) {
    if (err instanceof ServiceError && err.status === 404) return null;
    throw err;
  }
});

export const publicLogoUrl = (school: PublicSchoolDto) =>
  school.logoVersion ? `/admision/${school.slug}/logo?v=${school.logoVersion}` : null;
