import type { Route } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import type { RingTone } from "@/components/progress-ring";

/*
 * Las piezas de Inicio en el estilo «Color vivo» (claro) y «Aurora» (oscuro). Los estilos viven en
 * globals.css (hero-vivo, mosaico, tarjeta-vivo, boton-vivo…); aquí solo se arman.
 */

export type MosaicColor = "amb" | "ros" | "men" | "cie" | "lav";

/**
 * El color de cada mosaico (con su brillo en oscuro) y su degradado en claro. Tienen significado y son
 * iguales en todos los colegios: rojo atención, naranja cuidado, verde va bien, azul pendientes,
 * violeta pagos y fechas.
 */
const MOSAIC: Record<MosaicColor, { c: string; g1: string; g2: string }> = {
  amb: { c: "#f59e0b", g1: "#f59e0b", g2: "#ea580c" },
  ros: { c: "#f43f5e", g1: "#fb7185", g2: "#e11d48" },
  men: { c: "#10b981", g1: "#10b981", g2: "#059669" },
  cie: { c: "#3b82f6", g1: "#60a5fa", g2: "#2563eb" },
  lav: { c: "#8b5cf6", g1: "#a78bfa", g2: "#6d28d9" },
};

export const colorVars = (color: MosaicColor) => {
  const m = MOSAIC[color];
  return { "--c": m.c, "--g1": m.g1, "--g2": m.g2 } as CSSProperties;
};

const BY_TONE: Record<RingTone, MosaicColor> = { ok: "men", warn: "amb", bad: "ros", none: "cie" };

/** El color del mosaico según cómo va algo: verde bien, naranja cuidado, rojo atención; sin estado, azul. */
export const mosaicOf = (tone: RingTone): MosaicColor => BY_TONE[tone];

/** «Domingo, 27 de diciembre», el «¡Hola, Valeria! 👋» y la foto con el aro del color del colegio. */
export function HomeHello({ date, title, avatar }: { date: string; title: string; avatar: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 print:hidden">
      <div className="min-w-0">
        <p className="text-[13px] text-slate-500 dark:text-[#e6ebf2]/70">{date}</p>
        <h1 className="truncate text-[25px] font-extrabold tracking-[-0.025em] text-slate-900 sm:text-3xl">
          {title}
        </h1>
      </div>
      <span className="shrink-0 rounded-full ring-[3px] ring-brand-600 dark:ring-2 dark:ring-[#fff]/35">
        {avatar}
      </span>
    </div>
  );
}

/** Las iniciales en un círculo (para quien no tiene foto: la familia, el maestro). */
export function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const text = `${parts[0]?.charAt(0) ?? ""}${parts.length > 2 ? (parts[2]?.charAt(0) ?? "") : (parts[1]?.charAt(0) ?? "")}`;
  return (
    <span
      aria-hidden="true"
      className="grid size-11 select-none place-items-center rounded-full bg-[#0b1426] text-sm font-bold text-brand-400 dark:bg-[#fff]/12 dark:text-[#fff]"
    >
      {text.toUpperCase()}
    </span>
  );
}

/** La tarjeta principal: azul marino en claro, vidrio en oscuro. */
export function Hero({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`hero-vivo relative p-4 sm:p-5 print:hidden ${className}`}>{children}</section>;
}

/** El renglón pequeño en mayúsculas de la tarjeta principal («LO PRÓXIMO · ESPAÑOL», «HOY»). */
export function HeroEyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a97ab] dark:text-[#e6ebf2]/70">
      {children}
    </p>
  );
}

export function HeroTitle({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-[19px] font-bold leading-snug text-[#fff]">{children}</p>;
}

export function HeroText({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-[13.5px] text-[#8a97ab] dark:text-[#e6ebf2]/70">{children}</p>;
}

/**
 * El botón principal (el color del colegio en claro; verde a celeste en oscuro). «soft» es el de al
 * lado, de vidrio.
 */
export function VivoButton({
  href,
  icon,
  arrow = false,
  soft = false,
  className = "",
  children,
}: {
  href: Route;
  icon?: IconName;
  arrow?: boolean;
  soft?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`flex h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-[14px] px-4 text-[15px] font-bold transition dark:h-11 dark:rounded-full ${
        soft ? "boton-vivo-suave hover:bg-[#fff]/15" : "boton-vivo hover:brightness-110"
      } ${className}`}
    >
      {icon && <Icon name={icon} className="size-[18px]" />}
      {children}
      {arrow && <Icon name="arrow" className="size-[18px]" />}
    </Link>
  );
}

/** Un mosaico de color: un número grande, qué es y un detalle. Lleva a donde se ve completo. */
export function Mosaic({
  color,
  icon,
  value,
  label,
  detail,
  href,
  only,
  className = "",
}: {
  color: MosaicColor;
  icon: IconName;
  value: ReactNode;
  label: string;
  detail?: string;
  href: Route;
  /** Para mosaicos que solo van en claro (Color vivo) o solo en oscuro (Aurora). */
  only?: "light" | "dark";
  className?: string;
}) {
  const display = only === "light" ? "block dark:hidden" : only === "dark" ? "hidden dark:block" : "block";
  return (
    <Link
      href={href}
      style={colorVars(color)}
      className={`mosaico group ${display} px-3.5 pb-3.5 pt-3 transition hover:-translate-y-0.5 ${className}`}
    >
      <span className="relative z-[1] block">
        <span aria-hidden="true" className="mosaico-icono grid size-[30px] place-items-center rounded-[10px]">
          <Icon name={icon} className="size-[17px] text-[#fff]" />
        </span>
        <span className="mt-2 block truncate text-[27px] font-extrabold leading-none tracking-[-0.03em] tabular-nums dark:text-[#fff]">
          {value}
        </span>
        <span className="mt-1.5 block truncate text-[13px] font-bold">{label}</span>
        {detail && (
          <span className="block truncate text-[11.5px] opacity-90 dark:text-[#e6ebf2]/65 dark:opacity-100">
            {detail}
          </span>
        )}
      </span>
    </Link>
  );
}

export function MosaicGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`grid grid-cols-2 gap-3 ${className}`}>{children}</div>;
}

/** Las tarjetas anchas de Inicio (blancas en claro, vidrio en oscuro). */
export function VivoCard({
  children,
  className = "",
  ...rest
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`tarjeta-vivo px-4 py-3.5 sm:px-5 ${className}`} {...rest}>
      {children}
    </section>
  );
}

/** El título de una tarjeta ancha, con su enlace a la derecha («Mis materias · Ver notas»). */
export function CardHead({
  id,
  title,
  href,
  link,
}: {
  id?: string;
  title: string;
  href?: Route;
  link?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-sm font-bold text-slate-900 dark:font-semibold dark:text-[#e6ebf2]/75">
        {title}
      </h2>
      {href && link && (
        <Link
          href={href}
          className="shrink-0 text-[12.5px] font-semibold text-brand-700 hover:underline dark:text-[#7dd3fc]"
        >
          {link}
        </Link>
      )}
    </div>
  );
}

/** Un renglón de lista con su ícono de color (avisos, lo que falta calificar). */
export function VivoRow({
  color,
  icon,
  title,
  detail,
  href,
  end,
}: {
  color: MosaicColor;
  icon: IconName;
  title: string;
  detail?: string;
  href?: Route;
  /** A la derecha: un número, un botón. */
  end?: ReactNode;
}) {
  const body = (
    <>
      <span
        aria-hidden="true"
        style={colorVars(color)}
        className="fila-icono grid size-[38px] shrink-0 place-items-center rounded-[13px] dark:rounded-xl"
      >
        <Icon name={icon} className="size-5 text-[#fff]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold text-slate-900">{title}</span>
        {detail && (
          <span className="block truncate text-xs text-slate-500 dark:text-[#e6ebf2]/65">{detail}</span>
        )}
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-3 py-2.5">
      {href ? (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-90">
          {body}
        </Link>
      ) : (
        body
      )}
      {end}
    </div>
  );
}

/** El número redondo a la derecha de un renglón (cuántas entregas esperan). */
export function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="grid h-[26px] min-w-[26px] shrink-0 place-items-center rounded-full bg-[#0b1426] px-1.5 text-[12.5px] font-bold text-[#fff] dark:bg-[#fff]/14">
      {children}
    </span>
  );
}
