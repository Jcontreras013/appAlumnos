/**
 * Las fotos del teléfono pesan hoy de 5 a 20 MB. Antes de subirlas se achican en el mismo teléfono:
 * a 2400 px por el lado mayor (una partida, una constancia o un cuaderno se siguen leyendo bien,
 * también impresos en carta) y en JPEG, que deja de 0.5 a 1.5 MB. De paso se quitan los datos
 * ocultos de la cámara, como la ubicación.
 */
export const DOCUMENT_PHOTO_MAX_SIDE = 2400;

/** Las imágenes más livianas que esto se suben tal cual (capturas de pantalla, dibujos, logos). */
const LIGHT_IMAGE_BYTES = 1.5 * 1024 * 1024;

const IMAGE_NAME = /\.(jpe?g|png|webp|heic|heif|avif)$/i;

/** Si el archivo es una foto (algunos teléfonos no dicen el tipo: se mira también la extensión). */
export function isPhoto(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_NAME.test(file.name);
}

/**
 * Achica la foto a `maxSide` px por el lado mayor (sin agrandarla) y la guarda como JPEG. Lo
 * transparente queda blanco. Devuelve null si el navegador no puede leerla.
 */
export async function shrinkPhoto(file: Blob, maxSide: number, quality = 0.85): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return null;
    }
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    // Suelta la memoria del lienzo enseguida (en teléfonos modestos importa).
    canvas.width = 0;
    canvas.height = 0;
    return blob;
  } catch {
    return null;
  }
}

export const withExtension = (name: string, ext: string) =>
  `${name.replace(/\.[^.]+$/, "") || "foto"}.${ext}`;

/**
 * Deja el archivo listo para subir: una foto pesada se achica y queda en JPEG; lo demás (PDF,
 * Office, imágenes livianas) va tal cual. Si el teléfono no puede leer la foto, va la original y
 * el servicio dirá si no la acepta.
 */
export async function readyToUpload(file: File): Promise<File> {
  if (!isPhoto(file) || file.size <= LIGHT_IMAGE_BYTES) return file;
  const photo = await shrinkPhoto(file, DOCUMENT_PHOTO_MAX_SIDE);
  if (!photo || photo.size >= file.size) return file;
  return new File([photo], withExtension(file.name, "jpg"), {
    type: "image/jpeg",
    lastModified: file.lastModified,
  });
}

/** La foto de un alumno se manda a 800 px por lado: sobra para el círculo y sube rápido con datos móviles. */
const STUDENT_PHOTO_UPLOAD_SIDE = 800;

/**
 * Deja lista la foto de un alumno para subirla: achicada y en JPEG. Si el navegador no la puede leer
 * (una foto HEIC en una computadora, por ejemplo), va la original y el servicio dirá si no la acepta.
 * Devuelve null si el archivo no es una foto.
 */
export async function studentPhotoFile(file: File): Promise<File | null> {
  if (!isPhoto(file)) return null;
  const photo = await shrinkPhoto(file, STUDENT_PHOTO_UPLOAD_SIDE, 0.88);
  return photo ? new File([photo], withExtension(file.name, "jpg"), { type: "image/jpeg" }) : file;
}
