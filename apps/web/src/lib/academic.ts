import "server-only";
import type {
  AbsenceExcuseDto,
  ActivityInput,
  AdmissionCreatedDto,
  AdmissionDetailDto,
  AdmissionInboxDto,
  AdmissionPublicStatusDto,
  AdmissionSettingsDto,
  AdmissionSettingsInput,
  AnnouncementAcksDto,
  AnnouncementAnswerInput,
  AnnouncementDto,
  AnnouncementInput,
  AssignmentDto,
  AssignmentInput,
  AttendanceInput,
  AttendanceSheetDto,
  AuditEventDto,
  BalanceRowDto,
  BillingDto,
  BillingInput,
  ChangeRequestDto,
  ClassChatDto,
  ClassChatMessageDto,
  ClassChatSummaryDto,
  ClassDiscussionDetailDto,
  ClassDiscussionDto,
  ClassDiscussionInput,
  ClassLinkInput,
  ClassMaterialDto,
  ClassPostDto,
  ClassPostInput,
  ClassQuizDetailDto,
  ClassQuizDto,
  ClassQuizInput,
  ClassroomDto,
  ClassSettingsInput,
  ClassSummaryDto,
  ClassTaskDetailDto,
  ClassTaskDto,
  ClassTaskInput,
  ConductActaDto,
  ConductIncidentDto,
  ConductOverviewDto,
  ConductStudentOptionDto,
  CounselingCaseDto,
  CounselingNoteDto,
  CounselingStudentDto,
  CoverageDto,
  CreateDocumentInput,
  CreatePlanInput,
  CreateStudentInput,
  DayOffDto,
  DayOffInput,
  DiscussionAiGradesDto,
  DiscussionGradeInput,
  DiscussionGradesInput,
  DiscussionParticipantDto,
  DiscussionReplyDto,
  DiscussionReplyInput,
  DiscussionStatusInput,
  DocumentDto,
  DocumentSummaryDto,
  EnrollmentSettingsDto,
  ExcuseInput,
  ExcuseReviewInput,
  FamilyChildDto,
  FamilyChildSummaryDto,
  FamilyHealthDto,
  FamilyWeekDto,
  FeeDto,
  FeeRequest,
  FiscalRangeInput,
  FiscalSettingsDto,
  FiscalSettingsInput,
  FollowUpDto,
  FollowUpInput,
  GlobalSearchDto,
  GradebookDto,
  GradeDto,
  GradeInput,
  GradingPeriodDto,
  GuardianInput,
  GuardianUpdate,
  HealthRecordDto,
  HealthStudentDto,
  ImportResultDto,
  IncidentInput,
  InquiryAnswerInput,
  InquiryCountDto,
  InquiryDto,
  InquiryInput,
  InquiryTargetsDto,
  InvoiceBookDto,
  InvoiceDto,
  IssueInvoiceInput,
  LeaveDto,
  LeaveInput,
  LessonPlanDto,
  LibraryItemDto,
  LibraryLinkInput,
  MeasureInput,
  MonthCollectionDto,
  NurseVisitDto,
  OfficePaymentInput,
  OnlinePaymentStartDto,
  PaymentDto,
  PaymentRemindersInput,
  PaymentReportInput,
  PaymentSettingsDto,
  PaymentSettingsInput,
  PeriodsInput,
  PilotIndicatorsDto,
  PlanAssistantStatusDto,
  PlanBoardDto,
  PlanDetailDto,
  PlanDraftDto,
  PlanDraftInput,
  PlanTemplateDto,
  PlanTemplateInput,
  PlatformBillingDto,
  PlatformChargeDto,
  PlatformChargePaymentInput,
  PlatformChargesInput,
  PlatformChargesResultDto,
  PlatformSchoolContactDto,
  PlatformSchoolContactInput,
  PlatformSchoolDetailDto,
  PlatformSchoolNoteDto,
  PlatformSchoolSignalsDto,
  PortalAccessDto,
  PortalAccessInput,
  PromotionInput,
  PromotionSummaryDto,
  PublicAdmissionDto,
  QuizAiQuestionsDto,
  QuizAiQuestionsInput,
  QuizAiReviewDto,
  QuizAnswersInput,
  QuizAttemptDto,
  QuizQuestionDto,
  QuizQuestionInput,
  ReceivedQuery,
  ReceivedReportDto,
  RecoveriesInput,
  ReferralDto,
  RegionalExportDto,
  RegionalOverviewDto,
  RegionalSchoolDetailDto,
  RegionalStudentDto,
  ReportObservationDraftsDto,
  ReportObservationsDraftInput,
  ReportObservationsDto,
  ReportObservationsSaveInput,
  ReviewPlanInput,
  SaveDocumentInput,
  SavePlanInput,
  ScheduleBlockDto,
  ScheduleBlocksInput,
  ScheduleDto,
  SchoolCalendarDto,
  SchoolExportDto,
  SchoolFollowUpDto,
  SchoolYearDto,
  SchoolYearInput,
  ScoresInput,
  SectionDto,
  SectionFamilyAccessDto,
  SectionFinalsDto,
  SectionInput,
  SectionScheduleInput,
  SectionStudentAccessDto,
  SectionUpdate,
  SendRemindersResultDto,
  ShiftDto,
  ShiftInput,
  StudentAccessDto,
  StudentAccountDto,
  StudentCardDto,
  StudentDetailDto,
  StudentFields,
  StudentListItemDto,
  StudentPhotoMatchDto,
  StudentProgressDto,
  SubjectDto,
  SubjectInput,
  SubstitutionInput,
  TaskGradeInput,
  TaskSubmissionDto,
  TaskSubmissionInput,
  TeacherClassDto,
  TeacherDelegationInput,
  TeacherTodayDto,
  TransferDto,
  TransferInput,
  WithdrawKind,
} from "@escolar/shared";
import { serviceCall } from "./api";
import { academicUrl } from "./config";

const call = <T>(path: string, init?: Parameters<typeof serviceCall>[2]) =>
  serviceCall<T>(academicUrl(), path, init);

/** El regreso desde Tilopay: la orden y el código que puso en la dirección (1 = aprobado). */
export interface OnlineReturnInput {
  orderId: string;
  code?: string;
  cancelled?: boolean;
}

export interface StudentFilters {
  q?: string;
  sectionId?: string;
  /** Una jornada, o "regular" (las secciones sin jornada). */
  shiftId?: string;
  estado?: "todos" | "matriculados" | "sin_matricula" | "retirados" | "desertores";
  limit?: number;
  offset?: number;
}

export const academic = {
  /** Búsqueda global del panel (lupa o Ctrl+K). */
  search: (token: string, q: string) =>
    call<GlobalSearchDto>(`/search?${new URLSearchParams({ q })}`, { token }),
  listYears: (token: string) => call<SchoolYearDto[]>("/school-years", { token }),
  createYear: (token: string, input: SchoolYearInput) =>
    call<SchoolYearDto>("/school-years", { method: "POST", token, body: input }),
  setCurrentYear: (token: string, id: string) =>
    call<SchoolYearDto>(`/school-years/${id}/current`, { method: "POST", token }),

  listGrades: (token: string) => call<GradeDto[]>("/grades", { token }),
  createGrade: (token: string, input: GradeInput) =>
    call<GradeDto>("/grades", { method: "POST", token, body: input }),
  updateGrade: (token: string, id: string, input: GradeInput) =>
    call<GradeDto>(`/grades/${id}`, { method: "PUT", token, body: input }),
  deleteGrade: (token: string, id: string) => call<void>(`/grades/${id}`, { method: "DELETE", token }),

  listSections: (token: string, schoolYearId?: string) =>
    call<SectionDto[]>(schoolYearId ? `/sections?schoolYearId=${schoolYearId}` : "/sections", { token }),
  createSection: (token: string, input: SectionInput) =>
    call<SectionDto>("/sections", { method: "POST", token, body: input }),
  updateSection: (token: string, id: string, input: SectionUpdate) =>
    call<SectionDto>(`/sections/${id}`, { method: "PUT", token, body: input }),
  deleteSection: (token: string, id: string) => call<void>(`/sections/${id}`, { method: "DELETE", token }),

  listShifts: (token: string) => call<ShiftDto[]>("/shifts", { token }),
  createShift: (token: string, input: ShiftInput) =>
    call<ShiftDto>("/shifts", { method: "POST", token, body: input }),
  updateShift: (token: string, id: string, input: ShiftInput) =>
    call<ShiftDto>(`/shifts/${id}`, { method: "PUT", token, body: input }),
  deleteShift: (token: string, id: string) => call<void>(`/shifts/${id}`, { method: "DELETE", token }),
  setShiftBrand: (token: string, id: string, color: string | null) =>
    call<ShiftDto>(`/shifts/${id}/brand-color`, { method: "PUT", token, body: { color } }),
  removeShiftLogo: (token: string, id: string) =>
    call<void>(`/shifts/${id}/logo`, { method: "DELETE", token }),

  listSubjects: (token: string) => call<SubjectDto[]>("/subjects", { token }),
  createSubject: (token: string, input: SubjectInput) =>
    call<SubjectDto>("/subjects", { method: "POST", token, body: input }),
  updateSubject: (token: string, id: string, input: SubjectInput) =>
    call<SubjectDto>(`/subjects/${id}`, { method: "PUT", token, body: input }),
  deleteSubject: (token: string, id: string) => call<void>(`/subjects/${id}`, { method: "DELETE", token }),

  listAssignments: (token: string) => call<AssignmentDto[]>("/assignments", { token }),
  /** Las clases que da quien entró (año vigente). */
  myAssignments: (token: string) => call<AssignmentDto[]>("/me/assignments", { token }),
  createAssignment: (token: string, input: AssignmentInput) =>
    call<AssignmentDto>("/assignments", { method: "POST", token, body: input }),
  changeAssignmentTeacher: (token: string, id: string, teacherUserId: string) =>
    call<AssignmentDto>(`/assignments/${id}`, { method: "PUT", token, body: { teacherUserId } }),
  deleteAssignment: (token: string, id: string) =>
    call<void>(`/assignments/${id}`, { method: "DELETE", token }),

  listStudents: (token: string, filters: StudentFilters = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value));
    return call<{ items: StudentListItemDto[]; total: number }>(`/students?${params}`, { token });
  },
  getStudent: (token: string, id: string) => call<StudentDetailDto>(`/students/${id}`, { token }),
  removeStudentPhoto: (token: string, id: string) =>
    call<void>(`/students/${id}/photo`, { method: "DELETE", token }),
  matchStudentPhotos: (token: string, nationalIds: string[]) =>
    call<StudentPhotoMatchDto[]>("/students/photo-matches", { method: "POST", token, body: { nationalIds } }),
  createStudent: (token: string, input: CreateStudentInput) =>
    call<StudentDetailDto>("/students", { method: "POST", token, body: input }),
  updateStudent: (token: string, id: string, input: StudentFields) =>
    call<StudentDetailDto>(`/students/${id}`, { method: "PUT", token, body: input }),
  addGuardian: (token: string, id: string, input: GuardianInput) =>
    call<StudentDetailDto>(`/students/${id}/guardians`, { method: "POST", token, body: input }),
  setPrimaryGuardian: (token: string, id: string, guardianId: string) =>
    call<StudentDetailDto>(`/students/${id}/guardians/${guardianId}/primary`, { method: "POST", token }),
  updateGuardian: (token: string, id: string, guardianId: string, input: GuardianUpdate) =>
    call<StudentDetailDto>(`/students/${id}/guardians/${guardianId}`, { method: "PUT", token, body: input }),
  /** Tras corregir el nombre de alguien en identity: actualiza la copia en sus clases y licencias. */
  refreshPersonName: (token: string, userId: string) =>
    call<{ name: string }>(`/people/${userId}/refresh-name`, { method: "POST", token }),
  /** Lo mismo cuando corrige la departamental o la distrital: en todos los centros de esa persona. */
  refreshPersonNameInScope: (token: string, userId: string) =>
    call<{ name: string }>(`/regional/people/${userId}/refresh-name`, { method: "POST", token }),
  removeGuardian: (token: string, id: string, guardianId: string) =>
    call<StudentDetailDto>(`/students/${id}/guardians/${guardianId}`, { method: "DELETE", token }),

  enroll: (token: string, studentId: string, sectionId: string) =>
    call<StudentDetailDto>("/enrollments", { method: "POST", token, body: { studentId, sectionId } }),
  withdraw: (token: string, enrollmentId: string, withdrawnOn: string, reason: string, kind: WithdrawKind) =>
    call<StudentDetailDto>(`/enrollments/${enrollmentId}/withdraw`, {
      method: "POST",
      token,
      body: { withdrawnOn, reason, kind },
    }),
  transfer: (token: string, enrollmentId: string, sectionId: string) =>
    call<StudentDetailDto>(`/enrollments/${enrollmentId}/transfer`, {
      method: "POST",
      token,
      body: { sectionId },
    }),

  // Licencias y sustituciones
  listLeaves: (token: string, estado: "actuales" | "pasadas" | "canceladas" = "actuales") =>
    call<LeaveDto[]>(`/leaves?estado=${estado}`, { token }),
  createLeave: (token: string, input: LeaveInput) =>
    call<LeaveDto>("/leaves", { method: "POST", token, body: input }),
  cancelLeave: (token: string, id: string) =>
    call<LeaveDto>(`/leaves/${id}/cancel`, { method: "POST", token }),
  addSubstitution: (token: string, leaveId: string, input: SubstitutionInput) =>
    call<LeaveDto>(`/leaves/${leaveId}/substitutions`, { method: "POST", token, body: input }),
  cancelSubstitution: (token: string, id: string) =>
    call<LeaveDto>(`/substitutions/${id}/cancel`, { method: "POST", token }),
  coverage: (token: string, fecha?: string) =>
    call<CoverageDto>(fecha ? `/coverage?fecha=${fecha}` : "/coverage", { token }),

  // Tablero departamental / distrital
  regionalOverview: (token: string, fecha?: string) =>
    call<RegionalOverviewDto>(fecha ? `/regional/overview?fecha=${fecha}` : "/regional/overview", { token }),
  regionalSchool: (token: string, id: string, fecha?: string) =>
    call<RegionalSchoolDetailDto>(`/regional/schools/${id}${fecha ? `?fecha=${fecha}` : ""}`, { token }),
  regionalStudent: (token: string, schoolId: string, studentId: string, fecha?: string) =>
    call<RegionalStudentDto>(
      `/regional/schools/${schoolId}/students/${studentId}${fecha ? `?fecha=${fecha}` : ""}`,
      { token },
    ),

  // Cuaderno del maestro y seguimiento
  periods: (token: string) =>
    call<{ periods: GradingPeriodDto[]; current: string | null; passingGrade: number }>("/periods", {
      token,
    }),
  updatePeriods: (token: string, input: PeriodsInput) =>
    call<GradingPeriodDto[]>("/periods", { method: "PUT", token, body: input }),
  enrollmentSettings: (token: string) => call<EnrollmentSettingsDto>("/enrollment-settings", { token }),
  /** Lo que la dirección delega a los maestros: la matrícula o la entrega de credenciales. */
  setTeacherDelegation: (token: string, body: TeacherDelegationInput) =>
    call<EnrollmentSettingsDto>("/enrollment-settings", { method: "PUT", token, body }),
  setPassingGrade: (token: string, passingGrade: number) =>
    call<{ passingGrade: number }>("/evaluation-settings", { method: "PUT", token, body: { passingGrade } }),
  teacherClasses: (token: string) => call<TeacherClassDto[]>("/teacher/classes", { token }),
  /** El día del maestro: clases de hoy, asistencia que falta y tareas por calificar. */
  teacherToday: (token: string) => call<TeacherTodayDto>("/teacher/today", { token }),
  gradebook: (token: string, assignmentId: string, periodId?: string) =>
    call<GradebookDto>(`/gradebook/${assignmentId}${periodId ? `?periodId=${periodId}` : ""}`, { token }),
  putActivity: (token: string, input: ActivityInput) =>
    call<{ id: string }>(`/activities/${input.id}`, { method: "PUT", token, body: input }),
  deleteActivity: (token: string, id: string) => call<void>(`/activities/${id}`, { method: "DELETE", token }),
  putScores: (token: string, input: ScoresInput) =>
    call<{ saved: number }>("/scores", { method: "PUT", token, body: input }),
  attendance: (token: string, sectionId: string, fecha?: string) =>
    call<AttendanceSheetDto>(`/attendance/${sectionId}${fecha ? `?fecha=${fecha}` : ""}`, { token }),
  putAttendance: (token: string, input: AttendanceInput) =>
    call<{ saved: number }>("/attendance", { method: "PUT", token, body: input }),
  followUp: (token: string, fecha?: string) =>
    call<SchoolFollowUpDto>(fecha ? `/follow-up?fecha=${fecha}` : "/follow-up", { token }),
  pilotIndicators: (token: string, from?: string, to?: string) => {
    const query = new URLSearchParams({ ...(from ? { desde: from } : {}), ...(to ? { hasta: to } : {}) });
    return call<PilotIndicatorsDto>(`/regional/pilot${query.size ? `?${query}` : ""}`, { token });
  },
  listFollowUps: (token: string, studentId: string) =>
    call<FollowUpDto[]>(`/students/${studentId}/follow-ups`, { token }),
  addFollowUp: (token: string, studentId: string, input: FollowUpInput) =>
    call<FollowUpDto>(`/students/${studentId}/follow-ups`, { method: "POST", token, body: input }),
  deleteFollowUp: (token: string, id: string) => call<void>(`/follow-ups/${id}`, { method: "DELETE", token }),

  // Conducta
  conduct: (token: string) => call<ConductOverviewDto>("/conduct", { token }),
  conductStudents: (token: string) => call<ConductStudentOptionDto[]>("/conduct/students", { token }),
  studentConduct: (token: string, studentId: string) =>
    call<ConductIncidentDto[]>(`/students/${studentId}/conduct`, { token }),
  reportIncident: (token: string, input: IncidentInput) =>
    call<ConductIncidentDto>("/conduct/incidents", { method: "POST", token, body: input }),
  deleteIncident: (token: string, id: string) =>
    call<void>(`/conduct/incidents/${id}`, { method: "DELETE", token }),
  addMeasure: (token: string, incidentId: string, input: MeasureInput) =>
    call<ConductIncidentDto>(`/conduct/incidents/${incidentId}/measures`, {
      method: "POST",
      token,
      body: input,
    }),
  cancelMeasure: (token: string, measureId: string) =>
    call<ConductIncidentDto>(`/conduct/measures/${measureId}/cancel`, { method: "POST", token }),
  conductActa: (token: string, measureId: string) =>
    call<ConductActaDto>(`/conduct/measures/${measureId}/acta`, { token }),
  announcements: (token: string) => call<AnnouncementDto[]>("/announcements", { token }),
  familyAnnouncements: (token: string) => call<AnnouncementDto[]>("/family/announcements", { token }),
  publishAnnouncement: (token: string, input: AnnouncementInput) =>
    call<AnnouncementDto>("/announcements", { method: "POST", token, body: input }),
  removeAnnouncement: (token: string, id: string) =>
    call<void>(`/announcements/${id}`, { method: "DELETE", token }),
  removeAnnouncementFile: (token: string, fileId: string) =>
    call<void>(`/announcement-files/${fileId}`, { method: "DELETE", token }),
  announcementAcks: (token: string, id: string) =>
    call<AnnouncementAcksDto>(`/announcements/${id}/acks`, { token }),
  ackAnnouncement: (token: string, id: string, answer: AnnouncementAnswerInput = {}) =>
    call<void>(`/family/announcements/${id}/ack`, { method: "POST", token, body: answer }),
  pendingAcks: (token: string) => call<InquiryCountDto>("/family/announcements/pending", { token }),

  // Consultas de las familias (preguntas y pedidos de cita)
  inquiryTargets: (token: string) => call<InquiryTargetsDto[]>("/family/inquiries/targets", { token }),
  familyInquiries: (token: string) => call<InquiryDto[]>("/family/inquiries", { token }),
  unseenInquiryAnswers: (token: string) => call<InquiryCountDto>("/family/inquiries/unseen", { token }),
  markInquiriesSeen: (token: string) => call<void>("/family/inquiries/seen", { method: "POST", token }),
  askInquiry: (token: string, input: InquiryInput) =>
    call<InquiryDto>("/family/inquiries", { method: "POST", token, body: input }),
  cancelInquiry: (token: string, id: string, reason?: string) =>
    call<InquiryDto>(`/family/inquiries/${id}/cancel`, { method: "POST", token, body: { reason } }),
  staffInquiries: (token: string, all: boolean) =>
    call<InquiryDto[]>(`/inquiries?estado=${all ? "todas" : "pendientes"}`, { token }),
  pendingInquiries: (token: string) => call<InquiryCountDto>("/inquiries/count", { token }),

  // Justificación de ausencias (la familia la manda; el maestro o la oficina la revisa)
  familyExcuses: (token: string, studentId: string) =>
    call<AbsenceExcuseDto[]>(`/family/children/${studentId}/excuses`, { token }),
  createExcuse: (token: string, studentId: string, input: ExcuseInput) =>
    call<AbsenceExcuseDto>(`/family/children/${studentId}/excuses`, { method: "POST", token, body: input }),
  withdrawExcuse: (token: string, id: string) =>
    call<void>(`/family/excuses/${id}`, { method: "DELETE", token }),
  excuses: (token: string, estado: "pendientes" | "revisadas") =>
    call<AbsenceExcuseDto[]>(`/excuses?estado=${estado}`, { token }),
  pendingExcuses: (token: string) => call<{ count: number }>("/excuses/pending", { token }),
  reviewExcuse: (token: string, id: string, input: ExcuseReviewInput) =>
    call<AbsenceExcuseDto>(`/excuses/${id}/review`, { method: "POST", token, body: input }),
  answerInquiry: (token: string, id: string, input: InquiryAnswerInput) =>
    call<InquiryDto>(`/inquiries/${id}/answer`, { method: "POST", token, body: input }),
  forwardInquiry: (token: string, id: string, note?: string) =>
    call<InquiryDto>(`/inquiries/${id}/forward`, { method: "POST", token, body: { note } }),

  // Documentos del centro
  listDocuments: (token: string) => call<DocumentSummaryDto[]>("/documents", { token }),
  createDocument: (token: string, input: CreateDocumentInput) =>
    call<DocumentDto>("/documents", { method: "POST", token, body: input }),
  getDocument: (token: string, id: string) => call<DocumentDto>(`/documents/${id}`, { token }),
  saveDocument: (token: string, id: string, input: SaveDocumentInput) =>
    call<DocumentDto>(`/documents/${id}`, { method: "PUT", token, body: input }),
  deleteDocument: (token: string, id: string) => call<void>(`/documents/${id}`, { method: "DELETE", token }),

  // Biblioteca virtual (los archivos se suben por /api/biblioteca y se bajan por /panel/biblioteca/archivo)
  library: (token: string, filters: { grado?: string; materia?: string } = {}) => {
    const query = new URLSearchParams(filters);
    return call<LibraryItemDto[]>(`/library${query.size ? `?${query}` : ""}`, { token });
  },
  libraryItem: (token: string, id: string) => call<LibraryItemDto>(`/library/${id}`, { token }),
  addLibraryLink: (token: string, input: LibraryLinkInput) =>
    call<LibraryItemDto>("/library/links", { method: "POST", token, body: input }),
  removeLibraryItem: (token: string, id: string) => call<void>(`/library/${id}`, { method: "DELETE", token }),

  // Calendario escolar
  calendar: (token: string) => call<SchoolCalendarDto>("/calendar", { token }),
  addDayOff: (token: string, input: DayOffInput) =>
    call<DayOffDto>("/calendar/days-off", { method: "POST", token, body: input }),
  removeDayOff: (token: string, id: string) =>
    call<void>(`/calendar/days-off/${id}`, { method: "DELETE", token }),
  auditLog: (token: string, before?: string) =>
    call<AuditEventDto[]>(`/audit?limite=50${before ? `&antes=${encodeURIComponent(before)}` : ""}`, {
      token,
    }),
  saveScheduleBlocks: (token: string, input: ScheduleBlocksInput) =>
    call<ScheduleBlockDto[]>("/schedule/blocks", { method: "PUT", token, body: input }),
  sectionSchedule: (token: string, sectionId: string) =>
    call<ScheduleDto>(`/schedule/sections/${sectionId}`, { token }),
  saveSectionSchedule: (token: string, sectionId: string, input: SectionScheduleInput) =>
    call<ScheduleDto>(`/schedule/sections/${sectionId}`, { method: "PUT", token, body: input }),
  mySchedule: (token: string) => call<ScheduleDto>("/schedule/mine", { token }),
  childSchedule: (token: string, studentId: string) =>
    call<ScheduleDto>(`/family/children/${studentId}/schedule`, { token }),
  sendTransfer: (token: string, studentId: string, input: TransferInput) =>
    call<TransferDto>(`/students/${studentId}/transfers`, { method: "POST", token, body: input }),
  transfers: (token: string) =>
    call<{ incoming: TransferDto[]; outgoing: TransferDto[] }>("/transfers", { token }),
  receiveTransfer: (token: string, id: string, sectionId: string) =>
    call<TransferDto>(`/transfers/${id}/receive`, { method: "POST", token, body: { sectionId } }),
  cancelTransfer: (token: string, id: string) =>
    call<TransferDto>(`/transfers/${id}/cancel`, { method: "POST", token }),
  rejectTransfer: (token: string, id: string, reason: string) =>
    call<TransferDto>(`/transfers/${id}/reject`, { method: "POST", token, body: { reason } }),
  transferById: (token: string, id: string) => call<TransferDto>(`/transfers/${id}`, { token }),
  pendingTransfers: (token: string) => call<{ count: number }>("/transfers/pending-count", { token }),
  studentTransfers: (token: string, studentId: string) =>
    call<TransferDto[]>(`/students/${studentId}/transfers`, { token }),
  sectionFinals: (token: string, sectionId: string) =>
    call<SectionFinalsDto>(`/sections/${sectionId}/finals`, { token }),
  saveRecoveries: (token: string, assignmentId: string, input: RecoveriesInput) =>
    call<SectionFinalsDto>(`/assignments/${assignmentId}/recoveries`, { method: "PUT", token, body: input }),
  promote: (token: string, input: PromotionInput) =>
    call<PromotionSummaryDto>("/promotion", { method: "POST", token, body: input }),
  exportSchool: (token: string) => call<SchoolExportDto>("/export/school", { token }),
  exportRegion: (token: string) => call<RegionalExportDto>("/regional/export", { token }),
  gradesReport: (token: string, sectionId: string, periodId?: string) =>
    call<{
      section: SectionDto;
      period: GradingPeriodDto;
      passingGrade: number;
      subjects: Array<{ assignmentId: string; subjectName: string; teacherName: string }>;
      students: Array<{
        studentId: string;
        name: string;
        nationalId: string | null;
        grades: Record<string, { grade: number | null; points: number; possible: number }>;
      }>;
    }>(`/sections/${sectionId}/grades-report${periodId ? `?periodId=${periodId}` : ""}`, { token }),

  // Portal de familias
  grantPortalAccess: (token: string, guardianId: string, input: PortalAccessInput) =>
    call<PortalAccessDto>(`/guardians/${guardianId}/portal-access`, { method: "POST", token, body: input }),
  resetPortalAccess: (token: string, guardianId: string) =>
    call<PortalAccessDto>(`/guardians/${guardianId}/portal-access/reset`, { method: "POST", token }),
  revokePortalAccess: (token: string, guardianId: string) =>
    call<void>(`/guardians/${guardianId}/portal-access`, { method: "DELETE", token }),
  // Aula virtual: la página de cada clase
  classes: (token: string, options: { alumno?: string; todas?: boolean } = {}) => {
    const query = new URLSearchParams();
    if (options.alumno) query.set("alumno", options.alumno);
    if (options.todas) query.set("todas", "1");
    const qs = query.toString();
    return call<ClassSummaryDto[]>(`/classes${qs ? `?${qs}` : ""}`, { token });
  },
  classroom: (token: string, assignmentId: string) =>
    call<ClassroomDto>(`/classes/${assignmentId}`, { token }),
  saveClassSettings: (token: string, assignmentId: string, input: ClassSettingsInput) =>
    call<unknown>(`/classes/${assignmentId}/settings`, { method: "PUT", token, body: input }),
  createClassPost: (token: string, assignmentId: string, input: ClassPostInput) =>
    call<ClassPostDto>(`/classes/${assignmentId}/posts`, { method: "POST", token, body: input }),
  updateClassPost: (token: string, postId: string, input: ClassPostInput) =>
    call<ClassPostDto>(`/class-posts/${postId}`, { method: "PUT", token, body: input }),
  deleteClassPost: (token: string, postId: string) =>
    call<void>(`/class-posts/${postId}`, { method: "DELETE", token }),
  orderClassTopics: (token: string, assignmentId: string, ids: string[]) =>
    call<unknown>(`/classes/${assignmentId}/topics/order`, { method: "PUT", token, body: { ids } }),
  addClassLink: (token: string, postId: string, input: ClassLinkInput) =>
    call<ClassMaterialDto>(`/class-posts/${postId}/links`, { method: "POST", token, body: input }),
  deleteClassMaterial: (token: string, materialId: string) =>
    call<void>(`/class-materials/${materialId}`, { method: "DELETE", token }),

  // Aula virtual: tareas
  createClassTask: (token: string, assignmentId: string, input: ClassTaskInput) =>
    call<ClassTaskDto>(`/classes/${assignmentId}/tasks`, { method: "POST", token, body: input }),
  updateClassTask: (token: string, taskId: string, input: ClassTaskInput) =>
    call<ClassTaskDto>(`/class-tasks/${taskId}`, { method: "PUT", token, body: input }),
  deleteClassTask: (token: string, taskId: string) =>
    call<void>(`/class-tasks/${taskId}`, { method: "DELETE", token }),
  classTask: (token: string, taskId: string, alumno?: string) =>
    call<ClassTaskDetailDto>(`/class-tasks/${taskId}${alumno ? `?alumno=${alumno}` : ""}`, { token }),
  gradeTask: (token: string, taskId: string, studentId: string, input: TaskGradeInput) =>
    call<TaskSubmissionDto>(`/class-tasks/${taskId}/grades/${studentId}`, {
      method: "PUT",
      token,
      body: input,
    }),
  saveSubmission: (token: string, taskId: string, input: TaskSubmissionInput, alumno?: string) =>
    call<TaskSubmissionDto>(`/class-tasks/${taskId}/submission${alumno ? `?alumno=${alumno}` : ""}`, {
      method: "PUT",
      token,
      body: input,
    }),
  deleteTaskFile: (token: string, fileId: string) =>
    call<void>(`/task-files/${fileId}`, { method: "DELETE", token }),

  // Aula virtual: exámenes
  createQuiz: (token: string, assignmentId: string, input: ClassQuizInput) =>
    call<ClassQuizDto>(`/classes/${assignmentId}/quizzes`, { method: "POST", token, body: input }),
  updateQuiz: (token: string, quizId: string, input: ClassQuizInput) =>
    call<ClassQuizDto>(`/class-quizzes/${quizId}`, { method: "PUT", token, body: input }),
  deleteQuiz: (token: string, quizId: string) =>
    call<void>(`/class-quizzes/${quizId}`, { method: "DELETE", token }),
  publishQuiz: (token: string, quizId: string, published: boolean) =>
    call<ClassQuizDto>(`/class-quizzes/${quizId}/publish`, { method: "POST", token, body: { published } }),
  addQuizQuestion: (token: string, quizId: string, input: QuizQuestionInput) =>
    call<QuizQuestionDto>(`/class-quizzes/${quizId}/questions`, { method: "POST", token, body: input }),
  updateQuizQuestion: (token: string, questionId: string, input: QuizQuestionInput) =>
    call<QuizQuestionDto>(`/quiz-questions/${questionId}`, { method: "PUT", token, body: input }),
  addQuizQuestions: (token: string, quizId: string, questions: QuizQuestionInput[]) =>
    call<QuizQuestionDto[]>(`/class-quizzes/${quizId}/questions/bulk`, {
      method: "POST",
      token,
      body: { questions },
    }),
  aiQuizQuestions: (token: string, quizId: string, input: QuizAiQuestionsInput) =>
    call<QuizAiQuestionsDto>(`/class-quizzes/${quizId}/ai/questions`, { method: "POST", token, body: input }),
  aiReviewQuiz: (token: string, quizId: string, studentId: string) =>
    call<QuizAiReviewDto>(`/class-quizzes/${quizId}/attempts/${studentId}/ai-review`, {
      method: "POST",
      token,
    }),
  deleteQuizQuestion: (token: string, questionId: string) =>
    call<void>(`/quiz-questions/${questionId}`, { method: "DELETE", token }),
  quiz: (token: string, quizId: string, alumno?: string) =>
    call<ClassQuizDetailDto>(`/class-quizzes/${quizId}${alumno ? `?alumno=${alumno}` : ""}`, { token }),
  startQuiz: (token: string, quizId: string, alumno?: string) =>
    call<{ started: boolean }>(`/class-quizzes/${quizId}/start${alumno ? `?alumno=${alumno}` : ""}`, {
      method: "POST",
      token,
    }),
  saveQuizAnswers: (token: string, quizId: string, input: QuizAnswersInput, alumno?: string) =>
    call<QuizAttemptDto>(`/class-quizzes/${quizId}/answers${alumno ? `?alumno=${alumno}` : ""}`, {
      method: "PUT",
      token,
      body: input,
    }),
  // Chat de la clase
  // Pagos de las familias
  fees: (token: string) => call<FeeDto[]>("/fees", { token }),
  createFee: (token: string, input: FeeRequest) =>
    call<{ id: string; students: number; scopeLabel: string }>("/fees", {
      method: "POST",
      token,
      body: input,
    }),
  cancelFee: (token: string, id: string) =>
    call<void>(`/fees/${id}/cancel`, { method: "POST", token, body: {} }),
  studentAccount: (token: string, studentId: string) =>
    call<StudentAccountDto>(`/students/${studentId}/account`, { token }),
  monthCollection: (token: string) => call<MonthCollectionDto>("/payments/month", { token }),
  balances: (token: string, sectionId?: string) =>
    call<BalanceRowDto[]>(`/payments/balances${sectionId ? `?sectionId=${sectionId}` : ""}`, { token }),
  recentPayments: (token: string) => call<PaymentDto[]>("/payments", { token }),
  recordPayment: (token: string, input: OfficePaymentInput) =>
    call<PaymentDto>("/payments", { method: "POST", token, body: input }),
  payment: (token: string, id: string) => call<PaymentDto>(`/payments/${id}`, { token }),
  voidPayment: (token: string, id: string, reason: string) =>
    call<PaymentDto>(`/payments/${id}/void`, { method: "POST", token, body: { reason } }),
  childAccount: (token: string, studentId: string) =>
    call<StudentAccountDto>(`/family/children/${studentId}/account`, { token }),
  /** El alumno que responde por sí mismo: sus cobros (404 si sus pagos los ve su familia). */
  myAccount: (token: string) => call<StudentAccountDto>("/student/me/account", { token }),
  payMine: (token: string, input: { chargeIds: string[]; email: string; returnBase: string }) =>
    call<OnlinePaymentStartDto>("/student/me/pay", {
      method: "POST",
      token,
      body: input,
    }),
  payOnline: (
    token: string,
    studentId: string,
    input: { chargeIds: string[]; email: string; returnBase: string },
  ) =>
    call<OnlinePaymentStartDto>(`/family/children/${studentId}/pay`, { method: "POST", token, body: input }),
  completeOnline: (token: string, input: OnlineReturnInput) =>
    call<{ status: string; paymentId: string; studentId: string }>("/payments/online/complete", {
      method: "POST",
      token,
      body: input,
    }),
  /** Regreso desde Tilopay a la página pública: sin sesión; academic le pregunta a Tilopay cómo terminó. */
  returnOnline: (schoolId: string, input: OnlineReturnInput) =>
    call<{
      status: "confirmado" | "cancelado" | "pendiente";
      paymentId: string;
      receiptNumber: number | null;
      amountCents: number;
      duplicate: boolean;
      test: boolean;
    }>(`/payments/online/return/${schoolId}`, { method: "POST", body: input }),
  paymentSettings: (token: string) => call<PaymentSettingsDto>("/payment-settings", { token }),
  savePaymentSettings: (token: string, input: PaymentSettingsInput) =>
    call<PaymentSettingsDto>("/payment-settings", { method: "PUT", token, body: input }),
  saveBankInfo: (token: string, bankInfo: string) =>
    call<PaymentSettingsDto>("/payment-settings/bank-info", { method: "PUT", token, body: { bankInfo } }),
  savePaymentReminders: (token: string, input: PaymentRemindersInput) =>
    call<PaymentSettingsDto>("/payment-settings/reminders", { method: "PUT", token, body: input }),
  /** Recordar el pago a una familia (con studentId) o a todas las que tienen saldo vencido. */
  sendPaymentReminders: (token: string, studentId?: string) =>
    call<SendRemindersResultDto>("/payments/reminders", {
      method: "POST",
      token,
      body: studentId ? { studentId } : {},
    }),
  // Facturación con CAI
  fiscalSettings: (token: string) => call<FiscalSettingsDto>("/fiscal-settings", { token }),
  saveFiscalSettings: (token: string, input: FiscalSettingsInput) =>
    call<FiscalSettingsDto>("/fiscal-settings", { method: "PUT", token, body: input }),
  addFiscalRange: (token: string, input: FiscalRangeInput) =>
    call<FiscalSettingsDto>("/fiscal-ranges", { method: "POST", token, body: input }),
  retireFiscalRange: (token: string, id: string) =>
    call<FiscalSettingsDto>(`/fiscal-ranges/${id}/retire`, { method: "POST", token, body: {} }),
  issueInvoice: (token: string, paymentId: string, input: IssueInvoiceInput) =>
    call<InvoiceDto>(`/payments/${paymentId}/invoice`, { method: "POST", token, body: input }),
  invoice: (token: string, id: string) => call<InvoiceDto>(`/invoices/${id}`, { token }),
  voidInvoice: (token: string, id: string, reason: string) =>
    call<InvoiceDto>(`/invoices/${id}/void`, { method: "POST", token, body: { reason } }),
  invoiceBook: (token: string, month?: string) =>
    call<InvoiceBookDto>(`/invoices${month ? `?mes=${month}` : ""}`, { token }),
  /** A nombre de quién se factura: la oficina (alumno), la familia (su hijo) o el alumno que paga lo suyo. */
  saveBilling: (
    token: string,
    who: { studentId: string; as: "office" | "family" } | "me",
    input: BillingInput,
  ) =>
    call<BillingDto>(
      who === "me"
        ? "/student/me/billing"
        : who.as === "office"
          ? `/students/${who.studentId}/billing`
          : `/family/children/${who.studentId}/billing`,
      { method: "PUT", token, body: input },
    ),
  // Avisos de pago por depósito o transferencia
  reportChildPayment: (token: string, studentId: string, input: PaymentReportInput) =>
    call<PaymentDto>(`/family/children/${studentId}/report`, { method: "POST", token, body: input }),
  reportMyPayment: (token: string, input: PaymentReportInput) =>
    call<PaymentDto>("/student/me/report", { method: "POST", token, body: input }),
  withdrawReport: (token: string, id: string) =>
    call<void>(`/payments/${id}/withdraw`, { method: "POST", token }),
  reportedPayments: (token: string) => call<PaymentDto[]>("/payments/reported", { token }),
  confirmReport: (token: string, id: string) =>
    call<PaymentDto>(`/payments/${id}/confirm`, { method: "POST", token }),
  rejectReport: (token: string, id: string, reason: string) =>
    call<PaymentDto>(`/payments/${id}/reject`, { method: "POST", token, body: { reason } }),
  receivedPayments: (token: string, query: ReceivedQuery) =>
    call<ReceivedReportDto>(
      `/payments/received?${new URLSearchParams({
        from: query.from,
        to: query.to,
        ...(query.method ? { method: query.method } : {}),
      })}`,
      { token },
    ),
  // Solicitudes que la secretaría envió antes de crear todo directamente: la dirección las termina.
  changeRequests: (token: string, estado: "pendiente" | "todas" = "todas") =>
    call<ChangeRequestDto[]>(`/change-requests?estado=${estado}`, { token }),
  pendingChangeRequests: (token: string) =>
    call<{ count: number }>("/change-requests/pending-count", { token }),
  approveChangeRequest: (token: string, id: string) =>
    call<ChangeRequestDto>(`/change-requests/${id}/approve`, { method: "POST", token, body: {} }),
  rejectChangeRequest: (token: string, id: string, note?: string) =>
    call<ChangeRequestDto>(`/change-requests/${id}/reject`, { method: "POST", token, body: { note } }),
  // Aula virtual: foro de discusión
  createDiscussion: (token: string, assignmentId: string, input: ClassDiscussionInput) =>
    call<ClassDiscussionDto>(`/classes/${assignmentId}/discussions`, { method: "POST", token, body: input }),
  updateDiscussion: (token: string, discussionId: string, input: ClassDiscussionInput) =>
    call<ClassDiscussionDto>(`/class-discussions/${discussionId}`, { method: "PUT", token, body: input }),
  deleteDiscussion: (token: string, discussionId: string) =>
    call<void>(`/class-discussions/${discussionId}`, { method: "DELETE", token }),
  setDiscussionStatus: (token: string, discussionId: string, input: DiscussionStatusInput) =>
    call<ClassDiscussionDto>(`/class-discussions/${discussionId}/estado`, {
      method: "PUT",
      token,
      body: input,
    }),
  discussion: (token: string, discussionId: string) =>
    call<ClassDiscussionDetailDto>(`/class-discussions/${discussionId}`, { token }),
  replyDiscussion: (token: string, discussionId: string, input: DiscussionReplyInput) =>
    call<DiscussionReplyDto>(`/class-discussions/${discussionId}/replies`, {
      method: "POST",
      token,
      body: input,
    }),
  deleteDiscussionReply: (token: string, replyId: string) =>
    call<void>(`/discussion-replies/${replyId}`, { method: "DELETE", token }),
  gradeDiscussion: (token: string, discussionId: string, studentId: string, input: DiscussionGradeInput) =>
    call<DiscussionParticipantDto>(`/class-discussions/${discussionId}/grades/${studentId}`, {
      method: "PUT",
      token,
      body: input,
    }),
  /** Sugerencias de la IA para los que participaron y no tienen nota (no guarda nada). */
  discussionAiGrades: (token: string, discussionId: string) =>
    call<DiscussionAiGradesDto>(`/class-discussions/${discussionId}/ai-grades`, { method: "POST", token }),
  /** Varias notas de una vez (las sugeridas, ya revisadas). */
  saveDiscussionGrades: (token: string, discussionId: string, input: DiscussionGradesInput) =>
    call<{ saved: number }>(`/class-discussions/${discussionId}/grades`, {
      method: "PUT",
      token,
      body: input,
    }),
  classChats: (token: string) => call<ClassChatSummaryDto[]>("/class-chats", { token }),
  classChat: (token: string, assignmentId: string) =>
    call<ClassChatDto>(`/classes/${assignmentId}/chat`, { token }),
  sendClassChat: (token: string, assignmentId: string, body: string) =>
    call<ClassChatMessageDto>(`/classes/${assignmentId}/chat`, { method: "POST", token, body: { body } }),
  deleteClassChat: (token: string, messageId: string) =>
    call<void>(`/class-chat/${messageId}`, { method: "DELETE", token }),
  setClassChat: (token: string, assignmentId: string, enabled: boolean) =>
    call<{ enabled: boolean }>(`/classes/${assignmentId}/chat/estado`, {
      method: "PUT",
      token,
      body: { enabled },
    }),

  reviewQuiz: (
    token: string,
    quizId: string,
    studentId: string,
    review: { points: Record<string, number>; comments: Record<string, string>; feedback: string },
  ) =>
    call<QuizAttemptDto>(`/class-quizzes/${quizId}/attempts/${studentId}/review`, {
      method: "PUT",
      token,
      body: review,
    }),

  // Cuentas de los alumnos (aula virtual)
  grantStudentAccess: (token: string, studentId: string, input: PortalAccessInput) =>
    call<StudentAccessDto>(`/students/${studentId}/student-access`, { method: "POST", token, body: input }),
  resetStudentAccess: (token: string, studentId: string) =>
    call<StudentAccessDto>(`/students/${studentId}/student-access/reset`, { method: "POST", token }),
  revokeStudentAccess: (token: string, studentId: string) =>
    call<void>(`/students/${studentId}/student-access`, { method: "DELETE", token }),
  sectionStudentAccess: (token: string, sectionId: string) =>
    call<SectionStudentAccessDto>(`/sections/${sectionId}/student-access`, { method: "POST", token }),
  sectionFamilyAccess: (token: string, sectionId: string, allGuardians: boolean) =>
    call<SectionFamilyAccessDto>(`/sections/${sectionId}/portal-access`, {
      method: "POST",
      token,
      body: { allGuardians },
    }),
  studentMe: (token: string) => call<FamilyChildDto>("/student/me", { token }),
  /** Lo próximo que vence, su racha de tareas a tiempo y sus logros (el inicio del alumno). */
  studentProgress: (token: string) => call<StudentProgressDto>("/student/me/progress", { token }),
  studentCard: (token: string) => call<StudentCardDto>("/student/me/card", { token }),
  studentSchedule: (token: string) => call<ScheduleDto>("/student/me/schedule", { token }),
  reportObservations: (token: string, sectionId: string, periodId?: string) =>
    call<ReportObservationsDto>(
      `/sections/${sectionId}/observations${periodId ? `?periodId=${periodId}` : ""}`,
      { token },
    ),
  draftReportObservations: (token: string, sectionId: string, input: ReportObservationsDraftInput) =>
    call<ReportObservationDraftsDto>(`/sections/${sectionId}/observations/draft`, {
      method: "POST",
      token,
      body: input,
    }),
  saveReportObservations: (token: string, sectionId: string, input: ReportObservationsSaveInput) =>
    call<{ saved: number; removed: number }>(`/sections/${sectionId}/observations`, {
      method: "PUT",
      token,
      body: input,
    }),
  reportCard: (token: string, studentId: string) =>
    call<FamilyChildDto>(`/students/${studentId}/report-card`, { token }),
  familyChildren: (token: string) => call<FamilyChildSummaryDto[]>("/family/children", { token }),
  familyWeek: (token: string) => call<FamilyWeekDto[]>("/family/weekly-summary", { token }),
  familyChild: (token: string, studentId: string) =>
    call<FamilyChildDto>(`/family/children/${studentId}`, { token }),

  // Planificación semanal
  planTemplate: (token: string) => call<PlanTemplateDto>("/plan-template", { token }),
  updatePlanTemplate: (token: string, input: PlanTemplateInput) =>
    call<PlanTemplateDto>("/plan-template", { method: "PUT", token, body: input }),
  myPlans: (token: string, semana?: string) =>
    call<PlanBoardDto>(semana ? `/plans/mine?semana=${semana}` : "/plans/mine", { token }),
  planBoard: (token: string, semana?: string) =>
    call<PlanBoardDto>(semana ? `/plans/board?semana=${semana}` : "/plans/board", { token }),
  recentPlans: (token: string) => call<LessonPlanDto[]>("/plans/recent", { token }),
  createPlan: (token: string, input: CreatePlanInput) =>
    call<PlanDetailDto>("/plans", { method: "POST", token, body: input }),
  getPlan: (token: string, id: string) => call<PlanDetailDto>(`/plans/${id}`, { token }),
  planAssistant: (token: string) => call<PlanAssistantStatusDto>("/plans/assistant", { token }),
  /** El borrador con IA tarda (normalmente 20-60 s): se espera hasta 2 minutos y medio. */
  draftPlan: (token: string, id: string, input: PlanDraftInput) =>
    call<PlanDraftDto>(`/plans/${id}/draft`, { method: "POST", token, body: input, timeoutMs: 150_000 }),
  savePlan: (token: string, id: string, input: SavePlanInput) =>
    call<PlanDetailDto>(`/plans/${id}`, { method: "PUT", token, body: input }),
  submitPlan: (token: string, id: string, input: Partial<SavePlanInput>) =>
    call<PlanDetailDto>(`/plans/${id}/submit`, { method: "POST", token, body: input }),
  reviewPlan: (token: string, id: string, input: ReviewPlanInput) =>
    call<PlanDetailDto>(`/plans/${id}/review`, { method: "POST", token, body: input }),

  // ── Admisiones en línea ──
  /** Lo público va sin sesión; la IP de la familia viaja para frenar envíos en masa. */
  publicAdmission: (schoolId: string) => call<PublicAdmissionDto>(`/public/admissions/${schoolId}`),
  submitAdmission: (schoolId: string, input: unknown, clientIp: string | null) =>
    call<AdmissionCreatedDto>(`/public/admissions/${schoolId}/applications`, {
      method: "POST",
      body: input,
      headers: clientIp ? { "x-client-ip": clientIp } : {},
    }),
  lookupAdmission: (schoolId: string, input: { code: string; birthDate: string }, clientIp: string | null) =>
    call<AdmissionPublicStatusDto & { uploadToken: string | null }>(`/public/admissions/${schoolId}/lookup`, {
      method: "POST",
      body: input,
      headers: clientIp ? { "x-client-ip": clientIp } : {},
    }),
  admissionSettings: (token: string) => call<AdmissionSettingsDto>("/admissions/settings", { token }),
  saveAdmissionSettings: (token: string, input: AdmissionSettingsInput) =>
    call<AdmissionSettingsDto>("/admissions/settings", { method: "PUT", token, body: input }),
  admissions: (token: string) => call<AdmissionInboxDto>("/admissions", { token }),
  pendingAdmissions: (token: string) => call<{ count: number }>("/admissions/pending", { token }),
  admission: (token: string, id: string) => call<AdmissionDetailDto>(`/admissions/${id}`, { token }),
  setAdmissionStatus: (
    token: string,
    id: string,
    input: { status: string; familyMessage?: string; staffNotes?: string },
  ) => call<AdmissionDetailDto>(`/admissions/${id}/status`, { method: "POST", token, body: input }),
  enrollAdmission: (token: string, id: string, sectionId: string) =>
    call<AdmissionDetailDto>(`/admissions/${id}/enroll`, { method: "POST", token, body: { sectionId } }),

  // Enfermería y psicología
  healthStudents: (token: string, q = "") =>
    call<HealthStudentDto[]>(`/health/students?q=${encodeURIComponent(q)}`, { token }),
  healthRecord: (token: string, studentId: string) =>
    call<HealthRecordDto>(`/health/students/${studentId}`, { token }),
  saveHealthRecord: (token: string, studentId: string, input: unknown) =>
    call<void>(`/health/students/${studentId}`, { method: "PUT", token, body: input }),
  studentVisits: (token: string, studentId: string) =>
    call<NurseVisitDto[]>(`/health/students/${studentId}/visits`, { token }),
  nurseVisits: (token: string, range: { desde?: string; hasta?: string } = {}) => {
    const qs = new URLSearchParams(Object.entries(range).filter((e): e is [string, string] => Boolean(e[1])));
    return call<NurseVisitDto[]>(`/nurse-visits${qs.size ? `?${qs}` : ""}`, { token });
  },
  createNurseVisit: (token: string, input: unknown) =>
    call<NurseVisitDto>("/nurse-visits", { method: "POST", token, body: input }),
  familyHealth: (token: string, studentId: string) =>
    call<FamilyHealthDto>(`/family/children/${studentId}/health`, { token }),
  counselingCases: (token: string) => call<CounselingCaseDto[]>("/counseling/cases", { token }),
  counselingSummary: (token: string) =>
    call<{ pendingReferrals: number; followUpsThisWeek: number }>("/counseling/summary", { token }),
  counselingStudent: (token: string, studentId: string) =>
    call<CounselingStudentDto>(`/counseling/students/${studentId}`, { token }),
  createCounselingNote: (token: string, input: unknown) =>
    call<CounselingNoteDto>("/counseling/notes", { method: "POST", token, body: input }),
  updateCounselingNote: (token: string, id: string, input: unknown) =>
    call<CounselingNoteDto>(`/counseling/notes/${id}`, { method: "PUT", token, body: input }),
  referrals: (token: string, estado: "abiertas" | "cerradas" = "abiertas") =>
    call<ReferralDto[]>(`/counseling/referrals?estado=${estado}`, { token }),
  referralStudents: (token: string, q: string) =>
    call<HealthStudentDto[]>(`/counseling/referral-students?q=${encodeURIComponent(q)}`, { token }),
  createReferral: (token: string, input: unknown) =>
    call<ReferralDto>("/counseling/referrals", { method: "POST", token, body: input }),
  updateReferral: (token: string, id: string, input: unknown) =>
    call<ReferralDto>(`/counseling/referrals/${id}`, { method: "PUT", token, body: input }),

  importStudents: (token: string, rows: Record<string, string>[], dryRun: boolean) =>
    call<ImportResultDto>("/students/import", { method: "POST", token, body: { rows, dryRun } }),

  // ── Cobro mensual de la plataforma a los colegios (solo el superadmin) ──
  platformBilling: (token: string, mes?: string) =>
    call<PlatformBillingDto>(mes ? `/platform/billing?mes=${mes}` : "/platform/billing", { token }),
  setPlatformPrice: (token: string, schoolId: string, priceCents: number | null) =>
    call<void>(`/platform/billing/schools/${schoolId}/price`, { method: "PUT", token, body: { priceCents } }),
  createPlatformCharges: (token: string, input: PlatformChargesInput) =>
    call<PlatformChargesResultDto>("/platform/billing/charges", { method: "POST", token, body: input }),
  setPlatformChargePayment: (token: string, id: string, input: PlatformChargePaymentInput) =>
    call<PlatformChargeDto>(`/platform/billing/charges/${id}/payment`, {
      method: "POST",
      token,
      body: input,
    }),
  deletePlatformCharge: (token: string, id: string) =>
    call<void>(`/platform/billing/charges/${id}`, { method: "DELETE", token }),

  // ── Ficha de cada colegio (solo el superadmin) ──
  platformSchoolSignals: (token: string) =>
    call<PlatformSchoolSignalsDto[]>("/platform/schools/signals", { token }),
  platformSchool: (token: string, id: string) =>
    call<PlatformSchoolDetailDto>(`/platform/schools/${id}`, { token }),
  setPlatformSchoolContact: (token: string, id: string, input: PlatformSchoolContactInput) =>
    call<PlatformSchoolContactDto>(`/platform/schools/${id}/contact`, { method: "PUT", token, body: input }),
  addPlatformSchoolNote: (token: string, id: string, body: string) =>
    call<PlatformSchoolNoteDto>(`/platform/schools/${id}/notes`, { method: "POST", token, body: { body } }),
  deletePlatformSchoolNote: (token: string, id: string, noteId: string) =>
    call<void>(`/platform/schools/${id}/notes/${noteId}`, { method: "DELETE", token }),
};
