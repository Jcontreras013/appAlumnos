import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/dal";
import { BulkPhotos } from "./bulk-photos";

export const metadata: Metadata = { title: "Subir fotos de alumnos" };

export default async function BulkPhotosPage() {
  await requireRole("admin", "secretaria");
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/panel/alumnos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Alumnos
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Subir fotos de alumnos</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sube las fotos de todo un grado (o de todo el centro) de una vez. Cada archivo debe llamarse con el
          número de identidad del alumno, por ejemplo <span className="font-mono">0801201105555.jpg</span>{" "}
          (con o sin guiones). Antes de subir verás a quién corresponde cada foto y cuáles no se encontraron.
        </p>
      </div>
      <BulkPhotos />
      <p className="text-xs text-slate-500">
        Las fotos se guardan cuadradas y livianas, y solo las ven el personal del centro, la familia de cada
        alumno y el propio alumno con su cuenta. Para una sola foto, entra a la ficha del alumno y toca la
        cámara junto a su nombre.
      </p>
    </div>
  );
}
