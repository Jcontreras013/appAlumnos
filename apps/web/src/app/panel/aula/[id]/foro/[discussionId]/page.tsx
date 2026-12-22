import {
  type ClassDiscussionDetailDto,
  currentPeriod,
  type DiscussionParticipantDto,
  type DiscussionReplyDto,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Linkify } from "@/components/linkify";
import { StudentPhoto } from "@/components/student-photo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import {
  deleteDiscussionAction,
  deleteDiscussionReplyAction,
  setDiscussionStatusAction,
} from "../../../actions";
import { ConfirmButton } from "../../class-editor";
import { AiGrades } from "../ai-grades";
import { DiscussionBadges, DiscussionStatusBadge, when } from "../discussion-badges";
import { DiscussionGradeForm, EditDiscussion, ReplyForm, ReplyToButton } from "../forum-forms";

export const metadata: Metadata = { title: "Foro" };

const UUID = /^[0-9a-f-]{36}$/i;

/** Colores de las iniciales: el mismo nombre siempre con el mismo color. */
const AVATARS = [
  "bg-sky-100 text-sky-800",
  "bg-violet-100 text-violet-800",
  "bg-emerald-100 text-emerald-800",
  "bg-amber-100 text-amber-900",
  "bg-rose-100 text-rose-800",
  "bg-teal-100 text-teal-800",
  "bg-indigo-100 text-indigo-800",
  "bg-orange-100 text-orange-900",
];
function avatarOf(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const words = name.trim().split(/\s+/);
  const initials = `${words[0]?.[0] ?? ""}${words.length > 2 ? (words[words.length - 2]?.[0] ?? "") : (words[1]?.[0] ?? "")}`;
  return { initials: initials.toUpperCase(), color: AVATARS[hash % AVATARS.length] as string };
}

/**
 * Una discusión del foro: la pregunta del maestro, las respuestas en hilo y el cuadro para responder.
 * Quien da la clase ve además quién participó y quién falta, y califica si la discusión vale puntos.
 */
export default async function DiscussionPage({ params }: PageProps<"/panel/aula/[id]/foro/[discussionId]">) {
  const session = await requireRole("docente", "admin", "coordinador", "secretaria", "estudiante");
  const { id, discussionId } = await params;
  if (!UUID.test(id) || !UUID.test(discussionId)) notFound();
  const data = await academic.discussion(session.accessToken, discussionId).catch((err) => {
    if (err instanceof ServiceError && [400, 403, 404].includes(err.status)) notFound();
    throw err;
  });
  if (data.discussion.assignmentId !== id) notFound();
  const d = data.discussion;
  const periods = data.canEdit ? (await academic.periods(session.accessToken)).periods : [];
  const current = currentPeriod(periods, todayInHonduras());
  const ctx = { assignmentId: id, discussionId, data };

  return (
    <div className="space-y-5">
      <Link href={`/panel/aula/${id}`} className="text-sm text-slate-500 hover:text-slate-900">
        ← {data.subjectName} · {data.sectionLabel}
      </Link>

      <article className="card overflow-hidden">
        <div className="border-b border-slate-200 bg-gradient-to-r from-brand-50 to-transparent px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="text-lg">
              💬
            </span>
            <DiscussionBadges discussion={d} />
            {d.status && <DiscussionStatusBadge status={d.status} />}
          </div>
          <h1 className="mt-2 text-xl font-semibold text-slate-900 sm:text-2xl">{d.title}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {d.authorName} · {when(d.createdAt)}
            {d.dueAt && ` · ${d.closed && !d.closedByTeacher ? "cerró" : "responde hasta"} ${when(d.dueAt)}`}
            {d.points !== null && ` · ${d.points} pts${d.periodName ? ` (${d.periodName})` : ""}`}
          </p>
        </div>
        <div className="space-y-4 px-4 py-4 sm:px-5">
          <Linkify text={d.body} className="text-base leading-relaxed text-slate-800" />
          {d.gradingGuide && (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="font-semibold">🔒 Para calificar (solo tú lo ves):</span> {d.gradingGuide}
            </p>
          )}
          {data.canEdit && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <EditDiscussion
                assignmentId={id}
                periods={periods}
                currentPeriodId={current?.id ?? null}
                discussion={d}
              />
              <StatusButton ctx={ctx} name="pinned" value={!d.pinned}>
                {d.pinned ? "Quitar de arriba" : "📌 Fijar arriba"}
              </StatusButton>
              <StatusButton ctx={ctx} name="closed" value={!d.closed}>
                {d.closed ? "Reabrir" : "🔒 Cerrar"}
              </StatusButton>
              <form action={deleteDiscussionAction}>
                <input type="hidden" name="assignmentId" value={id} />
                <input type="hidden" name="discussionId" value={discussionId} />
                <ConfirmButton
                  confirmText={`¿Borrar la discusión «${d.title}» con todas sus respuestas${d.points !== null ? " y su columna de la libreta" : ""}?`}
                  className="px-2 py-1.5 text-xs font-semibold text-slate-500 hover:text-red-700"
                >
                  Borrar
                </ConfirmButton>
              </form>
            </div>
          )}
        </div>
      </article>

      {data.viewer === "alumno" && <MyStanding data={data} />}

      <div className={data.participants ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]" : "space-y-5"}>
        <section className="min-w-0 space-y-4" aria-label="Respuestas">
          {data.participants && (
            <a
              href="#participacion"
              className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm lg:hidden"
            >
              <span className="text-slate-700">
                <strong>{d.stats?.participated ?? 0}</strong> de {d.stats?.total ?? 0} participaron
              </span>
              <span className="text-xs font-semibold text-brand-700">Ver quién falta ↓</span>
            </a>
          )}

          {data.canReply && (
            <div className="card p-4">
              <ReplyForm assignmentId={id} discussionId={discussionId} />
            </div>
          )}
          {d.closed && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
              🔒 La discusión está cerrada: ya no se puede responder.
            </p>
          )}

          {data.hiddenCount > 0 && (
            <div className="rounded-xl border-2 border-dashed border-brand-200 bg-brand-50 px-4 py-5 text-center">
              <p className="text-2xl" aria-hidden="true">
                🙈
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {data.hiddenCount === 1
                  ? "Ya hay 1 respuesta en esta discusión"
                  : `Ya hay ${data.hiddenCount} respuestas en esta discusión`}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Tu maestro pidió que primero respondas tú. Publica tu respuesta para verlas.
              </p>
            </div>
          )}

          {/* Con las respuestas escondidas («responde primero»), el aviso de arriba ya dice cuántas hay. */}
          {(data.replies.length > 0 || data.hiddenCount === 0) && (
            <h2 className="text-sm font-semibold text-slate-700">
              {d.replyCount === 0
                ? "Todavía nadie ha respondido"
                : d.replyCount === 1
                  ? "1 respuesta"
                  : `${d.replyCount} respuestas`}
            </h2>
          )}
          {data.replies.length === 0 && data.hiddenCount === 0 && (
            <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              {data.canReply ? "Sé el primero en responder." : "Aquí aparecerán las respuestas."}
            </p>
          )}
          <ol className="space-y-3">
            {data.replies.map((r) => (
              <li key={r.id} className="card p-4">
                <Reply reply={r} ctx={ctx} />
                {r.replies.length > 0 && (
                  <ol className="mt-3 space-y-3 border-l-2 border-slate-100 pl-3 sm:pl-5">
                    {r.replies.map((child) => (
                      <li key={child.id}>
                        <Reply reply={child} ctx={ctx} threadOf={r} />
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>
        </section>

        {data.participants && (
          <Participation
            participants={data.participants}
            ctx={ctx}
            stats={d.stats ?? { total: 0, participated: 0, graded: 0 }}
          />
        )}
      </div>
    </div>
  );
}

interface Ctx {
  assignmentId: string;
  discussionId: string;
  data: ClassDiscussionDetailDto;
}

function StatusButton({
  ctx,
  name,
  value,
  children,
}: {
  ctx: Ctx;
  name: "pinned" | "closed";
  value: boolean;
  children: React.ReactNode;
}) {
  return (
    <form action={setDiscussionStatusAction}>
      <input type="hidden" name="assignmentId" value={ctx.assignmentId} />
      <input type="hidden" name="discussionId" value={ctx.discussionId} />
      <input type="hidden" name={name} value={String(value)} />
      <button type="submit" className="btn-secondary px-3 py-1.5 text-xs">
        {children}
      </button>
    </form>
  );
}

/** Para el alumno, cuando el maestro ya lo calificó: su nota y el comentario. */
function MyStanding({ data }: { data: ClassDiscussionDetailDto }) {
  const d = data.discussion;
  if (d.myPoints === null && !data.myFeedback) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
      {d.myPoints !== null && (
        <span className="text-sm font-semibold text-slate-900">
          Tu nota: <span className="text-lg">{d.myPoints}</span>
          {d.points !== null && <span className="font-normal text-slate-500"> / {d.points}</span>}
        </span>
      )}
      {data.myFeedback && <p className="text-sm text-slate-700">💬 {data.myFeedback}</p>}
    </div>
  );
}

function Reply({
  reply,
  ctx,
  threadOf,
}: {
  reply: DiscussionReplyDto;
  ctx: Ctx;
  threadOf?: DiscussionReplyDto;
}) {
  const teacher = reply.authorRole === "maestro";
  const avatar = avatarOf(reply.authorName);
  const deleted = reply.body === null;
  const canDelete = !deleted && (reply.mine || ctx.data.canModerate);
  const top = threadOf ?? reply;
  return (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
          teacher ? "bg-brand-600 text-[#fff]" : avatar.color
        }`}
      >
        {teacher ? "🎓" : avatar.initials}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-semibold text-slate-900">{reply.mine ? "Tú" : reply.authorName}</span>
          {teacher && (
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
              Maestro
            </span>
          )}
          <span className="text-xs text-slate-500">{when(reply.createdAt)}</span>
        </p>
        {deleted ? (
          <p className="mt-1 text-sm italic text-slate-400">Respuesta borrada</p>
        ) : (
          <Linkify text={reply.body ?? ""} className="mt-1 text-sm leading-relaxed text-slate-800" />
        )}
        {(ctx.data.canReply || canDelete) && !deleted && (
          <div className="mt-1.5 flex flex-wrap items-center gap-4">
            {ctx.data.canReply && (
              <ReplyToButton
                assignmentId={ctx.assignmentId}
                discussionId={ctx.discussionId}
                parentId={top.id}
                replyingTo={reply.mine ? "ti" : reply.authorName}
              />
            )}
            {canDelete && (
              <form action={deleteDiscussionReplyAction}>
                <input type="hidden" name="assignmentId" value={ctx.assignmentId} />
                <input type="hidden" name="discussionId" value={ctx.discussionId} />
                <input type="hidden" name="replyId" value={reply.id} />
                <ConfirmButton
                  confirmText={
                    reply.mine ? "¿Borrar tu respuesta?" : `¿Borrar la respuesta de ${reply.authorName}?`
                  }
                  className="text-xs font-semibold text-slate-400 hover:text-red-700"
                >
                  Borrar
                </ConfirmButton>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Para quien da la clase: quién falta, quién participó y (si vale puntos) su nota. */
function Participation({
  participants,
  ctx,
  stats,
}: {
  participants: DiscussionParticipantDto[];
  ctx: Ctx;
  stats: { total: number; participated: number; graded: number };
}) {
  const d = ctx.data.discussion;
  const missing = participants.filter((p) => p.replies === 0);
  const active = participants.filter((p) => p.replies > 0);
  const pct = stats.total ? Math.round((stats.participated / stats.total) * 100) : 0;
  const graded = d.points !== null && ctx.data.canEdit;
  return (
    <aside id="participacion" className="card h-fit scroll-mt-20 space-y-4 p-4 lg:sticky lg:top-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-700">Participación</h2>
        <p className="mt-1 text-2xl font-bold text-slate-900">
          {stats.participated} <span className="text-base font-normal text-slate-500">de {stats.total}</span>
        </p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
          role="img"
          aria-label={`${pct}% participó`}
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        </div>
        {d.points !== null && (
          <p className="mt-1 text-xs text-slate-500">
            {stats.graded} con nota · vale {d.points} pts
          </p>
        )}
      </div>

      {graded && d.points !== null && ctx.data.assistant?.enabled && (
        <AiGrades
          assignmentId={ctx.assignmentId}
          discussionId={ctx.discussionId}
          max={d.points}
          leftToday={ctx.data.assistant.leftToday}
          hasGuide={Boolean(d.gradingGuide)}
          students={active
            .filter((p) => p.points === null)
            .map((p) => ({
              studentId: p.studentId,
              studentName: p.studentName,
              // Primero lo que respondió a la pregunta y después lo que les contestó a sus compañeros.
              said: [...ctx.data.replies, ...ctx.data.replies.flatMap((r) => r.replies)]
                .filter((r) => r.studentId === p.studentId && r.body !== null)
                .map((r) => r.body as string),
            }))}
        />
      )}

      {missing.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700">
            Faltan ({missing.length})
          </h3>
          <ul className="mt-2 space-y-1.5">
            {missing.map((p) => (
              <li key={p.studentId}>
                <PersonRow p={p} ctx={ctx} graded={graded} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {active.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            Participaron ({active.length})
          </h3>
          <ul className="mt-2 space-y-1.5">
            {active.map((p) => (
              <li key={p.studentId}>
                <PersonRow p={p} ctx={ctx} graded={graded} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

function PersonRow({ p, ctx, graded }: { p: DiscussionParticipantDto; ctx: Ctx; graded: boolean }) {
  const d = ctx.data.discussion;
  const summary = (
    <span className="flex min-w-0 items-center gap-2">
      <StudentPhoto id={p.studentId} name={p.studentName} photoVersion={p.photoVersion} size="xs" />
      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{p.studentName}</span>
      {p.replies > 0 && (
        <span className="shrink-0 text-xs text-slate-500" title="Respuestas">
          💬 {p.replies}
        </span>
      )}
      {p.points !== null && (
        <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">
          {p.points}
        </span>
      )}
    </span>
  );
  if (!graded || d.points === null) return summary;
  return (
    <details className="group rounded-lg open:bg-slate-50 open:p-2">
      <summary className="cursor-pointer list-none rounded-lg hover:bg-slate-50">{summary}</summary>
      <div className="mt-2">
        <DiscussionGradeForm
          assignmentId={ctx.assignmentId}
          discussionId={ctx.discussionId}
          participant={p}
          max={d.points}
        />
      </div>
    </details>
  );
}
