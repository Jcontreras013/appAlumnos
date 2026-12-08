"use server";

import {
  type AdmissionPublicStatusDto,
  admissionApplicationInputSchema,
  admissionLookupSchema,
} from "@escolar/shared";
import { academic } from "@/lib/academic";
import { clientIp } from "@/lib/client-ip";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError } from "@/lib/forms";
import { findPublicSchool } from "./school";

export interface AdmissionFormState extends FormState {
  code?: string;
  /** Permiso para subir los documentos (solo lo tiene quien envió la solicitud). */
  uploadToken?: string;
}

const FIELDS = [
  "gradeId",
  "firstNames",
  "lastNames",
  "birthDate",
  "sex",
  "nationalId",
  "previousSchool",
  "medicalNotes",
  "notes",
  "guardian.fullName",
  "guardian.nationalId",
  "guardian.phone",
  "guardian.email",
  "guardian.relationship",
  "website",
] as const;

/** La familia envía la solicitud: queda con un código para ver cómo va y subir documentos. */
export async function submitAdmissionAction(
  slug: string,
  _prev: AdmissionFormState,
  formData: FormData,
): Promise<AdmissionFormState> {
  const school = await findPublicSchool(slug);
  if (!school) return { error: "Este centro no existe o no está activo" };
  const values = formValues(formData, FIELDS);
  const input = {
    gradeId: values.gradeId,
    firstNames: values.firstNames,
    lastNames: values.lastNames,
    birthDate: values.birthDate,
    sex: values.sex,
    nationalId: values.nationalId,
    previousSchool: values.previousSchool,
    medicalNotes: values.medicalNotes,
    notes: values.notes,
    guardian: {
      fullName: values["guardian.fullName"],
      nationalId: values["guardian.nationalId"],
      phone: values["guardian.phone"],
      email: values["guardian.email"],
      relationship: values["guardian.relationship"],
    },
    consent: formData.get("consent") === "on",
    website: values.website,
  };
  const parsed = admissionApplicationInputSchema.safeParse(input);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const created = await academic.submitAdmission(school.id, input, await clientIp());
    return {
      ok: true,
      message: "Solicitud enviada",
      code: created.code,
      uploadToken: created.uploadToken,
    };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

export interface LookupState extends FormState {
  result?: AdmissionPublicStatusDto;
  uploadToken?: string | null;
}

/** Ver cómo va: el código y la fecha de nacimiento del alumno. */
export async function lookupAdmissionAction(
  slug: string,
  _prev: LookupState,
  formData: FormData,
): Promise<LookupState> {
  const school = await findPublicSchool(slug);
  if (!school) return { error: "Este centro no existe o no está activo" };
  const values = formValues(formData, ["code", "birthDate"]);
  const parsed = admissionLookupSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const { uploadToken, ...result } = await academic.lookupAdmission(
      school.id,
      parsed.data,
      await clientIp(),
    );
    return { ok: true, result, uploadToken, values };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}
