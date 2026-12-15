export type Course = {
  id: string;
  name: string;
  subject: string | null;
  room: string | null;
  status: string;
  students: { enrollmentId: string; studentId: string; name: string }[];
  teachers: { assignmentId: string; teacherUserId: string; name: string }[];
};
export type Student = { id: string; firstName: string; lastName: string; status?: string };
export type Teacher = { id: string; firstName: string; lastName: string; status: string };
export type Slot = { id: string; classId: string; weekday: string; startTime: string; endTime: string; roomName: string | null; subject?: string | null; teachers?: string[] };

const weekdayOrder = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

export function schedulePreview<T>(slots: readonly T[]): { shown: T[]; rest: number } {
  const shown = slots.slice(0, 3);
  return { shown, rest: slots.length - shown.length };
}

export function sortSlots(slots: Slot[]): Slot[] {
  return [...slots].sort((left, right) => (
    weekdayOrder.indexOf(left.weekday) - weekdayOrder.indexOf(right.weekday)
    || left.startTime.localeCompare(right.startTime)
    || left.endTime.localeCompare(right.endTime)
    || left.id.localeCompare(right.id)
  ));
}

export function classInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`;
  return letters.toLocaleUpperCase() || '·';
}

export function roomNames(course: Course, slots: Slot[]): string[] {
  const names = new Set<string>();
  const own = course.room?.trim();
  if (own) names.add(own);
  for (const slot of slots) {
    const name = slot.roomName?.trim();
    if (name) names.add(name);
  }
  return [...names];
}

export function classRoom(course: Course, slots: Slot[]): string | null {
  const own = course.room?.trim();
  if (own) return own;
  const names = [...new Set(slots.map((slot) => slot.roomName?.trim()).filter((name): name is string => Boolean(name)))];
  return names.length > 0 ? names.join(', ') : null;
}

export function subjectTone(subject: string): number {
  let hash = 0;
  for (const char of subject) hash = (hash + char.codePointAt(0)!) % 6;
  return hash;
}
