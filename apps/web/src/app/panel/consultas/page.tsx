import { addDays, MAX_MEETING_DAYS_AHEAD, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PushToggle } from "@/components/messages/push-toggle";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { CancelInquiryForm, MarkSeen, NewInquiryForm } from "./family-forms";
import { InquiryCard } from "./inquiry-card";
import { AnswerForm, ForwardForm } from "./staff-forms";

export const metadata: Metadata = { title: "Consultas" };

export default async function InquiriesPage() {
  const session = await requireRole("padre", "docente", "admin", "coordinador");
  return session.user.role === "padre" ? (
    <FamilyInquiries token={session.accessToken} />
  ) : (
    <StaffInquiries token={session.accessToken} direction={session.user.role !== "docente"} />
  );
}

/** La familia: escribir a un maestro de su hijo o a la dirección, y ver las respuestas. */
async function FamilyInquiries({ token }: { token: string }) {
  const [targets, items, push] = await Promise.all([
    academic.inquiryTargets(token),
    academic.familyInquiries(token),
    identity.pushKey(token).catch(() => null),
  ]);
  const open = items.filter((q) => q.status === "pendiente" || q.canCancel);
  const closed = items.filter((q) => !open.includes(q));
  return (
    <div className="space-y-6">
      {items.some((q) => q.isNew) && <MarkSeen />}
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Consultas</h1>
        <p className="mt-1 text-sm text-slate-500">
          Escribe a los maestros de tus hijos o a la dirección, o pide una cita. Cada consulta se responde una
          vez; si necesitas algo más, escribe otra.
        </p>
        {targets.length > 0 && items.length > 0 && (
          <a href="#nueva-consulta" className="btn-primary mt-3 lg:hidden">
            Escribir una consulta
          </a>
        )}
      </div>
      {push && (
        <PushToggle
          publicKey={push.publicKey}
          nativeAvailable={push.nativeAvailable}
          about="cuando te respondan o haya un aviso del centro"
        />
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="space-y-6">
          {items.length === 0 ? (
            <EmptyState kind="mensajes" title="Todavía no has escrito">
              Usa el formulario para preguntarle algo a un maestro o pedir una cita.
            </EmptyState>
          ) : (
            <>
              {open.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-semibold text-slate-900">En curso</h2>
                  <ul className="space-y-3">
                    {open.map((q) => (
                      <InquiryCard key={q.id} q={q} viewer="familia">
                        {q.canCancel && <CancelInquiryForm id={q.id} kind={q.kind} />}
                      </InquiryCard>
                    ))}
                  </ul>
                </div>
              )}
              {closed.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-semibold text-slate-900">Anteriores</h2>
                  <ul className="space-y-3">
                    {closed.map((q) => (
                      <InquiryCard key={q.id} q={q} viewer="familia" />
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
        <aside id="nueva-consulta" className="card h-fit scroll-mt-20 p-5">
          <h2 className="mb-4 font-semibold text-slate-900">Nueva consulta</h2>
          {targets.length === 0 ? (
            <p className="text-sm text-slate-500">
              Tus hijos no tienen matrícula vigente en este centro. Comunícate con la secretaría.
            </p>
          ) : (
            <NewInquiryForm targets={targets} />
          )}
        </aside>
      </div>
    </div>
  );
}

/**
 * El maestro: las consultas que le escribieron. La dirección y la coordinación: todas (para estar al
 * tanto) y responden las que les escribieron o les pasaron.
 */
async function StaffInquiries({ token, direction }: { token: string; direction: boolean }) {
  const [items, push] = await Promise.all([
    academic.staffInquiries(token, true),
    identity.pushKey(token).catch(() => null),
  ]);
  const today = todayInHonduras();
  const maxDay = addDays(today, MAX_MEETING_DAYS_AHEAD);
  // Lo más viejo primero: la familia que lleva más tiempo esperando.
  const mine = items.filter((q) => q.canAnswer).reverse();
  const others = items.filter((q) => !q.canAnswer);
  const othersPending = others.filter((q) => q.status === "pendiente");
  const done = others.filter((q) => q.status !== "pendiente");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Consultas de familias</h1>
        <p className="mt-1 text-sm text-slate-500">
          {direction
            ? "Las que escribieron a la dirección o que un maestro le pasó esperan tu respuesta. Las demás las responde cada maestro; aquí las ves todas."
            : "Preguntas y pedidos de cita de las familias de tus alumnos. Se responden una vez, en un máximo de 2 días hábiles. Si no te corresponde, pásala a la dirección."}
        </p>
      </div>
      {push && (
        <PushToggle
          publicKey={push.publicKey}
          nativeAvailable={push.nativeAvailable}
          about="cuando una familia te escriba"
        />
      )}
      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Esperan tu respuesta ({mine.length})</h2>
        {mine.length === 0 ? (
          <EmptyState kind="listo" title="Estás al día" compact>
            No hay consultas esperando tu respuesta.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {mine.map((q) => (
              <InquiryCard key={q.id} q={q} viewer="personal">
                <AnswerForm q={q} today={today} maxDay={maxDay} />
                {q.canForward && <ForwardForm id={q.id} />}
              </InquiryCard>
            ))}
          </ul>
        )}
      </section>
      {othersPending.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold text-slate-900">
            {direction ? "Las está respondiendo un maestro" : "Las tiene la dirección"} (
            {othersPending.length})
          </h2>
          <ul className="space-y-3">
            {othersPending.map((q) => (
              <InquiryCard key={q.id} q={q} viewer="personal" />
            ))}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <details className="space-y-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-600">
            Respondidas y canceladas ({done.length})
          </summary>
          <ul className="mt-3 space-y-3">
            {done.map((q) => (
              <InquiryCard key={q.id} q={q} viewer="personal" />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
