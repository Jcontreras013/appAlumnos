/**
 * Regla de contraseña de CONECTA, igual para todas las cuentas (personal, familias, alumnos y
 * regionales): al menos 10 caracteres, una letra mayúscula y un número; la combinación es libre. Contra
 * los intentos de adivinarla está el bloqueo de la cuenta tras varios intentos fallidos.
 *
 * Devuelve lo que le falta a la contraseña, o `null` si ya sirve (el largo se revisa en el esquema).
 */
export function passwordReason(password: string): string | null {
  const upper = /\p{Lu}/u.test(password);
  const digit = /\d/.test(password);
  if (!upper && !digit) return "La contraseña debe tener al menos una letra mayúscula y un número";
  if (!upper) return "La contraseña debe tener al menos una letra mayúscula";
  if (!digit) return "La contraseña debe tener al menos un número";
  return null;
}
