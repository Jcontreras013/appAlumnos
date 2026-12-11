"use client";

import {
  formatFileSize,
  LIBRARY_AUDIENCE_LABELS,
  LIBRARY_FILE_TYPES,
  type LibraryItemDto,
  matchesSearch,
} from "@escolar/shared";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { formatDateIn, type Messages } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/client";
import { savedLibraryIds } from "@/lib/library-offline";
import { libraryFileUrl } from "@/lib/library-urls";
import { removeLibraryItemAction } from "./actions";

const ALL = "";
/** Los materiales sin grado (para todo el centro). */
const GENERAL = "general";

/** El tipo («PDF», «Word»…; «Enlace» y «Archivo» en el idioma de la persona) y su color. */
function kindOf(item: LibraryItemDto, t: Messages["library"]) {
  const key =
    item.kind === "enlace"
      ? "Enlace"
      : (LIBRARY_FILE_TYPES[item.file?.contentType ?? ""]?.label ?? "Archivo");
  const label = key === "Enlace" ? t.link : key === "Archivo" ? t.file : key;
  return { label, style: KIND_STYLE[key] ?? "bg-slate-100 text-slate-700" };
}

const isPdf = (item: LibraryItemDto) => item.file?.contentType === "application/pdf";

/** Colores por tipo, para reconocerlos de un vistazo. */
const KIND_STYLE: Record<string, string> = {
  PDF: "bg-red-50 text-red-700",
  Word: "bg-blue-50 text-blue-700",
  Excel: "bg-emerald-50 text-emerald-700",
  PowerPoint: "bg-orange-50 text-orange-700",
  Enlace: "bg-violet-50 text-violet-700",
};

export function LibraryBrowser({ items, family }: { items: LibraryItemDto[]; family: boolean }) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState(ALL);
  const [subject, setSubject] = useState(ALL);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const t = useT().library;

  useEffect(() => {
    void savedLibraryIds().then(setSaved);
  }, []);

  const grades = unique(items.map((i) => (i.gradeId ? [i.gradeId, i.gradeName ?? t.grade] : null)));
  const subjects = unique(items.map((i) => (i.subjectId ? [i.subjectId, i.subjectName ?? t.subject] : null)));
  const hasGeneral = items.some((i) => !i.gradeId);

  const shown = items.filter(
    (i) =>
      (grade === ALL || (grade === GENERAL ? !i.gradeId : i.gradeId === grade)) &&
      (subject === ALL || i.subjectId === subject) &&
      matchesSearch(
        [i.title, i.description, i.gradeName, i.subjectName, i.file?.name, kindOf(i, t).label]
          .filter(Boolean)
          .join(" "),
        query,
      ),
  );

  if (items.length === 0) {
    return (
      <EmptyState kind="clases" title={family ? t.emptyTitle : "La biblioteca está vacía"}>
        {family ? t.emptyText : "Sube el primer libro o guía con «Agregar material»."}
      </EmptyState>
    );
  }

  return (
    <section className="space-y-3">
      <div className="card grid gap-3 p-3 sm:grid-cols-[1fr_12rem_12rem]">
        <div>
          <label htmlFor={`${ids}-q`} className="sr-only">
            {t.search}
          </label>
          <input
            id={`${ids}-q`}
            type="search"
            className="input"
            placeholder={t.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${ids}-g`} className="sr-only">
            {t.grade}
          </label>
          <select id={`${ids}-g`} className="input" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value={ALL}>{t.allGrades}</option>
            {grades.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            {hasGeneral && <option value={GENERAL}>{t.wholeSchool}</option>}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-m`} className="sr-only">
            {t.subject}
          </label>
          <select
            id={`${ids}-m`}
            className="input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          >
            <option value={ALL}>{t.allSubjects}</option>
            {subjects.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="px-1 text-xs text-slate-500" aria-live="polite">
        {shown.length === items.length ? t.count(items.length) : t.countOf(shown.length, items.length)}
        {saved.size > 0 && t.savedCount(saved.size)}
      </p>

      {shown.length === 0 ? (
        <p className="card p-6 text-center text-sm text-slate-500">{t.noMatch}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((item) => (
            <LibraryCard key={item.id} item={item} family={family} saved={saved.has(item.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LibraryCard({ item, family, saved }: { item: LibraryItemDto; family: boolean; saved: boolean }) {
  const t = useT().library;
  const locale = useLocale();
  const kind = kindOf(item, t);
  const place = [item.gradeName ?? t.wholeSchoolShort, item.subjectName].filter(Boolean).join(" · ");
  return (
    <li className="card flex flex-col gap-2 p-4">
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 shrink-0 rounded-md px-2 py-1 text-xs font-bold ${kind.style}`}>
          {kind.label}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-900">{item.title}</h3>
          <p className="text-xs text-slate-500">
            {place}
            {item.file ? ` · ${formatFileSize(item.file.size)}` : ""}
          </p>
        </div>
      </div>
      {item.description && <p className="text-sm text-slate-600">{item.description}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {!family && (
          <span
            className={`rounded-full px-2 py-0.5 font-medium ${
              item.audience === "familias" ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            {LIBRARY_AUDIENCE_LABELS[item.audience]}
          </span>
        )}
        {saved && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
            {t.savedHere}
          </span>
        )}
        <span className="text-slate-400">
          {item.uploadedByName} · {formatDateIn(locale, item.createdAt)}
        </span>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {item.kind === "enlace" && item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="btn-primary">
            {t.openLink}
          </a>
        ) : isPdf(item) ? (
          <Link href={`/panel/biblioteca/${item.id}`} className="btn-primary">
            {t.read}
          </Link>
        ) : (
          <a href={libraryFileUrl(item.id)} download={item.file?.name} className="btn-primary">
            {t.download}
          </a>
        )}
        {isPdf(item) && (
          <a href={libraryFileUrl(item.id)} download={item.file?.name} className="btn-secondary">
            {t.download}
          </a>
        )}
        {item.canDelete && (
          <form
            action={removeLibraryItemAction}
            className="ml-auto"
            onSubmit={(e) => {
              if (!window.confirm(t.removeConfirm(item.title))) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="id" value={item.id} />
            <button type="submit" className="text-sm font-medium text-red-700 hover:underline">
              {t.remove}
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

/** Pares [id, nombre] sin repetir, en orden alfabético. */
function unique(pairs: Array<string[] | null>): Array<[string, string]> {
  const map = new Map<string, string>();
  for (const pair of pairs) if (pair?.[0]) map.set(pair[0], pair[1] ?? "");
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "es", { numeric: true }));
}
