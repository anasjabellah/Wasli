export type ScheduleWindow = {
  id: string;
  classId: string;
  weekday: string;
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  teacherIds: string[];
};

export type RoomWindow = {
  id: string;
  roomId: string | null;
  weekday: string;
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
};

export function roomScheduleConflict(candidate: RoomWindow, existing: RoomWindow[]): boolean {
  if (!candidate.roomId) return false;
  return existing.some((other) =>
    other.id !== candidate.id
    && other.roomId === candidate.roomId
    && other.weekday === candidate.weekday
    && clocksOverlap(candidate.startTime, candidate.endTime, other.startTime, other.endTime)
    && datesOverlap(candidate.effectiveFrom, candidate.effectiveUntil, other.effectiveFrom, other.effectiveUntil),
  );
}

export function scheduleConflict(
  candidate: ScheduleWindow,
  existing: ScheduleWindow[],
): 'class' | 'teacher' | null {
  for (const other of existing) {
    if (other.id === candidate.id || other.weekday !== candidate.weekday) continue;
    if (!clocksOverlap(candidate.startTime, candidate.endTime, other.startTime, other.endTime)) continue;
    if (!datesOverlap(candidate.effectiveFrom, candidate.effectiveUntil, other.effectiveFrom, other.effectiveUntil)) continue;
    if (other.classId === candidate.classId) return 'class';
    if (candidate.teacherIds.some((teacherId) => other.teacherIds.includes(teacherId))) return 'teacher';
  }
  return null;
}

function clocksOverlap(start: string, end: string, otherStart: string, otherEnd: string): boolean {
  return start < otherEnd && otherStart < end;
}

function datesOverlap(from: string, until: string | null, otherFrom: string, otherUntil: string | null): boolean {
  const end = until ?? '9999-12-31';
  const otherEnd = otherUntil ?? '9999-12-31';
  return from <= otherEnd && otherFrom <= end;
}
