export type StudentSchedule = {
  id: string;
  weekday: string;
  startTime: string;
  endTime: string;
  roomName: string | null;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
};

export type StudentClass = {
  enrollmentId: string;
  id: string;
  name: string;
  subject: string | null;
  status: string;
  room: string | null;
  teachers: string[];
  schedules: StudentSchedule[];
  enrolledAt: string;
};

export type StudentParent = {
  linkId: string;
  id: string;
  name: string;
  email: string;
  phone: string | null;
  relationship: string;
  canRequestPickup: boolean;
  status: string | null;
};

export type StudentPickup = {
  id: string;
  status: string;
  requestedAt: string;
  parentName: string;
  className: string | null;
};

export type StudentDetail = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  dateOfBirth: string | null;
  academicLevel: string | null;
  notes: string | null;
  createdAt: string;
  classes: StudentClass[];
  parents: StudentParent[];
  pickups: StudentPickup[];
};

export type ProfileEventKind = 'registered' | 'enrolled' | 'pickup';

export type ProfileEvent = {
  id: string;
  at: string;
  kind: ProfileEventKind;
  title: string;
  detail: string | null;
  status: string | null;
};

const eventOrder: Record<ProfileEventKind, number> = {
  registered: 0,
  enrolled: 1,
  pickup: 2,
};

export function nameInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(parts[0] ?? '')[0] ?? '';
  const last = Array.from(parts.length > 1 ? (parts[parts.length - 1] ?? '') : '')[0] ?? '';
  const value = `${first}${last}`.toLocaleUpperCase();
  return value || '–';
}

export function initials(firstName: string, lastName: string): string {
  const first = Array.from(firstName.trim())[0] ?? '';
  const last = Array.from(lastName.trim())[0] ?? '';
  const value = `${first}${last}`.toLocaleUpperCase();
  return value || '–';
}

export function ageYears(iso: string, today = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(year, month - 1, day);
  if (candidate.getFullYear() !== year || candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
  let age = today.getFullYear() - year;
  const currentMonth = today.getMonth() + 1;
  if (currentMonth < month || (currentMonth === month && today.getDate() < day)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function formatProfileDate(value: string, locale: 'fr' | 'ar'): string {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale === 'ar' ? 'ar-MA' : 'fr-MA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function uniqueSchedules<T extends { id: string }>(slots: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const slot of slots) {
    if (seen.has(slot.id)) continue;
    seen.add(slot.id);
    unique.push(slot);
  }
  return unique;
}

export function scheduleWindow(from: string | null | undefined, until: string | null | undefined, locale: 'fr' | 'ar'): string | null {
  if (!from) return null;
  const start = formatProfileDate(from, locale);
  if (!until || until === from) return start;
  return `${start} – ${formatProfileDate(until, locale)}`;
}

export function activeEnrollmentCount(classes: readonly { status: string }[]): number {
  return classes.filter((course) => course.status === 'ACTIVE').length;
}

export function enrollableClasses<T extends { id: string; status: string }>(options: readonly T[], enrolledIds: readonly string[]): T[] {
  const taken = new Set(enrolledIds);
  const seen = new Set<string>();
  return options.filter((option) => {
    if (option.status !== 'ACTIVE' || taken.has(option.id) || seen.has(option.id)) return false;
    seen.add(option.id);
    return true;
  });
}

export function profileEvents(
  student: {
    id: string;
    createdAt: string;
    classes: readonly { enrollmentId: string; name: string; enrolledAt: string | null }[];
    pickups: readonly { id: string; requestedAt: string; parentName: string; className: string | null; status: string }[];
  },
  copy: { registered: string; enrolled: string; pickup: string },
  separator: string,
): ProfileEvent[] {
  const events: ProfileEvent[] = [];
  if (student.createdAt) {
    events.push({
      id: `registered:${student.id}`,
      at: student.createdAt,
      kind: 'registered',
      title: copy.registered,
      detail: null,
      status: null,
    });
  }
  const seen = new Set<string>();
  for (const course of student.classes) {
    if (!course.enrolledAt || seen.has(course.enrollmentId)) continue;
    seen.add(course.enrollmentId);
    events.push({
      id: `enrolled:${course.enrollmentId}`,
      at: course.enrolledAt,
      kind: 'enrolled',
      title: copy.enrolled.replaceAll('{name}', course.name),
      detail: null,
      status: null,
    });
  }
  for (const pickup of student.pickups) {
    if (!pickup.requestedAt) continue;
    const detail = [pickup.parentName.trim(), pickup.className?.trim() ?? ''].filter(Boolean).join(separator);
    events.push({
      id: `pickup:${pickup.id}`,
      at: pickup.requestedAt,
      kind: 'pickup',
      title: copy.pickup,
      detail: detail || null,
      status: pickup.status || null,
    });
  }
  events.sort((left, right) => right.at.localeCompare(left.at) || eventOrder[left.kind] - eventOrder[right.kind] || left.id.localeCompare(right.id));
  return events;
}
