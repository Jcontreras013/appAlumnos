"use server";

import { createSchoolInputSchema, startSupportInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError } from "@/lib/forms";
import { identity } from "@/lib/identity";
import { setSessionCookies } from "@/lib/session";
import { REFRESH_COOKIE } from "@/lib/session-cookies";

const FIELDS = ["name", "slug", "rtn", "code", "sector", "districtId", "admin.name", "admin.email"] as const;

export async function createSchoolAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireRole("superadmin");
  const values = formValues(formData, FIELDS);
  const parsed = createSchoolInputSchema.safeParse({
    name: values.name,
    slug: values.slug,
    rtn: values.rtn || undefined,
    code: values.code || undefined,
    sector: values.sector || "privado",
    districtId: values.districtId || undefined,
    admin: {
      name: values["admin.name"],
      email: values["admin.email"],
      password: formData.get("admin.password"),
    },
  });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };

  try {
    const { school, admin } = await identity.createSchool(session.accessToken, parsed.data);
    revalidatePath("/panel/colegios");
    return { ok: true, message: `Se creó ${school.name}. Su administrador entra con ${admin.email}.` };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

const toggleSchema = z.object({ id: z.uuid(), active: z.enum(["true", "false"]) });

export async function setSchoolActiveAction(formData: FormData) {
  const session = await requireRole("superadmin");
  const { id, active } = toggleSchema.parse({ id: formData.get("id"), active: formData.get("active") });
  await identity.setSchoolActive(session.accessToken, id, active === "true");
  revalidatePath("/panel/colegios");
}

/**
 * Modo soporte: la pestaña pasa a trabajar dentro del centro con los permisos de la dirección, por
 * tiempo limitado. La sesión de plataforma de esta pestaña se cierra (al salir se abre otra).
 */
export async function startSupportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireRole("superadmin");
  const values = formValues(formData, ["schoolId", "reason"]);
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  const parsed = startSupportInputSchema.safeParse({ ...values, refreshToken });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await setSessionCookies(await identity.startSupport(session.accessToken, parsed.data));
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  // La página de centros ve la sesión nueva y abre el panel del centro con una carga completa.
  return { ok: true };
}
