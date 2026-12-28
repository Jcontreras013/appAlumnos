import "server-only";
import type {
  AccountLookupDto,
  AccountUpdate,
  AuditEventDto,
  ConversationDto,
  ConversationSummaryDto,
  CreatedUserDto,
  CreateSchoolInput,
  CreateUserInput,
  DepartmentDto,
  ImportSummaryDto,
  LinkedAccountDto,
  LoginResponseDto,
  LoginResultDto,
  MeResponseDto,
  MessageContactDto,
  MessageDto,
  MfaEnabledDto,
  MfaSetupDto,
  MyPlatformNoticeDto,
  NotificationPreferencesDto,
  OidcCallbackInput,
  OidcProvider,
  OidcProvidersDto,
  PasswordResetDto,
  PlatformNoticeDto,
  PlatformNoticeInput,
  PlatformSchoolUsageDto,
  PlatformUsageSummaryDto,
  PublicSchoolDto,
  PushDeviceInput,
  PushKeyDto,
  PushSubscriptionInput,
  RegionalUserInput,
  RoleChange,
  SchoolDto,
  SchoolImportRowDto,
  SchoolRole,
  ScopedSchoolDto,
  StaffImportRowDto,
  TokenPairDto,
  TransferTargetDto,
  UnreadMessagesDto,
  UserDto,
} from "@escolar/shared";
import { ServiceError, serviceCall } from "./api";
import { identityUrl } from "./config";

export { ServiceError };

const call = <T>(path: string, init?: Parameters<typeof serviceCall>[2]) =>
  serviceCall<T>(identityUrl(), path, init);

export const identity = {
  login: (email: string, password: string) =>
    call<LoginResultDto>("/auth/login", { method: "POST", body: { email, password } }),
  loginMfa: (challenge: string, code: string) =>
    call<LoginResponseDto>("/auth/login/mfa", { method: "POST", body: { challenge, code } }),
  oidcProviders: () => call<OidcProvidersDto>("/auth/oidc/providers"),
  /** Nombre, logo y color de un centro activo, sin sesión (su página pública de admisiones). */
  publicSchool: (slug: string) => call<PublicSchoolDto>(`/public/schools/${encodeURIComponent(slug)}`),
  oidcLogin: (provider: OidcProvider, input: OidcCallbackInput) =>
    call<LoginResultDto>(`/auth/oidc/${provider}/login`, { method: "POST", body: input }),
  oidcLink: (token: string, provider: OidcProvider, input: OidcCallbackInput) =>
    call<LinkedAccountDto[]>(`/auth/oidc/${provider}/link`, { method: "POST", token, body: input }),
  linkedAccounts: (token: string) => call<LinkedAccountDto[]>("/auth/linked-accounts", { token }),
  unlinkAccount: (token: string, provider: OidcProvider) =>
    call<LinkedAccountDto[]>(`/auth/linked-accounts/${provider}`, { method: "DELETE", token }),
  setupMfa: (token: string) => call<MfaSetupDto>("/auth/mfa/setup", { method: "POST", token }),
  enableMfa: (token: string, code: string) =>
    call<MfaEnabledDto>("/auth/mfa/enable", { method: "POST", token, body: { code } }),
  resetMfa: (token: string, login: string) =>
    call<void>("/accounts/mfa/reset", { method: "POST", token, body: { login } }),
  lookupAccount: (token: string, login: string) =>
    call<AccountLookupDto>("/accounts/lookup", { method: "POST", token, body: { login } }),
  eraseAccount: (token: string, userId: string) =>
    call<void>(`/accounts/${userId}/erase`, { method: "POST", token }),
  refresh: (refreshToken: string) =>
    call<TokenPairDto>("/auth/refresh", { method: "POST", body: { refreshToken } }),
  logout: (refreshToken: string) => call<void>("/auth/logout", { method: "POST", body: { refreshToken } }),
  me: (token: string) => call<MeResponseDto>("/me", { token }),
  resetPassword: (token: string, userId: string) =>
    call<PasswordResetDto>(`/accounts/${userId}/reset-password`, { method: "POST", token }),
  schoolStaff: (token: string, schoolId: string) =>
    call<UserDto[]>(`/scope/schools/${schoolId}/staff`, { token }),
  importStaff: (token: string, rows: Record<string, string>[], dryRun: boolean) =>
    call<ImportSummaryDto<StaffImportRowDto>>("/users/import", {
      method: "POST",
      token,
      body: { rows, dryRun },
    }),
  importSchools: (token: string, rows: Record<string, string>[], dryRun: boolean) =>
    call<ImportSummaryDto<SchoolImportRowDto>>("/scope/schools/import", {
      method: "POST",
      token,
      body: { rows, dryRun },
    }),
  changePassword: (token: string, input: { currentPassword: string; newPassword: string }) =>
    call<void>("/auth/password", { method: "POST", token, body: input }),

  listUsers: (token: string, role?: SchoolRole) =>
    call<UserDto[]>(role ? `/users?role=${role}` : "/users", { token }),
  createUser: (token: string, input: CreateUserInput) =>
    call<CreatedUserDto>("/users", { method: "POST", token, body: input }),
  updateAccount: (token: string, id: string, input: AccountUpdate) =>
    call<UserDto>(`/accounts/${id}`, { method: "PUT", token, body: input }),
  changeRole: (token: string, id: string, input: RoleChange) =>
    call<UserDto>(`/users/${id}/role`, { method: "PUT", token, body: input }),
  transferTargets: (token: string) => call<TransferTargetDto[]>("/schools/transfer-targets", { token }),
  auditLog: (token: string, before?: string) =>
    call<AuditEventDto[]>(`/audit?limite=50${before ? `&antes=${encodeURIComponent(before)}` : ""}`, {
      token,
    }),
  setUserActive: (token: string, id: string, active: boolean) =>
    call<UserDto>(`/users/${id}/status`, { method: "POST", token, body: { active } }),

  listSchools: (token: string) => call<SchoolDto[]>("/schools", { token }),
  createSchool: (token: string, input: CreateSchoolInput) =>
    call<{ school: SchoolDto; admin: UserDto }>("/schools", { method: "POST", token, body: input }),
  uploadLogo: (token: string, imageBase64: string) =>
    call<SchoolDto>("/school/logo", { method: "PUT", token, body: { image: imageBase64 } }),
  removeLogo: (token: string) => call<SchoolDto>("/school/logo", { method: "DELETE", token }),
  setBrandColor: (token: string, color: string) =>
    call<SchoolDto>("/school/brand-color", { method: "PUT", token, body: { color } }),
  /** La imagen tal cual (no es JSON): se reenvía al navegador desde /panel/logo. */
  fetchLogo: async (token: string): Promise<Response | null> => {
    const res = await fetch(`${identityUrl()}/school/logo`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    }).catch(() => {
      throw new ServiceError(503, "service_unavailable", "No se pudo cargar el logo");
    });
    return res.ok ? res : null;
  },
  switchMembership: (token: string, membershipId: string, refreshToken?: string) =>
    call<LoginResponseDto>("/auth/switch", { method: "POST", token, body: { membershipId, refreshToken } }),
  /** Modo soporte: el equipo de la plataforma entra a un centro como la dirección, con un motivo. */
  startSupport: (token: string, input: { schoolId: string; reason: string; refreshToken?: string }) =>
    call<LoginResponseDto>("/support/sessions", { method: "POST", token, body: input }),
  endSupport: (token: string, refreshToken?: string) =>
    call<LoginResponseDto>("/support/end", { method: "POST", token, body: { refreshToken } }),

  // Jerarquía (Secretaría de Educación)
  listDepartments: (token: string) => call<DepartmentDto[]>("/departments", { token }),
  createDepartment: (token: string, input: { code: string; name: string }) =>
    call<DepartmentDto>("/departments", { method: "POST", token, body: input }),
  createDistrict: (token: string, departmentId: string, name: string) =>
    call<{ id: string }>(`/departments/${departmentId}/districts`, { method: "POST", token, body: { name } }),
  createRegionalUser: (token: string, input: RegionalUserInput) =>
    call<CreatedUserDto>("/regional-users", { method: "POST", token, body: input }),
  scopeSchools: (token: string) => call<ScopedSchoolDto[]>("/scope/schools", { token }),
  fetchScopedLogo: async (token: string, schoolId: string): Promise<Response | null> => {
    const res = await fetch(`${identityUrl()}/scope/schools/${schoolId}/logo`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    }).catch(() => {
      throw new ServiceError(503, "service_unavailable", "No se pudo cargar el logo");
    });
    return res.ok ? res : null;
  },

  setSchoolActive: (token: string, id: string, active: boolean) =>
    call<SchoolDto>(`/schools/${id}/status`, { method: "POST", token, body: { active } }),

  // Mensajes entre el personal
  messageContacts: (token: string) => call<MessageContactDto[]>("/messages/contacts", { token }),
  conversations: (token: string) => call<ConversationSummaryDto[]>("/messages/conversations", { token }),
  unreadMessages: (token: string) => call<UnreadMessagesDto>("/messages/unread", { token }),
  startConversation: (token: string, userId: string) =>
    call<{ id: string }>("/messages/conversations", { method: "POST", token, body: { userId } }),
  conversation: (token: string, id: string, options: { read?: boolean; before?: string } = {}) => {
    const query = new URLSearchParams();
    if (options.read) query.set("leer", "1");
    if (options.before) query.set("antes", options.before);
    const qs = query.size ? `?${query}` : "";
    return call<ConversationDto>(`/messages/conversations/${id}${qs}`, { token });
  },
  sendMessage: (token: string, id: string, body: string) =>
    call<MessageDto>(`/messages/conversations/${id}/messages`, { method: "POST", token, body: { body } }),
  pushKey: (token: string) => call<PushKeyDto>("/push/key", { token }),
  notificationPreferences: (token: string) =>
    call<NotificationPreferencesDto>("/notifications/preferences", { token }),
  saveNotificationPreferences: (token: string, input: NotificationPreferencesDto) =>
    call<NotificationPreferencesDto>("/notifications/preferences", { method: "PUT", token, body: input }),
  savePushSubscription: (token: string, subscription: PushSubscriptionInput) =>
    call<void>("/push/subscriptions", { method: "POST", token, body: subscription }),
  removePushSubscription: (token: string, endpoint: string) =>
    call<void>("/push/subscriptions/remove", { method: "POST", token, body: { endpoint } }),
  /** La app de Android (Firebase). */
  savePushDevice: (token: string, device: PushDeviceInput) =>
    call<void>("/push/devices", { method: "POST", token, body: device }),
  removePushDevice: (token: string, deviceToken: string) =>
    call<void>("/push/devices/remove", { method: "POST", token, body: { token: deviceToken } }),

  // ── Lo del equipo de la plataforma: uso de cada colegio y avisos ──
  platformUsage: (token: string) => call<PlatformUsageSummaryDto[]>("/platform/usage", { token }),
  platformSchoolUsage: (token: string, id: string) =>
    call<PlatformSchoolUsageDto>(`/platform/schools/${id}/usage`, { token }),
  platformNotices: (token: string) => call<PlatformNoticeDto[]>("/platform/notices", { token }),
  createPlatformNotice: (token: string, input: PlatformNoticeInput) =>
    call<PlatformNoticeDto>("/platform/notices", { method: "POST", token, body: input }),
  endPlatformNotice: (token: string, id: string) =>
    call<PlatformNoticeDto>(`/platform/notices/${id}/end`, { method: "POST", token }),
  deletePlatformNotice: (token: string, id: string) =>
    call<void>(`/platform/notices/${id}`, { method: "DELETE", token }),
  /** Los avisos de la plataforma que le tocan a quien tiene la sesión (franja del panel). */
  myPlatformNotices: (token: string) => call<MyPlatformNoticeDto[]>("/me/platform-notices", { token }),
  readPlatformNotice: (token: string, id: string) =>
    call<void>(`/me/platform-notices/${id}/read`, { method: "POST", token }),
};
