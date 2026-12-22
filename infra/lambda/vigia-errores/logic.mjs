// @ts-check
/**
 * Vigía de errores de CONECTA: la lógica, sin dependencias de AWS (las llamadas llegan como
 * funciones), para poder probarla. index.mjs la conecta con CloudWatch y SNS.
 *
 * Cada 5 minutos revisa los errores (líneas de log con `level` >= 50) de identity, academic y la web,
 * los junta por huella y manda un correo con los errores NUEVOS: los que no habían pasado en la hora
 * anterior. Si un error se repite sin parar no llega un correo cada 5 minutos; sale en el resumen de
 * la mañana. Primero mira la métrica de errores (gratis): si no hubo ninguno, no consulta los logs.
 */

/** Cada corrida revisa 5 minutos... */
export const STEP_MS = 5 * 60_000;
/** ...que terminaron hace 5 (los logs tardan unos segundos en llegar a CloudWatch). */
export const LAG_MS = 5 * 60_000;
/** Un error que ya pasó en la última hora no se vuelve a avisar. */
export const MEMORY_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;

/**
 * @typedef {{ start: number, end: number }} TimeWindow  Milisegundos; `end` no se incluye.
 * @typedef {Record<string, string>} Row  Una fila de Logs Insights (campo → valor).
 * @typedef {{
 *   grupo: string, veces: number, centros: number, primera: number, servicio: string, ruta: string,
 *   origen: string, mensaje: string, tipo: string, detalle: string, referencia: string, cargo: string,
 * }} ErrorGroup
 * @typedef {{
 *   stage: string,
 *   countErrors: (start: number, end: number) => Promise<number>,
 *   query: (queryString: string, start: number, end: number) => Promise<Row[]>,
 *   publish: (subject: string, message: string) => Promise<void>,
 * }} Deps
 */

const GROUP_FIELDS = [
  "count(*) as veces",
  "count_distinct(centro) as centros",
  "earliest(@timestamp) as primera",
  "latest(service) as servicio",
  "latest(ruta) as ruta",
  "latest(origen) as origen",
  "latest(msg) as mensaje",
  "latest(err.type) as tipo",
  "latest(err.message) as detalle",
  "latest(reqId) as referencia",
  "latest(cargo) as cargo",
].join(", ");

/** Los errores de la ventana y de la hora anterior, juntos por huella (o por mensaje si no tienen). */
export const WATCH_QUERY = [
  "filter level >= 50",
  '| fields coalesce(huella, concat(service, " - ", msg)) as grupo',
  `| stats ${GROUP_FIELDS} by grupo`,
  "| sort primera desc",
  "| limit 100",
].join("\n");

/** Los errores más repetidos del día. */
export const SUMMARY_QUERY = [
  "filter level >= 50",
  '| fields coalesce(huella, concat(service, " - ", msg)) as grupo',
  `| stats ${GROUP_FIELDS} by grupo`,
  "| sort veces desc",
  "| limit 15",
].join("\n");

/** @param {string | undefined} time  Hora de la corrida (la manda EventBridge). @returns {TimeWindow} */
export function watchWindow(time) {
  const now = time ? Date.parse(time) : Date.now();
  const end = Math.floor((now - LAG_MS) / STEP_MS) * STEP_MS;
  return { start: end - STEP_MS, end };
}

/** Las 24 horas que terminan en la hora en punto de la corrida (7 a. m. de Honduras). */
export function summaryWindow(/** @type {string | undefined} */ time) {
  const now = time ? Date.parse(time) : Date.now();
  const end = Math.floor(now / HOUR_MS) * HOUR_MS;
  return { start: end - DAY_MS, end };
}

/** Logs Insights devuelve la hora así: «2026-12-22 17:03:12.123» (UTC). */
export function parseInsightsTime(/** @type {string | undefined} */ value) {
  if (!value) return Number.NaN;
  return Date.parse(`${value.trim().replace(" ", "T")}Z`);
}

/** @param {Row} row @returns {ErrorGroup} */
export function toGroup(row) {
  return {
    grupo: row.grupo ?? "",
    veces: Number(row.veces ?? 0),
    centros: Number(row.centros ?? 0),
    primera: parseInsightsTime(row.primera),
    servicio: row.servicio ?? "",
    ruta: row.ruta ?? "",
    origen: row.origen ?? "",
    mensaje: row.mensaje ?? "",
    tipo: row.tipo ?? "",
    detalle: row.detalle ?? "",
    referencia: row.referencia ?? "",
    cargo: row.cargo ?? "",
  };
}

/**
 * Lo que sale en el correo: sin correos ni números de identidad, sin los valores de las consultas a
 * la base (pueden traer datos de personas) y sin saltos de línea.
 */
export function mask(/** @type {string} */ text, max = 400) {
  const clean = (text.split("\nparams:")[0] ?? "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[correo]")
    .replace(/\b\d{4}-?\d{4}-?\d{5}\b/g, "[identidad]")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** El asunto de un correo de SNS solo acepta ASCII, sin saltos de línea y con menos de 100 caracteres. */
export function asciiSubject(/** @type {string} */ text) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .slice(0, 99)
    .trim();
}

const hondurasTime = new Intl.DateTimeFormat("es-HN", {
  timeZone: "America/Tegucigalpa",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const hondurasDate = new Intl.DateTimeFormat("es-HN", {
  timeZone: "America/Tegucigalpa",
  weekday: "long",
  day: "numeric",
  month: "long",
});

const ORIGINS = /** @type {Record<string, string>} */ ({
  navegador: "en el navegador",
  servidor: "en el servidor",
});

/** @param {ErrorGroup} group @param {number} index */
function describeGroup(group, index) {
  const where = [group.servicio, group.ruta].filter(Boolean).join(" · ") || "(sin ruta)";
  const what = mask([group.tipo, group.detalle || group.mensaje].filter(Boolean).join(": "));
  const who = [
    `Veces: ${group.veces}`,
    group.centros > 0 ? `Centros: ${group.centros}` : null,
    group.cargo ? `Cargo: ${group.cargo}` : null,
    ORIGINS[group.origen] ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  return [
    `${index + 1}) ${where}`,
    `   Qué pasó: ${what || "(sin mensaje)"}`,
    `   ${who}`,
    group.referencia ? `   Referencia: ${group.referencia}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const HOW_TO_SEARCH =
  "Para ver el detalle: GitHub → Actions → «Buscar un error» → pega la referencia y elige el ambiente.";

/** @param {string} stage @param {TimeWindow} window @param {ErrorGroup[]} groups */
export function buildAlertEmail(stage, window, groups) {
  const n = groups.length;
  const first = groups[0];
  const subject = asciiSubject(
    `CONECTA ${stage}: ${n === 1 ? "1 error nuevo" : `${n} errores nuevos`}` +
      (first ? ` en ${first.servicio}${first.ruta ? ` ${first.ruta}` : ""}` : ""),
  );
  const message = [
    `CONECTA (${stage}) registró ${n === 1 ? "un error nuevo" : `${n} errores nuevos`} entre las ` +
      `${hondurasTime.format(window.start)} y las ${hondurasTime.format(window.end)} (hora de Honduras).`,
    "",
    ...groups.map((group, index) => `${describeGroup(group, index)}\n`),
    HOW_TO_SEARCH,
    "Si el mismo error sigue pasando, no llega otro correo en la próxima hora: sale en el resumen de la mañana.",
  ].join("\n");
  return { subject, message };
}

/** @param {string} stage @param {TimeWindow} window @param {number} total @param {ErrorGroup[]} groups */
export function buildSummaryEmail(stage, window, total, groups) {
  const day = hondurasDate.format(window.start);
  if (total === 0) {
    return {
      subject: asciiSubject(`CONECTA ${stage}: sin errores en las ultimas 24 horas`),
      message: [
        `CONECTA (${stage}) no registró errores en las últimas 24 horas (desde el ${day} a las 7:00 a. m.).`,
        "",
        "Este aviso llega los lunes para confirmar que el vigía de errores sigue funcionando.",
      ].join("\n"),
    };
  }
  return {
    subject: asciiSubject(
      `CONECTA ${stage}: resumen, ${total} ${total === 1 ? "error" : "errores"} en 24 horas`,
    ),
    message: [
      `CONECTA (${stage}) registró ${total} ${total === 1 ? "error" : "errores"} en las últimas 24 horas ` +
        `(desde el ${day} a las 7:00 a. m.). Los más repetidos:`,
      "",
      ...groups.map((group, index) => `${describeGroup(group, index)}\n`),
      HOW_TO_SEARCH,
    ].join("\n"),
  };
}

/** Corrida cada 5 minutos: avisa de los errores nuevos. @param {{ time?: string }} event @param {Deps} deps */
export async function watch(event, deps) {
  const window = watchWindow(event.time);
  if ((await deps.countErrors(window.start, window.end)) === 0) return { nuevos: 0 };
  const rows = await deps.query(WATCH_QUERY, window.start - MEMORY_MS, window.end);
  const fresh = rows
    .map(toGroup)
    .filter((group) => group.primera >= window.start && group.primera < window.end)
    .sort((a, b) => b.veces - a.veces);
  if (fresh.length === 0) return { nuevos: 0 };
  const email = buildAlertEmail(deps.stage, window, fresh);
  await deps.publish(email.subject, email.message);
  return { nuevos: fresh.length };
}

/** Resumen diario (7 a. m. de Honduras); sin errores, solo los lunes. @param {{ time?: string }} event @param {Deps} deps */
export async function summary(event, deps) {
  const window = summaryWindow(event.time);
  const total = await deps.countErrors(window.start, window.end);
  const monday = new Date(window.end).getUTCDay() === 1;
  if (total === 0 && !monday) return { total };
  const groups = total > 0 ? (await deps.query(SUMMARY_QUERY, window.start, window.end)).map(toGroup) : [];
  const email = buildSummaryEmail(deps.stage, window, total, groups);
  await deps.publish(email.subject, email.message);
  return { total };
}

/** @param {{ tipo?: string, time?: string }} event @param {Deps} deps */
export function run(event, deps) {
  return event.tipo === "resumen" ? summary(event, deps) : watch(event, deps);
}
