import { Icon } from "@/components/icons";
import { subjectStyle } from "@/lib/subject-style";

/** Cuadrito de color con el ícono de la materia. */
export function SubjectIcon({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const s = subjectStyle(name);
  const box =
    size === "sm" ? "size-7 rounded-lg" : size === "lg" ? "size-12 rounded-2xl" : "size-9 rounded-xl";
  const ico = size === "sm" ? "size-4" : size === "lg" ? "size-7" : "size-5";
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center ${box} ${s.solid}`}>
      <Icon name={s.icon} className={ico} />
    </span>
  );
}
