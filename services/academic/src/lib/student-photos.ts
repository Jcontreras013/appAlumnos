import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { ApiError, type FileStore } from "@escolar/service-kit";
import { STUDENT_PHOTO_MAX_BYTES, STUDENT_PHOTO_SIDE } from "@escolar/shared";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import type { DbOrTx } from "../db/client";
import { students } from "../db/schema";

/**
 * Deja la foto lista para guardar: cuadrada, de STUDENT_PHOTO_SIDE px, recortada donde está lo
 * importante (la cara), derecha aunque el teléfono la haya guardado de lado, en JPEG y sin los datos
 * ocultos de la cámara (ubicación, modelo). Así pesa unos 20-40 KB y la lista carga rápido.
 */
export async function preparePhoto(input: Buffer): Promise<Buffer> {
  try {
    return await sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate()
      .resize(STUDENT_PHOTO_SIDE, STUDENT_PHOTO_SIDE, { fit: "cover", position: sharp.strategy.attention })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new ApiError(415, "unsupported_media", "La foto debe ser una imagen JPG, PNG o WebP.");
  }
}

/** Lee el cuerpo de la petición (la imagen) con tope de tamaño. */
export async function readPhotoBody(body: unknown, declaredSize: number): Promise<Buffer> {
  const tooLarge = () => new ApiError(413, "too_large", "La foto pesa demasiado: el máximo es de 10 MB.");
  if (!Number.isInteger(declaredSize) || declaredSize <= 0)
    throw new ApiError(411, "length_required", "Falta el tamaño de la foto");
  if (declaredSize > STUDENT_PHOTO_MAX_BYTES) throw tooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body as Readable) {
    size += (chunk as Buffer).length;
    if (size > STUDENT_PHOTO_MAX_BYTES) throw tooLarge();
    chunks.push(chunk as Buffer);
  }
  if (!size) throw new ApiError(400, "bad_request", "Falta la foto");
  return Buffer.concat(chunks);
}

/** Guarda el archivo de la foto ya preparada y devuelve su llave (fuera de la transacción). */
export async function putPhotoFile(files: FileStore, schoolId: string, photo: Buffer): Promise<string> {
  const key = `fotos-alumnos/${schoolId}/${randomUUID()}.jpg`;
  await files.put(key, Readable.from(photo), photo.length, "image/jpeg");
  return key;
}

/**
 * Le pone al alumno la foto ya guardada (dentro de la transacción de quien llama). Devuelve la llave
 * de la foto anterior, para borrarla cuando la transacción termine bien.
 */
export async function setStudentPhoto(
  tx: DbOrTx,
  schoolId: string,
  studentId: string,
  key: string,
): Promise<string | null> {
  const [before] = await tx
    .select({ photoKey: students.photoKey })
    .from(students)
    .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)));
  await tx
    .update(students)
    .set({ photoKey: key, photoUpdatedAt: new Date() })
    .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)));
  return before?.photoKey ?? null;
}

/**
 * La foto que la familia mandó con la solicitud de admisión, lista para ser la del alumno. Null si no
 * se puede usar (no es una imagen, está dañada, falta el archivo): la matrícula sigue sin foto.
 */
export async function photoFromStoredFile(files: FileStore, key: string): Promise<Buffer | null> {
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of await files.get(key)) {
      size += (chunk as Buffer).length;
      if (size > STUDENT_PHOTO_MAX_BYTES) return null;
      chunks.push(chunk as Buffer);
    }
    return await preparePhoto(Buffer.concat(chunks));
  } catch {
    return null;
  }
}

/** Versión de la foto para la dirección de la imagen (null = sin foto: se muestran las iniciales). */
export const photoVersionOf = (row: { photoKey: string | null; photoUpdatedAt: Date | null }) =>
  row.photoKey && row.photoUpdatedAt ? row.photoUpdatedAt.getTime() : null;
