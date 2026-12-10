import type { DashText } from './copy';

export type Issue = 'required' | 'email' | 'phone' | 'long' | 'date' | 'future' | 'range' | 'time' | 'number' | 'select' | 'pin' | 'reason';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[\d\s()+-]+$/;

export function nameIssue(value: string, max = 80): Issue | undefined {
  const length = value.trim().length;
  if (length === 0) return 'required';
  if (length > max) return 'long';
  return undefined;
}

export function emailIssue(value: string, required: boolean): Issue | undefined {
  const trimmed = value.trim();
  if (!trimmed) return required ? 'required' : undefined;
  if (trimmed.length > 160) return 'long';
  if (!emailPattern.test(trimmed)) return 'email';
  return undefined;
}

export function phoneIssue(value: string): Issue | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 8 || trimmed.length > 30 || !phonePattern.test(trimmed)) return 'phone';
  return undefined;
}

export function notesIssue(value: string, max = 500): Issue | undefined {
  if (value.trim().length > max) return 'long';
  return undefined;
}

export function birthIssue(value: string, today = new Date()): Issue | undefined {
  if (!value) return undefined;
  const date = calendarDate(value);
  if (!date) return 'date';
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (date > start) return 'future';
  return undefined;
}

export function capacityIssue(value: string): Issue | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^\d+$/.test(trimmed)) return 'number';
  const number = Number(trimmed);
  if (number < 1 || number > 10000) return 'number';
  return undefined;
}

export function selectIssue(value: string): Issue | undefined {
  return value.trim() ? undefined : 'select';
}

export function reasonIssue(value: string): Issue | undefined {
  const length = value.trim().length;
  if (length === 0) return 'reason';
  if (length > 280) return 'long';
  return undefined;
}

export function pinIssue(value: string): Issue | undefined {
  return /^\d{4,8}$/.test(value.trim()) ? undefined : 'pin';
}

export function studentIssues(fields: { firstName: string; lastName: string; dateOfBirth: string; notes: string }) {
  return compact({
    firstName: nameIssue(fields.firstName),
    lastName: nameIssue(fields.lastName),
    dateOfBirth: birthIssue(fields.dateOfBirth),
    notes: notesIssue(fields.notes),
  });
}

export function personIssues(fields: { firstName: string; lastName: string; email: string; phone: string; emailRequired: boolean }) {
  return compact({
    firstName: nameIssue(fields.firstName),
    lastName: nameIssue(fields.lastName),
    email: emailIssue(fields.email, fields.emailRequired),
    phone: phoneIssue(fields.phone),
  });
}

export function classIssues(fields: { name: string; subject: string }) {
  return compact({
    name: nameIssue(fields.name),
    subject: fields.subject.trim() ? nameIssue(fields.subject) : undefined,
  });
}

export function roomIssues(fields: { name: string; description: string; capacity: string }) {
  return compact({
    name: nameIssue(fields.name),
    description: notesIssue(fields.description),
    capacity: capacityIssue(fields.capacity),
  });
}

export function scheduleIssues(fields: { classId: string; roomId: string; startTime: string; endTime: string; effectiveFrom: string; effectiveUntil: string }) {
  const until = fields.effectiveUntil.trim();
  return compact({
    classId: selectIssue(fields.classId),
    roomId: selectIssue(fields.roomId),
    startTime: fields.startTime ? undefined : 'required' as Issue,
    endTime: !fields.endTime ? 'required' as Issue : fields.startTime && fields.endTime <= fields.startTime ? 'time' as Issue : undefined,
    effectiveFrom: birthDate(fields.effectiveFrom),
    effectiveUntil: !until ? undefined : birthDate(until) ?? (fields.effectiveFrom && until < fields.effectiveFrom ? 'range' as Issue : undefined),
  });
}

export function hasIssues(issues: Record<string, Issue | undefined>): boolean {
  return Object.values(issues).some(Boolean);
}

/** Show a field error on blur, and update it once it is already visible. */
export function paintIssue<T extends Partial<Record<string, Issue | undefined>>>(
  current: T,
  key: Extract<keyof T, string>,
  issue: Issue | undefined,
  show: boolean,
): T {
  if (!show && !current[key]) return current;
  if (current[key] === issue) return current;
  const next: Partial<Record<string, Issue | undefined>> = { ...current };
  if (issue) next[key] = issue;
  else delete next[key];
  return next as T;
}

export function issueText(issue: Issue | undefined, text: DashText): string | undefined {
  if (!issue) return undefined;
  const messages: Record<Issue, string> = {
    required: text.fieldRequired,
    email: text.fieldEmail,
    phone: text.fieldPhone,
    long: text.fieldLong,
    date: text.fieldDate,
    future: text.fieldFuture,
    range: text.fieldRange,
    time: text.fieldTime,
    number: text.fieldNumber,
    select: text.fieldSelect,
    pin: text.fieldPin,
    reason: text.fieldReason,
  };
  return messages[issue];
}

export function focusInvalid(form: EventTarget | null): void {
  if (!(form instanceof HTMLFormElement)) return;
  form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

function birthDate(value: string): Issue | undefined {
  return calendarDate(value) ? undefined : 'date';
}

function calendarDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  return date;
}

function compact<T extends Record<string, Issue | undefined>>(issues: T): Partial<T> {
  return Object.fromEntries(Object.entries(issues).filter((entry) => entry[1])) as Partial<T>;
}
