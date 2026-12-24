import { ApiError, INTERNAL_KEY_HEADER, tenantOf } from "@escolar/service-kit";
import type {
  DelegatedAccountInput,
  FamilyAccountDto,
  FamilyAccountInput,
  NoticeRequest,
  ScopeActivityDto,
  ScopedPersonDto,
  ScopedSchoolDto,
  TransferTargetDto,
  UserDto,
} from "@escolar/shared";
import type { FastifyRequest } from "fastify";

/**
 * Consultas a identity. Se reenvía el token del usuario que hace la petición ("token relay"):
 * identity aplica sus propios permisos y su propio filtro por centro o región, así academic nunca
 * puede ver algo que la persona no podría ver por sí misma.
 */
export interface IdentityClient {
  getUser(bearerToken: string, userId: string): Promise<UserDto | null>;
  /** Nombre y centros del ámbito de una persona (para la departamental o la distrital). */
  getScopePerson(bearerToken: string, userId: string): Promise<ScopedPersonDto | null>;
  /** Centros que la sesión puede ver (todo el departamento, el distrito o su propio centro). */
  getScopeSchools(bearerToken: string): Promise<ScopedSchoolDto[]>;
  /** Qué cuentas ya se usan en los centros del ámbito (indicadores del piloto). */
  getScopeActivity(bearerToken: string): Promise<ScopeActivityDto>;
  /** Centros del mismo departamento a los que se puede trasladar a un alumno. */
  getTransferTargets(bearerToken: string): Promise<TransferTargetDto[]>;
  /** Cuenta del portal de familias (la crea o enlaza identity con los permisos de quien pide). */
  createFamilyAccount(bearerToken: string, input: FamilyAccountInput): Promise<FamilyAccountDto>;
  resetFamilyPassword(bearerToken: string, userId: string): Promise<FamilyAccountDto>;
  revokeFamilyAccount(bearerToken: string, userId: string): Promise<void>;
  createStudentAccount(bearerToken: string, input: FamilyAccountInput): Promise<FamilyAccountDto>;
  resetStudentPassword(bearerToken: string, userId: string): Promise<FamilyAccountDto>;
  revokeStudentAccount(bearerToken: string, userId: string): Promise<void>;
  /**
   * Cuenta de familia ("padre") o de alumno ("estudiante") que entrega un maestro con el permiso de la
   * dirección. Academic ya revisó el permiso, la sección y los datos; identity no acepta el token de
   * un maestro para esto, así que va con la llave entre servicios y el maestro queda en la bitácora.
   */
  createDelegatedAccount(
    kind: "padre" | "estudiante",
    input: DelegatedAccountInput,
  ): Promise<FamilyAccountDto>;
  /**
   * El centro tiene clases sábado o domingo (alguna jornada): los avisos en el celular también
   * llegan esos días. Lo pide la dirección al guardar las jornadas.
   */
  setWeekendNotices(bearerToken: string, enabled: boolean): Promise<void>;
  /**
   * Aviso al teléfono (consulta nueva, respuesta, aviso del centro). Identity decide a quién llega y
   * cuándo (horario de atención). Si falla, no pasa nada: lo importante ya quedó guardado.
   */
  notify(bearerToken: string, request: NoticeRequest): Promise<void>;
}

export const bearerOf = (request: FastifyRequest) =>
  (request.headers.authorization ?? "").slice("Bearer ".length);

/**
 * Crea (o enlaza) la cuenta del portal de una familia ("padre") o de un alumno ("estudiante"): con el
 * token de la secretaría o la dirección, o por la ruta interna si quien entrega es un maestro (la
 * ruta ya revisó que la dirección se lo permitió y que es de sus secciones).
 */
export function createPortalAccount(
  identity: IdentityClient,
  request: FastifyRequest,
  kind: "padre" | "estudiante",
  input: FamilyAccountInput,
): Promise<FamilyAccountDto> {
  if (request.auth.role === "docente") {
    return identity.createDelegatedAccount(kind, {
      ...input,
      schoolId: tenantOf(request),
      actorUserId: request.auth.userId,
    });
  }
  return kind === "padre"
    ? identity.createFamilyAccount(bearerOf(request), input)
    : identity.createStudentAccount(bearerOf(request), input);
}

async function get<T>(url: string, bearerToken: string): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${bearerToken}` },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new ApiError(
      502,
      "identity_unavailable",
      "No se pudo consultar el servicio de identidad. Intenta de nuevo.",
    );
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiError(
      502,
      "identity_error",
      "No se pudo consultar el servicio de identidad. Intenta de nuevo.",
    );
  }
  return (await response.json()) as T;
}

/**
 * POST/DELETE a identity: sus errores de validación o permisos llegan tal cual al usuario. Con el
 * token de quien pide, o con la llave entre servicios (`{ internalKey }`) para las rutas internas.
 */
async function send<T>(
  url: string,
  auth: string | { internalKey: string },
  method: "POST" | "PUT" | "DELETE",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(typeof auth === "string"
          ? { authorization: `Bearer ${auth}` }
          : { [INTERNAL_KEY_HEADER]: auth.internalKey }),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError(
      502,
      "identity_unavailable",
      "No se pudo consultar el servicio de identidad. Intenta de nuevo.",
    );
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: undefined })
    | { error?: { code?: string; message?: string } }
    | null;
  if (!response.ok) {
    const error = data && "error" in data ? data.error : undefined;
    if (response.status >= 400 && response.status < 500 && error?.message) {
      throw new ApiError(response.status, error.code ?? "identity_error", error.message);
    }
    throw new ApiError(
      502,
      "identity_error",
      "No se pudo consultar el servicio de identidad. Intenta de nuevo.",
    );
  }
  return data as T;
}

export function httpIdentityClient(baseUrl: string, internalKey: string | null = null): IdentityClient {
  return {
    getUser: (bearerToken, userId) => get<UserDto>(`${baseUrl}/users/${userId}`, bearerToken),
    getScopePerson: (bearerToken, userId) =>
      get<ScopedPersonDto>(`${baseUrl}/scope/people/${userId}`, bearerToken),
    getScopeSchools: async (bearerToken) =>
      (await get<ScopedSchoolDto[]>(`${baseUrl}/scope/schools`, bearerToken)) ?? [],
    getTransferTargets: async (bearerToken) =>
      (await get<TransferTargetDto[]>(`${baseUrl}/schools/transfer-targets`, bearerToken)) ?? [],
    getScopeActivity: async (bearerToken) =>
      (await get<ScopeActivityDto>(`${baseUrl}/scope/activity`, bearerToken)) ?? {
        schools: [],
        activatedFamilyUserIds: [],
      },
    createFamilyAccount: (bearerToken, input) =>
      send<FamilyAccountDto>(`${baseUrl}/family-accounts`, bearerToken, "POST", input),
    resetFamilyPassword: (bearerToken, userId) =>
      send<FamilyAccountDto>(`${baseUrl}/family-accounts/${userId}/reset-password`, bearerToken, "POST"),
    revokeFamilyAccount: (bearerToken, userId) =>
      send<void>(`${baseUrl}/family-accounts/${userId}`, bearerToken, "DELETE"),
    createStudentAccount: (bearerToken, input) =>
      send<FamilyAccountDto>(`${baseUrl}/student-accounts`, bearerToken, "POST", input),
    resetStudentPassword: (bearerToken, userId) =>
      send<FamilyAccountDto>(`${baseUrl}/student-accounts/${userId}/reset-password`, bearerToken, "POST"),
    revokeStudentAccount: (bearerToken, userId) =>
      send<void>(`${baseUrl}/student-accounts/${userId}`, bearerToken, "DELETE"),
    createDelegatedAccount: async (kind, input) => {
      if (!internalKey) {
        throw new ApiError(
          503,
          "delegation_unavailable",
          "La entrega de credenciales por maestros no está disponible en esta instalación. Pídele a la secretaría que entregue estas cuentas.",
        );
      }
      const path = kind === "padre" ? "family-accounts" : "student-accounts";
      return send<FamilyAccountDto>(`${baseUrl}/internal/${path}`, { internalKey }, "POST", input);
    },
    setWeekendNotices: (bearerToken, enabled) =>
      send<void>(`${baseUrl}/schools/current/weekend-notices`, bearerToken, "PUT", { enabled }),
    notify: (bearerToken, request) =>
      send<void>(`${baseUrl}/notices`, bearerToken, "POST", request).catch(() => undefined),
  };
}
