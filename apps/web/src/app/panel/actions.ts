"use server";

import {
  type AccountLookupDto,
  accountUpdateSchema,
  changePasswordInputSchema,
  mfaCodeInputSchema,
  noticeTopicsFor,
  notificationPreferencesSchema,
  oidcProviderSchema,
  type PasswordResetDto,
  PUSH_ROLES,
  type Role,
  type SchoolRole,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { getSession, requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError, runFormAction } from "@/lib/forms";
import { identity } from "@/lib/identity";
import { qrPath } from "@/lib/qr";
import { clearSessionCookies, setSessionCookies } from "@/lib/session";
import { REFRESH_COOKIE, SETUP_COOKIE } from "@/lib/session-cookies";

export async function logoutAction() {
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    // Si el servicio no responde igual se borran las cookies: cerrar sesión nunca debe fallar.
    await identity.logout(refreshToken).catch(() => {});
  }
  await clearSessionCookies();
  redirect("/login");
}

/** Se cerró sola por inactividad (personal): la pantalla de entrada lo explica. */
export async function idleLogoutAction() {
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (refreshToken) await identity.logout(refreshToken).catch(() => {});
  await clearSessionCookies();
  redirect("/login?inactiva=1");
}

/** Cambiar de centro (o de rol) sin volver a escribir la contraseña. */
export async function switchMembershipAction(formData: FormData) {
  const { accessToken } = await getSession();
  const membershipId = String(formData.get("membershipId") ?? "");
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  const session = await identity.switchMembership(accessToken, membershipId, refreshToken);
  await setSessionCookies(session);
  redirect("/panel");
}

/** Salir del modo soporte: la pestaña vuelve a la plataforma, a la lista de centros. */
export async function endSupportAction() {
  const { accessToken, support } = await getSession();
  if (support) {
    const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
    await setSessionCookies(await identity.endSupport(accessToken, refreshToken));
  }
  redirect("/panel/colegios");
}

/** Cambiar la contraseña propia (obligatorio si el centro entregó una temporal). */
export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await getSession();
  const values = formValues(formData, ["currentPassword", "newPassword", "confirmPassword"]);
  const parsed = changePasswordInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values: {} };
  if (values.newPassword !== values.confirmPassword) {
    return {
      error: "Revisa los campos marcados",
      fields: { confirmPassword: "No coincide con la contraseña nueva" },
    };
  }
  try {
    await identity.changePassword(accessToken, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values: {} };
  }
  revalidatePath("/panel", "layout");
  // Si era la contraseña temporal del primer ingreso, se entra directo al panel.
  if (formData.get("temporary") === "1") redirect("/panel");
  return { ok: true, message: "Listo: tu contraseña quedó cambiada." };
}

export interface ResetPasswordState {
  error?: string;
  reset?: PasswordResetDto;
}

/** Contraseña temporal para alguien del ámbito de quien la pide (identity revisa el permiso). */
export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const { accessToken } = await getSession();
  const userId = String(formData.get("userId") ?? "");
  try {
    return { reset: await identity.resetPassword(accessToken, userId) };
  } catch (err) {
    return { error: fromServiceError(err).error };
  }
}

/**
 * Corregir nombre, identidad o correo de alguien del ámbito (la dirección, a su personal; la
 * distrital o departamental, a los centros de su ámbito). identity revisa el permiso.
 */
export async function updateAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireRole("admin", "director_distrital", "director_departamental", "superadmin");
  const id = String(formData.get("id") ?? "");
  return runFormAction(formData, {
    schema: accountUpdateSchema,
    fields: ["name", "nationalId", "email"],
    submit: async (input) => {
      const user = await identity.updateAccount(session.accessToken, id, input);
      // Las clases y licencias del centro guardan una copia del nombre del docente.
      await (session.user.role === "admin"
        ? academic.refreshPersonName(session.accessToken, id)
        : academic.refreshPersonNameInScope(session.accessToken, id)
      ).catch(() => {});
      revalidatePath("/panel", "layout");
      return `Datos de ${user.name} guardados.`;
    },
  });
}

// ── Verificación en dos pasos ──

export interface MfaSetupState {
  setup?: { secret: string; qr: { size: number; d: string } };
  error?: string;
}

/** Clave nueva para la app del teléfono, con su código QR. */
export async function startMfaSetupAction(): Promise<MfaSetupState> {
  const { accessToken } = await getSession();
  try {
    const setup = await identity.setupMfa(accessToken);
    return { setup: { secret: setup.secret, qr: qrPath(setup.otpauthUrl) } };
  } catch (err) {
    return { error: fromServiceError(err).error };
  }
}

export interface MfaEnableState {
  error?: string;
  recoveryCodes?: string[];
}

/**
 * Activarla con el primer código de la app. No se refresca la página aquí: primero se muestran los
 * códigos de recuperación (una sola vez) y la persona sigue cuando los guardó.
 */
export async function enableMfaAction(_prev: MfaEnableState, formData: FormData): Promise<MfaEnableState> {
  const { accessToken } = await getSession();
  const parsed = mfaCodeInputSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    return { recoveryCodes: (await identity.enableMfa(accessToken, parsed.data.code)).recoveryCodes };
  } catch (err) {
    return { error: fromServiceError(err).error };
  }
}

export interface EraseAccountState extends FormState {
  /** La cuenta encontrada, para confirmar antes de eliminarla. */
  found?: AccountLookupDto;
}

/**
 * Equipo de la plataforma: eliminar una cuenta a pedido de la persona (ver /eliminar-cuenta).
 * Primero se busca y se muestra de quién es; se elimina solo después de escribir ELIMINAR.
 */
export async function eraseAccountAction(
  prev: EraseAccountState,
  formData: FormData,
): Promise<EraseAccountState> {
  const { accessToken } = await requireRole("superadmin");
  const intent = formData.get("intent");
  if (intent === "buscar") {
    const login = String(formData.get("login") ?? "").trim();
    if (login.length < 3) {
      const error = "Escribe el correo o la identidad";
      return { error, fields: { login: error }, values: { login } };
    }
    try {
      return { found: await identity.lookupAccount(accessToken, login) };
    } catch (err) {
      return { ...fromServiceError(err), values: { login } };
    }
  }
  if (intent === "eliminar") {
    const id = z.uuid().safeParse(formData.get("id"));
    if (!id.success) return { error: "Busca la cuenta otra vez" };
    // Lo encontrado se sigue mostrando si hay que corregir la confirmación (solo para mostrar: quien
    // decide si se puede eliminar es identity).
    const found = prev.found?.id === id.data ? prev.found : undefined;
    if (
      String(formData.get("confirmacion") ?? "")
        .trim()
        .toUpperCase() !== "ELIMINAR"
    ) {
      const error = "Escribe ELIMINAR para confirmar";
      return { found, error, fields: { confirmacion: error } };
    }
    try {
      await identity.eraseAccount(accessToken, id.data);
      return {
        ok: true,
        message: found
          ? `Listo: la cuenta de ${found.name} (${found.login}) quedó eliminada.`
          : "Listo: la cuenta quedó eliminada.",
      };
    } catch (err) {
      return { ...fromServiceError(err), found };
    }
  }
  return {};
}

/** Equipo de la plataforma: quitar la verificación de alguien que perdió el teléfono y sus códigos. */
export async function resetMfaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  return runFormAction(formData, {
    schema: z.object({ login: z.string().trim().min(3, { error: "Escribe el correo o la identidad" }) }),
    fields: ["login"],
    submit: async ({ login }) => {
      await identity.resetMfa(accessToken, login);
      return `Listo: ${login} vuelve a entrar solo con su contraseña y activa la verificación de nuevo.`;
    },
  });
}

/** Mi cuenta: qué avisos llegan al teléfono y en qué horario. Lo no marcado queda apagado. */
export async function saveNotificationPreferencesAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { accessToken, user } = await getSession();
  const on = new Set(formData.getAll("on").map(String));
  const topics = (PUSH_ROLES as readonly Role[]).includes(user.role)
    ? noticeTopicsFor(user.role as SchoolRole)
    : [];
  const muted = topics.filter((t) => !on.has(t));
  const parsed = notificationPreferencesSchema.safeParse({
    muted,
    fromHour: formData.get("fromHour"),
    toHour: formData.get("toHour"),
  });
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await identity.saveNotificationPreferences(accessToken, parsed.data);
  } catch (err) {
    return fromServiceError(err);
  }
  revalidatePath("/panel/cuenta");
  return {
    ok: true,
    message:
      muted.length === topics.length
        ? "Listo: apagaste todos los avisos al teléfono."
        : "Listo: guardamos tus avisos.",
  };
}

/** Oculta la lista «Para empezar» del inicio (la dirección ya no la necesita). */
export async function hideSetupChecklistAction() {
  await requireRole("admin");
  (await cookies()).set(SETUP_COOKIE, "oculta", {
    path: "/",
    maxAge: 365 * 24 * 3600,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  revalidatePath("/panel");
}

/** Quitar la cuenta de Google o Microsoft conectada: desde ahí se entra solo con la contraseña. */
export async function unlinkAccountAction(formData: FormData) {
  const { accessToken } = await getSession();
  await identity.unlinkAccount(accessToken, oidcProviderSchema.parse(formData.get("provider")));
  revalidatePath("/panel/cuenta");
}

export type RemindTeachersState = { ok?: boolean; sent?: number; error?: string; at?: number };

/**
 * «Recordar a los atrasados»: un mensaje a cada maestro con clases sin las notas completas del parcial,
 * con la lista de sus clases y los días que faltan para el cierre. Solo la dirección (la que escribe
 * mensajes al personal).
 */
export async function remindLateTeachersAction(_prev: RemindTeachersState): Promise<RemindTeachersState> {
  const { accessToken } = await requireRole("admin");
  try {
    const follow = await academic.followUp(accessToken);
    const late = new Map<string, { name: string; classes: string[] }>();
    for (const item of follow.gradeProgress.items) {
      if (item.complete) continue;
      const a = item.assignment;
      const entry = late.get(a.teacherUserId) ?? { name: a.teacherName, classes: [] };
      entry.classes.push(`${a.subjectName} · ${a.sectionLabel}`);
      late.set(a.teacherUserId, entry);
    }
    const period = follow.period?.name ?? "parcial";
    const days =
      follow.daysToClose === null || follow.daysToClose < 0
        ? ""
        : follow.daysToClose === 0
          ? " El cierre es hoy."
          : ` Faltan ${follow.daysToClose} ${follow.daysToClose === 1 ? "día" : "días"} para el cierre.`;
    let sent = 0;
    for (const [userId, t] of late) {
      const body = `Hola, ${t.name.split(" ")[0]}. Te recuerdo completar las notas del ${period} en: ${t.classes.join(
        "; ",
      )}.${days} ¡Gracias!`;
      const { id } = await identity.startConversation(accessToken, userId);
      await identity.sendMessage(accessToken, id, body);
      sent++;
    }
    return { ok: true, sent, at: Date.now() };
  } catch (err) {
    const state = fromServiceError(err);
    return { ok: false, error: state.error ?? "No se pudieron enviar los recordatorios", at: Date.now() };
  }
}
