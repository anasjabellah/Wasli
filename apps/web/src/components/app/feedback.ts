import type { ApiError } from '@/lib/api';
import type { DashText } from './copy';

const knownCodes: Record<string, keyof DashText> = {
  ROOM_SCHEDULE_CONFLICT: 'toastRoom',
  SCHEDULE_CONFLICT: 'toastSchedule',
  ROOM_NAME_EXISTS: 'toastRoomName',
  ROOM_HAS_SCHEDULES: 'toastRoomBusy',
  ROOM_INACTIVE: 'toastRoomInactive',
  LINK_EXISTS: 'toastLinkExists',
  LINK_TARGET_NOT_FOUND: 'toastNotFound',
  ENROLLMENT_EXISTS: 'toastEnrollmentExists',
  ASSIGNMENT_EXISTS: 'toastAssignmentExists',
  MEMBERSHIP_EXISTS: 'toastEmailUsed',
  STUDENT_NOT_FOUND: 'toastStudentMissing',
  CLASS_NOT_FOUND: 'toastClassMissing',
  ROOM_NOT_FOUND: 'toastRoomMissing',
  SCHEDULE_NOT_FOUND: 'toastScheduleMissing',
  LINK_NOT_FOUND: 'toastNotFound',
  TEACHER_NOT_FOUND: 'toastNotFound',
  ACCOUNT_NOT_FOUND: 'toastNotFound',
  ENROLLMENT_NOT_FOUND: 'toastNotFound',
  TEACHER_ASSIGNMENT_NOT_FOUND: 'toastNotFound',
  SESSION_NOT_FOUND: 'toastNotFound',
  SESSION_CLOSED: 'toastSessionClosed',
  INVITATION_PENDING: 'toastInvitePending',
  INVITATION_DELIVERY_UNAVAILABLE: 'toastInviteDelivery',
  INVITATION_EMAIL_LOCKED: 'toastInviteEmail',
  FORBIDDEN: 'toastForbidden',
  VALIDATION: 'toastValidation',
};

export function staffFeedback(caught: unknown, text: DashText, fallback = text.toastFailed): string {
  if (!(caught instanceof Error)) return fallback;
  if (caught.name === 'TimeoutError' || /timed out|timeout/i.test(caught.message)) return text.loadTimeout;
  const code = (caught as ApiError).code;
  const status = (caught as ApiError).status;
  if (caught.name === 'SessionExpiredError' || code === 'SESSION_EXPIRED') return text.actionFailed;
  if (
    caught.name === 'SessionUnavailableError' ||
    code === 'SESSION_UNAVAILABLE' ||
    code === 'SERVICE_UNAVAILABLE' ||
    status === 503 ||
    status === 500 ||
    (caught instanceof TypeError && /failed to fetch|network|load failed/i.test(caught.message))
  ) {
    return text.serviceUnavailable;
  }
  if (code === 'SCHEDULE_CONFLICT') {
    if (caught.message.includes('enseignant')) return text.toastScheduleTeacher;
    if (caught.message.includes('classe')) return text.toastScheduleClass;
    return text.toastSchedule;
  }
  const key = code ? knownCodes[code] : undefined;
  const message = key ? text[key] : undefined;
  return typeof message === 'string' ? message : fallback;
}
