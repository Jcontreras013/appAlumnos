import { matchesSearch, ROLE_LABELS } from "@escolar/shared";
import { academic } from "@/lib/academic";
import { identity } from "@/lib/identity";
import { relayJson } from "@/lib/relay";

/**
 * Búsqueda global del panel (lupa o Ctrl+K). Alumnos, familias y documentos los busca el servicio
 * académico con los permisos de quien pregunta; el personal, solo la dirección (`personal=1`).
 */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const withStaff = params.get("personal") === "1";
  return relayJson(request, async (token) => {
    if (q.length < 2) return { students: [], guardians: [], documents: [], staff: [] };
    const [found, users] = await Promise.all([
      academic.search(token, q),
      withStaff ? identity.listUsers(token).catch(() => []) : Promise.resolve([]),
    ]);
    const staff = users
      .filter((u) => u.role !== "padre" && u.role !== "estudiante")
      .filter((u) => matchesSearch(`${u.name} ${u.email ?? ""} ${u.username ?? ""}`, q))
      .slice(0, 6)
      .map((u) => ({ id: u.id, name: u.name, role: ROLE_LABELS[u.role] }));
    return { ...found, staff };
  });
}
