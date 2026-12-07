import { ANNOUNCEMENT_FILES_MAX, type AnnouncementDto, formatFileSize } from "@escolar/shared";
import { UploadBox } from "@/app/panel/aula/[id]/class-editor";
import { removeAnnouncementFileAction } from "@/app/panel/avisos/actions";
import { Icon } from "./icons";

const fileUrl = (id: string) => `/panel/avisos/archivo/${id}`;

/**
 * Fotos y archivos de un aviso: las fotos en miniatura (se abren grandes al tocarlas) y los demás
 * archivos como una fila con su tamaño. Con `manage`, quien lo publicó puede quitar y agregar.
 */
export function AnnouncementFiles({ item, manage = false }: { item: AnnouncementDto; manage?: boolean }) {
  const photos = item.files.filter((f) => f.contentType.startsWith("image/"));
  const others = item.files.filter((f) => !f.contentType.startsWith("image/"));
  const canAdd = manage && item.files.length < ANNOUNCEMENT_FILES_MAX;
  if (!item.files.length && !canAdd) return null;
  const remove = (id: string, name: string) =>
    manage ? (
      <form action={removeAnnouncementFileAction}>
        <input type="hidden" name="id" value={id} />
        <button
          type="submit"
          aria-label={`Quitar ${name}`}
          className="text-xs font-semibold text-slate-500 hover:text-red-700"
        >
          Quitar
        </button>
      </form>
    ) : null;
  return (
    <div className="mt-3 space-y-2">
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((f) => (
            <li key={f.id} className="space-y-1">
              <a href={fileUrl(f.id)} target="_blank" rel="noopener" className="block">
                {/* biome-ignore lint/performance/noImgElement: la foto viene del servicio, sin optimizar */}
                <img
                  src={fileUrl(f.id)}
                  alt={f.name}
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-lg bg-slate-100 object-cover"
                />
              </a>
              {remove(f.id, f.name)}
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="space-y-1">
          {others.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2">
              <Icon name="file" className="size-5 shrink-0 text-brand-700" />
              <a
                href={fileUrl(f.id)}
                target="_blank"
                rel="noopener"
                className="min-w-0 flex-1 text-sm font-medium text-brand-700 hover:underline"
              >
                <span className="block truncate">{f.name}</span>
                <span className="block text-xs font-normal text-slate-500">{formatFileSize(f.size)}</span>
              </a>
              {remove(f.id, f.name)}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <UploadBox
          url={`/api/avisos/${item.id}/archivos`}
          label={`Agregar foto o archivo (${item.files.length} de ${ANNOUNCEMENT_FILES_MAX})`}
        />
      )}
    </div>
  );
}
