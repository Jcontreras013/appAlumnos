import { formatDay, QUESTION_KIND_LABELS, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { SchoolLogo } from "@/components/school-logo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Imprimir examen" };

const when = (iso: string) =>
  new Intl.DateTimeFormat("es-HN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Tegucigalpa",
  }).format(new Date(iso));

/**
 * El examen para imprimir o guardar en PDF (para aplicarlo en papel). Solo lo ve el maestro que lo
 * edita, y no lleva las respuestas correctas.
 */
export default async function PrintQuizPage({
  params,
}: PageProps<"/panel/aula/[id]/examenes/[quizId]/imprimir">) {
  const session = await requireRole("docente", "admin", "coordinador", "secretaria");
  const { id, quizId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(quizId)) notFound();
  const detail = await academic.quiz(session.accessToken, quizId).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const { quiz } = detail;
  if (quiz.assignmentId !== id || !detail.canEdit) notFound();
  const total = quiz.points ?? quiz.rawPoints;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/panel/aula/${id}/examenes/${quiz.id}`}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← {quiz.title}
        </Link>
        <PrintButton />
      </div>
      <article className="card mx-auto max-w-4xl space-y-6 p-6 print:border-0 print:p-0 print:shadow-none sm:p-10">
        {session.school && (
          <header className="flex items-center justify-center gap-4 border-b-2 border-brand-700 pb-3">
            <SchoolLogo school={session.school} className="size-14" />
            <p className="text-lg font-semibold text-slate-900">{session.school.name}</p>
          </header>
        )}
        <div className="text-center">
          <h1 className="text-xl font-semibold text-slate-900">{quiz.title}</h1>
          <p className="mt-1 text-sm text-slate-700">
            {detail.subjectName} · {detail.sectionLabel}
          </p>
          <p className="text-sm text-slate-500">
            {when(quiz.opensAt)}
            {quiz.timeLimitMinutes && ` · Tiempo: ${quiz.timeLimitMinutes} minutos`}
            {total !== null && ` · Valor: ${total} puntos`}
          </p>
        </div>

        <div className="grid gap-4 text-sm text-slate-800 sm:grid-cols-2">
          <p>Nombre: ________________________________________</p>
          <p>Fecha: ____________________</p>
        </div>

        {quiz.instructions && (
          <section className="rounded-lg border border-slate-300 p-3 text-sm">
            <p className="whitespace-pre-wrap text-slate-800">{quiz.instructions}</p>
          </section>
        )}

        {detail.questions.length === 0 ? (
          <p className="text-sm text-slate-500">Este examen todavía no tiene preguntas.</p>
        ) : (
          <ol className="space-y-5">
            {detail.questions.map((q, i) => (
              <li key={q.id} className="break-inside-avoid space-y-2">
                <p className="text-sm font-medium text-slate-900">
                  <span className="mr-1">{i + 1}.</span>
                  <span className="whitespace-pre-wrap">{q.prompt}</span>
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    ({q.points} {q.points === 1 ? "pto" : "ptos"} · {QUESTION_KIND_LABELS[q.kind]})
                  </span>
                </p>
                {q.kind === "opcion" && (
                  <ul className="space-y-1 pl-6 text-sm text-slate-800">
                    {q.options.map((o, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: las opciones no cambian de orden
                      <li key={`${q.id}-${j}`}>
                        {String.fromCharCode(65 + j)}) {o}
                      </li>
                    ))}
                  </ul>
                )}
                {q.kind === "vf" && (
                  <p className="pl-6 text-sm text-slate-800">
                    ______ Verdadero &nbsp;&nbsp;&nbsp;&nbsp; ______ Falso
                  </p>
                )}
                {q.kind === "abierta" && (
                  <div className="space-y-4 pl-6 pt-1" aria-hidden="true">
                    <div className="h-6 border-b border-slate-400" />
                    <div className="h-6 border-b border-slate-400" />
                    <div className="h-6 border-b border-slate-400" />
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}

        <footer className="pt-4 text-xs text-slate-500">Impreso el {formatDay(todayInHonduras())}</footer>
      </article>
    </div>
  );
}
