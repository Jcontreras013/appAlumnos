import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/*
 * Las contraseñas de la pasarela de cada centro se guardan cifradas con AES-256-GCM. La llave de
 * cifrado es de la instalación (PAYMENTS_ENCRYPTION_KEY, un secreto de AWS); sin ella no se pueden
 * guardar.
 */
const keyOf = (installationKey: string) => createHash("sha256").update(installationKey).digest();

export function sealSecret(installationKey: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(installationKey), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(
    ".",
  );
}

export function openSecret(installationKey: string, sealed: string): string {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Llave guardada con un formato desconocido");
  const decipher = createDecipheriv("aes-256-gcm", keyOf(installationKey), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
