import { setTeachersEnrollAction, setTeachersGiveAccessAction } from "./actions";

/** Un permiso que la dirección delega a los maestros, con su estado y el botón para cambiarlo. */
function DelegationToggle({
  title,
  enabled,
  onText,
  offText,
  action,
  field,
}: {
  title: string;
  enabled: boolean;
  onText: string;
  offText: string;
  action: (formData: FormData) => Promise<void>;
  field: string;
}) {
  return (
    <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <p className="font-medium text-slate-900">
          {title}{" "}
          <span
            className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
              enabled ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            {enabled ? "Activada" : "Desactivada"}
          </span>
        </p>
        <p className="mt-0.5 text-slate-500">{enabled ? onText : offText}</p>
      </div>
      <form action={action}>
        <input type="hidden" name={field} value={enabled ? "no" : "si"} />
        <button type="submit" className={enabled ? "btn-secondary" : "btn-primary"}>
          {enabled ? "Desactivar" : "Activar"}
        </button>
      </form>
    </section>
  );
}

/**
 * La dirección decide si cada maestro matricula a los alumnos de las secciones donde da clase. Así, en
 * tiempo de matrícula, la dirección y la secretaría quedan más libres.
 */
export function TeachersEnrollToggle({ enabled }: { enabled: boolean }) {
  return (
    <DelegationToggle
      title="Matrícula por los maestros"
      enabled={enabled}
      onText="Cada maestro registra y matricula a los alumnos de las secciones donde da clase. Retiros, traslados y accesos siguen en la secretaría."
      offText="Actívala para que cada maestro matricule a los alumnos de las secciones donde da clase."
      action={setTeachersEnrollAction}
      field="teachersEnroll"
    />
  );
}

/**
 * La dirección decide si cada maestro ayuda a entregar las credenciales (portal de familias y aula
 * virtual) en las secciones donde da clase, por ejemplo en la reunión de padres.
 */
export function TeachersAccessToggle({ enabled }: { enabled: boolean }) {
  return (
    <DelegationToggle
      title="Entrega de credenciales por los maestros"
      enabled={enabled}
      onText="Cada maestro crea las cuentas que faltan de las familias y los alumnos de sus secciones, con los datos de la ficha, e imprime la hoja. Completar fichas, nuevas contraseñas y quitar accesos siguen en la secretaría."
      offText="Actívala para que cada maestro ayude a entregar las cuentas de las familias y los alumnos de las secciones donde da clase."
      action={setTeachersGiveAccessAction}
      field="teachersGiveAccess"
    />
  );
}
