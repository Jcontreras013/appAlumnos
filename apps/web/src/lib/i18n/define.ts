/** Los textos en español fijan la forma; el inglés debe tener las mismas claves con texto cualquiera. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Widen<R>
    : T extends readonly (infer U)[]
      ? Widen<U>[]
      : T extends object
        ? { [K in keyof T]: Widen<T[K]> }
        : T;

/**
 * Textos de una parte de la plataforma en los dos idiomas, uno junto al otro. El inglés debe tener
 * exactamente las mismas claves (y las mismas funciones, para plurales y nombres) que el español.
 */
export function defineMessages<T>(es: T, en: NoInfer<Widen<T>>): { es: Widen<T>; en: Widen<T> } {
  return { es: es as Widen<T>, en };
}

/** «1 hijo» / «2 hijos». */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
