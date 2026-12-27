import { formatDate, formatNationalId, ROLE_LABELS, type UserDto } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { AccountEditor } from "@/components/account-editor";
import { FilterBar, FilterEmpty, FilterFold, FilterRow, FilterScope } from "@/components/quick-filter";
import { ResetPassword } from "@/components/reset-password";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { setUserActiveAction } from "./actions";
import { CreateUserForm } from "./create-user-form";
import { RoleEditor } from "./role-editor";

export const metadata: Metadata = { title: "Usuarios" };

const ROLE_ORDER: UserDto["role"][] = ["admin", "coordinador", "secretaria", "docente"];
const ROLE_GROUPS: Record<string, string> = {
  admin: "Dirección",
  coordinador: "Coordinación",
  secretaria: "Secretaría",
  docente: "Docentes",
};

/** Lo que se busca de cada persona: nombre, identidad (con o sin guiones), correo y cargo. */
const userText = (u: Pick<UserDto, "name" | "nationalId" | "email" | "role" | "username">) =>
  [u.name, u.username, u.nationalId, u.email, ROLE_LABELS[u.role]].filter(Boolean).join(" ");

export default async function UsersPage({ searchParams }: PageProps<"/panel/usuarios">) {
  const session = await requireRole("admin", "secretaria");
  // La secretaría ve al personal y crea cuentas de maestros; lo demás (contraseñas, cargos,
  // desactivar, cargar desde Excel) lo hace la dirección.
  const director = session.user.role === "admin";
  const { q } = await searchParams;
  const users = await identity.listUsers(session.accessToken);

  const table = (list: UserDto[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Nombre</th>
            <th className="px-4 py-3 font-semibold">Rol</th>
            <th className="px-4 py-3 font-semibold">Alta</th>
            <th className="px-4 py-3 font-semibold">Estado</th>
            <th className="px-4 py-3">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {list.map((u) => (
            <FilterRow
              key={`${u.id}-${u.role}`}
              text={userText(u)}
              group={u.role}
              className={u.active ? "" : "bg-slate-50 text-slate-400"}
            >
              <td className="px-4 py-3">
                <p className="font-medium text-slate-900">{u.name}</p>
                <p className="text-xs text-slate-500">
                  {u.username && (
                    <>
                      Usuario <span className="font-mono font-semibold text-slate-700">{u.username}</span>
                      {(u.nationalId || u.email) && " · "}
                    </>
                  )}
                  {u.nationalId ? formatNationalId(u.nationalId) : u.email}
                </p>
              </td>
              <td className="whitespace-nowrap px-4 py-3">{ROLE_LABELS[u.role]}</td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(u.createdAt)}</td>
              <td className="px-4 py-3">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    u.active ? "bg-brand-50 text-brand-700" : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {u.active ? "Activo" : "Desactivado"}
                </span>
              </td>
              <td className="space-y-1 px-4 py-3 text-right">
                {director && u.id !== session.user.id && u.active && u.role !== "admin" && (
                  <ResetPassword userId={u.id} name={u.name} />
                )}
                {director && u.id !== session.user.id && u.active && u.role !== "admin" && (
                  <div>
                    <AccountEditor user={u} />
                  </div>
                )}
                {director && u.id !== session.user.id && u.active && (
                  <div>
                    <RoleEditor user={u} />
                  </div>
                )}
                {director && u.id !== session.user.id && (
                  <form action={setUserActiveAction}>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="active" value={String(!u.active)} />
                    <button
                      type="submit"
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      {u.active ? "Desactivar" : "Reactivar"}
                    </button>
                  </form>
                )}
              </td>
            </FilterRow>
          ))}
        </tbody>
      </table>
    </div>
  );
  // Por cargo, cada grupo en un desplegable (se abre solo al buscar).
  const groups: Array<[string, UserDto[]]> = ROLE_ORDER.map((role) => [
    role,
    users.filter((u) => u.role === role),
  ]);
  groups.push(["otros", users.filter((u) => !ROLE_ORDER.includes(u.role))]);
  const byRole = groups.filter(([, list]) => list.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-pagina">Personal</h1>
          <p className="mt-1 text-sm text-slate-500">
            {director
              ? `Personal de ${session.school?.name}. Las familias se manejan desde la ficha de cada alumno.`
              : "Aquí creas las cuentas de los maestros nuevos. Las demás cuentas, las contraseñas y los cargos los maneja la dirección."}
          </p>
        </div>
        {director && (
          <Link href="/panel/usuarios/importar" className="btn-secondary">
            Cargar personal desde Excel
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="card overflow-hidden">
          <FilterScope
            items={users.map((u) => ({ text: userText(u), group: u.role }))}
            initialQuery={typeof q === "string" ? q.slice(0, 80) : ""}
          >
            <FilterBar
              placeholder="Buscar por nombre, identidad o correo"
              groups={[...new Set(users.map((u) => u.role))].map((r) => ({
                value: r,
                label: ROLE_LABELS[r],
              }))}
              groupLabel="Cargo"
              allLabel="Todos"
            />
            {byRole.map(([role, list]) => (
              <FilterFold
                key={role}
                title={ROLE_GROUPS[role] ?? "Otros"}
                items={list.map((u) => ({ text: userText(u), group: u.role }))}
              >
                {table(list)}
              </FilterFold>
            ))}
            <FilterEmpty message="Nadie del personal coincide con la búsqueda." />
          </FilterScope>
        </section>

        <section className="card h-fit p-5">
          <h2 className="mb-4 text-[17px] font-bold tracking-tight text-slate-900">
            {director ? "Nuevo usuario" : "Nuevo maestro"}
          </h2>
          <CreateUserForm onlyTeachers={!director} />
        </section>
      </div>
    </div>
  );
}
